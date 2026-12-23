import type { Box } from "./diagram";
import type { route } from "./routes";
import type { Point } from "./stroke";

type Edge = ReturnType<typeof route>["edges"][number];
type Node = Point & { id: string; box: Box; ink: number };

const lineHeight = 15;
export const labelFont = "500 12px system-ui";
const metrics =
  typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1).getContext("2d");
if (metrics) metrics.font = labelFont;

function widthOf(text: string) {
  return Math.ceil(metrics?.measureText(text).width ?? Array.from(text).length * 7.4);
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
