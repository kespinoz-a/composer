import { IMAGE_ATTACHMENT_MAX_EDGE } from "@t3tools/client-runtime/image-attachment-size";
import { labelFont, wireLabels } from "./wireLabels";
import { route } from "./routes";
import type { Canvas2D } from "../../lib/imageCanvas";
import type { Mark } from "./sketch";
import {
  sizedBlocks,
  enclose,
  geometry,
  rect,
  type Diagram,
  type Box,
  type Block,
} from "./diagram";
import type { Point } from "./stroke";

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

export function port(b: Block, side: number): Point {
  return { x: b.x + (side * rect(b).width) / 2, y: b.y };
}
export function wire(a: Point, b: Point, side: number) {
  const span = Math.max(28, Math.abs(b.x - a.x) * 0.44) * side;
  return `M${a.x} ${a.y} C${a.x + span} ${a.y} ${b.x - span} ${b.y} ${b.x} ${b.y} m${-7 * side} -4 l${7 * side} 4 l${-7 * side} 4`;
}

function handwriting(block: Block, byId: Map<string, Mark>) {
  const marks = block.handwriting?.flatMap((id) => byId.get(id) ?? []) ?? [];
  if (!marks.length) return;
  const r = enclose(marks.map((m) => m.bounds));
  const scale = Math.min(108 / r.width, 36 / r.height, 1.5);
  return {
    marks,
    scale,
    x: block.x - (r.x + r.width / 2) * scale,
    y: block.y - (r.y + r.height / 2) * scale,
  };
}

export function scene(d: Diagram, marks: Mark[]) {
  const byId = new Map(marks.map((m) => [m.id, m]));
  const consumed = new Set(d.consumed);
  const ink = marks.filter((m) => !consumed.has(m.id));
  const sized = sizedBlocks(d);
  const { groups, nodes, labels } = geometry(sized, d.groups);
  const { sockets, edges, extra } = route(nodes, d.edges, labels);
  const blocks = nodes.map((b) => ({
    ...b,
    writing: handwriting(b, byId),
    sockets: sockets.get(b.id)!,
  }));
  const captions = edges.some((e) => e.label) ? wireLabels(edges, nodes, labels) : [];
  const boxes: Box[] = [
    ...captions.map((c) => c.box),
    ...extra,
    ...ink.map((m) => m.bounds),
    ...groups.map((g) => g.box),
    ...blocks.map((b) => b.box),
  ];
  return { groups, blocks, edges, captions, ink, bounds: boxes.length ? enclose(boxes) : null };
}
export type Scene = ReturnType<typeof scene>;

function paint(ctx: Canvas2D["context"], s: Scene, palette: Palette) {
  const stroke = (mark: Mark) => {
    ctx.strokeStyle = palette.colors[mark.ink]!;
    ctx.lineWidth = mark.width;
    ctx.stroke(new Path2D(mark.path));
  };
  ctx.textBaseline = "middle";
  for (const g of s.groups) {
    const color = palette.colors[g.ink]!;
    ctx.beginPath();
    ctx.roundRect(g.box.x, g.box.y, g.box.width, g.box.height, 12);
    ctx.fillStyle = color + "09";
    ctx.fill();
    ctx.strokeStyle = color + "88";
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "500 13px system-ui";
    ctx.fillStyle = color;
    ctx.fillText(g.text, g.label.x, g.label.y, g.box.width - 28);
  }
  for (const e of s.edges) {
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = palette.colors[e.ink]!;
    ctx.stroke(new Path2D(e.path));
  }
  for (const b of s.blocks) {
    const color = palette.colors[b.ink]!;
    const r = b.box;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.width, r.height, b.note ? 4 : 9);
    ctx.fillStyle = palette.paper;
    ctx.fill();
    ctx.fillStyle = color + (b.note ? "0e" : "1c");
    ctx.fill();
    ctx.lineWidth = b.note ? 3 : 1.5;
    ctx.strokeStyle = color;
    if (b.note) {
      ctx.beginPath();
      ctx.moveTo(r.x, r.y + 4);
      ctx.lineTo(r.x, r.y + r.height - 4);
    }
    ctx.stroke();
    if (b.writing) {
      ctx.save();
      ctx.translate(b.writing.x, b.writing.y);
      ctx.scale(b.writing.scale, b.writing.scale);
      b.writing.marks.forEach(stroke);
      ctx.restore();
    }

    for (const text of r.texts) {
      ctx.textAlign = text.small || b.note ? "left" : "center";
      ctx.font = text.small ? "400 12px system-ui" : "600 13px system-ui";
      ctx.fillStyle = text.small ? palette.colors[0] + "b5" : color;
      ctx.fillText(text.value, text.small || b.note ? r.x + 14 : b.x, text.y, r.width - 16);
    }
    if (!b.note)
      for (const socket of b.sockets) {
        if (!s.edges.some((e) => e.id === socket.id)) continue;
        ctx.beginPath();
        ctx.arc(socket.x, socket.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = palette.paper;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
  }
  ctx.font = labelFont;
  ctx.textAlign = "center";
  for (const label of s.captions) {
    ctx.fillStyle = palette.colors[label.ink]!;
    for (const line of label.lines) ctx.fillText(line.value, label.at.x, line.y, label.box.width);
  }
  s.ink.forEach(stroke);
}

/** The size of an image that shows the whole drawing, readable and small enough to send an agent. */
export function pictureSize(box: Box) {
  const longest = Math.max(box.width, box.height);
  const pad = Math.max(12, longest * 0.055);
  const scale = Math.min(
    IMAGE_ATTACHMENT_MAX_EDGE / (longest + 2 * pad),
    Math.max(2, 512 / (longest + 2 * pad)),
  );
  const edge = (length: number) =>
    Math.min(IMAGE_ATTACHMENT_MAX_EDGE, Math.ceil((length + 2 * pad) * scale));
  return { scale, width: edge(box.width), height: edge(box.height) };
}

/** Fills a canvas of `pictureSize` with the drawing. */
export function paintPicture(ctx: Canvas2D["context"], s: Scene, box: Box, palette: Palette) {
  const { scale, width, height } = pictureSize(box);
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-box.x - box.width / 2, -box.y - box.height / 2);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  paint(ctx, s, palette);
}
