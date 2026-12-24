import type { Box } from "./diagram";
import type { route } from "./routes";
import type { Point } from "./stroke";

type Edge = ReturnType<typeof route>["edges"][number];
type Node = Point & { id: string; box: Box; ink: number };

const lineHeight = 15;
export const labelFont = "500 12px system-ui";
// Widths of U+0020 to U+007E in labelFont on a Mac. Measuring here instead would break lines
// differently on each machine, and an agent would be shown another drawing than the user gets.
const widths = [
  3.27, 3.93, 6.13, 7.74, 7.74, 11.59, 8.68, 3.79, 4.79, 4.79, 5.72, 7.74, 3.79, 5.72, 3.79, 3.79,
  7.8, 5.78, 7.42, 7.71, 7.91, 7.62, 7.85, 6.99, 7.91, 7.85, 3.79, 3.79, 7.74, 7.74, 7.74, 6.35,
  11.06, 8.34, 8.05, 8.7, 8.81, 7.26, 6.98, 9.02, 9.09, 3.43, 6.73, 8.13, 6.93, 10.63, 9.02, 9.32,
  7.79, 9.32, 8.02, 7.81, 7.72, 8.95, 8.29, 11.8, 8.37, 8.1, 8, 4.79, 3.79, 4.79, 7.74, 7.19, 6,
  6.79, 7.53, 6.84, 7.53, 6.99, 4.54, 7.47, 7.25, 3.14, 3.14, 6.77, 3.22, 10.71, 7.19, 7.22, 7.49,
  7.48, 4.81, 6.47, 4.58, 7.19, 6.68, 9.61, 6.54, 6.75, 6.59, 4.79, 3.28, 4.79, 7.74,
];

function widthOf(text: string) {
  let width = 0;
  for (const c of text)
    width += widths[c.codePointAt(0)! - 32] ?? (/[^\u0000-\u02ff]/u.test(c) ? 12 : 7.8);
  return Math.ceil(width);
}

// Break at word boundaries where possible, then split long identifiers.
function wrapLabel(text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = "";
  for (const letter of text) {
    if (line && widthOf(line + letter) > maxWidth) {
      const space = line.lastIndexOf(" ");
      const split = space > 0 && letter !== " " ? space : line.length;
      lines.push(line.slice(0, split));
      line = line.slice(split).trimStart();
    }
    if (line || letter !== " ") line += letter;
  }
  if (line) lines.push(line);
  return lines;
}

function overlaps(a: Box, b: Box, margin: number) {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

// Use the same text positions for the SVG, image export, hit targets and Fit.
export function wireLabels(edges: Edge[], nodes: Node[], headers: Box[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const occupied = [...headers, ...nodes.map((n) => n.box)];
  const wires = edges.flatMap((e) =>
    e.points.slice(1).map((b, i) => {
      const a = e.points[i]!;
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      };
    }),
  );
  return edges.flatMap((edge) => {
    const text = edge.label;
    if (!text) return [];
    const from = byId.get(edge.from)!,
      to = byId.get(edge.to)!;
    // In function/data diagrams the neutral block is the function. Start
    // there for both inputs and outputs. Otherwise prefer the source.
    const points = from.ink !== 0 && to.ink === 0 ? edge.points.toReversed() : edge.points;
    let best = Infinity;
    let winner = { at: points[0]!, lines: [text], width: widthOf(text), height: lineHeight };
    let travel = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      const dx = Math.sign(b.x - a.x),
        dy = Math.sign(b.y - a.y);
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      const maxWidth = dx ? Math.max(32, length - 6) : 160;
      const lines = widthOf(text) <= maxWidth ? [text] : wrapLabel(text, maxWidth);
      const width = Math.max(...lines.map(widthOf)),
        height = lines.length * lineHeight;
      // When a bend is short, prefer keeping a word intact on the next run.
      const splitWord = lines.length > 1 && lines.join(" ") !== text;
      const half = (dx ? width : height) / 2;
      const inset = Math.min(half + 10, length / 2);
      // Prefer above a horizontal run. A purely vertical wire or a short
      // elbow can carry the name alongside it without obscuring the line.
      for (const dist of [inset, length / 2, length - inset]) {
        const x = a.x + dx * dist,
          y = a.y + dy * dist;
        const candidates = dx
          ? [{ x, y: y - height / 2 - 4.5 }]
          : [
              { x: x + width / 2 + 8, y },
              { x: x - width / 2 - 8, y },
            ];
        for (const at of candidates) {
          let cost =
            travel + dist + (dx ? 0 : 100) + (lines.length - 1) * 60 + (splitWord ? 300 : 0);
          if (cost >= best) continue;
          const box = { x: at.x - width / 2, y: at.y - height / 2, width, height };
          for (const obstacle of occupied) if (overlaps(box, obstacle, 3)) cost += 100_000;
          for (const segment of wires) if (overlaps(box, segment, 2)) cost += 10_000;
          if (cost < best) {
            best = cost;
            winner = { at, lines, width, height };
          }
        }
      }
      travel += length;
      if (best < travel) break;
    }
    const { at, lines, width, height } = winner;
    const box = { x: at.x - width / 2, y: at.y - height / 2, width, height };
    occupied.push(box);
    return [
      {
        id: edge.id,
        ink: edge.ink,
        at,
        box,
        lines: lines.map((value, i) => ({ value, y: box.y + lineHeight * (i + 0.5) })),
      },
    ];
  });
}
