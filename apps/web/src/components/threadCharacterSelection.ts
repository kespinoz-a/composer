import * as Hash from "effect/Hash";
import { silhouetteCount } from "./threadCharacterArt.ts";
import {
  characterMetrics,
  legacyMetrics,
  marbleMetrics,
  quarryMetrics,
} from "./threadCharacterMetrics.generated.ts";

function createSelection(metrics: typeof characterMetrics, shapes: number, monochrome = false) {
  const distances = metrics.map(([, encoded]) => atob(encoded));
  const count = metrics.length;
  const variantHue = (index: number) => Math.floor(index / count) * 137.507764;

  function characterHue(index: number) {
    return metrics[index % count]![0] + variantHue(index);
  }

  // Opposite hues add roughly as much separation as two very different outlines.
  // Squared distances preserve the same ordering without a square root for every comparison.
  function distanceSquared(a: number, b: number) {
    const i = a % count;
    const j = b % count;
    const shape = i === j ? 0 : distances[Math.max(i, j)]!.charCodeAt(Math.min(i, j)) / 255;
    if (monochrome) return shape * shape;
    const color = 0.44 * Math.sin(((characterHue(a) - characterHue(b)) * Math.PI) / 360);
    return shape * shape + color * color;
  }

  type Assignments = Readonly<Record<string, number>>;

  function assignCharacters(
    saved: Record<string, number>,
    keys: readonly string[],
    lineup: Iterable<string>,
    previous: Assignments,
  ) {
    const used = new Set(Object.values(saved));
    const nearby: number[] = [];
    const frequency = new Uint32Array(shapes);
    // Score each available candidate once per neighbor, even when rerolling an entire book.
    // Monochrome sets have no recolors. Once all pieces have been assigned, choose from
    // the full set again, favoring pieces absent from the visible lineup.
    let base = monochrome ? 0 : Math.floor(used.size / count) * count;
    const nearest = new Float64Array(count).fill(Infinity);
    const totals = new Float64Array(count);
    const compare = (other: number) => {
      for (let i = 0; i < count; i++) {
        if (!monochrome && used.has(base + i)) continue;
        const distance = distanceSquared(base + i, other);
        nearest[i] = Math.min(nearest[i]!, distance);
        totals[i] = totals[i]! + distance;
      }
    };
    const add = (index: number) => {
      compare(index);
      nearby.push(index);
      const shape = index % shapes;
      frequency[shape] = frequency[shape]! + 1;
    };
    const collisions = new Set<string>();
    for (const key of lineup) {
      const index = saved[key];
      if (index === undefined) continue;
      if (monochrome && frequency[index % count] && nearby.length < count) {
        collisions.add(key);
      } else {
        add(index);
      }
    }
    for (const key of new Set([...collisions, ...keys])) {
      if (saved[key] !== undefined && !collisions.has(key)) continue;
      // Consider all available poses of every fresh shape. Maximize distance from the
      // closest neighbor first, then RMS separation from the rest of the lineup.
      if (!monochrome && used.size >= base + count) {
        base += count;
        nearest.fill(Infinity);
        totals.fill(0);
        nearby.forEach(compare);
      }
      const start = (Hash.string(key) >>> 0) % count;
      let best = -1;
      let repeats = Infinity;
      let separation = -1;
      let sum = -1;
      for (let offset = 0; offset < count; offset++) {
        const tile = (start + offset) % count;
        let index = base + tile;
        if (monochrome && used.size >= count) {
          while (used.has(index)) index += count;
        } else if (used.has(index)) continue;
        if (previous[key] === index && used.size + 1 < base + count) continue;
        const uses = frequency[index % shapes]!;
        if (uses > repeats) continue;
        const closest = nearest[tile]!;
        const total = totals[tile]!;
        if (uses < repeats || closest > separation || (closest === separation && total > sum)) {
          best = index;
          repeats = uses;
          separation = closest;
          sum = total;
        }
      }
      const replaced = saved[key];
      if (replaced !== undefined) used.delete(replaced);
      saved[key] = best;
      used.add(best);
      add(best);
    }
    return saved;
  }

  return { assignCharacters, variantHue, characterHue, monochrome };
}
export const modernSelection = createSelection(characterMetrics, silhouetteCount);
export const legacySelection = createSelection(legacyMetrics, legacyMetrics.length);
export const quarrySelection = createSelection(quarryMetrics, quarryMetrics.length, true);
export const marbleSelection = createSelection(marbleMetrics, marbleMetrics.length, true);
