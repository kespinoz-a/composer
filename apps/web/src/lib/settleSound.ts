import * as Schema from "effect/Schema";

import bookUrl from "../assets/settle/book.mp3?url";
import bowlUrl from "../assets/settle/bowl.mp3?url";
import coinUrl from "../assets/settle/coin.mp3?url";
import columnUrl from "../assets/settle/column.mp3?url";
import dropUrl from "../assets/settle/drop.mp3?url";
import glassUrl from "../assets/settle/glass.mp3?url";
import homeUrl from "../assets/settle/home.mp3?url";
import latchUrl from "../assets/settle/latch.mp3?url";
import pencilUrl from "../assets/settle/pencil.mp3?url";
import stoneUrl from "../assets/settle/stone.mp3?url";
import { readLocalStorageValue, useLocalStorage } from "../hooks/useLocalStorage";

const SettleSound = Schema.Literals([
  "off",
  "stone",
  "drop",
  "home",
  "coin",
  "column",
  "latch",
  "book",
  "pencil",
  "bowl",
  "glass",
]);
export type SettleSound = typeof SettleSound.Type;
type Audible = Exclude<SettleSound, "off">;
export const settleSounds = SettleSound.literals;

const urls: Record<Audible, string> = {
  stone: stoneUrl,
  drop: dropUrl,
  home: homeUrl,
  coin: coinUrl,
  column: columnUrl,
  latch: latchUrl,
  book: bookUrl,
  pencil: pencilUrl,
  bowl: bowlUrl,
  glass: glassUrl,
};

const KEY = "composer:settle-sound";
const DEFAULT: SettleSound = "stone";
/** Settling a group calls once per thread in the same instant; it should land as one sound. */
const SAME_GESTURE_MS = 60;
/** Pitched sounds climb a pentatonic scale, in semitones, while threads are settled in a run. */
const CLIMB = [0, 2, 4, 7, 9, 12, 14, 16];
const RUN_MS = 2500;
const pitched = new Set<SettleSound>(["drop", "home", "bowl", "glass"]);

// The next play is always loaded ahead: settling re-renders the sidebar, and a load that has to
// wait behind that lands audibly after the press.
let next: { sound: Audible; audio: HTMLAudioElement } | undefined;
let lastPlayedAt = -Infinity;
let run = 0;

function load(sound: SettleSound) {
  if (sound === "off" || typeof Audio === "undefined") return undefined;
  if (next?.sound === sound) return next;
  const audio = new Audio(urls[sound]);
  audio.preload = "auto";
  audio.preservesPitch = false;
  return { sound, audio };
}

const selected = () => readLocalStorageValue(KEY, DEFAULT, SettleSound);
next = load(selected());

export function useSettleSound() {
  return useLocalStorage(KEY, DEFAULT, SettleSound);
}

function play(sound: SettleSound, rate: number) {
  const ready = load(sound);
  next = undefined;
  if (!ready) return;
  ready.audio.playbackRate = rate;
  void ready.audio.play().catch(() => undefined);
  next = load(sound);
}

export function playSettleSound(): void {
  const now = performance.now();
  const elapsed = now - lastPlayedAt;
  if (elapsed < SAME_GESTURE_MS) return;
  lastPlayedAt = now;
  run = elapsed < RUN_MS ? Math.min(run + 1, CLIMB.length - 1) : 0;
  const sound = selected();
  // Real objects never land twice the same way. A small change in pitch keeps repeats from grating.
  play(sound, pitched.has(sound) ? 2 ** (CLIMB[run]! / 12) : 0.955 + Math.random() * 0.09);
}

export function previewSettleSound(sound: SettleSound): void {
  play(sound, 1);
}
