import { useEffect, useState } from "react";
import legacySheet from "../assets/thread-characters-legacy.svg";
import { readEyes } from "./characterMotion";
import type { MotionReply, MotionRequest } from "./characterMotion.worker";
import {
  characterColumns,
  characterRows,
  characters,
  isSculpture,
  legacyCharacters,
  sculptures,
} from "./threadCharacterArt";
import { characterEyes, legacyEyes } from "./threadCharacterMetrics.generated";
import { characterSheets, type characterStyles } from "./threadCharacterStyle";

/** A loop laid out as one row of square frames. */
export interface CharacterStrip {
  readonly url: string;
  readonly frames: number;
  readonly seconds: number;
}

export type CharacterSet = (typeof characterStyles)[number] | "legacy";

const kept = 48;
const strips = new Map<string, { strip: Promise<CharacterStrip>; users: number }>();
const sheets = new Map<string, Promise<HTMLImageElement>>();
const waiting = new Map<number, (reply: MotionReply) => void>();
let worker: Worker | undefined;
let requests = 0;

function loadSheet(url: string) {
  let sheet = sheets.get(url);
  if (!sheet) {
    const image = new Image();
    image.src = url;
    sheet = image.decode().then(() => image);
    sheet.catch(() => sheets.delete(url));
    sheets.set(url, sheet);
  }
  return sheet;
}

/** Decoded before use so the still never blinks out while the loop loads. */
async function ready(strip: CharacterStrip) {
  const image = new Image();
  image.src = strip.url;
  await image.decode();
  return strip;
}

async function produce(set: CharacterSet, tile: number) {
  if (isSculpture(set)) {
    const { name } = sculptures[set].characters[tile]!;
    const { sculptureStrip } = await import("./sculptureMotion");
    const strip = sculptureStrip(set, name);
    if (!strip) throw new Error(`No loop for ${name}`);
    return ready(strip);
  }
  const original = set === "legacy";
  const image = await loadSheet(original ? legacySheet : characterSheets[set]);
  const columns = original ? 4 : characterColumns;
  const rows = original ? 4 : characterRows;
  const cast = original
    ? { original, shape: legacyCharacters[tile]!.shape }
    : { original, shape: characters[tile]!.shape };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const x = -64 * (tile % columns);
  const y = -64 * Math.floor(tile / columns);
  context.drawImage(image, x, y, 64 * columns, 64 * rows);
  const { data: pixels } = context.getImageData(0, 0, 64, 64);

  worker ??= startWorker();
  const id = requests++;
  const reply = await new Promise<MotionReply>((resolve) => {
    waiting.set(id, resolve);
    const request: MotionRequest = {
      id,
      pixels,
      eyes: readEyes(original ? legacyEyes : characterEyes, tile),
      ...cast,
      temperament: (original ? legacyCharacters : characters)[tile]!.temperament,
      square: set === "paper",
    };
    worker!.postMessage(request, []);
  });
  if ("error" in reply) throw new Error(reply.error);
  return ready({
    url: URL.createObjectURL(reply.blob),
    frames: reply.frames,
    seconds: reply.seconds,
  });
}

function startWorker() {
  const started = new Worker(new URL("./characterMotion.worker.ts", import.meta.url), {
    type: "module",
  });
  started.addEventListener("message", (event: MessageEvent<MotionReply>) => {
    waiting.get(event.data.id)?.(event.data);
    waiting.delete(event.data.id);
  });
  started.addEventListener("error", (event) => {
    for (const [id, resolve] of waiting) resolve({ id, error: event.message });
    waiting.clear();
    started.terminate();
    worker = undefined;
  });
  return started;
}

function claim(key: string, set: CharacterSet, tile: number) {
  let entry = strips.get(key);
  if (!entry) {
    entry = { strip: produce(set, tile), users: 0 };
    // A failed loop leaves the still in place. The next turn tries again.
    entry.strip.catch(() => strips.delete(key));
  }
  // Reinserting keeps the map in order of last use.
  strips.delete(key);
  strips.set(key, entry);
  entry.users++;
  for (const [oldest, old] of strips) {
    if (strips.size <= kept) break;
    if (old.users) continue;
    strips.delete(oldest);
    void old.strip.then(({ url }) => URL.revokeObjectURL(url));
  }
  return entry;
}

/** The working loop for a character, once it has been drawn. Pass no tile while it rests. */
export function useCharacterStrip(set: CharacterSet, tile: number | undefined) {
  const [loaded, setLoaded] = useState<{ key: string; strip: CharacterStrip }>();
  const key = `${set}:${tile}`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds a cached loop until the character stops working, so its image URL stays valid
  useEffect(() => {
    if (tile === undefined) return;
    let current = true;
    const entry = claim(key, set, tile);
    entry.strip.then(
      (strip) => {
        if (current) setLoaded({ key, strip });
      },
      () => {},
    );
    return () => {
      current = false;
      entry.users--;
    };
  }, [key, set, tile]);
  return tile !== undefined && loaded?.key === key ? loaded.strip : undefined;
}
