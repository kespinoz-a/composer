import * as Schema from "effect/Schema";
import { randomUUID } from "../../lib/randomUuid";
import { folded } from "./orthogonal";
import { compactLayouts, interlocked } from "./compactLayout";
import type { Point } from "./stroke";

const item = { id: Schema.String, ink: Schema.Int };
const label = { ...item, text: Schema.String };
export const Diagram = Schema.Struct({
  blocks: Schema.Array(
    Schema.Struct({
      ...label,
      x: Schema.Finite,
      y: Schema.Finite,
      note: Schema.Boolean,
      revision: Schema.optional(Schema.String),
      /** The title of the agent drawing this block came with. */
      drawing: Schema.optional(Schema.String),
      description: Schema.optional(Schema.String),
      column: Schema.optional(Schema.Int),
      flexiblePorts: Schema.optional(Schema.Boolean),
      group: Schema.optional(Schema.String),
      handwriting: Schema.optional(Schema.Array(Schema.String)),
    }),
  ),
  groups: Schema.Array(Schema.Struct(label)),
  edges: Schema.Array(
    Schema.Struct({
      ...item,
      from: Schema.String,
      to: Schema.String,
      label: Schema.optional(Schema.String),
      extra: Schema.optional(Schema.Boolean),
      route: Schema.optional(Schema.Array(Schema.Struct({ x: Schema.Finite, y: Schema.Finite }))),
    }),
  ),
  consumed: Schema.Array(Schema.String),
});
export type Diagram = typeof Diagram.Type;
export type Block = Diagram["blocks"][number];
export type Box = Point & { width: number; height: number };
export const blank: Diagram = { blocks: [], groups: [], edges: [], consumed: [] };

export function blockAt(point: Point, ink: number, text: string, note = false): Block {
  return { id: randomUUID(), x: point.x, y: point.y, text, ink, note };
}

export function connect(d: Diagram, from: string, to: string, ink: number, extra = false): Diagram {
  if (from === to || d.edges.some((e) => e.from === from && e.to === to)) return d;
  return { ...d, edges: [...d.edges, { id: randomUUID(), from, to, ink, extra }] };
}

export function enclose(boxes: readonly Box[]): Box {
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const b of boxes) {
    x = Math.min(x, b.x);
    y = Math.min(y, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return { x, y, width: right - x, height: bottom - y };
}

function wrap(text: string, limit = 20) {
  const lines: string[] = [];
  let line = "";
  // Keep wide scripts and unbroken identifiers inside the block too.
  let units = 0;
  for (const c of text) {
    const width = /[^\u0000-\u02ff]/u.test(c) ? 2 : 1;
    if (units + width > limit) {
      const split = line.lastIndexOf(" ");
      if (split > 8 && c !== " ") {
        lines.push(line.slice(0, split));
        line = line.slice(split + 1);
        units = line.length;
      } else {
        lines.push(line);
        line = "";
        units = 0;
      }
    }
    if (line || c !== " ") {
      line += c;
      units += width;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function sizedBlocks(d: Diagram) {
  const inputs = new Map<string, number>(),
    outputs = new Map<string, number>();
  for (const e of d.edges) {
    inputs.set(e.to, (inputs.get(e.to) ?? 0) + 1);
    outputs.set(e.from, (outputs.get(e.from) ?? 0) + 1);
  }
  return d.blocks.map((b) => ({
    ...b,
    slots: Math.max(inputs.get(b.id) ?? 0, outputs.get(b.id) ?? 0),
  }));
}

export function rect(b: Block & { slots?: number }) {
  const lines = wrap(b.text);
  const details = wrap(b.description ?? "", 26);
  const width = Math.max(
    details.length ? 224 : 128,
    ...lines.map((l) =>
      Math.min(
        224,
        28 + Array.from(l).reduce((n, c) => n + (/[^\u0000-\u02ff]/u.test(c) ? 14 : 8), 0),
      ),
    ),
  );
  const textHeight = lines.length * 17 + details.length * 16 + (details.length ? 4 : 0);
  const height = Math.max(56, 24 + textHeight, 12 + 22 * (b.slots ?? 0));
  const y = b.y - textHeight / 2 + 8.5;
  const texts = [
    ...lines.map((value, i) => ({ value, small: false, y: y + 17 * i })),
    ...details.map((value, i) => ({ value, small: true, y: y + 17 * lines.length + 4 + 16 * i })),
  ];
  return { x: b.x - width / 2, y: b.y - height / 2, width, height, texts };
}
function groupRect(blocks: readonly Block[], text: string) {
  const r = enclose(blocks.map(rect));
  const titleWidth = 32 + Array.from(text).length * 9;
  // Keep a wide title over the first grid column so that it leaves
  // both neighboring vertical channels free.
  const x = blocks.some((b) => b.flexiblePorts)
    ? Math.min(r.x - 22, Math.min(...blocks.map((b) => b.x)) - titleWidth / 2)
    : r.x - 22;
  return {
    x,
    y: r.y - 40,
    width: Math.max(r.x + r.width + 22 - x, titleWidth),
    height: r.height + 62,
  };
}

export function members(d: Diagram, selection: string[]) {
  return d.blocks.filter(
    (b) => selection.includes(b.id) || (b.group && selection.includes(b.group)),
  );
}
export function move(d: Diagram, selection: string[], delta: Point): Diagram {
  const moved = new Set(members(d, selection));
  return {
    ...d,
    blocks: d.blocks.map((b) => (moved.has(b) ? { ...b, x: b.x + delta.x, y: b.y + delta.y } : b)),
  };
}
export function recolor(d: Diagram, selection: string[], ink: number): Diagram {
  const color = <T extends { id: string; ink: number }>(obj: T) =>
    selection.includes(obj.id) ? { ...obj, ink } : obj;
  return {
    ...d,
    blocks: d.blocks.map(color),
    groups: d.groups.map(color),
    edges: d.edges.map(color),
  };
}
export function rename(d: Diagram, id: string, text: string, description?: string): Diagram {
  return {
    ...d,
    blocks: d.blocks.map((b) => (b.id === id ? { ...b, text, description, handwriting: [] } : b)),
    groups: d.groups.map((g) => (g.id === id ? { ...g, text } : g)),
  };
}
export function remove(d: Diagram, ids: string[]): Diagram {
  const blocks = d.blocks
    .filter((b) => !ids.includes(b.id))
    .map((b) => (b.group && ids.includes(b.group) ? { ...b, group: undefined } : b));
  return {
    ...d,
    blocks,
    groups: d.groups.filter((g) => blocks.some((b) => b.group === g.id)),
    edges: d.edges.filter((e) => ![e.id, e.from, e.to].some((id) => ids.includes(id))),
  };
}
export function group(d: Diagram, ids: string[], ink: number, text: string): Diagram {
  const id = randomUUID();
  const selected = new Set(members(d, ids));
  return remove(
    {
      ...d,
      groups: [...d.groups, { id, ink, text }],
      blocks: d.blocks.map((b) => (selected.has(b) ? { ...b, group: id } : b)),
    },
    [],
  );
}

export function vacancy(d: Diagram, block: Block): Block {
  let candidate = block;
  for (let i = 0; i < d.blocks.length; i++) {
    const box = rect(candidate);
    const colliding = d.blocks.filter(
      (b) =>
        Math.abs(b.x - candidate.x) < (rect(b).width + box.width) / 2 + 20 &&
        Math.abs(b.y - candidate.y) < (rect(b).height + box.height) / 2 + 20,
    );
    if (!colliding.length) break;
    candidate = {
      ...block,
      y: Math.max(...colliding.map((b) => b.y + rect(b).height / 2)) + box.height / 2 + 28,
    };
  }
  return candidate;
}

// Pack dependencies into columns twice, first within each group and then between groups.
// A cycle starts a new column at the first remaining item, so feedback loops always finish.
function pack(items: Map<string, Box>, arcs: readonly { from: string; to: string }[]) {
  const remaining = new Set(items.keys());
  const layers: string[][] = [];
  while (remaining.size) {
    const blocked = new Set(
      arcs.filter((a) => a.from !== a.to && remaining.has(a.from)).map((a) => a.to),
    );
    const layer = [...remaining].filter((id) => !blocked.has(id));
    if (!layer.length) layer.push(remaining.values().next().value!);
    layers.push(layer);
    for (const id of layer) remaining.delete(id);
  }
  const rank = new Map(layers.flatMap((layer, i) => layer.map((id) => [id, i] as const)));
  // Put the longest return outside a fan, so feedback lanes can nest.
  const feedback = new Map<string, number>();
  for (const { from, to } of arcs) {
    const span = rank.get(from)! - rank.get(to)!;
    if (span > 0) feedback.set(from, Math.max(feedback.get(from) ?? 0, span));
  }
  for (const layer of layers) layer.sort((a, b) => (feedback.get(a) ?? 0) - (feedback.get(b) ?? 0));
  // Sweep in both directions so merges can order their parents as well as
  // forks ordering their children. Retain the current order on a tie.
  const links = arcs.filter((e) => rank.get(e.from)! < rank.get(e.to)!);
  const cost = (layer: string[], slots: Map<string, number[]>) => {
    let n = 0;
    for (let i = 0; i < layer.length; i++)
      for (let j = i + 1; j < layer.length; j++) {
        for (const a of slots.get(layer[i]!) ?? [])
          for (const b of slots.get(layer[j]!) ?? []) if (a > b) n++;
      }
    return n;
  };
  for (const reverse of [false, true, false]) {
    for (const layer of reverse ? layers.toReversed() : layers) {
      if (layer.length < 2) continue;
      const slots = new Map<string, number[]>();
      for (const { from, to } of links) {
        const id = reverse ? from : to;
        if (!layer.includes(id)) continue;
        const other = reverse ? to : from;
        const neighbors = layers[rank.get(other)!]!;
        const points = slots.get(id) ?? [];
        points.push((neighbors.indexOf(other) + 0.5) / neighbors.length);
        slots.set(id, points);
      }
      const mean = (id: string) => {
        const v = slots.get(id);
        return v ? v.reduce((a, b) => a + b, 0) / v.length : 0.5;
      };
      const sorted = layer.toSorted((a, b) => mean(a) - mean(b));
      if (cost(sorted, slots) < cost(layer, slots)) layer.splice(0, layer.length, ...sorted);
    }
  }
  const positions = new Map<string, Point>();
  let x = 0;
  for (const layer of layers) {
    const width = Math.max(...layer.map((id) => items.get(id)!.width));
    let y = -(layer.reduce((n, id) => n + items.get(id)!.height + 32, 0) - 32) / 2;
    for (const id of layer) {
      const r = items.get(id)!;
      positions.set(id, { x: x + (width - r.width) / 2 - r.x, y: y - r.y });
      y += r.height + 32;
    }
    x += width + 72;
  }
  return positions;
}
export function arrange(source: Diagram): Diagram {
  const d: Diagram = {
    ...source,
    blocks: source.blocks.map(({ flexiblePorts: _ports, ...block }) => block),
    edges: source.edges.map(({ route: _route, ...edge }) => edge),
  };
  const sized = sizedBlocks(d);
  // In an outline the order and indentation are authoritative. A wire going
  // upstream or across branches must never move the blocks into another column.
  if (sized.some((b) => b.column !== undefined)) {
    const positions = new Map<string, Point>();
    let x = 0;
    const depths = Array.from(new Set(sized.map((b) => b.column ?? 0))).toSorted((a, b) => a - b);
    for (const depth of depths) {
      const layer = sized.filter((b) => (b.column ?? 0) === depth);
      const width = Math.max(...layer.map((b) => rect(b).width));
      const gap = d.groups.length ? 80 : 36;
      let y = -(layer.reduce((sum, b) => sum + rect(b).height + gap, 0) - gap) / 2;
      for (const b of layer) {
        const h = rect(b).height;
        positions.set(b.id, { x: x + width / 2, y: y + h / 2 });
        y += h + gap;
      }
      x += width + 88;
    }
    return { ...d, blocks: d.blocks.map((b) => ({ ...b, ...positions.get(b.id)! })) };
  }
  if (interlocked(sized, d.edges)) {
    let cost = Infinity;
    let best: Diagram | undefined;
    for (const positions of compactLayouts(d, new Map(sized.map((b) => [b.id, rect(b)])))) {
      const placed = sized.map((b) => ({ ...b, ...positions.get(b.id)!, flexiblePorts: true }));
      const { nodes, labels } = geometry(placed, d.groups);
      const result = folded(nodes, d.edges, labels);
      if (!result || result.score >= cost) continue;
      cost = result.score;
      best = {
        ...d,
        blocks: d.blocks.map((b) => ({ ...b, ...positions.get(b.id)!, flexiblePorts: true })),
      };
    }
    if (best) return best;
  }
  const outer = new Map(d.blocks.map((b) => [b.id, b.group ?? b.id]));
  const units = new Map<string, Box>();
  const local = new Map<string, Point>();
  for (const g of d.groups) {
    const blocks = sized.filter((b) => b.group === g.id);
    if (!blocks.length) continue;
    const ids = new Set(blocks.map((b) => b.id));
    const layout = pack(
      new Map(blocks.map((b) => [b.id, rect(b)])),
      d.edges.filter((e) => ids.has(e.from) && ids.has(e.to)),
    );
    const placed = blocks.map((b) => {
      const delta = layout.get(b.id)!;
      const p = { x: b.x + delta.x, y: b.y + delta.y };
      local.set(b.id, p);
      return { ...b, ...p };
    });
    units.set(g.id, groupRect(placed, g.text));
  }
  for (const b of sized) if (!b.group) units.set(b.id, rect(b));
  const placement = pack(
    units,
    d.edges.map((e) => ({ from: outer.get(e.from)!, to: outer.get(e.to)! })),
  );
  return {
    ...d,
    blocks: d.blocks.map((b) => {
      const p = local.get(b.id) ?? b;
      const offset = placement.get(outer.get(b.id)!)!;
      return { ...b, x: p.x + offset.x, y: p.y + offset.y };
    }),
  };
}

export function geometry(sized: ReturnType<typeof sizedBlocks>, frames: Diagram["groups"]) {
  const groups = frames.flatMap((g) => {
    const children = sized.filter((b) => b.group === g.id);
    if (!children.length) return [];
    const box = groupRect(children, g.text);
    const flexible = children.some((b) => b.flexiblePorts);
    return [{ ...g, box, label: { x: box.x + 14, y: box.y + 18 }, flexible }];
  });
  const nodes = sized.map((b) => ({ ...b, box: rect(b) }));
  const labels = groups.map((g) => ({
    ...g.box,
    width: g.flexible ? Math.min(g.box.width, 28 + Array.from(g.text).length * 9) : g.box.width,
    height: 30,
  }));
  return { groups, nodes, labels };
}
