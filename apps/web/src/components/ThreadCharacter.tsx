import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { useLayoutEffect } from "react";
import { createStore, useStore } from "zustand";
import {
  readLocalStorageValue,
  subscribeLocalStorageKey,
  writeLocalStorageValue,
} from "../hooks/useLocalStorage";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { observeVisibleAnimation } from "../lib/visibleAnimation";
import { frameSpan } from "./characterMotion";
import { useCharacterStrip } from "./useCharacterStrip";
import legacySheet from "../assets/thread-characters-legacy.svg";
import { characterSheets, useCharacterStyle, useLegacyShapes } from "./threadCharacterStyle";
import {
  characters,
  characterSheetSize,
  isSculpture,
  legacyCharacters,
  sculptures,
} from "./threadCharacterArt";
import {
  modernSelection,
  legacySelection,
  marbleSelection,
  quarrySelection,
} from "./threadCharacterSelection";

const assignments = Schema.Record(Schema.String, Schema.Int);
type Assignments = typeof assignments.Type;
const empty: Assignments = {};

const previous = readLocalStorageValue("composer:thread-characters", empty, assignments);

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

// Each set deals independently so switching back never changes an existing face.
function createBook(storageKey: string, selection: typeof modernSelection, avoid: Assignments) {
  function readCharacters() {
    return uniqueAssignments(readLocalStorageValue(storageKey, empty, assignments));
  }

  const store = createStore(readCharacters);
  if (typeof window !== "undefined") {
    const unsubscribe = subscribeLocalStorageKey(storageKey, () => {
      store.setState(readCharacters(), true);
    });
    import.meta.hot?.dispose(unsubscribe);
  }

  // The sidebar, title and mentions can all mount in the same commit.
  // Deal once, reading the latest assignments in case another window wrote first.
  const pending = new Set<string>();
  // Sidebar and header can show the same thread. Historical mentions should
  // keep their identity without crowding the active lineup.
  const book = new Map<string, number>();
  function dealCharacters() {
    const keys = [...pending].sort((a, b) => Number(book.has(b)) - Number(book.has(a)));
    pending.clear();
    writeLocalStorageValue(
      storageKey,
      (current) =>
        selection.assignCharacters(
          uniqueAssignments(current),
          keys,
          book.size || selection.monochrome ? book.keys() : Object.keys(current),
          avoid,
        ),
      empty,
      assignments,
      { keepRejected: true },
    );
  }

  return { store, book, pending, dealCharacters, ...selection };
}
const modern = createBook("composer:thread-characters:glazed", modernSelection, previous);
const sculpted = {
  quarry: createBook("composer:thread-characters:quarry", quarrySelection, empty),
  marble: createBook("composer:thread-characters:marble", marbleSelection, empty),
};
const legacy = createBook("composer:thread-characters:legacy", legacySelection, empty);

export function useThreadCharacter(thread: ScopedThreadRef | null | undefined, inBook = false) {
  const key = thread ? scopedThreadKey(thread) : undefined;
  const [original] = useLegacyShapes();
  const [style] = useCharacterStyle();
  const sculpture = !original && isSculpture(style) ? style : undefined;
  const tiles = original
    ? legacyCharacters
    : sculpture
      ? sculptures[sculpture].characters
      : characters;
  const count = tiles.length;
  const { store, book, pending, dealCharacters, variantHue, characterHue } = original
    ? legacy
    : sculpture
      ? sculpted[sculpture]
      : modern;
  const index = useStore(store, (saved) => (key === undefined ? undefined : saved[key]));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- batch first appearances into a single local storage write before paint
  useLayoutEffect(() => {
    if (key === undefined) return;
    // A returning thread can share a piece with a newer one after the entire
    // sheet has been used. Keep the agent already in view stable.
    const collision =
      sculpture &&
      inBook &&
      index !== undefined &&
      !book.has(key) &&
      book.size < count &&
      Array.from(book.keys()).some((other) => {
        const assigned = store.getState()[other];
        return assigned !== undefined && assigned % count === index % count;
      });
    if (index === undefined || collision) {
      if (pending.size === 0) queueMicrotask(dealCharacters);
      pending.add(key);
    }
    if (!inBook) return;
    book.set(key, (book.get(key) ?? 0) + 1);
    return () => {
      const remaining = book.get(key)! - 1;
      if (remaining) book.set(key, remaining);
      else book.delete(key);
    };
  }, [index, key, inBook, book, pending, dealCharacters, sculpture, count, store]);
  if (index === undefined) return undefined;
  const variant = Math.floor(index / count);
  const tile = index % count;
  const { name, position } = tiles[tile]!;
  return {
    name,
    position,
    tile,
    set: original ? ("legacy" as const) : style,
    original,
    sheet: original ? legacySheet : characterSheets[style],
    hue: sculpture ? null : characterHue(index),
    index,
    variant,
    sheetSize: original
      ? "400% 400%"
      : sculpture
        ? sculptures[sculpture].sheetSize
        : characterSheetSize,
    filter: variant && !sculpture ? `hue-rotate(${variantHue(index)}deg)` : undefined,
  };
}

export function ThreadCharacter({
  thread,
  working = false,
  size = "sidebar",
}: {
  thread: ScopedThreadRef;
  working?: boolean;
  size?: "sidebar" | "mention" | "chip";
}) {
  const character = useThreadCharacter(thread, size === "sidebar");
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const strip = useCharacterStrip(
    character?.set ?? "glazed",
    working && !still ? character?.tile : undefined,
  );
  const side = size === "sidebar" ? "1.25rem" : size === "chip" ? "1em" : "1rem";
  const dimensions = { display: "inline-block", width: side, height: side };
  const className = "pointer-events-none relative shrink-0";
  if (!character) return <span aria-hidden className={className} style={dimensions} />;
  const { name, position, index, variant, filter } = character;
  return (
    <span
      ref={working ? observeVisibleAnimation : undefined}
      data-thread-character={variant ? `${name}-${variant}` : name}
      data-working={working || undefined}
      aria-hidden="true"
      className={className}
      style={{
        ...dimensions,
        backgroundImage: strip ? undefined : `url("${character.sheet}")`,
        backgroundSize: character.sheetSize,
        scale: character.original && variant % 2 ? "-1 1" : undefined,
        backgroundPosition: position,
        filter,
      }}
    >
      {strip ? (
        <span
          className="absolute overflow-hidden"
          style={{ inset: `${((1 - frameSpan) / 2) * 100}%` }}
        >
          <span
            className="character-strip block h-full"
            style={{
              width: `${strip.frames * 100}%`,
              backgroundImage: `url("${strip.url}")`,
              backgroundSize: "100% 100%",
              animationDuration: `${strip.seconds}s`,
              animationTimingFunction: `steps(${strip.frames})`,
              // Neighbors with the same move shouldn't march in step.
              animationDelay: `-${((index * 0.277) % 1) * strip.seconds}s`,
            }}
          />
        </span>
      ) : null}
      {working && still ? (
        <svg
          className="absolute inset-0 size-full overflow-visible stroke-current"
          viewBox="0 0 40 40"
        >
          <path d="M29 3l2-5m3 9 5-3" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : null}
    </span>
  );
}
