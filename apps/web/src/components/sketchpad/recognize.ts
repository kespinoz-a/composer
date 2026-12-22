import { randomUUID } from "~/lib/utils";
import { blockAt, connect, enclose, rect, type Box, type Block, type Diagram } from "./diagram";
import type { Mark } from "./sketch";
import { distance, type Point } from "./stroke";

interface Stroke {
  ids: string[];
  ink: number;
  points: Point[];
}
function strokes(marks: Mark[]) {
  const byStroke = new Map<string, Stroke>();
  for (const mark of marks) {
    const id = mark.stroke ?? mark.id;
    const stroke = byStroke.get(id) ?? { ids: [], ink: mark.ink, points: [] };
    stroke.ids.push(mark.id);
    // The pen stores M, Q and L with absolute coordinates. Read the control points
    // as well as the endpoints so the original samples never need a second copy.
    const values = mark.path
      .split(/\s+/)
      .filter((v) => v !== "M" && v !== "Q" && v !== "L")
      .map(Number);
    for (let i = 0; i + 1 < values.length; i += 2)
      stroke.points.push({ x: values[i]!, y: values[i + 1]! });
    byStroke.set(id, stroke);
  }
  return Array.from(byStroke.values()).filter((s) => s.points.length >= 2);
}
function bounds(s: Stroke) {
  return enclose(s.points.map((p) => ({ ...p, width: 0, height: 0 })));
}
function center(r: Box) {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}
function gap(r: Box, p: Point) {
  return Math.hypot(
    Math.max(0, r.x - p.x, p.x - r.x - r.width),
    Math.max(0, r.y - p.y, p.y - r.y - r.height),
  );
}
function boxLike(s: Stroke, scale: number) {
  const r = bounds(s),
    w = r.width,
    h = r.height;
  if (Math.min(w, h) * scale < 22 || Math.max(w, h) * scale < 42 || Math.max(w / h, h / w) > 6)
    return false;
  if (distance(s.points[0]!, s.points.at(-1)!) > Math.min(w, h) * 0.42 + 6 / scale) return false;
  let arc = 0,
    near = 0;
  const corners = new Set<number>();
  for (const [i, p] of s.points.entries()) {
    const x = (p.x - r.x) / w,
      y = (p.y - r.y) / h;
    if (i) arc += distance(p, s.points[i - 1]!);
    if (Math.min(x, y, 1 - x, 1 - y) < 0.18) near++;
    if (Math.min(x, 1 - x) < 0.18 && Math.min(y, 1 - y) < 0.22)
      corners.add((x > 0.5 ? 1 : 0) + (y > 0.5 ? 2 : 0));
  }
  return (
    corners.size === 4 &&
    near > s.points.length * 0.8 &&
    arc > 1.55 * (w + h) &&
    arc < 2.9 * (w + h)
  );
}

// Also join boxes drawn as separate sides. Only commit a join when it closes a box.
function loop(first: Stroke, strokes: Stroke[], taken: Set<string>, scale: number) {
  let chain = first;
  for (let i = 0; i < 4; i++) {
    if (boxLike(chain, scale)) return chain;
    const end = chain.points.at(-1)!;
    let best: Stroke | undefined;
    let reverse = false;
    let min = 14 / scale;
    for (const s of strokes) {
      if (taken.has(s.ids[0]!) || chain.ids.includes(s.ids[0]!) || s.ink !== first.ink) continue;
      const startGap = distance(s.points[0]!, end),
        endGap = distance(s.points.at(-1)!, end);
      if (Math.min(startGap, endGap) < min) {
        best = s;
        min = Math.min(startGap, endGap);
        reverse = endGap < startGap;
      }
    }
    if (!best) break;
    chain = {
      ink: first.ink,
      ids: chain.ids.concat(best.ids),
      points: chain.points.concat(reverse ? best.points.toReversed() : best.points),
    };
  }
  return;
}

export function recognize(
  d: Diagram,
  marks: Mark[],
  scale: number,
  blockLabel: string,
  groupLabel: string,
): Diagram | null {
  const raw = strokes(marks);
  const taken = new Set<string>();
  const consume = (s: Stroke) => s.ids.forEach((id) => taken.add(id));
  const boxes = raw
    .flatMap((s) => {
      if (taken.has(s.ids[0]!)) return [];
      const shape = loop(s, raw, taken, scale);
      if (!shape) return [];
      consume(shape);
      return [{ ...bounds(shape), ink: s.ink }];
    })
    .toSorted((a, b) => a.width * a.height - b.width * b.height);
  const targets: { box: Box; block: Block }[] = d.blocks.map((b) => ({ box: rect(b), block: b }));
  const groups = [...d.groups];
  const blocks = [...d.blocks];
  for (const box of boxes) {
    const inside = targets.filter(
      (t) =>
        !t.block.group &&
        gap(box, t.block) === 0 &&
        t.box.width < box.width &&
        t.box.height < box.height,
    );
    if (inside.length >= 2) {
      const id = randomUUID();
      groups.push({ id, ink: box.ink, text: groupLabel });
      for (const t of inside) {
        const index = blocks.indexOf(t.block);
        t.block = { ...t.block, group: id };
        blocks[index] = t.block;
      }
      continue;
    }
    const handwriting = raw.filter(
      (s) => !taken.has(s.ids[0]!) && s.points.every((p) => gap(box, p) === 0),
    );
    handwriting.forEach(consume);
    const block = {
      ...blockAt(center(box), box.ink, handwriting.length ? "" : blockLabel),
      handwriting: handwriting.flatMap((s) => s.ids),
    };
    targets.push({ box, block });
    blocks.push(block);
  }
  // Frame detection works smallest first. Expose the new blocks in reading order.
  const ordered = blocks.slice(d.blocks.length).toSorted((a, b) => a.x - b.x || a.y - b.y);
  let next: Diagram = { ...d, blocks: [...blocks.slice(0, d.blocks.length), ...ordered], groups };
  const nearest = (p: Point) => {
    let hit: Block | undefined;
    let best = 26 / scale;
    for (const t of targets) {
      const dist = gap(t.box, p);
      if (dist < best) {
        hit = t.block;
        best = dist;
      }
    }
    return hit;
  };
  for (const s of raw) {
    if (taken.has(s.ids[0]!)) continue;
    const start = s.points[0]!;
    const a = nearest(start);
    if (!a) continue;
    // The end of a hooked arrow is behind its tip. Find the furthest point.
    const tip = s.points.reduce(
      (best, p) => (distance(p, start) > distance(best, start) ? p : best),
      start,
    );
    const b = nearest(tip);
    if (!b || b === a || distance(start, tip) * scale < 15) continue;
    let reversed = false;
    for (const head of raw) {
      if (head === s || head.ink !== s.ink || taken.has(head.ids[0]!)) continue;
      const r = bounds(head);
      if (Math.max(r.width, r.height) * scale > 32 || Math.min(r.width, r.height) * scale < 3)
        continue;
      const atStart = gap(r, start) * scale < 6,
        atTip = gap(r, tip) * scale < 6;
      if (!atStart && !atTip) continue;
      if (atStart && !atTip) reversed = true;
      consume(head);
    }
    next = connect(next, reversed ? b.id : a.id, reversed ? a.id : b.id, s.ink);
    consume(s);
  }
  return taken.size ? { ...next, consumed: [...d.consumed, ...taken] } : null;
}
