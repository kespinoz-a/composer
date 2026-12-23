import { enclose, type Box, type Diagram } from "./diagram";
import { distance, type Point } from "./stroke";

type Edge = Diagram["edges"][number];
type Node = Point & { id: string; box: Box };
type Link = {
  edge: Edge;
  from: Node;
  to: Node;
  left: number;
  right: number;
  side: number;
  lane: number;
};
type Socket = Point & { side: number; id: string };

function compact(path: readonly Point[]) {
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

// A dragged end segment takes a short elbow with it. The socket itself stays put.
export function slide(path: readonly Point[], index: number, delta: Point) {
  const a = path[index]!,
    b = path[index + 1]!;
  const first = index === 0,
    last = index === path.length - 2;
  const before = path.slice(0, index),
    after = path.slice(index + 2);
  if (a.y !== b.y) {
    let x = a.x + delta.x;
    if (index === 1) x = Math.max(path[0]!.x + 14, x);
    if (index === path.length - 3) x = Math.min(path.at(-1)!.x - 18, x);
    return compact([...before, { x, y: a.y }, { x, y: b.y }, ...after]);
  }
  const y = a.y + delta.y;
  const left = first ? a.x + Math.min(18, (b.x - a.x) / 3) : a.x;
  const right = last ? b.x - Math.min(20, (b.x - a.x) / 3) : b.x;
  if (first) before.push(a, { x: left, y: a.y });
  if (last) after.unshift({ x: right, y: b.y }, b);
  return compact([...before, { x: left, y }, { x: right, y }, ...after]);
}

function rounded(points: readonly Point[]) {
  const first = points[0]!,
    end = points.at(-1)!;
  let path = "M" + first.x + " " + first.y;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]!,
      b = points[i]!,
      c = points[i + 1]!;
    const r = Math.max(
      0,
      Math.min(7, distance(a, b) / 2, (distance(b, c) - (i === points.length - 2 ? 6 : 0)) / 2),
    );
    const entryX = b.x + Math.sign(a.x - b.x) * r;
    const entryY = b.y + Math.sign(a.y - b.y) * r;
    const exitX = b.x + Math.sign(c.x - b.x) * r;
    const exitY = b.y + Math.sign(c.y - b.y) * r;
    path += ` L${entryX} ${entryY} Q${b.x} ${b.y} ${exitX} ${exitY}`;
  }
  return path + " L" + (end.x - 6) + " " + end.y + " m-7 -4 l7 4 l-7 4";
}

function socket(node: Node, side: number, links: Link[]): Socket[] {
  const x = node.x + (side * node.box.width) / 2;
  if (!links.length) return [{ x, y: node.y, side, id: side < 0 ? "in" : "out" }];
  const order = (l: Link) => (l.side ? -l.side * l.lane : (side < 0 ? l.from : l.to).y);
  return links
    .toSorted((a, b) => a.side - b.side || order(a) - order(b))
    .map((l, i) => ({
      x,
      y: node.y + 22 * (i - (links.length - 1) / 2),
      side,
      id: l.edge.id,
    }));
}

type Segment = { x: number; y: number; right: number; bottom: number; flat: boolean };
function penalty(a: Segment, b: Segment) {
  const dx = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  const dy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
  if (dx <= -6 || dy <= -6) return 0;
  if (a.flat === b.flat) return Math.max(dx, dy) > 1 ? 50000 : 0;
  return dx >= 0 && dy >= 0 ? 10000 : 200;
}

export function route(nodes: Node[], edges: Diagram["edges"], labels: Box[]) {
  const byId = new Map(nodes.map((b) => [b.id, b]));
  const boxes = [...nodes.map((b) => b.box), ...labels];
  const links: Link[] = edges.flatMap((edge) => {
    const from = byId.get(edge.from),
      to = byId.get(edge.to);
    if (!from || !to) return [];
    const x = from.box.x + from.box.width,
      end = to.box.x;
    const blocked =
      end - x < 32 ||
      boxes.some(
        (r) =>
          r.x > x &&
          r.x + r.width < end &&
          r.y < Math.max(from.y, to.y) + 10 &&
          r.y + r.height > Math.min(from.y, to.y) - 10,
      );
    return [
      {
        edge,
        from,
        to,
        left: Math.min(x, end),
        right: Math.max(x, end),
        side: blocked ? (from.y + to.y > 0 ? 1 : -1) : 0,
        lane: 0,
      },
    ];
  });
  const detours = links.filter((l) => l.side).sort((a, b) => a.right - a.left - (b.right - b.left));
  const inputs = new Map(nodes.map((b) => [b, links.filter((l) => l.to === b)]));
  const outputs = new Map(nodes.map((b) => [b, links.filter((l) => l.from === b)]));
  function layout() {
    // Nested return paths sit outside shorter ones. Independent loops can reuse a lane.
    const tracks = new Map<Link, number>();
    for (const l of detours) {
      const above = l.side < 0;
      let y = -Infinity;
      for (const r of boxes)
        if (r.x <= l.right + 22 && r.x + r.width >= l.left - 22)
          y = Math.max(y, above ? -r.y : r.y + r.height);
      y = Math.max(y, l.side * l.from.y, l.side * l.to.y) + 26;
      l.lane = 0;
      for (const [other, track] of tracks) {
        if (other.side !== l.side || l.left > other.right + 48 || l.right < other.left - 48)
          continue;
        l.lane = Math.max(l.lane, other.lane + 1);
        y = Math.max(y, track + 16);
      }
      tracks.set(l, y);
    }
    const sockets = new Map(
      nodes.map((b) => [
        b.id,
        [...socket(b, -1, inputs.get(b)!), ...socket(b, 1, outputs.get(b)!)],
      ]),
    );
    const point = (l: Link, side: number) =>
      sockets.get((side < 0 ? l.to : l.from).id)!.find((p) => p.id === l.edge.id)!;
    function bend(l: Link, side: number) {
      const p = point(l, side);
      let n = 0;
      for (const other of detours) {
        if (other.side !== l.side) continue;
        const q = point(other, side);
        if (Math.abs(p.x - q.x) < 8 && (q.y - p.y) * l.side > 0) n++;
      }
      return p.x + side * ((side > 0 ? 18 : 22) + n * 11);
    }
    const used: Segment[] = [];
    let score = 0;
    const paths = links.map((l) => {
      const a = point(l, 1),
        b = point(l, -1);
      let path: readonly Point[];
      if (l.side) {
        const x1 = bend(l, 1),
          x2 = bend(l, -1),
          y = tracks.get(l)! * l.side;
        path = compact([a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]);
      } else {
        const peers = outputs.get(l.from)!.filter((e) => !e.side);
        const rank = peers.filter(
          (e) => Math.abs(point(e, -1).y - l.from.y) > Math.abs(b.y - l.from.y),
        ).length;
        const x = (a.x + b.x) / 2 + Math.min(rank * 10, (b.x - a.x) / 2 - 18);
        path = compact([a, { x, y: a.y }, { x, y: b.y }, b]);
      }
      const previous = used.length;
      for (let i = 1; i < path.length; i++) {
        const p = path[i - 1]!,
          q = path[i]!;
        const seg = {
          x: Math.min(p.x, q.x),
          y: Math.min(p.y, q.y),
          right: Math.max(p.x, q.x),
          bottom: Math.max(p.y, q.y),
          flat: p.y === q.y,
        };
        for (const box of boxes) {
          if (
            seg.x < box.x + box.width &&
            seg.right > box.x &&
            seg.y < box.y + box.height &&
            seg.bottom > box.y
          )
            score += 100000;
        }
        for (let k = 0; k < previous; k++) score += penalty(seg, used[k]!);
        used.push(seg);
        score += distance(p, q) * 0.01;
      }
      return path;
    });
    return { sockets, paths, score };
  }
  // Check every side combination for small diagrams. Bound the work while dragging larger ones.
  let best = layout();
  if (detours.length <= 6 && links.length <= 24) {
    for (let mask = 0; detours.length > 0 && mask < 2 ** detours.length; mask++) {
      detours.forEach((l, i) => {
        l.side = mask & (1 << i) ? 1 : -1;
      });
      const next = layout();
      if (next.score < best.score) best = next;
    }
  } else {
    for (const l of detours.slice(0, links.length > 40 ? 6 : 18)) {
      l.side *= -1;
      const next = layout();
      if (next.score < best.score) best = next;
      else l.side *= -1;
    }
  }
  const paths = links.map(({ edge }, i) => {
    const auto = best.paths[i]!;
    const manual = edge.route;
    const points =
      manual &&
      manual.length >= 2 &&
      !distance(manual[0]!, auto[0]!) &&
      !distance(manual.at(-1)!, auto.at(-1)!)
        ? manual
        : auto;
    return { ...edge, points, path: rounded(points) };
  });
  const extra = paths.map((e) =>
    enclose(e.points.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 }))),
  );
  return { sockets: best.sockets, edges: paths, extra };
}
