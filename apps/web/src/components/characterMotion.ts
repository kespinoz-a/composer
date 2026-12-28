// Draws a working character. A sheet stores one still each. This lifts the eyes
// off that still, puts body and loose parts through the character's gait, then
// draws the eyes back so they can look and blink.
// Units are sheet pixels from the center of a 64px tile, with y pointing down.

import { rehearse, type Box, type Gait, type Point, type Stage } from "./characterGait";

export const temperaments = ["Curious", "Playful", "Watchful"] as const;
export type Temperament = (typeof temperaments)[number];

const tile = 64;
/** A frame shows more than the tile so a leap or a stretch isn't clipped. */
export const frameSpan = 1.6;
const framePixels = 64;

const { sin, cos, abs, max, min, hypot, atan2 } = Math;
const degrees = Math.PI / 180;

type Keys = readonly (readonly [time: number, value: number])[];
/** Eased keyframes. Equal neighbors hold. */
function track(t: number, keys: Keys) {
  let [from, a] = keys[0]!;
  for (const [to, b] of keys) {
    if (t <= to) {
      const u = to === from ? 1 : max(0, (t - from) / (to - from));
      return a + (b - a) * u * u * (3 - 2 * u);
    }
    from = to;
    a = b;
  }
  return a;
}
interface Face {
  x: number;
  y: number;
  /** One is open and zero is shut. */
  left: number;
  right: number;
  size: number;
}

// The eyes lead the body by a few frames and carry the temperament. A blink
// covers each large change of gaze, as it does on a real face.
const lids = (t: number, ...at: number[]) =>
  at.reduce((open, moment) => min(open, 1 - max(0, 1 - abs(t - moment) / 0.022)), 1);
const faces: Record<Temperament, (t: number) => Face> = {
  Curious: (t) => {
    const open = lids(t, 0.04, 0.33, 0.69, 0.735);
    const size = track(t, [
      [0, 1],
      [0.44, 1],
      [0.49, 1.2],
      [0.64, 1.18],
      [0.69, 1],
      [1, 1],
    ]);
    return {
      x: track(t, [
        [0, 0],
        [0.05, -3.4],
        [0.31, -3.4],
        [0.35, 3.4],
        [0.66, 3.4],
        [0.71, 0],
        [1, 0],
      ]),
      y: track(t, [
        [0, 0],
        [0.05, 0.6],
        [0.31, 0.6],
        [0.35, -2.8],
        [0.66, -2.8],
        [0.71, 0],
        [1, 0],
      ]),
      left: open,
      right: open,
      size,
    };
  },
  Playful: (t) => {
    const joy = track(t, [
      [0, 1],
      [0.12, 1],
      [0.17, 0.42],
      [0.29, 0.42],
      [0.33, 1],
      [1, 1],
    ]);
    const wink = track(t, [
      [0, 1],
      [0.64, 1],
      [0.675, 0.04],
      [0.75, 0.04],
      [0.79, 1],
      [1, 1],
    ]);
    const open = min(joy, lids(t, 0.45, 0.93));
    return {
      x: track(t, [
        [0, 0],
        [0.09, 1.5],
        [0.4, -2.6],
        [0.6, 2.8],
        [0.8, 2.2],
        [0.93, 0],
        [1, 0],
      ]),
      y: track(t, [
        [0, 0],
        [0.07, 2.2],
        [0.14, -3],
        [0.27, -1],
        [0.34, 1.6],
        [0.5, 0],
        [1, 0],
      ]),
      left: open,
      right: min(open, wink),
      size: track(t, [
        [0, 1],
        [0.34, 1],
        [0.38, 1.16],
        [0.5, 1],
        [1, 1],
      ]),
    };
  },
  Watchful: (t) => {
    // Half-lidded and scanning, until something catches its attention.
    const lid = track(t, [
      [0, 0.72],
      [0.1, 0.55],
      [0.46, 0.55],
      [0.49, 1],
      [0.7, 1],
      [0.8, 0.72],
      [1, 0.72],
    ]);
    const open = min(
      lid,
      lids(t, 0.475),
      track(t, [
        [0, 1],
        [0.8, 1],
        [0.86, 0.02],
        [0.89, 0.02],
        [0.96, 1],
        [1, 1],
      ]),
    );
    return {
      x: track(t, [
        [0, -1],
        [0.08, -3.6],
        [0.42, 3.2],
        [0.47, 3.2],
        [0.5, -3.2],
        [0.68, -3.2],
        [0.78, -1],
        [1, -1],
      ]),
      y: track(t, [
        [0, 0.8],
        [0.42, 0.8],
        [0.5, -1.2],
        [0.68, -1.2],
        [0.8, 0.8],
        [1, 0.8],
      ]),
      left: open,
      right: open,
      size: track(t, [
        [0, 1],
        [0.47, 1],
        [0.5, 1.14],
        [0.68, 1.1],
        [0.78, 1],
        [1, 1],
      ]),
    };
  },
};

// Loops end on a whole stride, so these lengths are only targets.
const loopSeconds: Record<Temperament, number> = { Curious: 4.6, Playful: 3.9, Watchful: 5.2 };
const framesPerSecond = 30;

export interface Eyes {
  /** Centers in tile pixels from the top left. */
  readonly at: readonly [x1: number, y1: number, x2: number, y2: number];
  readonly angle: number;
}

/** Five-byte records: both centers in quarter pixels, then the tilt. */
export function readEyes(encoded: string, index: number): Eyes {
  const byte = (i: number) => encoded.charCodeAt(index * 5 + i);
  return {
    at: [byte(0) / 4, byte(1) / 4, byte(2) / 4, byte(3) / 4],
    angle: (byte(4) - 90) * degrees,
  };
}

/** Separates a still into an eyeless body, its loose parts and the eye color. */
function dissect(pixels: Uint8ClampedArray, eyes: Eyes) {
  const count = tile * tile;
  const color = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = pixels[i * 4 + 3]!;
    for (let c = 0; c < 3; c++) color[i * 4 + c] = (pixels[i * 4 + c]! * a) / 255;
    color[i * 4 + 3] = a;
  }
  const [x1, y1, x2, y2] = eyes.at;
  const center = (Math.floor(y1) * tile + Math.floor(x1)) * 4;
  const ink = [pixels[center]!, pixels[center + 1]!, pixels[center + 2]!] as const;

  // Fill the sockets from their surroundings.
  const hole: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = (i % tile) + 0.5;
    const y = Math.floor(i / tile) + 0.5;
    for (const [ex, ey] of [
      [x1, y1],
      [x2, y2],
    ] as const) {
      const along = (x - ex) * cos(eyes.angle) + (y - ey) * sin(eyes.angle);
      const across = (y - ey) * cos(eyes.angle) - (x - ex) * sin(eyes.angle);
      if ((across / 7.6) ** 2 + (along / 4.9) ** 2 < 1 && color[i * 4 + 3]! > 200) {
        hole.push(i);
        break;
      }
    }
  }
  const missing = new Set(hole);
  const edge = hole
    .flatMap((i) => [i - 1, i + 1, i - tile, i + tile])
    .filter((i) => !missing.has(i) && color[i * 4 + 3]! > 200);
  for (let c = 0; c < 3; c++) {
    const mean = edge.reduce((sum, i) => sum + color[i * 4 + c]!, 0) / max(1, edge.length);
    for (const i of hole) color[i * 4 + c] = mean;
  }
  for (let pass = 0; pass < 60; pass++) {
    for (const i of hole) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let near = 0;
        for (const j of [i - 1, i + 1, i - tile, i + tile]) {
          if (color[j * 4 + 3]! < 200) continue;
          sum += color[j * 4 + c]!;
          near++;
        }
        if (near) color[i * 4 + c] = sum / near;
      }
    }
  }

  // Label the disconnected parts. The one under the eyes is the body.
  const label = new Int8Array(count).fill(-1);
  const sizes: number[] = [];
  for (let i = 0; i < count; i++) {
    if (label[i] !== -1 || color[i * 4 + 3]! < 60) continue;
    const queue = [i];
    label[i] = sizes.length;
    for (const j of queue) {
      for (const k of [j - 1, j + 1, j - tile, j + tile]) {
        if (k < 0 || k >= count || abs((k % tile) - (j % tile)) > 1) continue;
        if (label[k] === -1 && color[k * 4 + 3]! >= 60) {
          label[k] = sizes.length;
          queue.push(k);
        }
      }
    }
    sizes.push(queue.length);
  }
  const body = max(0, label[Math.floor(y1) * tile + Math.floor(x1)]!);
  const loose = sizes.flatMap((size, i) => (i !== body && size > 16 ? [i] : [])).slice(0, 4);
  // Antialiased edges and specks go with whichever part they touch.
  const owner = new Int8Array(count);
  for (let i = 0; i < count; i++) {
    let found = label[i]!;
    for (let r = 1; found === -1 && r < 4; r++) {
      for (let dy = -r; dy <= r && found === -1; dy++)
        for (let dx = -r; dx <= r && found === -1; dx++) {
          const x = (i % tile) + dx;
          const y = Math.floor(i / tile) + dy;
          if (x >= 0 && y >= 0 && x < tile && y < tile) found = label[y * tile + x]!;
        }
    }
    owner[i] = loose.indexOf(found) + 1;
  }
  const layers = [0, ...loose.map((_, i) => i + 1)].map((part) => {
    const layer = new Float32Array(count * 4);
    const box = { left: 32, right: -32, top: 32, bottom: -32 };
    for (let i = 0; i < count; i++) {
      if (owner[i] !== part || color[i * 4 + 3]! < 1) continue;
      layer.set(color.subarray(i * 4, i * 4 + 4), i * 4);
      if (color[i * 4 + 3]! < 60) continue;
      const x = (i % tile) - 31.5;
      const y = Math.floor(i / tile) - 31.5;
      box.left = min(box.left, x);
      box.right = max(box.right, x);
      box.top = min(box.top, y);
      box.bottom = max(box.bottom, y);
    }
    return { pixels: layer, box };
  });
  return { layers, ink };
}

export interface Strip {
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  readonly seconds: number;
}

export interface Performance {
  readonly pixels: Uint8ClampedArray;
  readonly eyes: Eyes;
  readonly temperament: Temperament;
  /** Cut paper has squared eyes. */
  readonly square?: boolean;
}

/** The convex outline of everything painted. */
function wrap(points: Point[]) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const kept: Point[] = [];
    for (const p of list) {
      while (kept.length > 1) {
        const [a, b] = [kept.at(-2)!, kept.at(-1)!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(points), ...half(points.toReversed())];
}

function measureStage(layers: readonly { pixels: Float32Array; box: Box }[], apart = false): Stage {
  const points: Point[] = [];
  let x = 0;
  let y = 0;
  for (const { pixels } of apart ? layers.slice(0, 1) : layers)
    for (let i = 0; i < tile * tile; i++) {
      if (pixels[i * 4 + 3]! < 128) continue;
      const point = [(i % tile) - 31.5, Math.floor(i / tile) - 31.5] as const;
      points.push(point);
      x += point[0];
      y += point[1];
    }
  return {
    body: layers[0]!.box,
    parts: layers.slice(1).map(({ box }) => box),
    outline: wrap(points),
    center: [x / points.length, y / points.length],
    ground: max(...layers.map(({ box }) => box.bottom)),
  };
}

const cell = 2;
const mesh = (tile + 4) / cell;

/** Draws a whole loop into one horizontal strip. Takes about 100 ms, so call it from a worker. */
export function performMotion(performance: Performance, gait: Gait): Strip {
  const { eyes, temperament, square = false } = performance;
  const { layers, ink } = dissect(performance.pixels, eyes);
  const { beat, every = 1, way = 1 } = gait;
  const strides = every * max(1, Math.round(loopSeconds[temperament] / beat / every));
  const seconds = strides * beat;
  const frames = Math.round(seconds * framesPerSecond);
  const size = framePixels;
  const width = size * frames;
  const pixels = new Uint8ClampedArray(width * size * 4);
  const unit = (tile * frameSpan) / size;
  const start = (tile * frameSpan) / 2;
  const stage = measureStage(layers, gait.apart);
  const film = rehearse(gait, stage);

  // Eyes belong to whichever piece they are painted on.
  const [x1, y1, x2, y2] = eyes.at;
  const sockets = [
    [x1, y1],
    [x2, y2],
  ].map(([x, y]) => {
    const at = (Math.floor(y!) * tile + Math.floor(x!)) * 4 + 3;
    return {
      x: x! - 32,
      y: y! - 32,
      layer: max(
        0,
        layers.findIndex((l) => l.pixels[at]! > 60),
      ),
    };
  });
  const together = sockets[0]!.layer === sockets[1]!.layer;
  const restAngle = atan2(y2 - y1, x2 - x1);

  // Only patches of the mesh with paint on them are drawn.
  const patches = layers.map(({ pixels: source }) => {
    const list: number[] = [];
    for (let i = 0; i < mesh * mesh; i++) {
      const left = (i % mesh) * cell - 2;
      const top = Math.floor(i / mesh) * cell - 2;
      let painted = false;
      for (let y = max(0, top - 1); y <= min(tile - 1, top + cell) && !painted; y++)
        for (let x = max(0, left - 1); x <= min(tile - 1, left + cell); x++)
          painted ||= source[(y * tile + x) * 4 + 3]! > 0;
      if (painted) list.push(i);
    }
    return list;
  });
  const corners = new Float32Array((mesh + 1) ** 2 * 2);
  const placed = new Int32Array((mesh + 1) ** 2).fill(-1);
  const texel = new Float32Array(4);
  const coat = new Float32Array(size * size * 4);
  const out = new Float32Array(size * size * 4);

  for (let frame = 0; frame < frames; frame++) {
    const t = frame / frames;
    const { place, step, rise } = film(t * strides, t);
    out.fill(0);
    // Loose parts sit behind, so a tossed ball drops into its bowl.
    for (let layer = layers.length - 1; layer >= 0; layer--) {
      const source = layers[layer]!.pixels;
      const stamp = frame * layers.length + layer;
      coat.fill(0);
      for (const patch of patches[layer]!) {
        const column = patch % mesh;
        const row = Math.floor(patch / mesh);
        const a = corner(column, row);
        const b = corner(column + 1, row);
        const c = corner(column, row + 1);
        const d = corner(column + 1, row + 1);
        const u = column * cell - 2;
        const v = row * cell - 2;
        fill(a, b, c, u, v, cell, cell);
        fill(d, c, b, u + cell, v + cell, -cell, -cell);
      }
      for (let i = 0; i < coat.length; i += 4) {
        const alpha = coat[i + 3]!;
        if (!alpha) continue;
        const keep = 1 - alpha / 255;
        for (let k = 0; k < 4; k++) out[i + k] = coat[i + k]! + out[i + k]! * keep;
      }

      function corner(column: number, row: number) {
        const at = row * (mesh + 1) + column;
        if (placed[at] !== stamp) {
          placed[at] = stamp;
          const [x, y] = place(layer, column * cell - 34, row * cell - 34);
          corners[at * 2] = (x + start) / unit - 0.5;
          corners[at * 2 + 1] = (y + start) / unit - 0.5;
        }
        return at * 2;
      }
      // Half a patch, with the texture running from p toward q and r.
      function fill(p: number, q: number, r: number, u: number, v: number, du: number, dv: number) {
        const px = corners[p]!;
        const py = corners[p + 1]!;
        const ax = corners[q]! - px;
        const ay = corners[q + 1]! - py;
        const bx = corners[r]! - px;
        const by = corners[r + 1]! - py;
        const area = ax * by - ay * bx;
        if (abs(area) < 1e-6) return;
        const right = min(size - 1, Math.floor(px + max(0, ax, bx)));
        const bottom = min(size - 1, Math.floor(py + max(0, ay, by)));
        for (let y = max(0, Math.ceil(py + min(0, ay, by))); y <= bottom; y++)
          for (let x = max(0, Math.ceil(px + min(0, ax, bx))); x <= right; x++) {
            const i = ((x - px) * by - (y - py) * bx) / area;
            const j = (ax * (y - py) - ay * (x - px)) / area;
            if (i < -1e-4 || j < -1e-4 || i + j > 1.0001) continue;
            sample(source, u + i * du - 0.5, v + j * dv - 0.5);
            const at = (y * size + x) * 4;
            // Where the body folds over itself, the solid side shows.
            if (texel[3]! > coat[at + 3]!) coat.set(texel, at);
          }
      }
    }

    const face = faces[temperament](t);
    const mode = gait.eyes ?? "ride";
    // A face that is going somewhere mostly looks there. Riding eyes keep still in their sockets.
    const spin = mode === "ride" ? min(1, abs(step.angle) / 1.2) : 0;
    const gaze = 1 - 0.7 * spin;
    const lookX = (face.x * 0.7 + way * 1.4) * gaze;
    const lookY = face.y * 0.8 * gaze;
    const seen = sockets.map(({ x, y, layer }) =>
      mode === "held" ? ([x + rise[0], y + rise[1]] as const) : place(layer, x, y),
    );
    const line = atan2(seen[1]![1] - seen[0]![1], seen[1]![0] - seen[0]![0]);
    sockets.forEach(({ x, y, layer }, which) => {
      let [ex, ey] = seen[which]!;
      let tilt = eyes.angle;
      if (mode === "level") {
        const [mx, my] = [(seen[0]![0] + seen[1]![0]) / 2, (seen[0]![1] + seen[1]![1]) / 2];
        const apart = (which ? 0.5 : -0.5) * hypot(x2 - x1, y2 - y1);
        ex = mx + apart * cos(restAngle);
        ey = my + apart * sin(restAngle);
      } else if (mode === "ride" && together) tilt += line - restAngle;
      else if (mode === "ride") {
        const [ax, ay] = place(layer, x + 1, y);
        const [bx, by] = place(layer, x - 1, y);
        tilt += atan2(ay - by, ax - bx);
      }
      const open = max(0.09, which ? face.right : face.left);
      drawEye(
        ex + lookX,
        ey + lookY,
        tilt,
        5.5 * face.size * open * (1 - 0.1 * step.squash),
        3 * face.size * (1 + 0.25 * (1 - open)),
      );
    });

    for (let i = 0; i < size * size; i++) {
      const a = out[i * 4 + 3]!;
      if (a < 0.5) continue;
      const to = (Math.floor(i / size) * width + frame * size + (i % size)) * 4;
      for (let k = 0; k < 3; k++) pixels[to + k] = (out[i * 4 + k]! * 255) / a;
      pixels[to + 3] = a;
    }
  }
  return { pixels, width, height: size, frames, seconds };

  /** Bilinear and premultiplied. */
  function sample(source: Float32Array, u: number, v: number) {
    texel.fill(0);
    const left = Math.floor(u);
    const top = Math.floor(v);
    const fx = u - left;
    const fy = v - top;
    for (let near = 0; near < 4; near++) {
      const x = left + (near & 1);
      const y = top + (near >> 1);
      if (x < 0 || y < 0 || x >= tile || y >= tile) continue;
      const weight = (near & 1 ? fx : 1 - fx) * (near >> 1 ? fy : 1 - fy);
      const from = (y * tile + x) * 4;
      for (let k = 0; k < 4; k++) texel[k] = texel[k]! + source[from + k]! * weight;
    }
  }

  function drawEye(ex: number, ey: number, angle: number, half: number, thin: number) {
    const reach = half + 3;
    const from = (value: number) => max(0, Math.floor((value + start) / unit));
    const to = (value: number) => min(size, Math.ceil((value + start) / unit));
    for (let py = from(ey - reach); py < to(ey + reach); py++)
      for (let px = from(ex - reach); px < to(ex + reach); px++) {
        const x = (px + 0.5) * unit - start - ex;
        const y = (py + 0.5) * unit - start - ey;
        const u = abs(x * cos(angle) + y * sin(angle)) / thin;
        const v = abs(y * cos(angle) - x * sin(angle)) / half;
        const reachOut = square ? (u ** 5 + v ** 5) ** 0.2 : hypot(u, v);
        const cover = min(1, max(0, ((1 - reachOut) * min(half, thin)) / unit + 0.5));
        if (!cover) continue;
        const at = (py * size + px) * 4;
        // Eyes stay on the body.
        const a = (cover * out[at + 3]!) / 255;
        for (let k = 0; k < 3; k++) out[at + k] = ink[k]! * a + out[at + k]! * (1 - cover);
      }
  }
}
