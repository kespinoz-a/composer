import type { sculptures } from "./threadCharacterArt";

// One prerendered loop per piece. Loaded the first time an agent with a sculpted style works.
const strips = import.meta.glob<string>("../assets/{quarry,marble}-motion/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const seconds = { quarry: 3.4, marble: 3.8 };

export function sculptureStrip(set: keyof typeof sculptures, name: string) {
  const url = strips[`../assets/${set}-motion/${name.toLowerCase().replaceAll(" ", "-")}.webp`];
  return url === undefined ? undefined : { url, frames: 60, seconds: seconds[set] };
}
