import type { Canvas2D } from "~/lib/imageCanvas";
import type { Mark, Palette } from "./sketch";
import {
  sizedBlocks,
  enclose,
  groupRect,
  rect,
  type Diagram,
  type Box,
  type Block,
} from "./diagram";
import type { Point } from "./stroke";

export function port(b: Block, side: number): Point {
  return { x: b.x + (side * rect(b).width) / 2, y: b.y };
}
export function wire(a: Point, b: Point, side: number) {
  const span = Math.max(28, Math.abs(b.x - a.x) * 0.44) * side;
  return `M${a.x} ${a.y} C${a.x + span} ${a.y} ${b.x - span} ${b.y} ${b.x} ${b.y} m${-7 * side} -4 l${7 * side} 4 l${-7 * side} 4`;
}

type Socket = Point & { side: number; id: string };
function sockets(b: Block, d: Diagram, byId: Map<string, Block>): Socket[] {
  return [-1, 1].flatMap((side) => {
    const input = side < 0;
    const opposite = (edge: Diagram["edges"][number]) =>
      byId.get(input ? edge.from : edge.to)?.y ?? 0;
    const edges = d.edges
      .filter((e) => (input ? e.to : e.from) === b.id)
      .toSorted((a, b) => opposite(a) - opposite(b));
    const origin = port(b, side);
    if (!edges.length) return [{ ...origin, side, id: side < 0 ? "in" : "out" }];
    return edges.map((e, i) => ({
      ...origin,
      id: e.id,
      side,
      y: b.y + 22 * (i - (edges.length - 1) / 2),
    }));
  });
}

function edgeShape(start: Socket, end: Socket, boxes: Box[], lane: number) {
  const tip = { x: end.x - 6, y: end.y };
  const dx = end.x - start.x;
  const obstructed =
    dx > 28 &&
    boxes.some(
      (r) =>
        r.x > start.x &&
        r.x + r.width < end.x &&
        r.y < Math.max(start.y, end.y) + 6 &&
        r.y + r.height > Math.min(start.y, end.y) - 6,
    );
  if (dx > 28 && !obstructed) return { path: wire(start, tip, 1) };
  // Route feedback wires around the outside. Offset successive return paths
  // so opposite directions have separate arrowheads and distinct tracks.
  const x1 = start.x + 18 + lane * 6,
    x2 = end.x - 22 - lane * 6;
  const y = Math.min(...boxes.map((r) => r.y)) - 26 - lane * 16;
  const extra = enclose([
    { x: x1, y, width: 0, height: 0 },
    { x: x2, y, width: 0, height: 0 },
  ]);
  const dir = x2 > x1 ? 1 : -1;
  return {
    path: `M${start.x} ${start.y} H${x1 - 7} q7 0 7 -7 V${y + 7} q0 -7 ${dir * 7} -7 H${x2 - dir * 7} q${dir * 7} 0 ${dir * 7} 7 V${end.y - 7} q0 7 7 7 H${tip.x} m-7 -4 l7 4 l-7 4`,
    extra,
  };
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
  const groups = d.groups.flatMap((g) => {
    const children = sized.filter((b) => b.group === g.id);
    if (!children.length) return [];
    const box = groupRect(children, g.text);
    return [{ ...g, box, label: { x: box.x + 14, y: box.y + 18 } }];
  });
  const byBlock = new Map(d.blocks.map((b) => [b.id, b]));
  const blocks = sized.map((b) => ({
    ...b,
    box: rect(b),
    writing: handwriting(b, byId),
    sockets: sockets(b, d, byBlock),
  }));
  const nodes = new Map(blocks.map((b) => [b.id, b]));
  const extra: Box[] = [];
  const obstacles = blocks.map((b) => b.box);
  const edges = d.edges.flatMap((e) => {
    const a = nodes.get(e.from)?.sockets.find((p) => p.id === e.id);
    const b = nodes.get(e.to)?.sockets.find((p) => p.id === e.id);
    if (!a || !b) return [];
    const shape = edgeShape(a, b, obstacles, extra.length);
    if (shape.extra) extra.push(shape.extra);
    return [{ ...e, path: shape.path }];
  });
  const boxes: Box[] = [
    ...extra,
    ...ink.map((m) => m.bounds),
    ...groups.map((g) => g.box),
    ...blocks.map((b) => b.box),
  ];
  return { groups, blocks, edges, ink, bounds: boxes.length ? enclose(boxes) : null };
}
export type Scene = ReturnType<typeof scene>;

export function paint(ctx: Canvas2D["context"], s: Scene, palette: Palette) {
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
  s.ink.forEach(stroke);
}
