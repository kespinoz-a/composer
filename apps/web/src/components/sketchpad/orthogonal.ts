import type { Box, Diagram } from "./diagram";
import { distance, type Point } from "./stroke";
type Node = Point & { id: string; box: Box };
type Link = { from: Node; to: Node; edge: Diagram["edges"][number] };
type Socket = Point & { side: number; id: string };

export function compact(path: readonly Point[]) {
  const out: Point[] = [];
  for (const p of path) {
    const a = out.at(-2),
      b = out.at(-1);
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && b && ((a.x === b.x && p.x === b.x) || (a.y === b.y && p.y === b.y))) out.pop();
    out.push(p);
  }
  return out;
}

export type Segment = { x: number; y: number; right: number; bottom: number; flat: boolean };
export function penalty(a: Segment, b: Segment) {
  const dx = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  const dy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
  if (dx <= -6 || dy <= -6) return 0;
  if (a.flat === b.flat) return Math.max(dx, dy) > 1 ? 50000 : 0;
  return dx >= 0 && dy >= 0 ? 10000 : 200;
}

export function segment(p: Point, q: Point): Segment {
  return {
    x: Math.min(p.x, q.x),
    y: Math.min(p.y, q.y),
    right: Math.max(p.x, q.x),
    bottom: Math.max(p.y, q.y),
    flat: p.y === q.y,
  };
}

// On a folded diagram the nearest clear face can be above or below the
// block. Keep the logical direction independent of which face we draw on.
type Port = Point & { dx: number; dy: number };
export function folded(nodes: Node[], edges: Diagram["edges"], labels: Box[]) {
  const boxes = [...nodes.map((b) => b.box), ...labels];
  const byId = new Map(nodes.map((b) => [b.id, b]));
  const links: Link[] = edges.flatMap((edge) => {
    const from = byId.get(edge.from),
      to = byId.get(edge.to);
    return from && to ? [{ from, to, edge }] : [];
  });
  let score = 0;
  const sockets = new Map(nodes.map((b) => [b.id, [] as Socket[]]));
  const used: Segment[] = [];
  const paths: Point[][] = [];
  function ports(node: Node) {
    const available: Port[] = [];
    const taken = sockets.get(node.id)!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const span = dx ? node.box.height : node.box.width;
      for (let n = 0; n <= Math.floor((span - 16) / 40); n++) {
        let found = false;
        for (const offset of n ? [-20 * n, 20 * n] : [0]) {
          const x = node.x + (dx * node.box.width) / 2 + dy * offset;
          const y = node.y + (dy * node.box.height) / 2 + dx * offset;
          if (taken.some((p) => p.x === x && p.y === y)) continue;
          available.push({ x, y, dx, dy });
          found = true;
        }
        if (found) break;
      }
    }
    return available;
  }
  // A long wire may need an extra pair of elbows to turn into a clear
  // channel between rows. Leave room for both the frame and its title.
  const gutter =
    Math.max(...nodes.map((n) => n.box.width + 72), ...labels.map((b) => b.width + 32)) / 2;
  function lanes(node: Node) {
    const height = Math.max(...nodes.filter((b) => b.y === node.y).map((b) => b.box.height));
    return [node.y - height / 2 - 54, node.y + height / 2 + 34];
  }
  function choose(link: Link) {
    let best = Infinity;
    let winner: Point[] = [];
    function consider(a: Port, b: Port, via: Point[]) {
      const path = compact([a, ...via, b]);
      if (path.length < 2) return;
      const p = path[1]!,
        q = path.at(-2)!;
      if (
        (p.x - a.x) * a.dx + (p.y - a.y) * a.dy < 14 ||
        (q.x - b.x) * b.dx + (q.y - b.y) * b.dy < 14
      )
        return;
      let value = 48 * (path.length - 2);
      for (let i = 1; i < path.length; i++) {
        const u = path[i - 1]!,
          v = path[i]!;
        const seg = segment(u, v);
        value += distance(u, v);
        if (value >= best) return;
        for (const r of boxes) {
          const pad = r === link.from.box || r === link.to.box ? 0 : 9;
          if (
            seg.right > r.x - pad &&
            seg.x < r.x + r.width + pad &&
            seg.bottom > r.y - pad &&
            seg.y < r.y + r.height + pad
          )
            value += 1_000_000;
        }
        for (const other of used) value += penalty(seg, other);
      }
      if (value < best) {
        best = value;
        winner = path;
      }
    }
    const starts = ports(link.from),
      ends = ports(link.to);
    for (const a of starts)
      for (const b of ends) {
        if (a.dx && b.dy) consider(a, b, [{ x: b.x, y: a.y }]);
        else if (a.dy && b.dx) consider(a, b, [{ x: a.x, y: b.y }]);
        else if (a.dx) {
          for (const x of [
            (a.x + b.x) / 2,
            a.x + 36 * a.dx,
            b.x + 36 * b.dx,
            a.x + 52 * a.dx,
            b.x + 52 * b.dx,
          ]) {
            consider(a, b, [
              { x, y: a.y },
              { x, y: b.y },
            ]);
          }
        } else {
          for (const y of [
            (a.y + b.y) / 2,
            a.y + 36 * a.dy,
            b.y + 36 * b.dy,
            a.y + 52 * a.dy,
            b.y + 52 * b.dy,
          ]) {
            consider(a, b, [
              { x: a.x, y },
              { x: b.x, y },
            ]);
          }
        }
      }
    if (best >= 10000) {
      const tracks = [...lanes(link.from), ...lanes(link.to)];
      for (const a of starts)
        for (const b of ends) {
          if (!a.dx || !b.dx) continue;
          const x1 = link.from.x + a.dx * gutter;
          const x2 = link.to.x + b.dx * gutter;
          for (const y of tracks) {
            consider(a, b, [
              { x: x1, y: a.y },
              { x: x1, y },
              { x: x2, y },
              { x: x2, y: b.y },
            ]);
          }
        }
    }
    score += best;
    return winner;
  }
  // Give adjacent pairs the straight runs first. Longer wires can then
  // choose free corridors and sockets around them.
  const order = links
    .map((l, i) => ({ i, span: distance(l.from, l.to) }))
    .sort((a, b) => {
      const l = links[a.i]!,
        r = links[b.i]!;
      return (
        a.span - b.span ||
        l.from.y - r.from.y ||
        l.from.x - r.from.x ||
        l.to.y - r.to.y ||
        l.to.x - r.to.x
      );
    });
  for (const { i } of order) {
    const link = links[i]!;
    const path = choose(link);
    if (!path.length) return;
    paths[i] = path;
    const id = link.edge.id;
    sockets.get(link.from.id)!.push({ ...path[0]!, id, side: 1 });
    sockets.get(link.to.id)!.push({ ...path.at(-1)!, id, side: -1 });
    for (let j = 1; j < path.length; j++) used.push(segment(path[j - 1]!, path[j]!));
  }
  for (const node of nodes) {
    const list = sockets.get(node.id)!;
    for (const side of [-1, 1]) {
      if (list.some((p) => p.side === side)) continue;
      const p = ports(node).find((p) => p.dx === side) ?? ports(node)[0];
      if (p) list.push({ ...p, side, id: side === 1 ? "out" : "in" });
    }
  }
  return { sockets, paths, score };
}
