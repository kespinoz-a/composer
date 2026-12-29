// How each painted character gets around, worked out one at a time from its
// outline: legs walk, rims roll, shells clap, boats sail and springs spring.
// Coordinates come from thread-characters.webp, so check them if it changes.

import {
  arm,
  brace,
  breathe,
  creep,
  custom,
  dart,
  dribble,
  flop,
  fly,
  hop,
  leg,
  middle,
  orbit,
  pace,
  path,
  roll,
  shuffle,
  stroll,
  toss,
  trail,
  trundle,
  waddle,
  wing,
  wriggle,
  type Gait,
  type Point,
} from "./characterGait";
import type { LegacyShape, Silhouette } from "./threadCharacterArt";

const { sin, cos, abs, max, PI } = Math;
const tau = PI * 2;

/** Walks a square around the center, a corner a stride, without quite stopping at any. */
function around(u: number, [x, y]: Point) {
  const a = (tau / 4) * (u - 0.13 * sin(tau * u));
  const pinch = 1 - 0.12 * abs(sin(PI * u));
  return { x: pinch * (x * cos(a) - y * sin(a)) - x, y: pinch * (x * sin(a) + y * cos(a)) - y };
}

/** Leans the way the wave is going and curls over a moment after the one ahead. */
const crest = ([a, b, c, d]: readonly [number, number, number, number], late: number) => ({
  hip: [a, b] as const,
  tip: [c, d] as const,
  move: (u: number) => ({ turn: 0.34 + 0.34 * sin(tau * (u - late)) }),
});

/** Curious, Playful and Watchful poses of each shape. */
export const gaits: Record<Silhouette, readonly [Gait, Gait, Gait]> = {
  Atoll: [
    // An egg of a wheel. It heaves itself over the narrow end every turn.
    { beat: 1.55, carriage: roll(1.6) },
    // Somersaults from side to side of its triangle, one side a bound.
    { beat: 0.62, every: 3, carriage: hop(9, { spin: 1 / 3 }) },
    // Teeters along on its narrow end like a top that never falls.
    { beat: 1.05, carriage: waddle(0.42, { step: 3 }) },
  ],
  Flint: [
    // A pogo stick that opens like an umbrella each time it lands.
    {
      beat: 0.66,
      carriage: hop(13, { ahead: 5 }),
      limbs: [
        flop([-2, 24, -28, -19], 0.3),
        flop([0, 24, 9, -27], 0.1),
        flop([0, 24, 28, -10], 0.3),
      ],
    },
    // A paper crane. Two blades beat and the red one is its neck.
    {
      beat: 0.62,
      carriage: fly({ lift: 4.5, surge: 2, pitch: 0.06 }),
      limbs: [
        wing([-11, 18, -23, -21], 0.3),
        wing([-9, 18, 3, -26], 0.3),
        arm([-6, 20, 28, -1], 0.16, 0.1),
      ],
    },
    // Snaps along on its lower blade like a beak that pulls it forward.
    {
      beat: 0.78,
      carriage: path((u) => ({
        x: -4.5 * cos(tau * u),
        y: -3.4 * max(0, sin(tau * u)),
        angle: -0.1 * sin(tau * u + 0.7),
      })),
      limbs: [
        wing([-22, 8, 1, -27], 0.22, 0.06),
        wing([-22, 9, 27, -2], 0.34),
        wing([-22, 12, 22, 23], -0.12),
      ],
    },
  ],
  Spore: [
    // Power walks. The arms pump and the top bobs after them.
    {
      beat: 0.9,
      carriage: stroll({ bob: 3, tilt: 0.12 }),
      limbs: [
        leg([-12, 8, -18, 28], 0, 10, 8),
        leg([12, 8, 14, 25], 0.5, 10, 8),
        arm([-12, 4, -26, -6], 0.55, 0.2),
        arm([14, 4, 27, -5], 0.55, 0.2),
        arm([0, 0, 0, -26], 0.2, 0.35),
      ],
    },
    // Cartwheels over its own knobs.
    { beat: 1.5, carriage: roll(1.8, 1.2) },
    // Breaststroke. Two arms reach out ahead and sweep back together.
    {
      beat: 0.95,
      carriage: fly({ surge: 4.5, lift: 2, height: 1, drift: 2, pump: 0.3 }),
      limbs: [
        wing([0, 0, 25, -16], -0.4),
        wing([0, 8, 22, 20], 0.4),
        wing([-6, -4, -5, -23], -0.25),
      ],
    },
  ],
  Eddy: [
    // Chomps its way along.
    {
      beat: 0.52,
      carriage: path((u) => ({
        x: -2.2 * sin(tau * u),
        y: -2.4 * abs(sin(PI * u)),
        angle: 0.07 * sin(tau * u),
      })),
      limbs: [wing([-14, 0, 20, -20], 0.36), wing([-14, 4, 28, -2], -0.36)],
    },
    // Rolls, and drops through its own gap once a turn.
    { beat: 1.5, carriage: roll(1.5, 1.3) },
    // A hungry fish. Every gulp pulls it ahead.
    {
      beat: 1,
      carriage: fly({ surge: 5, lift: 2.5, drift: 2, pitch: 0.14, pump: 0.12 }),
      limbs: [
        wing([-8, -20, 26, 9], 0.36),
        wing([-16, 14, 20, 24], -0.36),
        brace([-22, -10, -22, 8]),
      ],
    },
  ],
  Switch: [
    // A folded spring. It flattens, fires and flies.
    {
      beat: 0.78,
      carriage: hop(12, { crouch: 1.6, push: 0.42, lean: 0.16 }),
      limbs: [flop([-16, -10, 26, -27], 0.3, 0.42), flop([-16, 16, 24, 18], -0.12, 0.42)],
    },
    // A lightning bolt that zigzags on its point.
    {
      beat: 0.56,
      carriage: path((u) => ({
        x: -4 * sin(tau * 2 * u),
        y: -4.5 * abs(sin(tau * u)),
        angle: 0.24 * cos(tau * u),
        squash: 0.3 * cos(tau * 2 * u),
      })),
      spine: {
        points: [
          [0, -28],
          [0, 0],
          [6, 28],
        ],
        upright: true,
        move: (s, u) => [5 * sin(tau * (u - 0.5 * s)) * (1 - s), 0],
      },
    },
    // An accordion. The back end closes up, then the front end opens out ahead.
    {
      beat: 0.9,
      carriage: path((u) => ({ y: -1.5 + 1.5 * cos(tau * u) })),
      spine: {
        points: [
          [28, 0],
          [0, 0],
          [-28, 0],
        ],
        upright: true,
        move: (s, u) => [
          (s - 0.5) * 17 * (0.5 - 0.5 * cos(tau * u)),
          -9 * sin(PI * s) * (0.5 - 0.5 * cos(tau * (u - 0.08))) -
            6 * (s * max(0, sin(tau * u)) + (1 - s) * max(0, -sin(tau * u))),
        ],
      },
    },
  ],
  Pip: [
    // Rocks along on its belly while the ball rolls from horn to horn.
    {
      beat: 1.1,
      carriage: waddle(0.5, { step: 3 }),
      parts: [
        custom((u) => ({
          x: 9 * sin(tau * u - 0.5),
          y: 5 - 6 * sin(tau * u - 0.5) ** 2,
          angle: 1.5 * sin(tau * u - 0.5),
        })),
      ],
    },
    // Skips along and throws the ball up on every bound.
    {
      beat: 0.72,
      carriage: hop(7, { lean: 0.16 }),
      parts: [toss(17, 0.02, { hold: 0.3 })],
    },
    // With the ball in its lap it makes a wheel, and the ball rattles as it goes.
    {
      beat: 1.75,
      carriage: roll(1.8, 1.4),
      parts: [
        custom((u) => ({ x: 2.5 * sin(tau * 2 * u), y: 2.5 * cos(tau * 3 * u), angle: -tau * u })),
      ],
    },
  ],
  Trellis: [
    // Cross-country skis. One long stride, then the other.
    {
      beat: 0.95,
      carriage: stroll({ bob: 2, tilt: 0.07, sway: 2.5 }),
      limbs: [leg([18, -26, -26, 27], 0, 10, 7), leg([28, -16, -8, 28], 0.3, 10, 7)],
      parts: [trail(-3, 4, 0.4, 0.3)],
    },
    // Walks on stilts with its hat hurrying behind.
    {
      beat: 0.8,
      carriage: stroll({ bob: 2, tilt: 0.12, sway: 3 }),
      limbs: [leg([-14, -22, -10, 22], 0, 9, 11), leg([3, -22, 6, 28], 0.5, 9, 11)],
    },
    // A raft of slabs. The bottom slides ahead, the top catches up, then the hat.
    {
      beat: 1.05,
      carriage: path((u) => ({ y: -3 * max(0, cos(tau * u)), angle: 0.05 * sin(tau * u) })),
      spine: {
        points: [
          [0, 18],
          [0, 2],
          [0, -18],
        ],
        upright: true,
        move: (s, u) => [7 * dart(u - 0.42 * s), -5 * s * max(0, sin(tau * (u - 0.3)))],
      },
    },
  ],
  Hush: [
    // Trots on three corners.
    {
      beat: 0.78,
      carriage: stroll({ bob: 3.2, tilt: 0.09 }),
      limbs: [
        leg([-6, -4, -24, 14], 0, 11, 9),
        leg([-2, 0, -9, 27], 0.42, 11, 9),
        leg([10, -8, 28, 8], 0.72, 11, 9),
      ],
    },
    // A chicken. The legs run ahead and the head bobs after them.
    {
      beat: 0.72,
      carriage: stroll({ bob: 2.4, tilt: 0.08, sway: 1 }),
      limbs: [
        leg([1, 6, 0, 28], 0, 9, 8),
        leg([9, 2, 21, 21], 0.5, 9, 8),
        {
          hip: [6, -8],
          tip: [-23, -10],
          move: (u) => ({
            dx: 5 * dart(2 * u),
            dy: 1.5 * cos(tau * 2 * u),
          }),
        },
      ],
    },
    // A manta ray. Both fins sweep and the tail drags after.
    {
      beat: 1.3,
      carriage: fly({ lift: 4.5, surge: 2.5, bank: 0.14, pitch: 0.07 }),
      limbs: [
        wing([2, -6, -20, -20], 0.5),
        wing([2, -2, -27, 2], 0.45, -0.08),
        arm([10, 2, 12, 24], 0.35, 0.55),
      ],
    },
  ],
  Knot: [
    // Goes end over end, big ring over small.
    { beat: 1.6, carriage: roll(1.9, 1.3) },
    // Two wheels and no bicycle. Front ring up, back ring up.
    {
      beat: 0.62,
      carriage: path((u) => ({
        angle: -0.3 * sin(tau * u),
        y: -2 - 2.6 * cos(tau * 2 * u),
        x: 2.4 * sin(tau * 2 * u),
      })),
      spine: creep(
        [
          [26, -4],
          [0, 0],
          [-26, 4],
        ],
        5,
        4,
        0.5,
      ),
    },
    // All hips. The top counters whatever the bottom does.
    {
      beat: 1.05,
      carriage: waddle(0.2, { step: 3 }),
      spine: {
        points: [
          [0, -28],
          [0, 28],
        ],
        upright: true,
        move: (s, u) => [9 * sin(tau * u - 1) * (0.55 - s), 0],
      },
    },
  ],
  Sail: [
    // A pair of dividers pacing out a distance.
    {
      beat: 0.95,
      carriage: stroll({ bob: 4, tilt: 0.12, sway: 2.5 }),
      limbs: [leg([-3, -20, -26, 27], 0, 17, 10), leg([3, -20, 22, 28], 0.5, 17, 10)],
    },
    // Rides a scooter. One leg stands and the other kicks.
    {
      beat: 0.72,
      carriage: path((u) => ({
        x: 3.5 * dart(u),
        y: -1.2 - 1.2 * cos(tau * u),
        angle: 0.1 * sin(tau * u + 0.8),
      })),
      limbs: [
        leg([14, -20, -20, 6], 0, 20, 7),
        { hip: [16, -20], tip: [18, 28], planted: true, move: () => ({}) },
      ],
    },
    // Hops on its one leg with its arm out for balance.
    {
      beat: 0.74,
      carriage: hop(10, { lean: 0.14, ahead: 7 }),
      limbs: [flop([6, -16, -28, -18], 0.42), arm([10, -14, 2, 23], 0.18, 0.1)],
    },
  ],
  Pollen: [
    // Strides out on two arms and swings the rest.
    {
      beat: 0.92,
      carriage: stroll({ bob: 3.4, tilt: 0.13, sway: 2 }),
      limbs: [
        leg([-6, 6, -25, 18], 0, 13, 10),
        leg([2, 6, 8, 27], 0.5, 13, 10),
        arm([6, 0, 28, -1], 0.45, 0),
        arm([0, -4, 9, -27], 0.35, 0.5),
        arm([-6, -4, -23, -18], 0.45, 0),
      ],
    },
    // Cartwheels.
    { beat: 1.25, carriage: roll(1.6, 1.3) },
    // Tiptoes with its arms up, and a ripple runs round all five.
    {
      beat: 1.1,
      carriage: stroll({ bob: 2.4, tilt: 0.16, sway: 3 }),
      limbs: [
        leg([-4, 8, -17, 26], 0, 9, 9),
        leg([4, 8, 14, 27], 0.5, 9, 9),
        arm([6, 0, 28, -3], 0.4, 0.7),
        arm([0, -4, 0, -26], 0.28, 0.5),
        arm([-6, 0, -28, -7], 0.4, 0.3),
      ],
    },
  ],
  Breaker: [
    // A reef fish. The point at the back drives and the fins fold with it.
    {
      beat: 0.72,
      carriage: fly({ lift: 2, surge: 3, bank: 0.12, height: 2 }),
      spine: wriggle(
        [
          [28, 8],
          [4, 10],
          [-28, 8],
        ],
        9,
        0.7,
        0.05,
      ),
      limbs: [
        arm([-4, 6, 10, -25], 0.24, 0.1),
        arm([4, 6, 23, -18], 0.24, 0),
        arm([10, 8, 28, -6], 0.24, -0.1),
      ],
    },
    // A wave. It draws up, curls over and breaks to the right, again and again.
    {
      beat: 1.1,
      carriage: path((u) => ({
        x: 4.5 * sin(tau * u),
        y: -3 * max(0, sin(tau * u + 0.8)),
        squash: 0.34 * cos(tau * u + 0.5),
      })),
      limbs: [
        crest([-12, 14, -20, -20], 0.12),
        crest([0, 14, -7, -26], 0.06),
        crest([8, 16, 10, -28], 0),
      ],
    },
    // A hand on the loose. Three fingers reach out, grip and drag it along.
    {
      beat: 0.9,
      carriage: path((u) => ({
        x: 3 * dart(u + 0.25),
        y: -1.5 + 1.5 * cos(tau * 2 * u),
        angle: 0.09 * sin(tau * u),
      })),
      limbs: [
        arm([-12, -6, 27, -10], 0.24, 0.5),
        arm([-10, 2, 27, 7], 0.2, 0.3),
        leg([-8, 10, 20, 19], 0, 15, 11),
      ],
    },
  ],
  Crimp: [
    // A caterpillar with its head up. Humps travel along it the way it is going.
    {
      beat: 1,
      carriage: path((u) => ({ x: 2 * sin(tau * u), angle: 0.04 * sin(tau * u) })),
      spine: creep(
        [
          [-22, 10],
          [-14, -18],
          [-2, -14],
          [-6, 14],
          [6, 22],
          [20, 14],
          [24, -14],
        ],
        11,
        10,
        0.9,
      ),
    },
    // A slinky. The head throws itself over and the tail follows.
    {
      beat: 0.74,
      carriage: path((u) => ({
        x: 3 * sin(tau * u),
        y: -5 * max(0, sin(tau * u)),
        angle: 0.16 * sin(tau * u - 0.6),
      })),
      spine: creep(
        [
          [22, 20],
          [22, -12],
          [6, -14],
          [2, 14],
          [-10, 22],
          [-22, 8],
          [-18, -20],
        ],
        13,
        11,
        0.55,
      ),
    },
    // A cobra. The coils lift and slide ahead in turn and the head stays level.
    {
      beat: 1.05,
      carriage: path((u) => ({ x: 1.5 * sin(tau * u), y: -1 + cos(tau * 2 * u) })),
      spine: {
        points: [
          [0, -22],
          [8, -8],
          [-14, 2],
          [-14, 18],
          [0, 26],
          [22, 14],
        ],
        upright: true,
        move: (s, u) => [
          9 * (0.25 + s) * sin(tau * (u - 0.75 * s)),
          -6 * s * max(0, cos(tau * (u - 0.75 * s))),
        ],
      },
      eyes: "level",
    },
  ],
  Cairn: [
    // Log rolling. The lower stone slides and the upper one runs to stay on.
    {
      beat: 1,
      carriage: waddle(0.17, { step: 3 }),
      parts: [
        custom((u) => ({
          x: -8 * sin(tau * u),
          y: 1.5 - 5 * abs(sin(tau * u + 0.4)),
          angle: 0.5 * sin(tau * u + 0.3),
        })),
      ],
    },
    // Clogs. Stamp, stamp.
    {
      beat: 0.74,
      carriage: path((u) => ({
        y: -9 * max(0, sin(tau * u)),
        x: -5 * cos(tau * u),
        angle: -0.24 * max(0, sin(tau * u)),
        squash: 0.4 * max(0, -sin(tau * u)) ** 2,
      })),
      parts: [
        custom((u) => ({
          y: -11 * max(0, -sin(tau * u)) + 3,
          x: 5 * cos(tau * u),
          angle: 0.3 * max(0, -sin(tau * u)),
        })),
      ],
      apart: true,
    },
    // Vaults. The pale stone swings over the top each time the tall one lands.
    {
      beat: 1,
      carriage: hop(8, { lean: 0.2, push: 0.4 }),
      parts: [custom((u) => ({ y: -5 * abs(sin(PI * u)), angle: tau * u, x: 2 * sin(tau * u) }))],
    },
  ],
  Strata: [
    // Walks like a wardrobe, corner to corner.
    { beat: 0.95, carriage: waddle(0.24, { step: 4, bounce: 0.35 }) },
    // Shimmies. Every tooth goes the opposite way to the one above.
    {
      beat: 0.7,
      carriage: waddle(0.16, { step: 3 }),
      spine: {
        points: [
          [0, -28],
          [0, 28],
        ],
        upright: true,
        move: (s, u) => [7 * (1 - s) * sin(tau * (u - 0.75 * s) + 1), 0],
      },
    },
    // A mountain range on tiny feet.
    {
      beat: 0.46,
      carriage: stroll({ bob: 2, tilt: 0.07, sway: 1.4 }),
      limbs: [
        leg([-12, 2, -15, 14], 0, 11, 7),
        leg([6, 2, 5, 18], 0.5, 11, 7),
        arm([-12, 0, -14, -18], 0.14, 0.2),
        arm([4, 0, 4, -17], 0.14, 0.4),
        arm([16, 0, 20, -12], 0.14, 0.6),
      ],
    },
  ],
  Nova: [
    // Walks on the ends of its blades, hub upright.
    { beat: 1.7, carriage: roll(1.5, 1), eyes: "held" },
    // A propeller. It leans into the wind and flies.
    {
      beat: 0.66,
      carriage: fly({ turns: 1, lift: 0.8, drift: 6, height: 2, bank: 0, pump: 0 }),
      eyes: "held",
    },
    // Tips onto each blade, almost stalls, and falls onto the next.
    { beat: 2.6, carriage: roll(7, 1.6), eyes: "held" },
  ],
  Delta: [
    // Strolls on big flat feet.
    {
      beat: 1.05,
      carriage: stroll({ bob: 3, tilt: 0.13, sway: 2 }),
      limbs: [leg([-6, -10, -22, 20], 0, 15, 9), leg([6, -10, 16, 27], 0.5, 15, 9)],
    },
    // Runs. Both feet leave the ground.
    {
      beat: 0.54,
      carriage: path((u, _, { ground }) => ({
        y: -4 - 4 * cos(tau * 2 * u + 2.4),
        angle: 0.1 + 0.06 * sin(tau * u),
        squash: 0.16 * cos(tau * 2 * u - 0.4),
        pivot: [0, ground],
      })),
      limbs: [{ ...leg([-4, -10, -18, 18], 0, 24, 15) }, { ...leg([8, -10, 18, 28], 0.5, 24, 15) }],
    },
    // A squid. It opens slowly and claps shut to shoot ahead.
    {
      beat: 1.05,
      carriage: fly({ surge: 5.5, lift: 1.5, drift: 2, height: 1, pump: 0.18 }),
      limbs: [wing([16, -8, -26, -17], 0.42), wing([14, -2, -6, 24], -0.42)],
    },
  ],
  Curl: [
    // A party horn rolling home. The loose end flicks as it goes under.
    {
      beat: 1.45,
      carriage: roll(1.4, 1.2),
      limbs: [arm([-16, 20, 8, 28], 0.3, 0.1)],
    },
    // A snail. The tail stretches out behind, then hurries to catch up.
    {
      beat: 1.05,
      carriage: path((u) => ({
        x: 3.5 * dart(u),
        y: -1.5 * max(0, cos(tau * u)),
        angle: 0.13 * sin(tau * u + 0.9),
      })),
      limbs: [
        {
          hip: [10, 26],
          tip: [-25, 21],
          move: (u) => ({ dx: -6 * cos(tau * u + 0.6), dy: -7 * max(0, sin(tau * u + 0.6)) }),
        },
        brace([-20, -14, -21, 4]),
        brace([-21, 4, 4, 8]),
        brace([-10, -24, 26, -4]),
      ],
    },
    // Winds itself tight, then lets the spring roll it on.
    {
      beat: 1.9,
      carriage: roll(1.6, 1.2),
      bend: breathe(0.1, 0.5),
    },
  ],
  Gale: [
    // A hand fan that blows itself along, one blade after another.
    {
      beat: 0.9,
      carriage: hop(6, { push: 0.45, lean: 0.12 }),
      limbs: [
        flop([6, 24, -28, 4], 0.3, 0.45),
        flop([6, 24, -20, -14], 0.2, 0.45),
        flop([8, 24, -2, -27], 0.1, 0.45),
        flop([10, 26, 22, -26], 0.34, 0.45),
      ],
    },
    // Runs on its fingertips.
    {
      beat: 0.72,
      carriage: path((u) => ({
        y: -3 + 1.4 * cos(tau * 2 * u),
        angle: 0.42 + 0.05 * sin(tau * u),
      })),
      limbs: [
        arm([-22, 20, -14, -24], 0.1, 0.62),
        arm([-18, 18, 4, -20], 0.12, 0.5),
        arm([-18, 18, 18, -13], 0.13, 0.38),
        arm([-18, 18, 26, 3], 0.14, 0.26),
        leg([-18, 20, 21, 14], 0.14, 8, 7),
        leg([-18, 24, 18, 28], 0, 8, 7),
      ],
      eyes: "level",
    },
    // A peacock. It struts on its base and shakes the whole tail.
    {
      beat: 0.95,
      carriage: waddle(0.14, { step: 3 }),
      limbs: [
        arm([-16, 18, -22, -18], 0.22, 0),
        arm([-12, 18, -4, -24], 0.24, -0.12),
        arm([-8, 18, 14, -16], 0.26, -0.24),
        arm([-10, 24, 28, 8], 0.16, -0.36),
      ],
    },
  ],
  Lumen: [
    // A butterfly. Each leaf is a wing.
    {
      beat: 0.6,
      carriage: fly({ lift: 4.5, drift: 5, bank: 0.2 }),
      limbs: [wing([2, 20, -18, -14], 0.3)],
      parts: [
        custom((u) => {
          const v = u - Math.floor(u);
          const beat = v < 0.4 ? cos((v / 0.4) * PI) : -cos(((v - 0.4) / 0.6) * PI);
          return { angle: -0.36 * beat, x: 3 - 3.5 * beat, y: -1.5 * beat };
        }),
      ],
    },
    // Slippers. Slide the left, slide the right.
    {
      beat: 0.86,
      carriage: path((u) => ({
        x: 6 * sin(tau * u),
        y: -6 * max(0, cos(tau * u)),
        angle: 0.16 * cos(tau * u),
      })),
      parts: [
        custom((u) => ({
          x: -6 * sin(tau * u),
          y: 4 - 7 * max(0, -cos(tau * u)),
          angle: -0.2 * cos(tau * u),
        })),
      ],
      apart: true,
    },
    // Two fish chasing each other in a circle that rolls.
    {
      beat: 2,
      carriage: roll(0.6, 0.5),
      parts: [custom((u) => ({ x: 2.2 * sin(tau * 2 * u), y: 2.2 * cos(tau * 2 * u) }))],
    },
  ],
  Fluke: [
    // Ballet on one point, arms beating to keep it up there.
    {
      beat: 0.74,
      carriage: hop(8, { lean: 0.1, push: 0.3 }),
      limbs: [
        flop([-4, -4, -26, -18], 0.36, 0.3),
        flop([-4, 4, -27, 5], 0.24, 0.3),
        flop([6, -4, 28, -27], 0.36, 0.3),
        arm([0, 8, -4, 28], 0.2, 0.1),
      ],
    },
    // Sprints, with one arm high.
    {
      beat: 0.6,
      carriage: path((u, _, { ground }) => ({
        y: -3.5 - 3.5 * cos(tau * 2 * u + 2.4),
        angle: 0.12 + 0.07 * sin(tau * u),
        pivot: [0, ground],
      })),
      limbs: [
        leg([-6, 6, -14, 28], 0, 22, 13),
        leg([0, 6, 16, 18], 0.5, 22, 13),
        arm([-6, -2, -16, -27], 0.45, 0.25),
        arm([2, -2, 27, -3], 0.4, 0.75),
      ],
    },
    // Scuttles like a crab, ears bouncing.
    {
      beat: 0.5,
      carriage: stroll({ bob: 2.4, tilt: 0.07, sway: 2 }),
      limbs: [
        leg([-6, 4, -26, 15], 0, 13, 8),
        leg([4, 4, 27, 17], 0.5, 13, 8),
        arm([-6, 0, -16, -14], 0.24, 0.3),
        arm([0, 0, 4, -21], 0.22, 0.5),
      ],
    },
  ],
  Relay: [
    // Loops the loop.
    {
      beat: 1.9,
      carriage: path((u) => {
        const a = tau * (u + 0.09 * sin(tau * u));
        return { angle: -a, x: 12 * sin(a + PI / 4), y: 12 * cos(a + PI / 4) - 4 };
      }),
      parts: [trail(1.5, 1, 0, 0.14, 3)],
      eyes: "ride",
    },
    // A rocket climbing away to the right on a flickering tail.
    {
      beat: 0.9,
      carriage: path((u) => ({
        x: 5 * dart(u) + 1.5 * sin(tau * 2 * u),
        y: -4 * dart(u) + 3 * sin(tau * 2 * u),
        angle: 1.3 + 0.2 * cos(tau * 2 * u),
      })),
      limbs: [arm([0, 0, 6, 27], 0.3, 0, 3)],
      eyes: "level",
    },
    // Swoops low, climbs, and tips over the top again.
    {
      beat: 1.3,
      carriage: path((u) => ({
        x: 5 * sin(tau * u - 1.2),
        y: 9 * sin(tau * u) - 1,
        angle: 0.42 * cos(tau * u),
        squash: -0.2 * cos(tau * u),
      })),
      limbs: [arm([-6, 0, -27, -5], 0.24, 0, 3)],
    },
  ],
  Prism: [
    // Tumbles face to face. Thud, thud, thud.
    { beat: 2.1, carriage: roll(3, 2.2) },
    // Skips along and turns one face in every bound.
    { beat: 0.6, every: 6, carriage: hop(8, { spin: 1 / 6, lean: 0.06 }) },
    // Balances on each corner before it lets go.
    { beat: 3.1, carriage: roll(14, 2.6) },
  ],
  Cove: [
    // Reaches out with one end, then drags the other up to it.
    {
      beat: 0.95,
      carriage: path((u) => ({ x: 4 * sin(tau * u), angle: 0.12 * sin(tau * u + 0.6) })),
      limbs: [arm([-8, -22, 27, -6], 0.42, 0.1), leg([-14, 10, 16, 24], 0, 15, 9)],
    },
    // Swims right with a flutter kick.
    {
      beat: 0.6,
      carriage: fly({ surge: 1.6, lift: 1.6, drift: 5, bank: 0.12 }),
      limbs: [arm([14, -16, -22, -16], 0.36, 0), arm([14, 14, -26, 20], 0.36, 0.5)],
    },
    // A bow-legged cowboy.
    {
      beat: 1.05,
      carriage: stroll({ bob: 3, tilt: 0.17, sway: 4 }),
      limbs: [leg([-14, -8, -16, 27], 0, 11, 11), leg([14, -8, 18, 22], 0.5, 11, 11)],
    },
  ],
  Scallop: [
    // Real scallops do this: clap the shell shut and shoot off.
    {
      beat: 0.9,
      carriage: fly({ lift: 5.5, surge: 2.5, pump: 0.25, height: 2 }),
      limbs: [
        wing([-4, 20, -27, -8], -0.36),
        wing([-3, 18, -16, -20], -0.24),
        wing([-1, 18, -1, -27], -0.02),
        wing([3, 18, 14, -21], -0.24),
        wing([4, 20, 27, -9], -0.36),
      ],
    },
    // A hermit crab in a hurry, shell wobbling a beat behind.
    {
      beat: 0.6,
      carriage: waddle(0.15, { step: 4, bounce: 0.4 }),
      limbs: [
        arm([-12, 20, -20, -22], 0.18, -0.2),
        arm([-8, 18, -2, -26], 0.2, -0.25),
        arm([-4, 18, 14, -18], 0.22, -0.3),
        arm([-2, 20, 23, -4], 0.24, -0.35),
        arm([-4, 24, 24, 10], 0.24, -0.4),
      ],
    },
    // Walks on its lowest fingers and fans the rest.
    {
      beat: 0.9,
      carriage: path((u) => ({ y: -2.4 + 1.6 * cos(tau * 2 * u), angle: 0.05 * sin(tau * u) })),
      limbs: [
        leg([-16, 12, -18, 27], 0, 9, 7),
        leg([-2, 16, 23, 24], 0.5, 11, 8),
        arm([-6, 12, 26, 6], 0.18, 0.3),
        arm([-8, 8, 16, -10], 0.18, 0.15),
        arm([-10, 6, 6, -20], 0.16, 0),
        arm([-14, 6, -8, -25], 0.14, -0.15),
      ],
    },
  ],
  Orbit: [
    // Hula hoops down the road.
    {
      beat: 0.86,
      carriage: fly({ lift: 2, drift: 3, height: 3, bank: 0.06 }),
      limbs: [
        {
          hip: [-14, 6],
          tip: [-28, 14],
          move: (u) => ({ dy: 9 * sin(tau * u), dx: 3 * cos(tau * u) }),
        },
        {
          hip: [14, -6],
          tip: [28, -14],
          move: (u) => ({ dy: -9 * sin(tau * u), dx: 3 * cos(tau * u) }),
        },
      ],
    },
    // The planet stays upright while its ring wheels it along.
    { beat: 1.7, carriage: roll(1.6, 1), eyes: "held" },
    // A flying saucer skimming like a flat stone.
    {
      beat: 0.95,
      carriage: path((u) => {
        const v = u - Math.floor(u);
        return {
          y: 5 - 15 * v * (1 - v) * 1.4,
          x: -4 * sin(tau * v),
          angle: 0.26 * sin(tau * v - 0.9) - 0.06,
          squash: 0.6 * max(0, 1 - Math.min(v, 1 - v) * 9),
        };
      }),
    },
  ],
  Fount: [
    // On crutches. The outside pair swings, then the middle.
    {
      beat: 0.95,
      carriage: path((u) => ({
        y: -3 * abs(sin(tau * u)),
        x: 2 * sin(tau * u),
        angle: 0.05 * sin(tau * u),
      })),
      limbs: [
        leg([-20, -10, -22, 10], 0, 13, 10),
        leg([0, -8, 0, 27], 0.5, 13, 9),
        leg([20, -10, 22, 12], 0, 13, 10),
      ],
    },
    // Trots downhill on three legs.
    {
      beat: 0.62,
      carriage: stroll({ bob: 2.6, tilt: 0.06 }),
      limbs: [
        leg([-14, -12, -24, 6], 0, 12, 9),
        leg([-4, -2, -13, 25], 0.33, 12, 9),
        leg([12, 0, 13, 23], 0.67, 12, 9),
      ],
    },
    // A jellyfish on its side. The bell pulses and the arms trail.
    {
      beat: 1.1,
      carriage: fly({ surge: 4, lift: 1.6, drift: 3, pump: 0.32, height: 1 }),
      limbs: [
        wing([8, -14, -22, -8], 0.2),
        arm([6, 0, -24, 14], 0.16, 0.2),
        wing([12, 6, -6, 27], -0.2),
      ],
    },
  ],
  Clasp: [
    // A gingerbread man out for a run.
    {
      beat: 0.76,
      carriage: stroll({ bob: 4, tilt: 0.1, sway: 1.5 }),
      limbs: [
        leg([-6, 8, -22, 24], 0, 16, 11),
        leg([6, 8, 22, 24], 0.5, 16, 11),
        arm([-6, -6, -22, -22], 0.5, 0.5),
        arm([6, -6, 22, -22], 0.5, 0.5),
      ],
    },
    // Cartwheels from knob to knob.
    { beat: 1.45, carriage: roll(1.8, 1.4) },
    // A tossed jack. It lands on a new pair of knobs every time.
    { beat: 0.8, every: 4, carriage: hop(12, { spin: 1 / 4, lean: 0 }) },
  ],
  Silk: [
    // Waltzes in a wide skirt, hat turning the other way.
    {
      beat: 1.05,
      carriage: waddle(0.15, { step: 3 }),
      limbs: [
        leg([-6, 8, -20, 26], 0, 8, 5),
        leg([8, 8, 24, 25], 0.5, 8, 5),
        arm([0, -4, 0, -27], 0.4, 0.1),
      ],
    },
    // A throwing star that never lands.
    {
      beat: 0.8,
      carriage: fly({ turns: 1, drift: 6, lift: 1, height: 2, bank: 0, pump: 0 }),
      eyes: "held",
    },
    // A butterfly with odd wings.
    {
      beat: 0.62,
      carriage: fly({ lift: 4.5, drift: 4, bank: 0.16 }),
      limbs: [
        wing([-2, 0, -24, -4], 0.4),
        wing([0, 6, -5, 28], 0.2),
        wing([10, -4, 26, 6], 0.4),
        arm([8, -6, 10, -27], 0.2),
      ],
    },
  ],
  Spark: [
    // Pirouettes. A quarter turn in every hop, always landing on a point.
    { beat: 0.66, every: 4, carriage: hop(10, { spin: 1 / 4, lean: 0 }), eyes: "held" },
    // Point to point to point.
    { beat: 1.45, carriage: roll(2, 1.6) },
    // Stalks on its two lower points.
    {
      beat: 1.1,
      carriage: stroll({ bob: 3, tilt: 0.1, sway: 2 }),
      limbs: [
        leg([-6, 4, -27, 16], 0, 14, 10),
        leg([4, 6, 21, 28], 0.5, 14, 10),
        arm([4, -4, 28, -17], 0.25, 0.5),
        arm([-4, -6, -17, -27], 0.25, 0.5),
      ],
    },
  ],
  Pocket: [
    // A book that flies by flapping its covers.
    {
      beat: 0.62,
      carriage: fly({ lift: 5, drift: 4, bank: 0.1 }),
      limbs: [wing([0, 6, -26, -14], 0.44), wing([2, 6, 27, -14], 0.44)],
    },
    // Rocks from one corner to the other and flicks its tail.
    {
      beat: 0.8,
      carriage: waddle(0.24, { step: 4 }),
      limbs: [arm([0, 10, 28, -5], 0.3, -0.15)],
    },
    // Sails. The tall flap leans and the hull follows.
    {
      beat: 1.4,
      carriage: path((u) => ({
        x: 4 * dart(u),
        y: 3.5 * sin(tau * u) - 1,
        angle: 0.2 * cos(tau * u),
      })),
      limbs: [arm([-10, 4, 4, -27], 0.28, 0.02)],
    },
  ],
  Helix: [
    // A coil spring with somewhere to be.
    {
      beat: 0.7,
      carriage: hop(12, { crouch: 2.1, push: 0.42, lean: 0.14 }),
      limbs: [arm([-10, -8, 26, -16], 0.14, 0.15)],
    },
    // Slithers. The bend runs from its head to its tail.
    {
      beat: 0.86,
      carriage: fly({ lift: 1, surge: 2.5, drift: 2, height: 0, pump: 0 }),
      spine: wriggle(
        [
          [24, -12],
          [-2, -18],
          [12, 16],
          [-24, 8],
        ],
        9,
        1,
        0.35,
      ),
    },
    // Trousers. Two long legs and nobody in them.
    {
      beat: 0.86,
      carriage: stroll({ bob: 3, tilt: 0.1, sway: 2 }),
      limbs: [leg([-18, -14, -8, 28], 0, 14, 11), leg([6, -16, 18, 14], 0.5, 14, 11)],
    },
  ],
  Halo: [
    // A lopsided wheel that bumps over its bead once a turn.
    { beat: 1.6, carriage: roll(1.4, 0.8) },
    // The same bump at a run.
    { beat: 1.15, carriage: roll(1, 0.6) },
    // Rolls slowly uphill and slips back a little each turn.
    { beat: 2.2, carriage: roll(5, 1) },
  ],
  Notch: [
    // A paper dog on the run.
    {
      beat: 0.62,
      carriage: stroll({ bob: 4, tilt: 0.16, sway: 2 }),
      limbs: [
        leg([-4, 2, -8, 25], 0, 15, 10),
        leg([4, 6, 14, 20], 0.5, 15, 10),
        arm([-6, -6, -27, 2], 0.4, 0.3),
        arm([4, -10, 27, -14], 0.3, 0.6),
      ],
    },
    // Two kites tied together, tipping from point to point.
    {
      beat: 0.72,
      carriage: waddle(0.26, { step: 4 }),
      limbs: [
        arm([2, -4, -11, -27], 0.4, 0.2),
        arm([8, 0, 16, -16], 0.2, 0.4),
        arm([0, 10, -22, 10], 0.26, 0.6),
      ],
    },
    // Gallops, front pair and back pair.
    {
      beat: 0.7,
      carriage: path((u) => ({
        y: -3.5 - 3 * cos(tau * u),
        x: 3 * sin(tau * u),
        angle: 0.17 * sin(tau * u - 0.6),
      })),
      limbs: [
        leg([-6, 4, -14, 22], 0, 12, 9),
        leg([10, -2, 20, 14], 0.35, 12, 9),
        arm([-4, -6, -16, -20], 0.24, 0.2),
      ],
    },
  ],
  Droplet: [
    // Bounces like a water balloon. Its bead is always one bounce behind.
    {
      beat: 0.72,
      carriage: hop(13, { crouch: 1.7, push: 0.4 }),
      limbs: [arm([0, 0, 6, -27], 0.26, 0.35)],
      parts: [custom((u) => ({ y: -12 * abs(sin(PI * (u - 0.45))) + 8 }))],
      apart: true,
    },
    // Rolls its weight side to side and dribbles as it goes.
    {
      beat: 0.66,
      carriage: waddle(0.3, { step: 2 }),
      limbs: [arm([0, 0, 4, -27], 0.4, -0.2)],
      parts: [dribble(0, { over: 2 })],
      apart: true,
    },
    // A dolphin. It leaps and dives nose first, and its bubble leaps after it.
    {
      beat: 1,
      carriage: path((u) => ({
        x: 4 * cos(tau * u),
        y: 6.5 * sin(tau * u) - 1,
        angle: 0.5 * cos(tau * u),
        squash: -0.25 * abs(cos(tau * u)),
      })),
      limbs: [arm([4, 2, 29, -4], 0.16, 0.45)],
      parts: [custom((u) => ({ x: 4 * cos(tau * u - 0.9), y: 6 * sin(tau * u - 0.9) }))],
      apart: true,
    },
  ],
  Bridge: [
    // The walk the others are measured against. Each foot lifts in turn while
    // the shoulders roll the other way.
    {
      beat: 1.05,
      carriage: stroll({ bob: 2.4, sway: 1.6, tilt: 0.1, press: 0.16 }),
      bend: shuffle(),
    },
    // Climbs a hill, one leg after another.
    {
      beat: 0.78,
      carriage: stroll({ bob: 2.4, tilt: 0.06 }),
      limbs: [
        leg([-10, -14, -22, 7], 0, 11, 9),
        leg([2, -4, -7, 14], 0.33, 11, 9),
        leg([18, 0, 9, 26], 0.67, 11, 9),
      ],
    },
    // Swims with three legs kicking out behind.
    {
      beat: 0.66,
      carriage: fly({ surge: 2, lift: 1.4, drift: 4, bank: 0.1 }),
      limbs: [
        arm([12, -18, -25, -8], 0.2, 0),
        arm([14, -2, -10, 8], 0.2, -0.2),
        arm([18, 8, -8, 26], 0.2, -0.4),
      ],
    },
  ],
  Bramble: [
    // Rolls petal by petal with its face the right way up.
    { beat: 2, carriage: roll(6, 1.6), eyes: "held" },
    // Opens and closes like a jellyfish, turning as it goes.
    {
      beat: 0.9,
      every: 4,
      carriage: fly({ turns: 1 / 4, lift: 5, drift: 5, pump: 0, height: 2 }),
      bend: breathe(0.2, 0.3),
      eyes: "held",
    },
    // Skips, and lands on fresh petals each time.
    {
      beat: 0.78,
      every: 8,
      carriage: hop(9, { spin: 1 / 8, lean: 0 }),
      eyes: "held",
    },
  ],
  Keel: [
    // Over the waves, sails filling and spilling.
    {
      beat: 1.3,
      carriage: path((u) => ({
        x: 3 * sin(tau * u + 0.6),
        y: 4 * sin(tau * u) - 2,
        angle: 0.24 * cos(tau * u),
      })),
      parts: [
        custom((u) => ({ angle: 0.16 * cos(tau * u - 0.9), x: 2.5 * cos(tau * u - 0.9) })),
        custom((u) => ({ angle: 0.24 * cos(tau * u - 1.4), x: 3 * cos(tau * u - 1.4) })),
      ],
    },
    // Takes a big sea. It launches off each crest.
    {
      beat: 1.05,
      carriage: path((u) => ({
        x: 4 * sin(tau * u + 1),
        y: -7 * max(0, sin(tau * u)) + 4 * max(0, -sin(tau * u)),
        angle: -0.34 * cos(tau * u) - 0.05,
        squash: 0.4 * max(0, -sin(tau * u)) ** 3,
      })),
      parts: [
        custom((u) => ({ angle: 0.2 * cos(tau * u - 1), y: -2 * max(0, -sin(tau * u)) })),
        custom((u) => ({ angle: 0.34 * cos(tau * u - 1.6), y: -3 * max(0, -sin(tau * u - 0.5)) })),
      ],
    },
    // Rolls right over and comes up the other side, sails and all.
    { beat: 2.6, carriage: roll(1.2, 0.6) },
  ],
  Purl: [
    // Chases its ball. It kicks, runs, and kicks again.
    {
      beat: 0.86,
      carriage: stroll({ bob: 3.4, tilt: 0.12, sway: 2 }),
      limbs: [
        leg([-8, 6, -20, 24], 0, 15, 10),
        arm([-10, -6, -21, -22], 0.3, 0.3),
        arm([4, -6, 26, -18], 0.24, 0.6),
      ],
      parts: [
        custom((u, _t, box, { ground }) => {
          const v = u - Math.floor(u);
          return {
            x: 1 + 9 * sin(PI * v) - 3,
            y: ground - box.bottom - 5 * 4 * v * (1 - v),
            angle: tau * v,
          };
        }),
      ],
      apart: true,
    },
    // A dung beetle heading home, with its ball rolling along behind.
    {
      beat: 0.82,
      carriage: path((u) => ({
        x: 2.5 * sin(tau * 2 * u),
        y: -2 * abs(sin(tau * u)),
        angle: 0.16 + 0.05 * sin(tau * u),
      })),
      limbs: [
        leg([0, 6, 6, 28], 0, 15, 9),
        arm([10, 0, 26, -2], 0.26, 0.6),
        arm([-2, -6, -14, -26], 0.18, 0.2),
      ],
      parts: [trundle(1, 1.5)],
      apart: true,
    },
    // Rides its ball.
    {
      beat: 1.2,
      carriage: path((u) => ({
        x: 4 * sin(tau * u),
        y: 1.4 * cos(tau * 2 * u) - 1,
        angle: 0.22 * sin(tau * u + 0.5),
      })),
      limbs: [arm([0, -8, 2, -28], 0.3, 0.4), arm([-6, -8, -26, -14], 0.4, 0.25)],
      parts: [custom((u) => ({ x: 4 * sin(tau * u + 0.7) + 4, angle: tau * u }))],
      apart: true,
    },
  ],
  Glint: [
    // Skates on its point. It kicks off, leans into the glide and kicks again.
    {
      beat: 1.15,
      carriage: path((u, _, { ground }) => ({
        x: 5.5 * dart(u),
        y: -3.5 * max(0, cos(tau * u)),
        angle: 0.34 * sin(tau * u + 1.1),
        pivot: [2, ground],
      })),
    },
    // A rough stone tumbling downhill.
    { beat: 1.7, carriage: roll(2.6, 2) },
    // Heaves a heavy base from corner to corner.
    { beat: 1.15, carriage: waddle(0.22, { step: 4, bounce: 0.4 }) },
  ],
  Chord: [
    // Three legs and no body, marching in turn.
    {
      beat: 0.86,
      carriage: path((u) => {
        const v = u - Math.floor(u);
        return {
          x: 10 * (v < 0.6 ? 0.5 - v / 0.6 : (v - 0.6) / 0.4 - 0.5),
          y: v < 0.6 ? 0 : -12 * sin((PI * (v - 0.6)) / 0.4),
        };
      }),
      parts: [pace(0.33, 10, 12, 0.1), pace(0.67, 10, 12, 0.1)],
      apart: true,
    },
    // Leans into it. Each bar shoots ahead along its own slope.
    {
      beat: 0.72,
      carriage: path((u) => ({ x: 5 * sin(tau * u - 0.7), y: -7 * sin(tau * u) })),
      parts: [
        custom((u) => ({ x: 5 * sin(tau * (u - 0.33) - 0.7), y: -7 * sin(tau * (u - 0.33)) })),
        custom((u) => ({ x: 5 * sin(tau * (u - 0.67) - 0.7), y: -7 * sin(tau * (u - 0.67)) })),
      ],
      apart: true,
    },
    // Three eels swimming in step.
    {
      beat: 1.05,
      carriage: path((u) => ({
        x: 5.5 * dart(u),
        y: -3.4 * sin(tau * u),
        angle: 0.1 * cos(tau * u),
      })),
      parts: [
        custom((u) => ({
          x: 6 * dart(u - 0.33),
          y: -4 * sin(tau * (u - 0.33)),
          angle: 0.14 * cos(tau * (u - 0.33)),
        })),
        custom((u) => ({
          x: 6 * dart(u + 0.33),
          y: -4 * sin(tau * (u + 0.33)),
          angle: 0.14 * cos(tau * (u + 0.33)),
        })),
      ],
      apart: true,
    },
  ],
  Pitch: [
    // Bounds along with both arms in the air.
    {
      beat: 0.76,
      carriage: hop(9, { crouch: 1.3 }),
      limbs: [flop([-18, 8, -18, -28], 0.3), flop([18, 8, 18, -28], 0.3)],
    },
    // A runaway hook. Long side, short side, long side.
    { beat: 1.4, carriage: roll(1.8, 1.5) },
    // Scoops itself along like a hand digging.
    {
      beat: 0.92,
      carriage: path((u) => ({
        x: -4.5 * cos(tau * u),
        y: -3 * max(0, sin(tau * u)),
        angle: 0.22 * sin(tau * u + 1.2),
      })),
      limbs: [wing([-16, 0, 10, -26], 0.34), wing([-10, 16, 26, 8], -0.3)],
    },
  ],
  Taffy: [
    // A bumblebee. The wrappers are its wings.
    {
      beat: 0.3,
      carriage: path((u, t) => ({
        x: 5.5 * dart(t),
        y: -3 + 4 * sin(tau * 3 * t) + 1.2 * cos(tau * u),
        angle: 0.1 + 0.1 * cos(tau * t) + 0.05 * sin(tau * 3 * t),
      })),
      limbs: [wing([-15, 0, -28, 0], 0.7), wing([15, 0, 28, 0], 0.7)],
    },
    // Wheels along on the corners of its wrapper.
    { beat: 1.35, carriage: roll(1.6, 1.2), eyes: "held" },
    // Balances on one twist and swings the other like a tail.
    {
      beat: 0.8,
      carriage: waddle(0.26, { step: 2 }),
      limbs: [leg([2, 14, 8, 28], 0, 9, 6), arm([-2, -14, -6, -27], 0.6, 0.6)],
    },
  ],
  Floe: [
    // Musical chairs. The four march round the square, each in its own way.
    {
      beat: 0.95,
      every: 4,
      carriage: path((u, _t, stage) => ({
        ...around(u, stage.center),
        angle: 0.2 * sin(tau * 2 * u),
      })),
      parts: [
        custom((u, _t, box) => ({ ...around(u, middle(box)), angle: tau * u })),
        custom((u, _t, box) => ({ ...around(u, middle(box)), angle: 0.4 * sin(tau * u + 1) })),
        custom((u, _t, box) => ({ ...around(u, middle(box)), angle: (tau * u) / 4 })),
      ],
      apart: true,
    },
    // A parade. The step passes down the line.
    {
      beat: 0.78,
      carriage: path((u) => ({
        y: -7 * max(0, sin(tau * u)),
        x: -3 * cos(tau * u),
        angle: 0.16 * sin(tau * u),
      })),
      parts: [
        custom((u) => ({
          y: -9 * max(0, sin(tau * (u - 0.25))),
          x: -2 * cos(tau * (u - 0.25)),
          angle: tau * u,
        })),
        custom((u) => ({
          y: -7 * max(0, sin(tau * (u - 0.5))),
          x: -3 * cos(tau * (u - 0.5)),
          angle: 0.2 * sin(tau * (u - 0.5)),
        })),
        custom((u) => ({
          y: -7 * max(0, sin(tau * (u - 0.75))),
          x: -3 * cos(tau * (u - 0.75)),
          angle: 0.2 * sin(tau * (u - 0.75)),
        })),
      ],
      apart: true,
    },
    // Four pieces rolling as one wheel, coming loose and closing up again.
    {
      beat: 2.3,
      carriage: roll(1.8, 1.2),
      parts: [
        custom((u, _t, box) => {
          const loose = 0.13 * (1 - cos(tau * 4 * u));
          return {
            x: ((box.left + box.right) / 2) * loose,
            y: ((box.top + box.bottom) / 2) * loose,
          };
        }),
      ],
    },
  ],
  Mistral: [
    // Windsurfs. The board skims, the sails lean out over it.
    {
      beat: 1.2,
      carriage: path((u) => ({
        angle: 0.2 * sin(tau * u),
        x: 4 * dart(u),
        y: -3 * max(0, cos(tau * u)),
      })),
      parts: [
        custom((u) => ({ angle: 0.26 * sin(tau * u - 0.5), x: 3 * sin(tau * u - 0.5) })),
        custom((u) => ({
          angle: 0.2 * cos(tau * u),
          y: 2.4 * sin(tau * 2 * u),
          x: 3 * cos(tau * u),
        })),
      ],
    },
    // Skips from wave to wave, hull first.
    {
      beat: 0.92,
      carriage: path((u) => ({
        y: -7 * abs(sin(PI * u)) + 2,
        angle: -0.18 * sin(tau * u),
        x: -4.5 * sin(tau * u),
      })),
      parts: [
        custom((u) => ({ angle: 0.2 * cos(tau * u - 0.7), x: -1.5 * cos(tau * u - 0.7) })),
        custom((u) => ({ angle: 0.2 * cos(tau * u + 0.5), y: 1.6 * cos(tau * u) })),
      ],
    },
    // Paddles. The purple blade dips, pulls and swings forward.
    {
      beat: 1.1,
      carriage: path((u) => ({
        x: 4.5 * sin(tau * u - 0.6),
        y: -1.6 * cos(tau * 2 * u),
        angle: 0.08 * sin(tau * u),
      })),
      parts: [
        custom((u) => ({
          angle: 0.62 * sin(tau * u),
          x: -2 - 4 * sin(tau * u),
          y: -4 * max(0, -cos(tau * u)),
        })),
        trail(2, 1, 0.8, 0.1),
      ],
    },
  ],
  Totem: [
    // A pawn that takes a square at a time and lands with its whole weight.
    {
      beat: 0.82,
      carriage: hop(13, { crouch: 0.9, push: 0.36, lean: 0.12, ahead: 8 }),
      limbs: [flop([0, 10, 0, -28], 0.02, 0.36), arm([0, 8, 0, -24], 0.14, 0.2)],
    },
    // The head is always ahead of the foot, and the foot is always catching up.
    {
      beat: 0.7,
      carriage: waddle(0.2, { step: 5, bounce: 0.35 }),
      limbs: [arm([-2, 10, 12, -14], 0.2, -0.2)],
    },
    // A skittle that got up and rolled away.
    { beat: 1.9, carriage: roll(2, 1.4) },
  ],
  Spur: [
    // Arm over arm, with its ball rolling alongside.
    { beat: 1.8, carriage: roll(2.4, 1.7), parts: [trundle(2, 1.5)], apart: true },
    // Kicks the ball up with each arm that comes round.
    {
      beat: 0.62,
      every: 4,
      carriage: hop(7, { spin: 1 / 4, lean: 0 }),
      parts: [dribble(0.5, { over: 5 })],
      apart: true,
    },
    // Walks astride its ball and dribbles it between its feet.
    {
      beat: 0.8,
      carriage: stroll({ bob: 3.4, tilt: 0.12, sway: 2 }),
      limbs: [
        leg([-4, 0, -17, 12], 0, 13, 9),
        leg([4, 0, 16, 10], 0.5, 13, 9),
        arm([-4, -10, -10, -26], 0.24, 0.5),
        arm([6, -8, 17, -20], 0.24, 0.5),
      ],
      parts: [
        custom((u) => ({
          x: 9 * sin(tau * u + 0.6) + 5,
          angle: tau * u,
          y: -5 * abs(sin(tau * u + 0.6)),
        })),
      ],
      apart: true,
    },
  ],
  Coronet: [
    // Prances, and bounces a jewel off each point.
    {
      beat: 0.82,
      carriage: waddle(0.17, { step: 3, bounce: 0.5 }),
      limbs: [arm([-14, 8, -26, -14], 0.16, 0.1), arm([14, 8, 27, -14], 0.16, 0.1)],
      parts: [toss(9, 0.1, { hold: 0.2 }), toss(9, 0.6, { hold: 0.2, spin: -1 })],
    },
    // Skips, with both jewels circling overhead.
    {
      beat: 0.7,
      every: 2,
      carriage: hop(8, { lean: 0.16 }),
      limbs: [flop([-10, 12, -20, -16], 0.2), flop([4, 12, 20, 1], 0.24)],
      parts: [orbit(0.5, [0, -4]), orbit(0.5, [0, -4])],
      apart: true,
    },
    // Bites at two jewels that stay just out of reach.
    {
      beat: 0.62,
      carriage: path((u) => ({
        x: -3.5 * sin(tau * u),
        y: -2 * abs(sin(PI * u)),
        angle: 0.05 * sin(tau * u),
      })),
      limbs: [
        wing([-16, 6, -6, -18], 0.26),
        wing([-14, 8, 16, -8], 0.24),
        wing([-14, 12, 17, 17], -0.24),
      ],
      parts: [
        custom((u) => ({
          x: -5 * sin(tau * u - 0.9) + 2,
          y: -4 * abs(sin(PI * u)),
          angle: tau * u,
        })),
        custom((u) => ({ x: -5 * sin(tau * u - 0.9) + 3, y: 4 * sin(tau * u), angle: tau * u })),
      ],
      apart: true,
    },
  ],
};

/** The original sixteen, one pose each. */
export const legacyGaits: Record<LegacyShape, Gait> = {
  // Hops, and its leaves beat to help.
  Sprout: {
    beat: 0.66,
    carriage: hop(9, { crouch: 1.3 }),
    limbs: [flop([-2, -6, -27, -27], 0.5), flop([2, -6, 27, -27], 0.5)],
  },
  Arch: {
    beat: 1,
    carriage: stroll({ bob: 3, tilt: 0.11 }),
    limbs: [leg([-18, 0, -18, 26], 0, 12, 10), leg([18, 0, 18, 26], 0.5, 12, 10)],
  },
  Flare: { beat: 1.7, carriage: roll(6, 1.8) },
  // Zigzags on its point.
  Bolt: {
    beat: 0.56,
    carriage: path((u) => ({
      x: -4 * sin(tau * 2 * u),
      y: -4.5 * abs(sin(tau * u)),
      angle: 0.24 * cos(tau * u),
      squash: 0.3 * cos(tau * 2 * u),
    })),
    limbs: [arm([0, 0, -26, 8], 0.2, 0.2), arm([0, 0, 24, -4], 0.2, 0.6)],
  },
  // A bow tie that flew off.
  Bow: {
    beat: 0.56,
    carriage: fly({ lift: 4, drift: 5, bank: 0.16 }),
    limbs: [wing([-6, 0, -27, 0], 0.34), wing([6, 0, 27, 0], 0.34)],
  },
  // Draws up, curls over and breaks.
  Tide: {
    beat: 1.1,
    carriage: path((u) => ({
      x: 5 * sin(tau * u),
      y: -3 * max(0, sin(tau * u + 0.8)),
      angle: 0.1 * sin(tau * u + 0.6),
      squash: 0.3 * cos(tau * u + 0.5),
    })),
    limbs: [arm([-6, 6, 16, -26], 0.4, 0), arm([6, 12, 29, -2], 0.24, -0.15)],
  },
  Crown: {
    beat: 0.72,
    carriage: hop(8, { lean: 0.14 }),
    limbs: [flop([-16, 8, -29, -20], 0.26), flop([0, 0, 0, -26], 0), flop([16, 8, 29, -20], 0.26)],
  },
  Pebble: { beat: 1.7, carriage: roll(1.6, 1) },
  // Billows along. Each puff swells as the one before it settles.
  Cloud: {
    beat: 1.15,
    carriage: fly({ lift: 2.5, surge: 2, drift: 5, height: 3 }),
    spine: creep(
      [
        [26, 4],
        [12, -14],
        [-10, -18],
        [-24, 4],
      ],
      5,
      8,
      1,
    ),
  },
  Step: { beat: 0.95, carriage: waddle(0.24, { step: 4, bounce: 0.35 }) },
  Drop: {
    beat: 0.74,
    carriage: hop(12, { crouch: 1.6, push: 0.4 }),
    limbs: [arm([0, 0, 13, -28], 0.3, 0.35)],
  },
  Spin: { beat: 1.8, carriage: roll(2.4, 1.7) },
  // Hovers on a rippling brim.
  Saturn: {
    beat: 0.9,
    carriage: fly({ lift: 1.8, surge: 2, drift: 5, bank: 0.12, height: 2 }),
    spine: {
      points: [
        [28, 14],
        [0, 20],
        [-28, 14],
      ],
      upright: true,
      move: (s, u) => [0, 6 * abs(2 * s - 1) * sin(tau * (u - s))],
    },
  },
  // Falls like a leaf and never reaches the ground.
  Petal: {
    beat: 1.5,
    carriage: path((u) => ({
      x: 9 * sin(tau * u),
      y: -4 + 5 * cos(tau * 2 * u),
      angle: 0.5 * cos(tau * u + 0.4),
    })),
    limbs: [arm([4, 4, -20, 26], 0.3, 0.1)],
  },
  Loop: { beat: 1.5, carriage: roll(1, 0.5) },
  // A kite pulling at its string.
  Sail: {
    beat: 1.2,
    carriage: path((u) => ({
      x: 6 * dart(u),
      y: -2 + 4 * sin(tau * 2 * u),
      angle: 0.34 * sin(tau * u + 0.8),
    })),
    limbs: [arm([0, 0, 22, -28], 0.18, 0, 2), arm([0, 0, -22, 26], 0.18, 0.3, 2)],
  },
};
