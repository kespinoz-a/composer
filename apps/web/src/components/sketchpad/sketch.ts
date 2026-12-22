import { IMAGE_ATTACHMENT_MAX_EDGE } from "@t3tools/client-runtime/image-attachment-size";
import * as Schema from "effect/Schema";
import { addStrokePoint, openStrokePath, startStroke, strokeBounds } from "~/lib/annotationStroke";
import { createCanvas } from "~/lib/imageCanvas";
import { encodeCanvas } from "~/lib/imageCompression";
import { randomUUID } from "~/lib/utils";
import { resolveStorage } from "~/lib/storage";
import { type Point, type Sample, splitStroke } from "./stroke";

export const palettes = {
  dark: {
    paper: "#101113",
    colors: ["#f1f1f2", "#649bff", "#ff8076", "#ffca6e", "#6bdbb0", "#c198ff"],
  },
  light: {
    paper: "#fafafa",
    colors: ["#212227", "#1d65e5", "#d63730", "#bc7300", "#00865e", "#8451d4"],
  },
};
export type Palette = typeof palettes.dark;

const Mark = Schema.Struct({
  id: Schema.String,
  path: Schema.String,
  ink: Schema.Int,
  width: Schema.Finite,
  bounds: Schema.Struct({
    x: Schema.Finite,
    y: Schema.Finite,
    width: Schema.Finite,
    height: Schema.Finite,
  }),
});
export type Mark = typeof Mark.Type;
const Stack = Schema.Array(Schema.NullOr(Mark));
const Document = Schema.Struct({
  past: Stack,
  future: Stack,
  camera: Schema.Struct({ x: Schema.Finite, y: Schema.Finite, scale: Schema.Finite }),
});
export type Sketch = typeof Document.Type;
export type Camera = Sketch["camera"];
const home: Camera = { x: 0, y: 0, scale: 1 };
const emptySketch: Sketch = { past: [], future: [], camera: home };
const storage = resolveStorage(typeof window !== "undefined" ? window.sessionStorage : null);
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Document));

export function loadSketch(key: string): Sketch {
  const data = decode(storage.getItem(key));
  return data._tag === "Some" && data.value.camera.scale > 0 ? data.value : emptySketch;
}

export function saveSketch(key: string, sketch: Sketch) {
  if (sketch.past.length || sketch.future.length) storage.setItem(key, JSON.stringify(sketch));
  else storage.removeItem(key);
}

function smoothPath(points: Point[]) {
  const path = startStroke(points[0]!);
  let finished = "";
  for (let i = 1; i < points.length; i++) {
    finished += addStrokePoint(path, points[i]!) ?? "";
  }
  return { path: finished + openStrokePath(path), geometry: path };
}

export function makeMarks(samples: Sample[], scale: number, width: number, ink: number): Mark[] {
  return splitStroke(samples, scale).map((points) => {
    const { path, geometry } = smoothPath(points);
    return { id: randomUUID(), path, ink, width, bounds: strokeBounds(geometry, width) };
  });
}

// A clear is a single reversible boundary. Past marks remain available to undo.
export function visibleMarks(past: Sketch["past"]) {
  return past.slice(past.lastIndexOf(null) + 1).filter((mark) => mark !== null);
}

export function changeSketch(sketch: Sketch, change: "undo" | "redo" | "clear" | Mark[]): Sketch {
  const { past, future } = sketch;
  if (change === "undo")
    return past.length
      ? { ...sketch, past: past.slice(0, -1), future: [...future, past.at(-1)!] }
      : sketch;
  if (change === "redo")
    return future.length
      ? { ...sketch, past: [...past, future.at(-1)!], future: future.slice(0, -1) }
      : sketch;
  return { ...sketch, past: [...past, ...(change === "clear" ? [null] : change)], future: [] };
}

function frame(marks: Mark[]) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const { bounds: b } of marks) {
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
}

export function zoom(camera: Camera, factor: number, from: Point, to: Point = from): Camera {
  const scale = Math.max(1 / 64, Math.min(32, camera.scale * factor));
  return {
    scale,
    x: to.x - ((from.x - camera.x) * scale) / camera.scale,
    y: to.y - ((from.y - camera.y) * scale) / camera.scale,
  };
}

export function fit(marks: Mark[], view: DOMRect): Camera {
  if (marks.length === 0) return home;
  const box = frame(marks);
  const scale = Math.max(
    1 / 64,
    Math.min(1, (view.width - 48) / box.width, (view.height - 48) / box.height),
  );
  return { scale, x: -box.x * scale, y: -box.y * scale };
}

export async function exportSketch(marks: Mark[], palette: Palette, error: string) {
  const box = frame(marks);
  const longest = Math.max(box.width, box.height);
  const pad = Math.max(12, longest * 0.055);
  const scale = Math.min(
    IMAGE_ATTACHMENT_MAX_EDGE / (longest + 2 * pad),
    Math.max(2, 512 / (longest + 2 * pad)),
  );
  const width = Math.min(IMAGE_ATTACHMENT_MAX_EDGE, Math.ceil((box.width + 2 * pad) * scale));
  const height = Math.min(IMAGE_ATTACHMENT_MAX_EDGE, Math.ceil((box.height + 2 * pad) * scale));
  const target = createCanvas(width, height, "srgb");
  if (!target) throw new Error(error);
  const ctx = target.context;
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-box.x, -box.y);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const mark of marks) {
    ctx.strokeStyle = palette.colors[mark.ink]!;
    ctx.lineWidth = mark.width;
    ctx.stroke(new Path2D(mark.path));
  }
  const blob = await encodeCanvas(target.canvas, "srgb", 1, "image/png");
  if (!blob) throw new Error(error);
  return new File([blob], "Sketch.png", { type: "image/png" });
}
