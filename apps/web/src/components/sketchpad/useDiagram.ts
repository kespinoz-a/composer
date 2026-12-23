import { useState, type RefObject } from "react";
import { useGT } from "gt-react";
import {
  arrange,
  blockAt,
  connect,
  group,
  members,
  move,
  recolor,
  rect,
  remove,
  rename,
  vacancy,
  type Diagram,
  type Block,
} from "./diagram";
import { recognize } from "./recognize";
import { slide } from "./routes";
import { port, scene } from "./scene";
import { changeSketch, contents, fit, type Sketch } from "./sketch";
import { distance, type Point } from "./stroke";

type Gesture = { start: Point; at: Point } & (
  | { kind: "move"; ids: string[] }
  | { kind: "slide"; id: string; index: number; path: readonly Point[] }
  | { kind: "select"; target: string | null }
  | { kind: "wire"; source: Block; side: number }
);

function marquee(start: Point, at: Point) {
  return {
    x: Math.min(start.x, at.x),
    y: Math.min(start.y, at.y),
    width: Math.abs(start.x - at.x),
    height: Math.abs(start.y - at.y),
  };
}
export function useDiagram(
  sketch: Sketch,
  update: (change: (s: Sketch) => Sketch) => void,
  surface: RefObject<SVGSVGElement | null>,
  ink: number,
) {
  const gt = useGT();
  const { diagram, marks } = contents(sketch.past);
  const { camera } = sketch;
  const [pen, setPen] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [edit, setEdit] = useState<{ id: string; created: boolean; at?: Point | undefined } | null>(
    null,
  );
  const [gesture, drag] = useState<Gesture | null>(null);
  const [miss, setMiss] = useState(false);
  const clearSelection = () => {
    select([]);
    setEdit(null);
    drag(null);
    setMiss(false);
  };
  const slideEdge = (
    g: Extract<NonNullable<typeof gesture>, { kind: "slide" }>,
    at: Point,
  ): Diagram => {
    const route = slide(g.path, g.index, { x: at.x - g.start.x, y: at.y - g.start.y });
    return { ...diagram, edges: diagram.edges.map((e) => (e.id === g.id ? { ...e, route } : e)) };
  };
  const active =
    gesture?.kind === "slide"
      ? slideEdge(gesture, gesture.at)
      : gesture?.kind === "move"
        ? move(diagram, gesture.ids, {
            x: gesture.at.x - gesture.start.x,
            y: gesture.at.y - gesture.start.y,
          })
        : diagram;
  const drawing = scene(active, marks);
  const box = gesture?.kind === "select" ? marquee(gesture.start, gesture.at) : null;
  const within = (a: Point, b: Point) =>
    diagram.blocks
      .filter(
        (n) =>
          n.x >= Math.min(a.x, b.x) &&
          n.x <= Math.max(a.x, b.x) &&
          n.y >= Math.min(a.y, b.y) &&
          n.y <= Math.max(a.y, b.y),
      )
      .map((n) => n.id);
  const selection = gesture?.kind === "select" ? within(gesture.start, gesture.at) : selected;

  const commit = (next: Diagram, refit = false, replace = false) => {
    if (next === diagram) return;
    const view = refit ? surface.current?.getBoundingClientRect() : undefined;
    const camera = view ? fit(scene(next, marks).bounds, view) : undefined;
    update((s) => {
      const base = replace && s.past.at(-1) === diagram ? { ...s, past: s.past.slice(0, -1) } : s;
      const changed = changeSketch(base, next);
      return camera ? { ...changed, camera } : changed;
    });
  };
  const startEditing = (id: string, created = false, at?: Point) => {
    setMiss(false);
    setPen(false);
    select([id]);
    setEdit({ id, created, at });
  };
  const add = (note: boolean, source?: Block, side = 1) => {
    const location = source
      ? { x: port(source, side).x + side * 140, y: source.y }
      : { x: -camera.x / camera.scale, y: -camera.y / camera.scale };
    const block = vacancy(diagram, {
      ...blockAt(location, ink, note ? gt`Note` : gt`Block`, note),
      column: source?.column !== undefined ? Math.max(0, source.column + side) : undefined,
    });
    const next = { ...diagram, blocks: [...diagram.blocks, block] };
    commit(
      source
        ? connect(
            next,
            side > 0 ? source.id : block.id,
            side > 0 ? block.id : source.id,
            source.ink,
          )
        : next,
      true,
    );
    startEditing(block.id, true);
  };
  const selectedGroup = diagram.groups.find((g) => selected.length === 1 && selected[0] === g.id);
  const groupSelection = () => {
    if (selectedGroup) {
      commit(remove(diagram, selected));
      select([]);
      return;
    }
    if (members(diagram, selected).length < 2) return;
    const next = group(diagram, selected, ink, gt`Group`);
    commit(next, true);
    startEditing(next.groups.at(-1)!.id, true);
  };

  const begin = (target: EventTarget, start: Point, shift: boolean) => {
    setMiss(false);
    const el = (target as Element).closest("[data-part]");
    const id = el?.getAttribute("data-part");
    if (shift) {
      drag({ kind: "select", target: id ?? null, start, at: start });
      return true;
    }
    if (pen) return false;
    const side = Number(el?.getAttribute("data-port"));
    if (!id) {
      select([]);
      return false;
    }
    const block = diagram.blocks.find((b) => b.id === id);
    if (block && side) {
      select([id]);
      drag({ kind: "wire", source: block, side, start, at: start });
      return true;
    }
    const edge = drawing.edges.find((e) => e.id === id);
    if (edge) {
      select([id]);
      let index = 0,
        nearest = Infinity;
      for (let i = 0; i < edge.points.length - 1; i++) {
        const a = edge.points[i]!,
          b = edge.points[i + 1]!;
        const offset = (v: number, p: number, q: number) =>
          Math.max(0, Math.min(p, q) - v, v - Math.max(p, q));
        const d = Math.hypot(offset(start.x, a.x, b.x), offset(start.y, a.y, b.y));
        if (d < nearest) {
          index = i;
          nearest = d;
        }
      }
      drag({ kind: "slide", id, index, start, at: start, path: edge.points });
      return true;
    }
    const ids = selected.includes(id) ? selected : [id];
    select(ids);
    if (block || diagram.groups.some((g) => g.id === id))
      drag({ kind: "move", ids, start, at: start });
    return true;
  };
  const targetAt = (at: Point, source: Block) =>
    drawing.blocks.findLast((b) => {
      const r = rect(b);
      return (
        b.id !== source.id &&
        Math.abs(b.x - at.x) <= r.width / 2 + 10 &&
        Math.abs(b.y - at.y) <= r.height / 2 + 10
      );
    });
  const finish = (at: Point) => {
    if (!gesture) return;
    drag(null);
    const clicked = distance(gesture.start, at) * camera.scale < 4;
    if (gesture.kind === "select") {
      const id = gesture.target;
      if (clicked && id)
        select(selected.includes(id) ? selected.filter((i) => i !== id) : [...selected, id]);
      else select(within(gesture.start, at));
      return;
    }
    if (gesture.kind === "slide") {
      const a = gesture.path[gesture.index]!,
        b = gesture.path[gesture.index + 1]!;
      const axis = a.x === b.x ? "x" : "y";
      if (Math.abs(at[axis] - gesture.start[axis]) * camera.scale >= 2)
        commit(slideEdge(gesture, at));
      return;
    }
    if (gesture.kind === "move") {
      if (!clicked)
        commit(
          move(diagram, gesture.ids, { x: at.x - gesture.start.x, y: at.y - gesture.start.y }),
        );
      return;
    }
    const { source, side } = gesture;
    if (clicked) {
      add(false, source, side);
      return;
    }
    const target = targetAt(at, source);
    if (target)
      commit(
        connect(
          diagram,
          side > 0 ? source.id : target.id,
          side > 0 ? target.id : source.id,
          source.ink,
          source.column !== undefined && target.column !== undefined,
        ),
      );
  };
  const editing =
    edit &&
    (drawing.blocks.find((b) => b.id === edit.id) ?? drawing.groups.find((g) => g.id === edit.id));
  const wire = edit && drawing.edges.find((e) => e.id === edit.id);
  const editor = wire
    ? {
        id: wire.id,
        text: wire.label ?? "",
        arrow: true,
        maxLength: 60,
        at: edit.at ?? drawing.captions.find((c) => c.id === wire.id)?.at ?? wire.points[0]!,
        description: undefined,
        close: (value?: string) => {
          // Escape cancels. Saving an empty field removes just the label.
          if (value !== undefined) {
            const label = value.trim() || undefined;
            if (label !== wire.label)
              commit({
                ...diagram,
                edges: diagram.edges.map((e) => (e.id === wire.id ? { ...e, label } : e)),
              });
          }
          setEdit(null);
        },
      }
    : editing
      ? {
          id: editing.id,
          text: editing.text,
          arrow: false,
          maxLength: "label" in editing ? 32 : 120,
          at: "label" in editing ? { x: editing.label.x + 76, y: editing.label.y } : editing,
          description: "note" in editing && !editing.note ? (editing.description ?? "") : undefined,
          close: (value?: string, detail?: string) => {
            const label = value?.trim();
            const description = detail?.trim() || undefined;
            if (
              label &&
              (label !== editing.text ||
                description !==
                  ("description" in editing ? editing.description || undefined : undefined))
            )
              commit(rename(diagram, editing.id, label, description), false, edit?.created);
            setEdit(null);
          },
        }
      : null;
  const erase = () => {
    if (!selected.length) return;
    commit(remove(diagram, selected));
    clearSelection();
  };
  return {
    drawing,
    selection,
    box,
    pen,
    editor,
    miss,
    gesture,
    begin,
    finish,
    clearSelection,
    add,
    erase,
    groupSelection,
    canGroup: !!selectedGroup || members(diagram, selection).length >= 2,
    ungroup: !!selectedGroup,
    highlighted: gesture?.kind === "wire" ? targetAt(gesture.at, gesture.source)?.id : undefined,
    moveTo: (p: Point) => {
      if (gesture) drag({ ...gesture, at: p });
    },
    cancelGesture: () => drag(null),
    choosePen: (use: boolean) => {
      clearSelection();
      setPen(use);
    },
    editLabel: (id: string, at?: Point) => startEditing(id, false, at),
    color: (index: number) => {
      if (selected.length) commit(recolor(diagram, selected, index));
    },
    tidy: () => {
      clearSelection();
      commit(arrange(diagram), true);
    },
    convert: () => {
      const next = recognize(diagram, drawing.ink, camera.scale, gt`Block`, gt`Group`);
      if (!next) {
        setMiss(true);
        return;
      }
      clearSelection();
      setPen(false);
      commit(next, true);
    },
  };
}

export type DiagramTools = ReturnType<typeof useDiagram>;
