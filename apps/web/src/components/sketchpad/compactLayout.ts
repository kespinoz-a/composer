import type { Box, Diagram } from "./diagram";

// Layering is a poor fit when entire groups depend on each other. Flattening
// that cycle puts one group at each end of every return wire.
export function interlocked(blocks: Diagram["blocks"], edges: Diagram["edges"]) {
  if (!blocks.some((b) => b.group)) return false;
  const owner = new Map(blocks.map((b) => [b.id, b.group ?? b.id]));
  const links = new Map<string, Set<string>>();
  for (const edge of edges) {
    const from = owner.get(edge.from),
      to = owner.get(edge.to);
    if (!from || !to || from === to) continue;
    if (!links.has(from)) links.set(from, new Set());
    links.get(from)!.add(to);
  }
  for (const group of new Set(blocks.map((b) => b.group))) {
    if (!group) continue;
    const pending = new Set(links.get(group));
    for (const next of pending) {
      if (next === group) return true;
      for (const neighbor of links.get(next) ?? []) pending.add(neighbor);
    }
  }
  return false;
}

// Swap blocks and empty cells on a small grid. A fixed seed and a stable
// initial order make the result independent of import order and generated IDs.
export function* compactLayouts(d: Diagram, boxes: Map<string, Box>) {
  const n = d.blocks.length;
  // Keep the search within the agent diagram contract. Larger hand-drawn
  // boards retain the linear placement pass.
  if (n > 40 || d.edges.length > 80) return;
  const sorted = d.blocks.toSorted((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  const index = new Map(sorted.map((b, i) => [b.id, i]));
  const links = d.edges.flatMap((e) => {
    const a = index.get(e.from),
      b = index.get(e.to);
    return a === undefined || b === undefined ? [] : [{ a, b }];
  });
  const frames = d.groups
    .map((g) => ({
      group: g.id,
      members: sorted.flatMap((b, i) => (b.group === g.id ? [i] : [])),
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    }))
    .filter((g) => g.members.length > 1)
    .sort((a, b) => a.members[0]! - b.members[0]!);
  const cols = Math.ceil(Math.sqrt(n * 1.15)),
    rows = Math.ceil((n * 1.3) / cols);
  const cells = Array.from({ length: cols * rows }, (_, i) => i);
  const x = cells.map((i) => i % cols),
    y = cells.map((i) => Math.floor(i / cols));
  // Prefer adjacent blocks, then a single bend. A long straight run with
  // intervening occupied cells usually requires two more bends.
  const cost = cells.map((a) =>
    cells.map((b) => {
      const dx = x[b]! - x[a]!,
        dy = y[b]! - y[a]!;
      const span = Math.max(Math.abs(dx), Math.abs(dy));
      return (
        12 * Math.abs(dx) +
        10 * Math.abs(dy) +
        (dx < 0 ? 12 : 0) +
        (dy < 0 ? 6 : 0) +
        (dx && dy ? 25 : span > 1 ? 30 : 0) +
        11 * (span - 1) ** 2
      );
    }),
  );
  const pitch = Math.max(
    ...Array.from(boxes.values(), (b) => b.width + 72),
    ...d.groups.map((g) => Array.from(g.text).length * 9 + 60),
  );
  const diagonals = new Int32Array(cells.length);
  let pass = 0;
  let valid = true;
  function score() {
    valid = true;
    let amount = 0;
    for (const [j, frame] of frames.entries()) {
      let left = cols,
        right = -1,
        top = rows,
        bottom = -1;
      for (const i of frame.members) {
        const col = x[cells[i]!]!,
          row = y[cells[i]!]!;
        left = Math.min(left, col);
        right = Math.max(right, col);
        top = Math.min(top, row);
        bottom = Math.max(bottom, row);
      }
      frame.left = left;
      frame.right = right;
      frame.top = top;
      frame.bottom = bottom;
      amount += 20 * ((right - left + 1) * (bottom - top + 1) - frame.members.length);
      for (let i = 0; i < n; i++) {
        const p = cells[i]!;
        if (
          sorted[i]!.group !== frame.group &&
          left <= x[p]! &&
          x[p]! <= right &&
          top <= y[p]! &&
          y[p]! <= bottom
        ) {
          amount += 240;
          valid = false;
        }
      }
      for (let i = 0; i < j; i++) {
        const other = frames[i]!;
        if (
          left <= other.right &&
          right >= other.left &&
          top <= other.bottom &&
          bottom >= other.top
        ) {
          amount += 240;
          valid = false;
        }
      }
    }
    pass++;
    for (const link of links) {
      const a = cells[link.a]!,
        b = cells[link.b]!;
      amount += cost[a]![b]!;
      if (Math.abs(x[a]! - x[b]!) === 1 && Math.abs(y[a]! - y[b]!) === 1) {
        const k = Math.min(x[a]!, x[b]!) + cols * Math.min(y[a]!, y[b]!);
        if (diagonals[k] === pass) amount += 90;
        diagonals[k] = pass;
      }
    }
    return amount;
  }
  let seed = 1;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  // Bounded annealing lets a whole group move past a local minimum. Never
  // return a candidate with an overlapping frame, even if the search times out.
  // Start the last pass with whole rows per group when that fits. Even
  // dense cycles then have a valid starting point before the local swaps.
  const packed: number[] = [];
  let cursor = 0;
  for (const frame of frames) {
    for (const i of frame.members) packed[i] = cursor++;
    cursor = Math.ceil(cursor / cols) * cols;
  }
  const rest = cells.filter((i) => !packed.includes(i)).reverse();
  const attempts = Math.min(10, Math.ceil(200 / n));
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt === attempts - 1 && cursor <= cells.length) {
      for (let k = 0; k < cells.length; k++) cells[k] = packed[k] ?? rest.pop()!;
    }
    let current = score();
    let best = valid ? current : Infinity;
    let solution: number[] | undefined = valid ? cells.slice(0, n) : undefined;
    const steps = Math.min(6000, 300 * n, Math.ceil(48000 / (frames.length + 1)));
    for (let step = 0; step < steps; step++) {
      const i = Math.floor(random() * n),
        j = Math.floor(random() * cells.length);
      if (i === j) continue;
      const a = cells[i]!,
        b = cells[j]!;
      cells[i] = b;
      cells[j] = a;
      const next = score();
      if (valid && next < best) {
        solution = cells.slice(0, n);
        best = next;
      }
      const heat = 160 * (1 - step / steps) ** 3;
      if (next <= current || Math.exp((current - next) / heat) > random()) current = next;
      else {
        cells[i] = a;
        cells[j] = b;
      }
    }
    if (!solution) continue;
    const locations = solution;
    const positions = new Map<string, { x: number; y: number }>();
    let top = 0;
    for (let row = 0; row < rows; row++) {
      const line = sorted.filter((_, i) => y[locations[i]!] === row);
      if (!line.length) continue;
      const height = Math.max(...line.map((b) => boxes.get(b.id)!.height));
      for (const b of line)
        positions.set(b.id, {
          x: x[locations[index.get(b.id)!]!]! * pitch,
          y: top + height / 2,
        });
      top += height + 100;
    }
    yield positions;
  }
}
