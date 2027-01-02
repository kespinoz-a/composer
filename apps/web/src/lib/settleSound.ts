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
/** Settling a group calls once per thread, each close behind the last; it should land as one sound. */
const SAME_GESTURE_MS = 150;
/** Pitched sounds climb a pentatonic scale, in semitones, while threads are settled in a run. */
const CLIMB = [0, 2, 4, 7, 9, 12, 14, 16];
const RUN_MS = 2500;
const pitched = new Set<SettleSound>(["drop", "home", "bowl", "glass"]);

/** A settle this soon after a press on the check is that press landing, already heard. */
const PRESS_MS = 1000;
/** Chrome closes a sound output after 30 quiet seconds, and opening it again is audible as a lag. */
const AWAKE_MS = 20_000;
let context: AudioContext | undefined;
const buffers = new Map<Audible, AudioBuffer>();
let awakeUntil = -Infinity;
let pressedAt = -Infinity;
let lastPlayedAt = -Infinity;
let lastSettledAt = -Infinity;
let run = 0;

const selected = () => readLocalStorageValue(KEY, DEFAULT, SettleSound);

export function useSettleSound() {
  return useLocalStorage(KEY, DEFAULT, SettleSound);
}

function start(output: AudioContext, buffer: AudioBuffer, rate = 1) {
  const source = output.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(output.destination);
  source.start();
  awakeUntil = performance.now() + AWAKE_MS;
}

async function prepare(output: AudioContext, sound: Audible): Promise<AudioBuffer> {
  const resumed = output.state === "running" ? undefined : output.resume();
  let buffer = buffers.get(sound);
  if (!buffer) {
    const response = await fetch(urls[sound]);
    buffer = await output.decodeAudioData(await response.arrayBuffer());
    buffers.set(sound, buffer);
  }
  await resumed;
  return buffer;
}

function play(sound: SettleSound, rate: number) {
  if (sound === "off" || typeof AudioContext === "undefined") return;
  const output = (context ??= new AudioContext({ latencyHint: "interactive" }));
  const buffer = buffers.get(sound);
  if (buffer && output.state === "running") start(output, buffer, rate);
  else
    void prepare(output, sound)
      .then((ready) => start(output, ready, rate))
      .catch(() => undefined);
}

/** Called as the pointer crosses the agents, so the output is open before the check is pressed. */
export function wakeSettleSound(): void {
  const now = performance.now();
  if (now < awakeUntil || typeof AudioContext === "undefined") return;
  // Browsers keep sound shut until the first click or key.
  if (navigator.userActivation?.hasBeenActive === false) return;
  awakeUntil = now + AWAKE_MS;
  const sound = selected();
  if (sound === "off") return;
  const output = (context ??= new AudioContext({ latencyHint: "interactive" }));
  void prepare(output, sound)
    .then(() => {
      // Only true zeros count as quiet, so a sound far too faint to hear opens the output.
      const faint = output.createBuffer(1, 480, output.sampleRate);
      faint.getChannelData(0).fill(1e-6);
      start(output, faint);
    })
    .catch(() => undefined);
}

function strike(now: number) {
  run = now - lastPlayedAt < RUN_MS ? Math.min(run + 1, CLIMB.length - 1) : 0;
  lastPlayedAt = now;
  const sound = selected();
  // Real objects never land twice the same way. A small change in pitch keeps repeats from grating.
  play(sound, pitched.has(sound) ? 2 ** (CLIMB[run]! / 12) : 0.955 + Math.random() * 0.09);
}

/** The check makes its sound going down, as a real switch does, not when it is let go. */
export function pressSettleSound(): void {
  pressedAt = performance.now();
  strike(pressedAt);
}

/** A press that spreads over more agents settles them on release, which then has its own sound. */
export function spreadSettlePress(): void {
  pressedAt = -Infinity;
}

export function playSettleSound(): void {
  const now = performance.now();
  const sameGesture = now - lastSettledAt < SAME_GESTURE_MS;
  lastSettledAt = now;
  if (now - pressedAt < PRESS_MS) pressedAt = -Infinity;
  else if (!sameGesture) strike(now);
}

export function previewSettleSound(sound: SettleSound): void {
  play(sound, 1);
}
