export interface Point {
  x: number;
  y: number;
}

export interface Sample extends Point {
  time: number;
  arc: number;
  pause: number;
}

export function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// Keep the actual samples at corners. Fill sparse input so a long flick has the
// same undo stops on a trackpad, a low-rate mouse and a high-rate stylus.
export function appendSample(points: Sample[], next: Point, time: number, scale: number) {
  const previous = points.at(-1);
  if (!previous) {
    points.push({ ...next, time, arc: 0, pause: 0 });
    return;
  }
  const length = distance(next, previous) * scale;
  if (length < 0.6) return;
  const elapsed = time - previous.time;
  previous.pause = Math.max(0, elapsed - length * 3);
  const steps = Math.ceil(length / 6);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    points.push({
      x: previous.x + (next.x - previous.x) * t,
      y: previous.y + (next.y - previous.y) * t,
      time: previous.time + elapsed * t,
      arc: previous.arc + length * t,
      pause: 0,
    });
  }
}

function bend(a: Point, p: Point, b: Point) {
  const dot = (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y);
  return 1 - dot / Math.max(1e-9, distance(p, a) * distance(p, b));
}

export function splitStroke(points: Sample[], scale: number): Point[][] {
  if (!points.length) return [];
  const end = points.length - 1;
  const total = points[end]!.arc;
  const cuts = [0];
  const span = Math.min(12, total * 0.12);
  const meanTime = (points[end]!.time - points[0]!.time) / Math.max(1, total);
  const simpleLoop = total < 72 && distance(points[0]!, points[end]!) * scale < total * 0.12;
  // All distances are in screen pixels at drawing time. A pause or a tight
  // turn wins over nearby candidates, including a slower, wider bend.
  let left = 0;
  let right = 0;
  let best = 0;
  let score = 0;
  for (let i = 1; i < end; i++) {
    const p = points[i]!;
    if (p.arc < 10 || total - p.arc < 10) continue;
    while (points[left + 1]!.arc <= p.arc - span) left++;
    while (right < end && points[right]!.arc < p.arc + span) right++;
    const a = points[left]!;
    const b = points[right]!;
    const turn = bend(a, p, b);
    const slow = (b.time - a.time) / (b.arc - a.arc) > 1.6 * meanTime;
    const paused = p.pause >= 160;
    if (!paused && (simpleLoop || turn < (slow ? 0.22 : 0.53))) continue;
    // Near a reversal several samples point straight back. Prefer the actual tip.
    const strength = (paused ? 3 : 0) + turn + 0.25 * bend(points[i - 1]!, p, points[i + 1]!);
    if (best && p.arc - points[best]!.arc >= 16) {
      cuts.push(best);
      score = 0;
    }
    if (strength > score) {
      best = i;
      score = strength;
    }
  }
  if (best) cuts.push(best);
  cuts.push(end);

  const pieces: Point[][] = [];
  for (let i = 1; i < cuts.length; i++) {
    let start = cuts[i - 1]!;
    const stop = cuts[i]!;
    const length = points[stop]!.arc - points[start]!.arc;
    // A continuous sweep still backs out progressively. Keep small, closed
    // marks together, and never leave a tiny last fragment.
    const closed = distance(points[start]!, points[stop]!) * scale < length * 0.12;
    const count = closed && length < 420 ? 1 : Math.max(1, Math.round(length / 168));
    const origin = points[start]!.arc;
    for (let j = 1; j <= count; j++) {
      let finish = j === count ? stop : start;
      const at = origin + (length * j) / count;
      while (finish < stop && points[finish]!.arc < at) finish++;
      pieces.push(points.slice(start, finish + 1));
      start = finish;
    }
  }
  return pieces;
}
