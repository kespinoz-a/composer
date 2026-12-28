// The kit that working characters move with. A gait is one endless way of
// getting around: a carriage moves the whole body, limbs and a spine bend it,
// and loose parts travel on their own. Units are sheet pixels from the center
// of a 64px tile, with y pointing down and positive angles turning clockwise.

const tau = Math.PI * 2;
const { sin, cos, abs, exp, floor, max, min, hypot } = Math;

export type Point = readonly [x: number, y: number];

export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** What a gait can measure about the character it moves. */
export interface Stage {
  readonly body: Box;
  readonly parts: readonly Box[];
  /** The convex outline that touches the ground, and its center of mass. */
  readonly outline: readonly Point[];
  readonly center: Point;
  readonly ground: number;
}

/** Where the body is. It turns about the pivot, moves, then squashes onto its foot. */
export interface Step {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  /** 1 crouches, -1 stretches. Volume stays roughly constant. */
  readonly squash: number;
  readonly pivot?: Point;
  readonly foot?: number;
}

/** `u` counts strides and never stops. `t` runs from 0 to 1 over the loop. */
type Path<T> = (u: number, t: number) => T;
export type Carriage = (stage: Stage) => Path<Step>;

interface Limb {
  readonly hip: Point;
  readonly tip: Point;
  /** Planted limbs keep their tip where it is while the body moves over it. */
  readonly planted?: boolean;
  readonly move: Path<{ dx?: number; dy?: number; turn?: number }>;
}
interface Spine {
  readonly points: readonly Point[];
  /** An offset along and across the spine, from head at 0 to tail at 1. */
  readonly move: (s: number, u: number, t: number) => Point;
  /** Offsets are plain x and y instead. */
  readonly upright?: boolean;
}
export interface PartStep {
  readonly x?: number;
  readonly y?: number;
  readonly angle?: number;
  readonly grow?: number;
}
export type Part = (box: Box, stage: Stage) => Path<PartStep>;

export interface Gait {
  /** Seconds for one stride. */
  readonly beat: number;
  /** Strides repeat in groups of this size. */
  readonly every?: number;
  readonly carriage: Carriage;
  readonly limbs?: readonly Limb[];
  readonly spine?: Spine;
  /** Anything a limb or a spine can't say, as an offset for each point. */
  readonly bend?: (x: number, y: number, u: number, stage: Stage) => Point;
  readonly parts?: readonly Part[];
  /** Loose parts ignore the carriage and move over the ground. */
  readonly apart?: boolean;
  /** Eyes ride the surface, stay upright on it, or hold still while it turns underneath. */
  readonly eyes?: "ride" | "level" | "held";
  /** The way it is going: 1 right, -1 left. */
  readonly way?: 1 | -1;
}

const fraction = (u: number) => u - floor(u);
const ease = (v: number) => v * v * (3 - 2 * v);
/** Quick down, slow up. 1 is raised and -1 is lowered. */
const stroke = (u: number) => {
  const v = fraction(u);
  return v < 0.4 ? cos((v / 0.4) * Math.PI) : -cos(((v - 0.4) / 0.6) * Math.PI);
};
/** Slides back under the body at a steady speed, then swings ahead. */
function footfall(u: number, stride: number, lift: number, planted = 0.56): Point {
  const v = fraction(u);
  if (v < planted) return [stride * (0.5 - v / planted), 0];
  const w = (v - planted) / (1 - planted);
  return [stride * (ease(w) - 0.5), -lift * sin(Math.PI * w)];
}

// Limbs. Coordinates run from the hip to the tip.

type Bone = readonly [hipX: number, hipY: number, tipX: number, tipY: number];
const ends = ([a, b, c, d]: Bone) => ({ hip: [a, b] as const, tip: [c, d] as const });
const outward = ([a, , c]: Bone) => (c >= a ? 1 : -1);

/** Walks. A negative stride travels left. */
export const leg = (bone: Bone, phase = 0, stride = 11, lift = 9): Limb => ({
  ...ends(bone),
  planted: true,
  move: (u) => {
    const [dx, dy] = footfall(u + phase, stride, lift);
    return { dx, dy };
  },
});
/** Swings like a pendulum. */
export const arm = (bone: Bone, swing: number, phase = 0, beats = 1): Limb => ({
  ...ends(bone),
  move: (u) => ({ turn: swing * sin(tau * (u * beats + phase)) }),
});
/** Beats down fast and recovers slowly. */
export const wing = (bone: Bone, swing: number, phase = 0, beats = 1): Limb => ({
  ...ends(bone),
  move: (u) => ({ turn: -outward(bone) * swing * stroke(u * beats + phase) }),
});
/** Splays out on landing and folds in the air. Goes with `hop`. */
export const flop = (bone: Bone, swing: number, push = 0.34): Limb => ({
  ...ends(bone),
  move: (u) => {
    const v = fraction(u);
    const press =
      v < push ? sin((v / push) * Math.PI) : -0.6 * sin(((v - push) / (1 - push)) * Math.PI);
    return { turn: outward(bone) * swing * press };
  },
});
/** Slides along its own length, like a piston. */
export const piston = (bone: Bone, reach: number, phase = 0, beats = 1): Limb => {
  const [a, b, c, d] = bone;
  const long = hypot(c - a, d - b);
  return {
    ...ends(bone),
    move: (u) => {
      const push = (reach * sin(tau * (u * beats + phase))) / long;
      return { dx: (c - a) * push, dy: (d - b) * push };
    },
  };
};

/** Keeps a stretch of the body out of its neighbors' way. */
export const brace = (bone: Bone): Limb => ({ ...ends(bone), move: () => ({}) });

// Spines, listed from head to tail.

/** A wave travels down the body and grows toward the tail. */
export const wriggle = (points: readonly Point[], size: number, waves = 1, head = 0.25): Spine => ({
  points,
  move: (s, u) => [0, size * (head + (1 - head) * s) * sin(tau * (u - waves * s))],
});
/** Each stretch of belly lifts and lands in turn, like a caterpillar. */
export const creep = (
  points: readonly Point[],
  stride: number,
  lift: number,
  lag = 0.8,
): Spine => ({
  points,
  upright: true,
  move: (s, u) => {
    const phase = tau * (u - lag * s);
    return [(stride / 2) * cos(phase), -lift * max(0, sin(phase))];
  },
});

// Bends.

/** Lifts one side's feet, then the other's, and leaves the middle hanging. */
export const shuffle =
  (stride = 4.5, lift = 8.5) =>
  (x: number, y: number, u: number, { body }: Stage): Point => {
    const rise = (body.bottom - y) / (body.bottom - body.top);
    const side = (2 * x - body.left - body.right) / (body.right - body.left);
    const phase = tau * u + (side > 0 ? Math.PI : 0);
    const foot = max(0, 1 - rise * 1.7) ** 1.3 * min(1, abs(side) * 2);
    return [foot * stride * cos(phase), -foot * lift * max(0, sin(phase))];
  };
/** Draws the rim in and lets it out, with a twist on the way. */
export const breathe =
  (size: number, twist = 0, beats = 1) =>
  (x: number, y: number, u: number, { center }: Stage): Point => {
    const px = x - center[0];
    const py = y - center[1];
    const wave = sin(tau * u * beats) * min(1, hypot(px, py) / 30);
    const grow = 1 + size * wave;
    const a = twist * wave;
    return [grow * (px * cos(a) - py * sin(a)) - px, grow * (px * sin(a) + py * cos(a)) - py];
  };

// Carriages.

/** Rolls a convex outline without slipping. */
function wheel({ outline, center }: Stage) {
  const steps = 720;
  const height = new Float64Array(steps + 1);
  const travel = new Float64Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * tau;
    let low = -Infinity;
    for (const [x, y] of outline)
      low = max(low, (x - center[0]) * sin(angle) + (y - center[1]) * cos(angle));
    height[i] = low;
    if (i) travel[i] = travel[i - 1]! + ((low + height[i - 1]!) / 2) * (tau / steps);
  }
  const read = (table: Float64Array, angle: number) => {
    const at = fraction(angle / tau) * steps;
    const i = floor(at);
    return table[i]! + (table[min(steps, i + 1)]! - table[i]!) * (at - i);
  };
  return {
    height: (angle: number) => read(height, angle),
    travel: (angle: number) => floor(angle / tau) * travel[steps]! + read(travel, angle),
  };
}

const onWheel = (stage: Stage, height: number) => stage.ground - stage.center[1] - height;

/**
 * Rolls on its own outline, one turn a stride. It climbs onto each corner
 * slowly, falls off it fast and thuds. More lope means closer to stalling.
 */
export const roll =
  (way: 1 | -1 = 1, lope = 1, thud = 1, slip = 0.55): Carriage =>
  (stage) => {
    const { height, travel } = wheel(stage);
    const steps = 720;
    const heights = Array.from({ length: steps }, (_, i) => height((way * i * tau) / steps));
    const tall = max(...heights);
    const mean = heights.reduce((sum, h) => sum + h, 0) / steps;
    const times = [0];
    for (const h of heights)
      times.push(times.at(-1)! + 1 / Math.sqrt(1 + (4 * lope * (tall - h)) / mean));
    const total = times[steps]!;
    // Every corner that lands kicks a stiff spring.
    const squashes = new Float64Array(steps + 1);
    let press = 0;
    let speed = 0;
    for (let i = 0; i < steps * 3; i++) {
      const at = i % steps;
      const around = (k: number) => heights[(at + k + steps) % steps]!;
      const corner = max(0, around(1) - 2 * around(0) + around(-1));
      const dt = (times[at + 1]! - times[at]!) / total;
      speed += corner * thud * 9 - (press * 1500 + speed * 24) * dt;
      press += speed * dt;
      squashes[at + 1] = press;
    }
    squashes[0] = press;
    const whole = travel(tau);
    return (u) => {
      const time = fraction(u) * total;
      let low = 0;
      let high = steps;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (times[middle]! <= time) low = middle;
        else high = middle;
      }
      const part = (time - times[low]!) / (times[low + 1]! - times[low]!);
      const angle = (way * (low + part) * tau) / steps;
      return {
        angle,
        x: slip * (travel(angle) - way * fraction(u) * whole),
        y: onWheel(stage, height(angle)),
        squash: max(-0.8, min(0.8, squashes[low]! + (squashes[low + 1]! - squashes[low]!) * part)),
        pivot: stage.center,
        foot: stage.ground,
      };
    };
  };

/** Tips from corner to corner, the way you walk a wardrobe across a room. */
export const waddle =
  (swing: number, { way = 1, step = 2, lean = 0, bounce = 0.25 } = {}): Carriage =>
  (stage) => {
    const { height, travel } = wheel(stage);
    return (u) => {
      const wave = sin(tau * u);
      const angle = lean + swing * (wave + 0.12 * sin(tau * 3 * u));
      return {
        angle,
        x: 0.8 * (travel(angle) - travel(lean)) - way * step * sin(tau * 2 * u),
        y: onWheel(stage, height(angle)),
        squash: bounce * cos(tau * 2 * u),
        pivot: stage.center,
        foot: stage.ground,
      };
    };
  };

/**
 * Bounds along without a rest. `spin` is the share of a turn made in each
 * flight, and `skip` scales the height of successive bounds.
 */
export const hop =
  (
    height: number,
    {
      way = 1,
      push = 0.34,
      crouch = 1,
      ahead = 6,
      spin = 0,
      lean = 0.1,
      skip = [1] as readonly number[],
    } = {},
  ): Carriage =>
  (stage) => {
    const round = wheel(stage);
    return (u) => {
      const index = floor(u);
      const v = fraction(u);
      const strength = skip[((index % skip.length) + skip.length) % skip.length]!;
      const down = v < push;
      const w = down ? v / push : (v - push) / (1 - push);
      const base = way * tau * spin * (index + (down ? 0 : ease(w)));
      const angle = base + way * lean * (down ? -cos(Math.PI * w) : cos(Math.PI * w));
      const air = down ? 0 : 4 * height * strength * w * (1 - w);
      const y = onWheel(stage, round.height(base)) - air;
      return {
        angle,
        x: way * ahead * (down ? 0.5 - w : ease(w) - 0.5),
        y,
        squash: down
          ? crouch * (0.35 + 0.65 * strength) * sin(Math.PI * w)
          : -0.42 * crouch * strength * abs(1 - 2 * w) ** 1.5 * min(1, 8 * w, 8 * (1 - w)),
        pivot: stage.center,
        foot: stage.ground - air,
      };
    };
  };

/** Steps from foot to foot, rising over each one. */
export const stroll =
  ({ bob = 2.6, sway = 1.6, tilt = 0.1, lean = 0, press = 0.16 } = {}): Carriage =>
  (stage) =>
  (u) => {
    const step = tau * u;
    return {
      x: sway * sin(step),
      y: -bob * abs(sin(step)),
      angle: lean + tilt * sin(step),
      squash: press * cos(step * 2),
      pivot: [(stage.body.left + stage.body.right) / 2, stage.body.bottom],
    };
  };

/** Weightless. Rises on each beat and wanders over the whole loop. */
export const fly =
  ({
    way = 1,
    lift = 3,
    height = 3,
    drift = 4,
    bank = 0.12,
    surge = 0,
    pump = 0.12,
    pitch = 0,
    turns = 0,
  } = {}): Carriage =>
  (stage) =>
  (u, t) => {
    const beat = tau * u;
    return {
      x: drift * sin(tau * t) + way * surge * (sin(beat) - 0.3 * sin(beat * 2)),
      y: -height + lift * cos(beat - 0.2) + drift * 0.45 * sin(tau * 2 * t + 1),
      angle: way * (tau * turns * u) + bank * sin(tau * t + 0.9) + way * pitch * sin(beat + 0.6),
      squash: pump * sin(beat),
      pivot: stage.center,
      foot: stage.center[1],
    };
  };

/** A carriage written out by hand. */
export const path =
  (move: (u: number, t: number, stage: Stage) => Partial<Step>): Carriage =>
  (stage) =>
  (u, t) => ({ x: 0, y: 0, angle: 0, squash: 0, pivot: stage.center, ...move(u, t, stage) });

// Loose parts.

export const middle = (box: Box): Point => [(box.left + box.right) / 2, (box.top + box.bottom) / 2];

/** Drops to the ground and bounces back up to where it was painted. */
export const dribble =
  (phase = 0, { beats = 1, way = 1, x = 0, over = 0 } = {}): Part =>
  (box, stage) => {
    const drop = stage.ground - box.bottom;
    return (u) => {
      const v = fraction(u * beats + phase);
      const up = 4 * v * (1 - v);
      return { x: x * cos(tau * v), y: drop - (drop + over) * up, angle: way * tau * v };
    };
  };
/** Goes up, turns over and comes back to the hand that threw it. */
export const toss =
  (height: number, phase = 0, { beats = 1, spin = 1, x = 0, hold = 0.3 } = {}): Part =>
  () =>
  (u) => {
    const v = fraction(u * beats + phase);
    if (v < hold) return { y: 3 * sin((v / hold) * Math.PI) };
    const w = (v - hold) / (1 - hold);
    return { x: x * sin(tau * w), y: -4 * height * w * (1 - w), angle: tau * spin * ease(w) };
  };
/** Circles a point, counting from where it was painted. */
export const orbit =
  (turns = 1, around: Point = [0, 0], spin = 0): Part =>
  (box) => {
    const [x, y] = middle(box);
    const dx = x - around[0];
    const dy = y - around[1];
    return (u) => {
      const a = tau * turns * u;
      return {
        x: dx * cos(a) - dy * sin(a) - dx,
        y: dx * sin(a) + dy * cos(a) - dy,
        angle: tau * spin * u,
      };
    };
  };
/** Rolls over the ground, spinning in place as the ground goes by. */
export const trundle =
  (turns = 1, sway = 3, phase = 0): Part =>
  (box, stage) =>
  (u) => ({
    x: sway * sin(tau * (u + phase)),
    y: stage.ground - box.bottom,
    angle: tau * turns * u,
  });
/** A part that walks like a foot. */
export const pace =
  (phase = 0, stride = 9, lift = 8, tip = 0.25): Part =>
  () =>
  (u) => {
    const [x, y] = footfall(u + phase, stride, lift);
    return { x, y, angle: (Math.sign(stride) * tip * y) / max(1, lift) };
  };
/** Follows the body a moment late. */
export const trail =
  (x: number, y: number, phase = 0, turn = 0, beats = 1): Part =>
  () =>
  (u) => ({
    x: x * sin(tau * (u * beats + phase)),
    y: y * cos(tau * (u * beats + phase)),
    angle: turn * sin(tau * (u * beats + phase) - 0.7),
  });
export const custom =
  (move: (u: number, t: number, box: Box, stage: Stage) => PartStep): Part =>
  (box, stage) =>
  (u, t) =>
    move(u, t, box, stage);

// Putting it together.

const smooth = (v: number) => ease(max(0, min(1, v)));

function limbWarp(limbs: readonly Limb[]) {
  const bones = limbs.map(({ hip, tip }) => {
    const x = tip[0] - hip[0];
    const y = tip[1] - hip[1];
    return { x, y, square: x * x + y * y };
  });
  return (moves: readonly { dx: number; dy: number; turn: number }[], x: number, y: number) => {
    // Each pixel belongs to the limb it is nearest to, more so toward the tip.
    const near = bones.map((bone, i) => {
      const [hx, hy] = limbs[i]!.hip;
      const along = ((x - hx) * bone.x + (y - hy) * bone.y) / bone.square;
      const on = max(0, min(1, along));
      return { along, away: hypot(x - hx - bone.x * on, y - hy - bone.y * on) };
    });
    const closest = min(...near.map(({ away }) => away));
    let sum = 0;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < limbs.length; i++) {
      const { along, away } = near[i]!;
      const share = exp(-(away * away - closest * closest) / 24);
      sum += share;
      const ramp = smooth(along * 1.05);
      if (!ramp) continue;
      const move = moves[i]!;
      const [hx, hy] = limbs[i]!.hip;
      const a = move.turn * ramp;
      const px = x - hx;
      const py = y - hy;
      dx += share * (px * cos(a) - py * sin(a) - px + move.dx * ramp);
      dy += share * (px * sin(a) + py * cos(a) - py + move.dy * ramp);
    }
    return [dx / sum, dy / sum] as const;
  };
}

function spineWarp({ points, move, upright }: Spine) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(
      lengths[i - 1]! + hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]),
    );
  const long = lengths.at(-1)!;
  const count = 24;
  const knots = Array.from({ length: count + 1 }, (_, k) => {
    const s = k / count;
    const i = min(
      points.length - 1,
      max(
        1,
        lengths.findIndex((l) => l >= s * long - 1e-6),
      ),
    );
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    const span = lengths[i]! - lengths[i - 1]!;
    const v = (s * long - lengths[i - 1]!) / span;
    return {
      s,
      x: ax + (bx - ax) * v,
      y: ay + (by - ay) * v,
      tx: (bx - ax) / span,
      ty: (by - ay) / span,
    };
  });
  const spread = 2 * max(4, long / 12) ** 2;
  return (u: number, t: number) => {
    const offsets = knots.map(({ s, tx, ty }) => {
      const [along, across] = move(s, u, t);
      return upright ? [along, across] : [along * tx - across * ty, along * ty + across * tx];
    });
    return (x: number, y: number) => {
      const away = knots.map((knot) => (x - knot.x) ** 2 + (y - knot.y) ** 2);
      const closest = min(...away);
      let sum = 0;
      let dx = 0;
      let dy = 0;
      for (let k = 0; k <= count; k++) {
        const share = exp((closest - away[k]!) / spread);
        sum += share;
        dx += share * offsets[k]![0]!;
        dy += share * offsets[k]![1]!;
      }
      return [dx / sum, dy / sum] as const;
    };
  };
}

export interface Frame {
  /** Carries a point of the still into this frame. Layer 0 is the body. */
  readonly place: (layer: number, x: number, y: number) => Point;
  readonly step: Step;
  readonly rise: Point;
}

/** Measures a gait against a character and returns its frames. */
export function rehearse(gait: Gait, stage: Stage): Path<Frame> {
  const carriage = gait.carriage(stage);
  const limbs = gait.limbs ?? [];
  const warpLimbs = limbs.length ? limbWarp(limbs) : undefined;
  const warpSpine = gait.spine ? spineWarp(gait.spine) : undefined;
  const parts = stage.parts.map((box, i) => gait.parts?.[i % gait.parts.length]?.(box, stage));
  const centers = stage.parts.map(middle);
  return (u, t) => {
    const step = carriage(u, t);
    const [pivotX, pivotY] = step.pivot ?? stage.center;
    const c = cos(step.angle);
    const s = sin(step.angle);
    const wide = 1 + 0.24 * step.squash;
    const tall = 1 - 0.23 * step.squash;
    const foot = step.foot ?? stage.ground + step.y;
    const midX = pivotX + step.x;
    const carry = (x: number, y: number): Point => {
      const px = x - pivotX;
      const py = y - pivotY;
      return [
        midX + (px * c - py * s) * wide,
        foot + (px * s + py * c + pivotY + step.y - foot) * tall,
      ];
    };
    const settle = ([x, y]: Point): Point => {
      const px = (x - midX) / wide;
      const py = (y - foot) / tall + foot - pivotY - step.y;
      return [px * c + py * s + pivotX, py * c - px * s + pivotY];
    };
    const moves = limbs.map((limb) => {
      const { dx = 0, dy = 0, turn = 0 } = limb.move(u, t);
      if (!limb.planted) return { dx, dy, turn };
      const [x, y] = settle([limb.tip[0] + dx, limb.tip[1] + dy]);
      return { dx: x - limb.tip[0], dy: y - limb.tip[1], turn };
    });
    const bend = warpSpine?.(u, t);
    const poses = parts.map((part) => part?.(u, t) ?? {});
    return {
      step,
      rise: [step.x, step.y],
      place: (layer, x, y) => {
        if (!layer) {
          const [ax, ay] = warpLimbs?.(moves, x, y) ?? [0, 0];
          const [bx, by] = bend?.(x, y) ?? [0, 0];
          const [cx, cy] = gait.bend?.(x, y, u, stage) ?? [0, 0];
          return carry(x + ax + bx + cx, y + ay + by + cy);
        }
        const pose = poses[layer - 1]!;
        const [cx, cy] = centers[layer - 1]!;
        const { angle = 0, grow = 1 } = pose;
        const px = (x - cx) * grow;
        const py = (y - cy) * grow;
        const qx = cx + (pose.x ?? 0) + px * cos(angle) - py * sin(angle);
        const qy = cy + (pose.y ?? 0) + px * sin(angle) + py * cos(angle);
        return gait.apart ? [qx, qy] : carry(qx, qy);
      },
    };
  };
}
