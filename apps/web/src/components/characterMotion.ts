// Working motion for the painted characters. A sheet stores one still per
// character. This lifts the eyes off that still, bends the body, moves loose
// parts on their own, then draws the eyes back so they can look and blink.
// Units are sheet pixels from the center of a 64px tile, with y pointing down.

export type Motion =
  | "hop"
  | "walk"
  | "sway"
  | "float"
  | "rock"
  | "glide"
  | "flap"
  | "nod"
  | "tilt"
  | "turn"
  | "twirl"
  | "coil"
  | "bloom"
  | "stretch"
  | "ripple"
  | "flicker"
  | "juggle";
export const temperaments = ["Curious", "Playful", "Watchful"] as const;
export type Temperament = (typeof temperaments)[number];

const tile = 64;
/** A frame shows more than the tile so a leap or a stretch isn't clipped. */
export const frameSpan = 1.6;
const framePixels = 64;

const tau = Math.PI * 2;
const { sin, cos, abs, exp, max, min, hypot, atan2 } = Math;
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
/** A ballistic arc between two moments. */
function arc(t: number, from: number, to: number, height: number) {
  const u = (t - from) / (to - from);
  return u <= 0 || u >= 1 ? 0 : 4 * height * u * (1 - u);
}
/** A wobble that starts at a moment and dies away. */
function ring(t: number, at: number, cycles: number, decay = 7) {
  return t < at ? 0 : sin((t - at) * tau * cycles) * exp(-(t - at) * decay);
}

interface Body {
  /** Bounds of the part that carries the eyes. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The way the face points: -1 left, 1 right. */
  facing: number;
}

interface Pose {
  x: number;
  y: number;
  /** Radians, about the pivot. */
  angle: number;
  /** 1 crouches, -1 stretches. Volume stays roughly constant. */
  squash: number;
  pivotY: number;
  /** Turned eyes stay level while the body rotates underneath. */
  level?: boolean;
  /** Bends the resting shape before the pose moves it. Returns an offset. */
  bend?: (x: number, y: number) => readonly [number, number];
  /** An offset, spin and size for each loose part. */
  part?: (index: number) => readonly [x: number, y: number, angle: number];
}

type Move = (t: number, body: Body, energy: number) => Pose;

const still = { x: 0, y: 0, angle: 0, squash: 0, pivotY: 0 };
/** Zero at the feet, one at the crown. */
const rise = (y: number, b: Body) => (b.bottom - y) / max(1, b.bottom - b.top);
const side = (x: number, b: Body) => (2 * x - b.left - b.right) / max(1, b.right - b.left);

const moves: Record<Motion, Move> = {
  // Wind up, leap, land hard, then a second skip that lands facing the other way.
  hop: (t, b, e) => {
    const squash = track(t, [
      [0, 0],
      [0.08, 0.85],
      [0.13, -0.75],
      [0.21, -0.1],
      [0.28, -0.45],
      [0.325, 1],
      [0.38, -0.3],
      [0.44, 0.7],
      [0.485, -0.55],
      [0.54, -0.1],
      [0.59, -0.2],
      [0.62, 0.65],
      [0.68, -0.22],
      [0.74, 0.1],
      [0.82, 0],
      [1, 0],
    ]);
    return {
      ...still,
      pivotY: b.bottom,
      squash,
      y: -arc(t, 0.115, 0.31, 13 * e) - arc(t, 0.47, 0.605, 6 * e),
      x: track(t, [
        [0, 0],
        [0.12, 0],
        [0.3, 4 * e],
        [0.47, 4 * e],
        [0.6, 0],
        [1, 0],
      ]),
      angle:
        degrees *
        track(t, [
          [0, 0],
          [0.09, -9],
          [0.2, 15],
          [0.31, 0],
          [0.45, 7],
          [0.53, -13],
          [0.61, 0],
          [1, 0],
        ]),
      part: () => [0, -arc(t, 0.15, 0.36, 9) - arc(t, 0.5, 0.66, 5), 0],
    };
  },
  // Each foot lifts in turn while the shoulders roll the other way.
  walk: (t, b, e) => {
    const step = t * tau * 4;
    const pause = track(t, [
      [0, 1],
      [0.6, 1],
      [0.68, 0],
      [0.88, 0],
      [1, 1],
    ]);
    return {
      ...still,
      pivotY: b.bottom,
      squash:
        pause * 0.16 * cos(step * 2) -
        0.35 * (1 - pause) * sin(min(1, max(0, (t - 0.68) / 0.2)) * Math.PI),
      y: pause * -2.4 * e * abs(sin(step)),
      x: pause * 1.6 * sin(step),
      angle: pause * 0.1 * e * sin(step),
      bend: (x, y) => {
        const foot = max(0, 1 - rise(y, b) * 1.7) ** 1.3;
        const s = side(x, b);
        const phase = step + (s > 0 ? Math.PI : 0);
        return [
          pause * foot * 4.5 * cos(phase) * min(1, abs(s) * 2),
          pause * foot * -8.5 * e * max(0, sin(phase)) * min(1, abs(s) * 2),
        ];
      },
    };
  },
  // Rooted. A gust travels up the stem and the tip arrives last.
  sway: (t, b, e) => {
    const gust = track(t, [
      [0, 0.75],
      [0.35, 0.6],
      [0.5, 1.35],
      [0.62, 1.2],
      [0.85, 0.7],
      [1, 0.75],
    ]);
    return {
      ...still,
      pivotY: b.bottom,
      squash: 0.1 * sin(t * tau * 4 + 1),
      bend: (_, y) => {
        const h = max(0, rise(y, b));
        const lean = sin(t * tau * 2 - 1.5 * h) + 0.3 * sin(t * tau * 5 - 3.2 * h);
        return [15 * e * gust * h ** 1.6 * lean, 3.5 * gust * h * h * lean * lean];
      },
      part: (i) => [
        11 * e * gust * sin(t * tau * 2 - 2.2 - i),
        2 * sin(t * tau * 4 - i),
        0.3 * sin(t * tau * 2 - 2.6),
      ],
    };
  },
  // Weightless. The body drifts on one path and the hem trails behind it.
  float: (t, b, e) => ({
    ...still,
    x: 4.5 * e * sin(t * tau),
    y: -3 + 5.5 * e * sin(t * tau * 2 + 0.6),
    angle: 0.24 * e * sin(t * tau - 0.8),
    squash: 0.2 * sin(t * tau * 2 + 2.1),
    bend: (x, y) => {
      const hem = max(0, 1 - rise(y, b));
      return [
        5 * hem * sin(t * tau * 2 - 2.4 * hem - 0.7),
        2.4 * hem * sin(t * tau * 3 + side(x, b) * 2.4),
      ];
    },
    part: (i) => [
      5 * sin(t * tau - 1.1 - i),
      4.5 * sin(t * tau * 2 - 0.9 - i * 1.3),
      0.35 * sin(t * tau * 2 - i),
    ],
  }),
  // Pushed from the left, then the right. Rolls on its base until it settles.
  rock: (t, b, e) => {
    const half = t < 0.5 ? 0 : 1;
    const u = t * 2 - half;
    const swing = sin(u * tau * 2.5) * exp(-2.7 * u) * min(1, (1 - u) * 6) * (half ? -1 : 1);
    return {
      ...still,
      pivotY: b.bottom * 0.62,
      angle: 0.86 * e * swing,
      x: 12 * e * swing,
      y: -4.5 * e * abs(swing),
      squash: 0.5 * ring(u, 0, 3, 5) * (u < 0.7 ? 1 : max(0, 1 - (u - 0.7) / 0.3)),
      part: (i) => [-9 * swing, -7 * abs(swing) - i, -1.2 * swing],
    };
  },
  // Gathers, darts ahead, coasts, and swims back to where it started.
  glide: (t, b, e) => {
    const dart = track(t, [
      [0, 0],
      [0.12, -5],
      [0.26, 11],
      [0.45, 7],
      [0.58, 9],
      [0.92, 0],
      [1, 0],
    ]);
    const speed = track(t, [
      [0, 0.5],
      [0.12, 0.35],
      [0.2, 1.7],
      [0.36, 0.8],
      [0.6, 0.6],
      [1, 0.5],
    ]);
    return {
      ...still,
      x: b.facing * dart * e * 0.8,
      y: -2 + 5 * sin(t * tau + 0.5) * e,
      angle: b.facing * 0.2 * cos(t * tau + 0.5) * -1 * e + b.facing * -0.14 * (speed - 0.6),
      squash:
        track(t, [
          [0, 0],
          [0.12, 0.6],
          [0.21, -0.6],
          [0.38, 0],
          [1, 0],
        ]) * 0.45,
      bend: (x) => {
        const tail = (1 - b.facing * side(x, b)) / 2;
        return [0, 7.5 * speed * tail ** 1.3 * sin(t * tau * 5 - 3.4 * tail)];
      },
      part: (i) => [-b.facing * dart * 0.5, 3 * sin(t * tau * 2 - 1 - i), 0],
    };
  },
  // Slow lift, sharp downstroke. The body rises on every beat.
  flap: (t, b, e) => {
    const beat = t * 5;
    const u = beat - Math.floor(beat);
    const glide = t > 0.8 ? 0.25 : 1;
    const wing =
      (u < 0.6 ? -cos((u / 0.6) * Math.PI) : cos(((u - 0.6) / 0.4) * Math.PI)) *
      (t > 0.76
        ? track(t, [
            [0.76, 1],
            [0.84, 0.3],
            [0.94, 0.3],
            [1, 1],
          ])
        : 1);
    return {
      ...still,
      y:
        -3 * e +
        5 * wing * glide +
        track(t, [
          [0, 0],
          [0.4, -4],
          [0.78, -7],
          [1, 0],
        ]),
      x: 3 * sin(t * tau),
      angle: 0.13 * sin(t * tau + 1),
      squash: 0.16 * wing,
      bend: (x) => {
        const s = side(x, b);
        const a = abs(s) ** 1.5;
        return [-sin(s) * a * 4 * abs(wing), -12 * e * a * wing];
      },
      part: (i) => [0, 4 * sin(t * tau * 5 - 1.2 - i), 0],
    };
  },
  // Two quick nods, a stretch to see over the top, a slow return.
  nod: (t, b, e) => {
    const lean = track(t, [
      [0, 0],
      [0.07, -0.25],
      [0.14, 1],
      [0.21, 0.1],
      [0.28, 0.85],
      [0.37, 0],
      [0.5, -0.4],
      [0.66, -0.4],
      [0.76, 0.12],
      [0.84, 0],
      [1, 0],
    ]);
    return {
      ...still,
      pivotY: b.bottom,
      squash:
        track(t, [
          [0, 0],
          [0.14, 0.5],
          [0.21, 0],
          [0.28, 0.45],
          [0.38, 0.2],
          [0.5, -0.85],
          [0.66, -0.75],
          [0.74, 0.5],
          [0.81, -0.12],
          [0.88, 0],
          [1, 0],
        ]) * e,
      bend: (_, y) => {
        const h = max(0, rise(y, b));
        return [b.facing * 13 * e * lean * h ** 1.5, 8 * max(0, lean) * h * h];
      },
      angle: 0.05 * sin(t * tau * 2),
      part: () => [b.facing * 9 * lean, -10 * max(0, -lean) - arc(t, 0.7, 0.86, 7), 0.4 * lean],
    };
  },
  // Cocks its head, thinks, then snaps to the other side.
  tilt: (t, b, e) => {
    const turn = track(t, [
      [0, 0],
      [0.05, -0.18],
      [0.13, 1.12],
      [0.18, 0.94],
      [0.36, 1],
      [0.41, 1.15],
      [0.49, -1.08],
      [0.54, -0.86],
      [0.76, -0.94],
      [0.86, 0.1],
      [0.92, 0],
      [1, 0],
    ]);
    const snap = ring(t, 0.1, 7, 14) + ring(t, 0.46, 7, 14);
    return {
      ...still,
      pivotY: b.bottom * 0.8,
      angle: 0.4 * e * turn,
      x: -3 * turn,
      y: -2.5 * abs(turn),
      squash:
        0.5 * snap +
        track(t, [
          [0, 0],
          [0.41, 0.35],
          [0.47, -0.3],
          [0.56, 0],
          [1, 0],
        ]),
      bend: (_, y) => [7 * e * turn * max(0, rise(y, b)) ** 2, 0],
      part: (i) => [7 * turn, -5 * abs(turn) - i, 0.5 * turn],
    };
  },
  // Winds back, whips all the way round, and overshoots. The tips lag the hub.
  turn: (t, _b, e) => {
    const at = (time: number) =>
      track(time, [
        [0, 0],
        [0.13, -0.11],
        [0.42, 1.07],
        [0.5, 0.975],
        [0.57, 1],
        [0.64, 1.035],
        [0.8, 0.48],
        [0.87, 0.5],
        [1, 0],
      ]);
    const angle = at(t) * tau;
    const speed = (at(min(1, t + 0.012)) - at(max(0, t - 0.012))) / 0.024;
    return {
      ...still,
      level: true,
      angle,
      y: -3 * e * min(1.6, abs(speed) / 3),
      squash: -0.16 * min(1.4, abs(speed) / 4) + 0.4 * ring(t, 0.42, 8, 13),
      bend: (x, y) => {
        const r = hypot(x, y);
        const lag = -0.07 * speed * (r / 30) ** 2;
        return [x * cos(lag) - y * sin(lag) - x, x * sin(lag) + y * cos(lag) - y];
      },
      part: (i) => [0, -3 * abs(speed) * 0.4 - i, 0],
    };
  },
  // Spins about its own height like a ribbon. The crown leads and the foot follows.
  twirl: (t, b, e) => {
    const at = (time: number) =>
      track(time, [
        [0, 0],
        [0.1, -0.08],
        [0.44, 1.04],
        [0.54, 1],
        [0.62, 1.05],
        [0.9, 0],
        [1, 0],
      ]);
    return {
      ...still,
      y: -arc(t, 0.12, 0.46, 9 * e) - arc(t, 0.64, 0.88, 4 * e),
      squash: track(t, [
        [0, 0],
        [0.09, 0.55],
        [0.2, -0.4],
        [0.42, -0.1],
        [0.48, 0.6],
        [0.55, -0.15],
        [0.6, 0.35],
        [0.7, -0.25],
        [0.88, 0.25],
        [0.95, 0],
        [1, 0],
      ]),
      pivotY: b.bottom,
      angle: 0.07 * sin(t * tau * 2),
      bend: (x, y) => {
        const phase = at(min(1, max(0, t - 0.022 * (1 - rise(y, b))))) * tau;
        const width = cos(phase);
        return [
          x * ((abs(width) < 0.09 ? 0.09 * (width < 0 ? -1 : 1) : width) - 1),
          1.6 * sin(phase) * (x / 32),
        ];
      },
      part: (i) => [0, -arc(t, 0.2, 0.58, 8) - i, 0],
    };
  },
  // Winds tight like a spring, holds, then lets go.
  coil: (t, _b, e) => {
    const wind = track(t, [
      [0, 0],
      [0.3, 1],
      [0.42, 1.08],
      [0.5, -0.62],
      [0.57, 0.34],
      [0.64, -0.18],
      [0.72, 0.07],
      [0.8, 0],
      [1, 0],
    ]);
    const tremble = track(t, [
      [0, 0],
      [0.26, 0],
      [0.36, 1],
      [0.43, 1],
      [0.45, 0],
      [1, 0],
    ]);
    return {
      ...still,
      angle: 0.35 * wind + 0.03 * tremble * sin(t * tau * 26),
      squash: -0.12 * wind,
      y: -arc(t, 0.45, 0.63, 8 * e),
      x: 0.9 * tremble * sin(t * tau * 24),
      bend: (x, y) => {
        const r = hypot(x, y) / 32;
        const a = 0.95 * e * wind * (1 - r);
        const k = 1 - 0.15 * max(0, wind) * r;
        return [k * (x * cos(a) - y * sin(a)) - x, k * (x * sin(a) + y * cos(a)) - y];
      },
      part: (i) => [0, 5 * wind - i, 2 * wind],
    };
  },
  // Closes to a bud, bursts open, then a pulse runs round the petals.
  bloom: (t, _b, e) => {
    const open =
      track(t, [
        [0, 0],
        [0.16, -0.25],
        [0.24, -0.27],
        [0.34, 0.2],
        [0.41, -0.05],
        [0.48, 0.05],
        [0.56, 0],
        [1, 0],
      ]) * e;
    const pulse = track(t, [
      [0, 0.35],
      [0.12, 0],
      [0.4, 0],
      [0.55, 1],
      [0.86, 1],
      [1, 0.35],
    ]);
    return {
      ...still,
      angle:
        track(t, [
          [0, 0],
          [0.22, -0.5],
          [0.36, 0.3],
          [0.46, 0],
          [1, 0],
        ]) * 0.9,
      y: -arc(t, 0.27, 0.45, 5 * e),
      level: true,
      bend: (x, y) => {
        const r = hypot(x, y);
        const k =
          open * (0.35 + r / 34) + 0.13 * e * pulse * (r / 30) * sin(2 * atan2(y, x) - t * tau * 5);
        const a = 0.5 * open * (r / 30);
        return [(1 + k) * (x * cos(a) - y * sin(a)) - x, (1 + k) * (x * sin(a) + y * cos(a)) - y];
      },
      part: (i) => [0, -16 * max(0, open) + 9 * min(0, open) - i, 0],
    };
  },
  // A long yawn that trembles at the top, then snaps back and wobbles.
  stretch: (t, b, e) => {
    const pull = track(t, [
      [0, 0],
      [0.08, 0.45],
      [0.3, -1],
      [0.46, -1.1],
      [0.52, 1.05],
      [0.58, -0.55],
      [0.645, 0.38],
      [0.71, -0.2],
      [0.78, 0.09],
      [0.86, 0],
      [1, 0],
    ]);
    const tremble = track(t, [
      [0, 0],
      [0.24, 0],
      [0.34, 1],
      [0.46, 1],
      [0.48, 0],
      [1, 0],
    ]);
    return {
      ...still,
      pivotY: b.bottom,
      squash: pull * e,
      x: 0.7 * tremble * sin(t * tau * 28),
      angle: 0.05 * sin(t * tau),
      bend: (_, y) => {
        const h = rise(y, b);
        return [
          (3.5 * sin(h * 5 - t * tau * 3) + 4 * ring(t, 0.5, 7, 9) * sin(h * 4)) * max(0, h) * e,
          0,
        ];
      },
      part: (i) => [
        0,
        9 * min(0, pull) - arc(t, 0.5, 0.7, 10) - i,
        tremble * 0.1 * sin(t * tau * 30),
      ],
    };
  },
  // Bulges run down the body, collect at the bottom, and spring back up.
  ripple: (t, b, e) => ({
    ...still,
    pivotY: b.bottom,
    y: -1 + 2.4 * sin(t * tau * 2),
    squash: 0.28 * sin(t * tau * 2 + 0.6) + 0.4 * ring(t, 0.5, 6, 9),
    angle: 0.06 * sin(t * tau),
    bend: (x, y) => {
      const h = rise(y, b);
      const wave = sin(h * 6 + t * tau * 3);
      return [
        x * 0.17 * e * wave * (0.5 + 0.5 * sin(h * Math.PI)),
        5 * e * max(0, 0.75 - h) * sin(t * tau * 2 + side(x, b) * 2.2),
      ];
    },
    part: (i) => {
      const drop = track(t, [
        [0, 0],
        [0.3, -5],
        [0.46, -9],
        [0.54, 7],
        [0.62, 0],
        [1, 0],
      ]);
      return [2.5 * sin(t * tau * 2 - i), drop, 0];
    },
  }),
  // Never the same height twice. Fast tips over a steady base.
  flicker: (t, b, e) => ({
    ...still,
    pivotY: b.bottom,
    squash: -0.22 * sin(t * tau * 3) - 0.17 * sin(t * tau * 7 + 1) - 0.4 * arc(t, 0.44, 0.6, 1),
    x: 1.2 * sin(t * tau * 2),
    bend: (x, y) => {
      const h = max(0, rise(y, b));
      return [
        e *
          h ** 1.5 *
          (6.5 * sin(t * tau * 4 - 4.2 * h) + 3.6 * sin(t * tau * 9 - 7 * h + side(x, b))),
        -4 * h * h * sin(t * tau * 6 + side(x, b) * 3),
      ];
    },
    part: (i) => [3 * sin(t * tau * 4 - i), -5 * abs(sin(t * tau * 3 - i)), 0],
  }),
  // Tosses its loose parts and gets underneath in time to catch them.
  juggle: (t, b, e) => {
    const toss = (time: number) =>
      track(time, [
        [0, 0],
        [0.07, 0.8],
        [0.12, -0.6],
        [0.2, 0],
        [0.4, 0.05],
        [0.45, 0.85],
        [0.52, 0.5],
        [0.57, -0.55],
        [0.64, 0],
        [0.8, 0.06],
        [0.86, 0.7],
        [0.93, -0.15],
        [1, 0],
      ]);
    return {
      ...still,
      pivotY: b.bottom,
      squash: 0.8 * toss(t) * e,
      angle: 0.13 * sin(t * tau * 2 + 0.4) * e,
      x: 2.4 * sin(t * tau * 2),
      part: (i) => {
        const u = t - 0.045 * i;
        const way = i % 2 ? -1 : 1;
        return [
          way * 2.6 * sin(t * tau * 2 - i),
          3 * max(0, toss(max(0, u))) -
            arc(u, 0.1, 0.43, 17 - 3 * i) -
            arc(u, 0.55, 0.85, 12 - 2 * i),
          way *
            track(u, [
              [0, 0],
              [0.1, 0],
              [0.43, tau],
              [0.55, tau],
              [0.85, 0],
              [1, 0],
            ]),
        ];
      },
    };
  },
};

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

const tempo: Record<Temperament, readonly [seconds: number, energy: number]> = {
  Curious: [4.6, 1],
  Playful: [3.7, 1.18],
  Watchful: [5.8, 0.8],
};
const framesPerSecond = 26;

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
  readonly motion: Motion;
  readonly temperament: Temperament;
  /** Cut paper has squared eyes. */
  readonly square?: boolean;
}

/** Draws a whole loop into one horizontal strip. Takes about 100 ms, so call it from a worker. */
export function performMotion(performance: Performance): Strip {
  const { eyes, motion, temperament, square = false } = performance;
  const { layers, ink } = dissect(performance.pixels, eyes);
  const [seconds, energy] = tempo[temperament];
  const frames = Math.round(seconds * framesPerSecond);
  const size = framePixels;
  const width = size * frames;
  const out = new Float32Array(size * size * 4);
  const pixels = new Uint8ClampedArray(width * size * 4);
  const unit = (tile * frameSpan) / size;
  const [x1, y1, x2, y2] = eyes.at.map((value) => value - tile / 2) as [
    number,
    number,
    number,
    number,
  ];
  const box = layers[0]!.box;
  const lookX = (x1 + x2) / 2;
  const body: Body = { ...box, facing: lookX < (box.left + box.right) / 2 - 1.5 ? -1 : 1 };

  for (let frame = 0; frame < frames; frame++) {
    const t = frame / frames;
    const pose = moves[motion](t, body, energy);
    const wide = 1 + 0.24 * pose.squash;
    const tall = 1 - 0.23 * pose.squash;
    const c = cos(pose.angle);
    const s = sin(pose.angle);
    const pivotX = (body.left + body.right) / 2;
    const pivotY = pose.pivotY;
    out.fill(0);
    // Loose parts sit behind, so a tossed ball drops into its bowl.
    for (let layer = layers.length - 1; layer >= 0; layer--) {
      const { pixels: source, box: bounds } = layers[layer]!;
      let [px, py, spin] = layer ? (pose.part?.(layer - 1) ?? [0, 0, 0]) : [0, 0, 0];
      const long = max(bounds.right - bounds.left, bounds.bottom - bounds.top);
      if (long > 28) {
        // A big piece shifts and leans. Only the small ones get thrown.
        px *= 0.6;
        py *= 0.45;
        spin = 0.22 * sin(spin);
      }
      const cx = (bounds.left + bounds.right) / 2;
      const cy = (bounds.top + bounds.bottom) / 2;
      const pc = cos(spin);
      const ps = sin(spin);
      for (let i = 0; i < size * size; i++) {
        // Walk back from the finished frame to the still.
        let squeeze = 1;
        let x = ((i % size) + 0.5) * unit - (tile * frameSpan) / 2 - pose.x - pivotX;
        let y = (Math.floor(i / size) + 0.5) * unit - (tile * frameSpan) / 2 - pose.y - pivotY;
        const rx = (x * c + y * s) / wide + pivotX;
        const ry = (y * c - x * s) / tall + pivotY;
        x = rx;
        y = ry;
        if (layer) {
          x = rx - px - cx;
          y = ry - py - cy;
          [x, y] = [x * pc + y * ps + cx, y * pc - x * ps + cy];
        } else if (pose.bend) {
          // A twirl changes sign halfway round, so damp the search there.
          if (motion === "twirl") {
            const [dx, dy] = pose.bend(1, ry);
            x = rx / (1 + dx);
            squeeze = 1 / abs(1 + dx);
            y = ry - dy * x;
          } else {
            for (let step = 0; step < 4; step++) {
              const [dx, dy] = pose.bend(x, y);
              x = x + 0.8 * (rx - dx - x);
              y = y + 0.8 * (ry - dy - y);
            }
          }
        }
        if (abs(x) > 32 + squeeze || abs(y) > 33) continue;
        // Bilinear, premultiplied. Seen edge-on, one pixel covers many columns.
        const at = i * 4;
        const taps = min(9, Math.ceil(squeeze));
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let tap = 0; tap < taps; tap++) {
          const u = x + 31.5 + (taps > 1 ? ((tap + 0.5) / taps - 0.5) * squeeze * unit : 0);
          const v = y + 31.5;
          const left = Math.floor(u);
          const top = Math.floor(v);
          const fx = u - left;
          const fy = v - top;
          for (let corner = 0; corner < 4; corner++) {
            const sx = left + (corner & 1);
            const sy = top + (corner >> 1);
            if (sx < 0 || sy < 0 || sx >= tile || sy >= tile) continue;
            const weight = ((corner & 1 ? fx : 1 - fx) * (corner >> 1 ? fy : 1 - fy)) / taps;
            const from = (sy * tile + sx) * 4;
            r += source[from]! * weight;
            g += source[from + 1]! * weight;
            b += source[from + 2]! * weight;
            a += source[from + 3]! * weight;
          }
        }
        const keep = 1 - a / 255;
        out[at] = r + out[at]! * keep;
        out[at + 1] = g + out[at + 1]! * keep;
        out[at + 2] = b + out[at + 2]! * keep;
        out[at + 3] = a + out[at + 3]! * keep;
      }
    }

    const face = faces[temperament](t);
    // Seen edge-on, a twirling face narrows with the body and hides behind it.
    const [edgeX] = motion === "twirl" ? pose.bend!(1, (y1 + y2) / 2) : [0];
    const visible = motion === "twirl" ? 1 + edgeX : 1;
    if (visible > 0.12) {
      const apart = hypot(x2 - x1, y2 - y1) / 2;
      const middle = place((x1 + x2) / 2, (y1 + y2) / 2);
      // Level eyes keep their own angle. The rest follow the surface.
      const right = place(x2, y2);
      const restAngle = atan2(y2 - y1, x2 - x1);
      const across = pose.level ? restAngle : atan2(right[1] - middle[1], right[0] - middle[0]);
      const tilt = eyes.angle + across - restAngle;
      for (const which of [-1, 1] as const) {
        const open = max(0.09, which < 0 ? face.left : face.right);
        const ex =
          middle[0] +
          which * apart * cos(across) * (motion === "twirl" ? visible : 1) +
          face.x * visible;
        const ey = middle[1] + which * apart * sin(across) + face.y;
        const half = 5.5 * face.size * open * (1 - 0.1 * pose.squash);
        const thin =
          3 * face.size * (1 + 0.25 * (1 - open)) * (motion === "twirl" ? max(0.4, visible) : 1);
        drawEye(ex, ey, tilt, half, thin);
      }
    }

    for (let i = 0; i < size * size; i++) {
      const a = out[i * 4 + 3]!;
      if (a < 0.5) continue;
      const to = (Math.floor(i / size) * width + frame * size + (i % size)) * 4;
      for (let k = 0; k < 3; k++) pixels[to + k] = (out[i * 4 + k]! * 255) / a;
      pixels[to + 3] = a;
    }

    function place(x: number, y: number): [number, number] {
      const [dx, dy] = pose.bend?.(x, y) ?? [0, 0];
      const qx = (x + dx - pivotX) * wide;
      const qy = (y + dy - pivotY) * tall;
      return [qx * c - qy * s + pivotX + pose.x, qx * s + qy * c + pivotY + pose.y];
    }
    function drawEye(ex: number, ey: number, angle: number, half: number, thin: number) {
      const reach = half + 3;
      const start = tile * frameSpan * 0.5;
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
  return { pixels, width, height: size, frames, seconds };
}
