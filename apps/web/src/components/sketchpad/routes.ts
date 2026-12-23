import { compact, penalty, segment, folded, type Segment } from "./orthogonal";
import { enclose, type Box, type Diagram } from "./diagram";
import { distance, type Point } from "./stroke";

type Edge = Diagram["edges"][number];
type Node = Point & {
  id: string;
  box: Box;
  flexiblePorts?: boolean | undefined;
};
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

// A dragged end segment takes a short elbow with it. The socket itself stays put.
export function slide(path: readonly Point[], index: number, delta: Point) {
  const a = path[index]!,
    b = path[index + 1]!;
  const first = index === 0,
    last = index === path.length - 2;
  const before = path.slice(0, index),
    after = path.slice(index + 2);
  const vertical = a.x === b.x;
  const axis = vertical ? "x" : "y";
  const along = vertical ? "y" : "x";
  let value = a[axis] + delta[axis];
  const clamp = (port: Point, elbow: Point, gap: number) => {
    const sign = Math.sign(elbow[axis] - port[axis]);
    return port[axis] + sign * Math.max(gap, sign * (value - port[axis]));
  };
  if (index === 1) value = clamp(path[0]!, a, 14);
  if (index === path.length - 3) value = clamp(path.at(-1)!, b, 18);
  const start = { x: a.x, y: a.y },
    end = { x: b.x, y: b.y };
  const room = b[along] - a[along];
  if (first) {
    start[along] += Math.sign(room) * Math.min(18, Math.abs(room) / 3);
    before.push(a, { ...start });
  }
  if (last) {
    end[along] -= Math.sign(room) * Math.min(20, Math.abs(room) / 3);
    after.unshift({ ...end }, b);
  }
  start[axis] = end[axis] = value;
  return compact([...before, start, end, ...after]);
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
  const prev = points.at(-2)!;
  const dx = Math.sign(end.x - prev.x),
    dy = Math.sign(end.y - prev.y);
  const x = end.x - 6 * dx,
    y = end.y - 6 * dy;
  return (
    path +
    ` L${x} ${y} m${-7 * dx + 4 * dy} ${-7 * dy - 4 * dx} l${7 * dx - 4 * dy} ${7 * dy + 4 * dx} l${-7 * dx - 4 * dy} ${-7 * dy + 4 * dx}`
  );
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
  // Import can place a new diagram next to an existing drawing. Only the
  // connected portion that was arranged on a grid needs four-sided ports.
  const flexible = new Set(nodes.filter((b) => b.flexiblePorts));
  if (flexible.size && flexible.size < nodes.length) {
    for (const node of flexible)
      for (const { from, to } of links) {
        if (from === node) flexible.add(to);
        if (to === node) flexible.add(from);
      }
  }
  const grid = flexible.size
    ? folded(
        nodes,
        links.filter((l) => flexible.has(l.from)).map((l) => l.edge),
        labels,
      )
    : undefined;
  if (!grid) flexible.clear();
  const rows = layered(
    nodes.filter((n) => !flexible.has(n)),
    links.filter((l) => !flexible.has(l.from)),
    boxes,
  );
  if (grid) for (const node of flexible) rows.sockets.set(node.id, grid.sockets.get(node.id)!);
  let rowIndex = 0,
    gridIndex = 0;
  const paths = links.map(({ edge, from }) => {
    const auto = grid && flexible.has(from) ? grid.paths[gridIndex++]! : rows.paths[rowIndex++]!;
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
  return { sockets: rows.sockets, edges: paths, extra };
}

function layered(nodes: Node[], links: Link[], boxes: Box[]) {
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
        const seg = segment(p, q);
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
  return best;
}
