// One prerendered loop per machined part. Loaded the first time a Quarry agent works.
const strips = import.meta.glob<string>("../assets/quarry-motion/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

export function quarryStrip(name: string) {
  const url = strips[`../assets/quarry-motion/${name.toLowerCase().replaceAll(" ", "-")}.webp`];
  return url === undefined ? undefined : { url, frames: 60, seconds: 3.4 };
}
