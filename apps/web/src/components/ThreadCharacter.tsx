import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";
import { useId, useLayoutEffect } from "react";
import { create } from "zustand";
import {
  readLocalStorageValue,
  subscribeLocalStorageKey,
  writeLocalStorageValue,
} from "../hooks/useLocalStorage";
import { cn } from "../lib/utils";
import { observeVisibleAnimation } from "../lib/visibleAnimation";

// Stored indices depend on this order. Append new silhouettes at the end.
const characters = [
  {
    name: "Sprout",
    motion: "sway",
    colors: ["#d1ffd1", "#83ecb2", "#22ae81"],
    path: "M18 16C7 16 2 11 2 3Q2 1 4 1C14 1 19 6 20 12C21 5 27 1 36 1Q38 1 38 3C38 12 31 16 23 16C32 16 35 21 35 27Q35 38 20 38Q5 38 5 27C5 21 9 16 18 16Z",
    face: "translate(21 26) rotate(0)",
  },
  {
    name: "Arch",
    motion: "hop",
    colors: ["#f4ceff", "#b19aff", "#8051e9"],
    path: "M2 21Q2 3 20 3Q38 3 38 21V34Q38 37 35 37H27Q24 37 24 34V29Q24 25 20 25Q16 25 16 29V34Q16 37 13 37H5Q2 37 2 34Z",
    face: "translate(18 15) rotate(-9)",
  },
  {
    name: "Flare",
    motion: "rock",
    colors: ["#ffccb3", "#ff8067", "#fa3e54"],
    path: "M17 3Q20 -2 23 3L25 9L31 6Q36 4 34 10L32 15L38 17Q42 20 38 23L32 25L34 31Q36 36 30 34L25 32L23 38Q20 42 17 38L15 32L9 34Q4 36 6 30L8 25L2 23Q-2 20 2 17L8 15L6 9Q4 4 10 6L15 8Z",
    face: "translate(21 20) rotate(9)",
  },
  {
    name: "Bolt",
    motion: "hop",
    colors: ["#fff8b3", "#ffe264", "#ed9c29"],
    path: "M18 3Q19 2 21 2H33Q37 2 34 6L26 16H33Q39 16 35 21L15 38Q10 41 12 36L15 26H6Q1 26 4 21Z",
    face: "translate(18 18) rotate(0)",
  },
  {
    name: "Bow",
    motion: "sway",
    colors: ["#ffdaef", "#ff91c5", "#e04f98"],
    path: "M3 11Q3 3 10 6L20 12L30 6Q37 3 37 11V29Q37 37 30 34L20 28L10 34Q3 37 3 29Z",
    face: "translate(20 20) rotate(-7)",
  },
  {
    name: "Tide",
    motion: "float",
    colors: ["#afffe6", "#53d6ca", "#00a592"],
    path: "M2 29C2 14 12 4 28 4Q34 4 30 9C21 19 31 24 36 19Q40 15 39 22Q37 36 19 36H9Q2 36 2 29Z",
    face: "translate(16 23) rotate(8)",
  },
  {
    name: "Crown",
    motion: "sway",
    colors: ["#f4ffb7", "#c8e75f", "#8bbb32"],
    path: "M4 31L1 11Q0 6 5 9L12 14L17 5Q20 0 23 5L28 14L35 9Q40 6 39 11L36 31Q36 36 31 36H9Q4 36 4 31Z",
    face: "translate(19 23) rotate(-6)",
  },
  {
    name: "Pebble",
    motion: "hop",
    colors: ["#fff0c7", "#ffc185", "#ff7c38"],
    path: "M5 30C0 25 1 14 7 9C14 2 26 1 33 9Q39 15 35 20Q42 29 33 34C26 38 11 37 5 30Z",
    face: "translate(24 20) rotate(12)",
  },
  {
    name: "Cloud",
    motion: "float",
    colors: ["#fffefa", "#e9e6da", "#afa9a4"],
    path: "M3 25Q3 16 7 16C7 2 18 0 22 13C30 4 37 9 36 21C40 30 34 35 27 35H11Q3 35 3 25Z",
    face: "translate(20 24) rotate(0)",
  },
  {
    name: "Step",
    motion: "sway",
    colors: ["#f7c8ff", "#c98fe2", "#9551c6"],
    path: "M3 25Q3 22 6 22H12V15Q12 12 15 12H21V6Q21 3 24 3H34Q37 3 37 6V34Q37 37 34 37H6Q3 37 3 34Z",
    face: "translate(24 24) rotate(0)",
  },
  {
    name: "Drop",
    motion: "float",
    colors: ["#edfcd9", "#99ded9", "#4ab6ab"],
    path: "M8 12L23 2Q28 -1 29 5L35 22C38 33 27 39 18 38C3 37 -3 20 8 12Z",
    face: "translate(17 24) rotate(-14)",
  },
  {
    name: "Spin",
    motion: "hop",
    colors: ["#ffdbc6", "#f19991", "#db5476"],
    path: "M14 2H26Q30 2 30 6V11H35Q39 11 39 15V25Q39 29 35 29H30V34Q30 38 26 38H14Q10 38 10 34V29H5Q1 29 1 25V15Q1 11 5 11H10V6Q10 2 14 2Z",
    face: "translate(20 20) rotate(-16)",
  },
  {
    name: "Saturn",
    motion: "float",
    colors: ["#fff1de", "#eea5d5", "#df6fbb"],
    path: "M9 22C5 11 10 3 20 3C32 3 36 12 31 23L37 25Q42 29 37 31C25 35 15 36 3 33Q-2 30 3 27Z",
    face: "translate(19 16) rotate(8)",
  },
  {
    name: "Petal",
    motion: "sway",
    colors: ["#f9ffd7", "#9edc71", "#58aa64"],
    path: "M4 33C-1 20 6 6 32 2Q37 1 37 6C38 29 27 39 9 36L16 28L15 26L6 34Z",
    face: "translate(23 18) rotate(13)",
  },
  {
    name: "Loop",
    motion: "rock",
    colors: ["#fff8de", "#ebc47d", "#da8756"],
    path: "M20 2A18 18 0 1 1 19.99 2ZM20 21A5 5 0 1 0 20.01 21Z",
    face: "translate(20 12) rotate(-8)",
  },
  {
    name: "Sail",
    motion: "sway",
    colors: ["#fff5f6", "#e0cbff", "#a680e8"],
    path: "M6 11L30 2Q34 1 35 5L38 27Q39 31 34 32L10 38Q6 39 5 34L3 16Q3 12 6 11Z",
    face: "translate(20 20) rotate(-11)",
  },
  {
    name: "Heart",
    motion: "hop",
    colors: ["#ffe4e1", "#ff8190", "#e33469"],
    path: "M17 36C12 32 1 23 1 14C1 3 13 0 20 10C27 0 39 3 39 14C39 23 28 32 23 36Q20 39 17 36Z",
    face: "translate(19 19) rotate(-8)",
  },
  {
    name: "Ghost",
    motion: "float",
    colors: ["#f3ffff", "#98e7ff", "#5998ed"],
    path: "M4 34V19C4 -3 36 -3 36 19V34Q36 40 31 36L27 33L22 37Q20 39 18 37L13 33L9 36Q4 40 4 34Z",
    face: "translate(23 18) rotate(5)",
  },
  {
    name: "Bloom",
    motion: "sway",
    colors: ["#fff7c4", "#ffb691", "#ff6881"],
    path: "M13 11C12 -2 28 -2 27 11C39 6 44 22 32 24C41 34 26 43 20 32C14 43 -1 34 8 24C-4 22 1 6 13 11Z",
    face: "translate(20 21) rotate(12)",
  },
  {
    name: "Moon",
    motion: "float",
    colors: ["#fffef0", "#fff397", "#f3ac52"],
    path: "M23 2Q27 2 25 6C20 19 28 24 36 23Q41 22 38 28C30 42 8 41 3 25C-1 14 8 2 23 2Z",
    face: "translate(14 22) rotate(-15)",
  },
  {
    name: "Star",
    motion: "hop",
    colors: ["#fffae1", "#ffd979", "#ff8539"],
    path: "M17 4Q20 -2 23 4L27 12L36 13Q42 14 37 19L31 25L33 34Q34 40 28 37L20 32L12 37Q6 40 7 34L9 25L3 19Q-2 14 4 13L13 12Z",
    face: "translate(20 21) rotate(-5)",
  },
  {
    name: "Jelly",
    motion: "float",
    colors: ["#f7eaff", "#daacff", "#956bfa"],
    path: "M2 21C2 -5 38 -5 38 21Q38 25 33 25V31C33 38 27 38 27 31V26H23V35C23 41 17 41 17 35V26H13V31C13 38 7 38 7 31V25Q2 25 2 21Z",
    face: "translate(18 15) rotate(-7)",
  },
  {
    name: "Kit",
    motion: "hop",
    colors: ["#fff6da", "#ffcd83", "#ed834c"],
    path: "M3 20L5 6Q6 1 10 4L17 10H23L30 4Q34 1 35 6L37 20Q41 37 20 37Q-1 37 3 20Z",
    face: "translate(19 22) rotate(0)",
  },
  {
    name: "Cactus",
    motion: "sway",
    colors: ["#ecffb0", "#9ee08a", "#25a170"],
    path: "M11 26Q1 26 1 17V13C1 8 7 8 7 13V16Q7 19 11 19V10C11 -2 29 -2 29 10V23Q33 23 33 20V17C33 12 39 12 39 17V21Q39 30 29 30V35Q29 38 26 38H14Q11 38 11 35Z",
    face: "translate(20 15) rotate(6)",
  },
  {
    name: "Bell",
    motion: "sway",
    colors: ["#fffec8", "#ffda54", "#e98329"],
    path: "M16 7C16 -1 24 -1 24 7Q33 9 33 21L38 28Q41 32 35 32H5Q-1 32 2 28L7 21Q7 9 16 7ZM15 34H25C25 41 15 41 15 34Z",
    face: "translate(20 20) rotate(-10)",
  },
  {
    name: "Whale",
    motion: "float",
    colors: ["#dcfffd", "#6ecaff", "#537bdf"],
    path: "M28 21Q32 19 29 13Q26 7 33 11Q37 5 39 9Q41 15 35 19C35 38 5 41 2 26C-2 6 22 1 28 21Z",
    face: "translate(13 22) rotate(8)",
  },
  {
    name: "Clover",
    motion: "rock",
    colors: ["#e9ffde", "#8ef1a1", "#21b973"],
    path: "M20 8C30 -5 45 10 32 20C45 30 30 45 20 32C10 45 -5 30 8 20C-5 10 10 -5 20 8Z",
    face: "translate(20 20) rotate(14)",
  },
  {
    name: "Rocket",
    motion: "float",
    colors: ["#fdf3ff", "#ff9aae", "#ed4765"],
    path: "M9 21Q9 9 18 2Q20 0 22 2Q31 9 31 21L37 31Q40 36 34 35L26 31H14L6 35Q0 36 3 31ZM16 33H24Q20 45 16 33Z",
    face: "translate(20 18) rotate(0)",
  },
  {
    name: "Shell",
    motion: "sway",
    colors: ["#fff2fa", "#fbb4dc", "#cc67b8"],
    path: "M11 34C-5 19 0 11 7 14Q8 4 15 9C15 0 25 0 25 9Q32 4 33 14C40 11 45 19 29 34Q20 39 11 34Z",
    face: "translate(21 22) rotate(-9)",
  },
  {
    name: "Gem",
    motion: "rock",
    colors: ["#d5fcff", "#79e6f6", "#3397ce"],
    path: "M2 14L9 5Q10 4 13 4H27Q30 4 31 5L38 14Q40 16 38 19L23 36Q20 40 17 36L2 19Q0 16 2 14Z",
    face: "translate(19 17) rotate(7)",
  },
  {
    name: "Bunny",
    motion: "hop",
    colors: ["#fff6f1", "#ffd2e0", "#f38cae"],
    path: "M10 16C1 -2 14 -4 17 11L18 15H22L23 10C26 -4 39 -2 30 16C43 24 36 38 20 38C4 38 -3 24 10 16Z",
    face: "translate(21 26) rotate(-7)",
  },
  {
    name: "Duck",
    motion: "float",
    colors: ["#fffed0", "#ffe371", "#ff9e31"],
    path: "M11 19Q6 21 3 18Q0 16 1 22C4 43 36 40 34 23L39 19Q41 17 38 16L34 15C35 -3 9 -1 11 19Z",
    face: "translate(23 14) rotate(-4)",
  },
  {
    name: "Toast",
    motion: "sway",
    colors: ["#fff7de", "#ffd5a2", "#c8824c"],
    path: "M6 19C-5 14 2 3 13 3H27C38 3 45 14 34 19V33Q34 37 30 37H10Q6 37 6 33Z",
    face: "translate(18 20) rotate(-10)",
  },
  {
    name: "Butterfly",
    motion: "float",
    colors: ["#ffe1ff", "#c9aaff", "#9e54f0"],
    path: "M20 13C4 -3 -5 5 6 21C-4 31 10 43 20 29C30 43 44 31 34 21C45 5 36 -3 20 13Z",
    face: "translate(20 20) rotate(8)",
  },
  {
    name: "Acorn",
    motion: "hop",
    colors: ["#ffefcf", "#edb27f", "#b86f55"],
    path: "M17 8Q16 4 21 1Q25 0 24 4L23 7Q37 8 38 16Q39 19 34 19C34 30 26 36 20 39C14 36 6 30 6 19Q1 19 2 16Q3 8 17 8Z",
    face: "translate(20 24) rotate(9)",
  },
  {
    name: "Flame",
    motion: "hop",
    colors: ["#fff2b3", "#ff9551", "#fd435f"],
    path: "M9 18Q15 14 15 4Q14 -1 20 2Q30 8 29 19L33 15Q36 12 38 21C41 43 3 45 2 25Q2 20 5 14Q7 11 9 18Z",
    face: "translate(19 25) rotate(-4)",
  },
  {
    name: "Fish",
    motion: "float",
    colors: ["#d6ffff", "#5bdddb", "#3273cc"],
    path: "M28 15L36 9Q40 6 39 12L38 20L39 28Q40 34 36 31L28 25C20 38 4 34 1 20C4 6 20 2 28 15Z",
    face: "translate(13 19) rotate(-5)",
  },
  {
    name: "Spark",
    motion: "rock",
    colors: ["#fffce0", "#e9ee79", "#9ac72e"],
    path: "M17 4Q20 -3 23 4Q25 14 36 17Q43 20 36 23Q25 26 23 36Q20 43 17 36Q14 26 4 23Q-3 20 4 17Q14 14 17 4Z",
    face: "translate(20 20) rotate(-12)",
  },
  {
    name: "Crab",
    motion: "sway",
    colors: ["#ffeddb", "#ff9076", "#e44338"],
    path: "M8 18Q20 8 32 18L31 8L35 11L38 7Q43 20 35 23Q37 27 34 30L37 35Q34 37 30 32H10Q6 37 3 35L6 30Q3 27 5 23Q-3 20 2 7L5 11L9 8Z",
    face: "translate(20 22) rotate(0)",
  },
  {
    name: "Mushroom",
    motion: "hop",
    colors: ["#ffe0ea", "#f592aa", "#d04e89"],
    path: "M10 24Q0 24 1 18C4 -3 36 -3 39 18Q40 24 30 24L32 32Q33 38 20 38Q7 38 8 32Z",
    face: "translate(22 16) rotate(-10)",
  },
  {
    name: "Pine",
    motion: "sway",
    colors: ["#caffef", "#63e9ad", "#099982"],
    path: "M17 3Q20 -1 23 3L33 15Q36 19 31 19H29L37 29Q40 33 34 33H24V36Q24 39 20 39Q16 39 16 36V33H6Q0 33 3 29L11 19H9Q4 19 7 15Z",
    face: "translate(20 22) rotate(5)",
  },
  {
    name: "House",
    motion: "sway",
    colors: ["#e6f2ff", "#94c1ff", "#597be1"],
    path: "M3 16L17 4Q20 1 23 4L29 9V6H34V13L37 16Q42 21 35 21V33Q35 37 31 37H9Q5 37 5 33V21Q-2 21 3 16Z",
    face: "translate(20 23) rotate(0)",
  },
  {
    name: "Apple",
    motion: "hop",
    colors: ["#fff3e2", "#ff8890", "#d73d49"],
    path: "M19 11Q18 1 30 1Q31 9 22 11C44 2 41 37 27 38L20 36L13 38C-1 37 -4 2 19 11Z",
    face: "translate(19 23) rotate(12)",
  },
  {
    name: "Peaks",
    motion: "hop",
    colors: ["#e8fcff", "#96d4ea", "#4486ba"],
    path: "M2 31L12 7Q15 1 18 7L23 17L27 11Q30 7 32 13L39 31Q40 36 35 36H5Q0 36 2 31Z",
    face: "translate(16 24) rotate(-8)",
  },
  {
    name: "Bat",
    motion: "float",
    colors: ["#f1e1ff", "#acacfa", "#7054bc"],
    path: "M1 14Q0 9 6 11L13 15L14 6L20 11L26 6L27 15L34 11Q40 9 39 14L36 29Q28 25 26 32L20 37L14 32Q12 25 4 29Z",
    face: "translate(20 22) rotate(3)",
  },
  {
    name: "Mug",
    motion: "hop",
    colors: ["#e7f9ff", "#a8d9ff", "#7394fd"],
    path: "M2 10Q2 6 6 6H26Q30 6 30 10C43 8 43 29 29 28C25 40 2 39 2 25ZM30 15V23C37 23 37 14 30 15Z",
    face: "translate(16 20) rotate(-6)",
  },
  {
    name: "Paw",
    motion: "hop",
    colors: ["#fff2df", "#e8b5a8", "#c5787a"],
    path: "M5 29C5 23 13 16 20 16C27 16 35 23 35 29Q35 39 20 36Q5 39 5 29ZM1 16a4 5 0 1 0 8 0a4 5 0 1 0 -8 0M10 8a4 6 0 1 0 8 0a4 6 0 1 0 -8 0M22 8a4 6 0 1 0 8 0a4 6 0 1 0 -8 0M31 16a4 5 0 1 0 8 0a4 5 0 1 0 -8 0",
    face: "translate(20 27) rotate(-9)",
  },
  {
    name: "Comet",
    motion: "float",
    colors: ["#ecffe9", "#80e7ea", "#3695ec"],
    path: "M7 14L30 2Q35 0 33 5L29 11L36 9Q41 8 38 14L25 33C17 45 0 37 2 23Q2 17 7 14Z",
    face: "translate(15 25) rotate(16)",
  },
] as const;

const storageKey = "composer:thread-characters";
const assignments = Schema.Record(Schema.String, Schema.Int);
type Assignments = typeof assignments.Type;
const empty: Assignments = {};

// Older versions reused a character every 16 threads. Keep the first owner and
// let the others draw a new character the next time they appear.
function uniqueAssignments(saved: Assignments) {
  const used = new Set<number>();
  const result: Record<string, number> = {};
  for (const [key, index] of Object.entries(saved)) {
    if (index < 0 || used.has(index)) continue;
    result[key] = index;
    used.add(index);
  }
  return result;
}

function readCharacters() {
  return uniqueAssignments(readLocalStorageValue(storageKey, empty, assignments));
}

const useCharacters = create(readCharacters);
if (typeof window !== "undefined") {
  const unsubscribe = subscribeLocalStorageKey(storageKey, () => {
    useCharacters.setState(readCharacters(), true);
  });
  import.meta.hot?.dispose(unsubscribe);
}

// The sidebar, @ picker and message chips can all mount in the same commit.
// Deal once, reading the latest assignments in case another window wrote first.
const pending = new Set<string>();
function dealCharacters() {
  const keys = [...pending];
  pending.clear();
  writeLocalStorageValue(
    storageKey,
    (current) => {
      const next = uniqueAssignments(current);
      const used = new Set(Object.values(next));
      let batch = 0;
      let available: number[] = [];
      for (const key of keys) {
        if (next[key] !== undefined) continue;
        while (available.length === 0) {
          available = characters.map((_, i) => batch + i).filter((i) => !used.has(i));
          batch += characters.length;
        }
        const pick = (Hash.string(key) >>> 0) % available.length;
        next[key] = available.splice(pick, 1)[0]!;
      }
      return next;
    },
    empty,
    assignments,
    { keepRejected: true },
  );
}

function useCharacterIndex(thread: ScopedThreadRef) {
  const key = scopedThreadKey(thread);
  const index = useCharacters((saved) => saved[key]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- batch first appearances into a single local storage write before paint
  useLayoutEffect(() => {
    if (index !== undefined) return;
    if (pending.size === 0) queueMicrotask(dealCharacters);
    pending.add(key);
  }, [index, key]);
  return index;
}

export function ThreadCharacter({
  thread,
  working = false,
  size = "sidebar",
}: {
  thread: ScopedThreadRef;
  working?: boolean;
  size?: "sidebar" | "mention";
}) {
  const id = useId();
  const index = useCharacterIndex(thread);
  const className = size === "sidebar" ? "size-5" : "size-4";
  if (index === undefined) return <span aria-hidden className={className} />;
  const { name, colors, path, face, motion } = characters[index % characters.length]!;
  // Give each further set a different hue, even on the nearly white silhouettes.
  const variant = Math.floor(index / characters.length);
  const palette =
    variant === 0
      ? colors
      : colors.map(
          (color) => `oklch(from ${color} l max(c, 0.09) calc(h + ${variant * 137.507764}))`,
        );
  return (
    <svg
      ref={working ? observeVisibleAnimation : undefined}
      data-thread-character={variant ? `${name}-${variant}` : name}
      data-working-motion={working ? motion : undefined}
      aria-hidden="true"
      className={cn("pointer-events-none shrink-0 overflow-visible", className)}
      style={working ? { animationDelay: `-${(index * 277) % 1600}ms` } : undefined}
      viewBox="0 0 40 40"
    >
      <defs>
        <radialGradient id={id} cx=".28" cy=".12" r=".90">
          <stop stopColor={palette[0]} />
          <stop offset=".48" stopColor={palette[1]} />
          <stop offset="1" stopColor={palette[2]} />
        </radialGradient>
      </defs>
      <g transform={variant % 2 ? "translate(40 0) scale(-1 1)" : undefined}>
        <path
          fill={`url(#${id})`}
          fillRule="evenodd"
          transform={name === "Spin" ? "rotate(-16 20 20)" : undefined}
          d={path}
        />
        <g transform={face} className="fill-black">
          <ellipse cx="-4.1" rx="2.1" ry="3.75" />
          <ellipse cx="4.1" rx="2.1" ry="3.75" />
        </g>
      </g>
      {working ? (
        <path
          className="hidden stroke-current motion-reduce:block"
          d="M29 3l2-5m3 9 5-3"
          strokeWidth="3"
          strokeLinecap="round"
        />
      ) : null}
    </svg>
  );
}
