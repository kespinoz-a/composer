import { useEffect, useId, useRef, useState, type PointerEvent, type RefObject } from "react";
import { useGT } from "gt-react";
import { addStrokePoint, openStrokePath, startStroke } from "~/lib/annotationStroke";
import { changeSketch, makeMarks, zoom, type Camera, type Sketch } from "./sketch";
import { DiagramLayer } from "./DiagramLayer";
import type { Palette } from "./scene";
import type { DiagramTools } from "./useDiagram";
import { appendSample, distance, type Point, type Sample } from "./stroke";

type Pointer = PointerEvent<SVGSVGElement>;

function position(rect: DOMRect, event: MouseEvent): Point {
  return {
    x: event.clientX - rect.left - rect.width / 2,
    y: event.clientY - rect.top - rect.height / 2,
  };
}

function sample(camera: Camera, rect: DOMRect, event: MouseEvent): Point {
  const p = position(rect, event);
  return {
    x: (p.x - camera.x) / camera.scale,
    y: (p.y - camera.y) / camera.scale,
  };
}

function centroid(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!b) return { center: a!, span: 0 };
  return { center: { x: (a!.x + b.x) / 2, y: (a!.y + b.y) / 2 }, span: distance(a!, b) };
}

interface Drawing {
  id: number;
  pen: boolean;
  samples: Sample[];
  path: ReturnType<typeof startStroke>;
  tip: SVGPathElement;
}

export function DrawingSurface({
  surface,
  palette,
  tools,
  ink,
  thickness,
  camera,
  update,
  onAttach,
}: {
  surface: RefObject<SVGSVGElement | null>;
  palette: Palette;
  tools: DiagramTools;
  ink: number;
  thickness: number;
  camera: Camera;
  update: (change: (previous: Sketch) => Sketch) => void;
  onAttach: () => void;
}) {
  const gt = useGT();
  const grid = useId();
  const lastPress = useRef<{ id: string; time: number; point: Point } | null>(null);
  const {
    drawing: { ink: marks },
  } = tools;
  const drawing = useRef<Drawing | null>(null);
  const live = useRef<SVGGElement>(null);
  const newPath = () => {
    const group = live.current!;
    return group.appendChild(
      group.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path"),
    );
  };
  const pointers = useRef(new Map<number, Point>());
  const [grab, setGrab] = useState(false);
  const [panning, setPanning] = useState(false);
  const width = thickness / camera.scale;
  const gap = 18 * 2 ** (Math.log2(camera.scale) % 1);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the browser makes React wheel listeners passive, so cancel page zoom at the drawing surface.
  useEffect(() => {
    const svg = surface.current!;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (pointers.current.size) return;
      const at = position(svg.getBoundingClientRect(), event);
      const amount = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? svg.clientHeight : 1;
      const dx = event.deltaX * amount,
        dy = event.deltaY * amount;
      update((s) => ({
        ...s,
        // Browsers report a trackpad pinch as a wheel turned with Ctrl held.
        camera:
          event.ctrlKey || event.metaKey
            ? zoom(s.camera, Math.exp(-dy * (event.ctrlKey ? 0.01 : 0.002)), at)
            : { ...s.camera, x: s.camera.x - dx, y: s.camera.y - dy },
      }));
    }
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => svg.removeEventListener("wheel", wheel);
  }, [surface, update]);

  const cancel = () => {
    drawing.current = null;
    live.current?.replaceChildren();
  };
  const down = (event: Pointer) => {
    const svg = event.currentTarget;
    const active = pointers.current;
    if (event.button > 1 || active.size >= 2 || drawing.current?.pen) return;
    event.preventDefault();
    svg.focus({ preventScroll: true });
    svg.setPointerCapture(event.pointerId);
    const rect = svg.getBoundingClientRect();
    active.set(event.pointerId, position(rect, event.nativeEvent));
    if (active.size === 2 || event.button === 1 || grab) {
      cancel();
      tools.cancelGesture();
      setPanning(true);
      return;
    }
    const p = sample(camera, rect, event.nativeEvent);
    const selecting = event.shiftKey || event.metaKey;
    if (!tools.pen && !selecting) {
      const element = (event.target as Element).closest("[data-part]");
      const id = element?.getAttribute("data-part");
      const last = lastPress.current;
      lastPress.current =
        id && !element?.hasAttribute("data-port") ? { id, time: event.timeStamp, point: p } : null;
      if (
        id &&
        lastPress.current &&
        last?.id === id &&
        event.timeStamp - last.time < 375 &&
        distance(last.point, p) * camera.scale < 5
      ) {
        lastPress.current = null;
        active.clear();
        tools.editLabel(id, p);
        return;
      }
    }
    if (tools.begin(event.target, p, selecting)) return;
    if (!tools.pen) {
      setPanning(true);
      return;
    }
    const samples: Sample[] = [];
    appendSample(samples, p, event.timeStamp, camera.scale);
    drawing.current = {
      id: event.pointerId,
      pen: event.pointerType === "pen",
      samples,
      path: startStroke(p),
      tip: newPath(),
    };
    drawing.current.tip.setAttribute("d", openStrokePath(drawing.current.path));
  };
  const extend = (stroke: Drawing, event: Pointer) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const events = event.nativeEvent.getCoalescedEvents?.();
    for (const raw of events?.length ? events : [event.nativeEvent]) {
      const p = sample(camera, rect, raw);
      const start = stroke.samples.length;
      appendSample(stroke.samples, p, raw.timeStamp, camera.scale);
      for (let i = start; i < stroke.samples.length; i++) {
        const closed = addStrokePoint(stroke.path, stroke.samples[i]!);
        if (closed) {
          stroke.tip.setAttribute("d", closed);
          stroke.tip = newPath();
        }
      }
    }
    stroke.tip.setAttribute("d", openStrokePath(stroke.path));
  };
  const move = (event: Pointer) => {
    const active = pointers.current;
    if (!active.has(event.pointerId)) return;
    if (tools.gesture) {
      tools.moveTo(sample(camera, event.currentTarget.getBoundingClientRect(), event.nativeEvent));
      return;
    }
    if (!tools.pen && !panning && !drawing.current) return;
    if (drawing.current) {
      active.set(
        event.pointerId,
        position(event.currentTarget.getBoundingClientRect(), event.nativeEvent),
      );
      extend(drawing.current, event);
      return;
    }
    const before = centroid(active);
    active.set(
      event.pointerId,
      position(event.currentTarget.getBoundingClientRect(), event.nativeEvent),
    );
    const after = centroid(active);
    const ratio = before.span > 0 && after.span > 0 ? after.span / before.span : 1;
    update((s) => ({ ...s, camera: zoom(s.camera, ratio, before.center, after.center) }));
  };
  const finish = (event: Pointer) => {
    const active = pointers.current;
    if (!active.delete(event.pointerId)) return;
    if (!active.size) setPanning(false);
    if (tools.gesture) {
      if (event.type === "pointerup")
        tools.finish(
          sample(camera, event.currentTarget.getBoundingClientRect(), event.nativeEvent),
        );
      else tools.cancelGesture();
      return;
    }
    const stroke = drawing.current;
    if (stroke?.id !== event.pointerId) return;
    if (event.type === "pointerup") {
      extend(stroke, event);
      const added = makeMarks(stroke.samples, camera.scale, width, ink);
      update((s) => changeSketch(s, added));
    }
    cancel();
  };

  return (
    <svg
      ref={surface}
      role="application"
      aria-label={gt`Sketchpad`}
      aria-description={gt`Drag with two fingers to pan. Pinch to zoom. Shift-drag or ⌘-drag to select. Enter adds to chat.`}
      tabIndex={0}
      className="block min-h-0 w-full flex-1 touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
      style={{
        backgroundColor: palette.paper,
        cursor: panning ? "grabbing" : grab ? "grab" : tools.pen ? "crosshair" : "grab",
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onBlur={() => setGrab(false)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === " ") {
          event.preventDefault();
          setGrab(true);
        } else if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat && !drawing.current && !tools.gesture) onAttach();
        } else if (
          (event.key === "Delete" || event.key === "Backspace") &&
          tools.selection.length
        ) {
          event.preventDefault();
          event.stopPropagation();
          tools.erase();
        } else if (event.key === "F2" && tools.selection[0]) {
          event.preventDefault();
          tools.editLabel(tools.selection[0]);
        } else if (event.key === "Escape") {
          tools.clearSelection();
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " ") setGrab(false);
      }}
    >
      <defs>
        <pattern
          id={grid}
          width={gap}
          height={gap}
          x={camera.x}
          y={camera.y}
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="0.85" fill="currentColor" opacity="0.12" />
        </pattern>
      </defs>
      <g
        className="translate-x-1/2 translate-y-1/2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        pointerEvents="none"
      >
        <rect x="-50%" y="-50%" width="100%" height="100%" fill={`url(#${grid})`} />
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
          <DiagramLayer tools={tools} palette={palette} />
          {marks.map((m) => (
            <path key={m.id} d={m.path} stroke={palette.colors[m.ink]} strokeWidth={m.width} />
          ))}
          <g ref={live} stroke={palette.colors[ink]} strokeWidth={width} />
        </g>
      </g>
    </svg>
  );
}
