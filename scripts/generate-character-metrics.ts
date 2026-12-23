// oxlint-disable effecttsgo/node-builtin-import -- One-shot asset generator, run when the sheet changes.
import * as NodeFS from "node:fs";
import sharp from "sharp";
import { format } from "vite-plus/fmt";

const root = new URL("../apps/web/src/", import.meta.url);

// In a monochrome set, rotating the same outline should contribute little to
// visual separation. Compare the 20px coverage masks every 15 degrees offline.
function alignedMasks(alpha: number[], side: number) {
  const center = (side - 1) / 2;
  const masks = [];
  for (let step = 0; step < 24; step++) {
    const angle = (step * Math.PI) / 12;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    for (const flip of [1, -1]) {
      masks.push(
        alpha.map((_, i) => {
          const x = (i % side) - center;
          const y = Math.floor(i / side) - center;
          const u = Math.round(center + flip * (x * cos - y * sin));
          const v = Math.round(center + x * sin + y * cos);
          return u < 0 || v < 0 || u >= side || v >= side ? 0 : alpha[v * side + u]!;
        }),
      );
    }
  }
  return masks;
}

async function measureSheet(name: string, matchOutlines = false) {
  const sheet = NodeFS.readFileSync(new URL("assets/" + name, root));
  const tile = 64;
  const { width, height } = await sharp(sheet).metadata();
  const columns = width / tile;

  // Compare coverage and shading on black and white, at mention and sidebar sizes.
  // Separating hue lets us compare later hue-rotated copies without rasterizing in the app.
  async function measure(index: number, size: number) {
    const pixels = await sharp(sheet)
      .extract({
        left: (index % columns) * tile,
        top: Math.floor(index / columns) * tile,
        width: tile,
        height: tile,
      })
      .resize(size, size)
      .ensureAlpha()
      .raw()
      .toBuffer();
    const shape = [];
    let x = 0,
      y = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i]!,
        g = pixels[i + 1]!,
        b = pixels[i + 2]!,
        a = pixels[i + 3]! / 255;
      const light = (a * (0.213 * r + 0.715 * g + 0.072 * b)) / 255;
      shape.push(a, light, light + 1 - a);
      x += a * (2 * r - g - b);
      y += a * Math.sqrt(3) * (g - b);
    }
    return { shape, hue: Math.round((Math.atan2(y, x) * 180) / Math.PI) };
  }

  function meanSquare(a: number[], b: number[]) {
    let total = 0;
    for (let i = 0; i < a.length; i++) total += (a[i]! - b[i]!) ** 2;
    return total / a.length;
  }

  const tiles = [];
  const rows = [];
  for (let i = 0; i < columns * (height / tile); i++) {
    const small = await measure(i, 16);
    const large = await measure(i, 20);
    const alpha = large.shape.filter((_, index) => index % 3 === 0);
    const masks = matchOutlines ? alignedMasks(alpha, 20) : [];
    // Store each unordered pair once. Preserve a contribution from shading
    // and interior details even for two parts with identical profiles.
    const distances = tiles.map((other) => {
      const pixels =
        (meanSquare(small.shape, other.small) + meanSquare(large.shape, other.large)) / 2;
      let outline = pixels;
      for (const mask of masks) outline = Math.min(outline, meanSquare(mask, other.alpha));
      return Math.round(255 * Math.sqrt((pixels + 3 * outline) / 4));
    });
    rows.push(`  [${large.hue}, "${Buffer.from(distances).toString("base64")}"],`);
    tiles.push({ small: small.shape, large: large.shape, alpha });
  }
  return rows.join("\n");
}

// The working animation redraws the eyes, so record where each painted pair sits:
// both centers in quarter pixels, left then right, and the tilt in degrees plus 90.
async function locateEyes(name: string) {
  const image = sharp(NodeFS.readFileSync(new URL("assets/" + name, root)));
  const { width } = await image.metadata();
  const scale = name.endsWith(".svg") ? 1 : width / 768;
  const { data, info } = await image
    .resize(Math.round(width / scale))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const side = 64;
  const columns = info.width / side;
  const bytes = [];
  for (let tile = 0; tile < columns * (info.height / side); tile++) {
    const dark = Array.from({ length: side * side }, (_, i) => {
      const x = (tile % columns) * side + (i % side);
      const y = Math.floor(tile / columns) * side + Math.floor(i / side);
      const at = (y * info.width + x) * 4;
      return Math.max(data[at]!, data[at + 1]!, data[at + 2]!) < 62 && data[at + 3]! > 200;
    });
    const blobs: number[][] = [];
    dark.forEach((_, start) => {
      if (!dark[start]) return;
      const blob = [start];
      dark[start] = false;
      for (const i of blob) {
        for (const j of [i - 1, i + 1, i - side, i + side]) {
          if (Math.abs((j % side) - (i % side)) > 1 || !dark[j]) continue;
          dark[j] = false;
          blob.push(j);
        }
      }
      blobs.push(blob);
    });
    const eyes = blobs
      .sort((a, b) => b.length - a.length)
      .slice(0, 2)
      .map((blob) => {
        const points = blob.map((i) => [(i % side) + 0.5, Math.floor(i / side) + 0.5] as const);
        const x = points.reduce((sum, point) => sum + point[0], 0) / points.length;
        const y = points.reduce((sum, point) => sum + point[1], 0) / points.length;
        let xx = 0,
          yy = 0,
          xy = 0;
        for (const [px, py] of points) {
          xx += (px - x) ** 2;
          yy += (py - y) ** 2;
          xy += (px - x) * (py - y);
        }
        const axis = (Math.atan2(2 * xy, xx - yy) * 90) / Math.PI;
        return { x, y, axis: (axis + 180) % 180 };
      })
      .sort((a, b) => a.x - b.x);
    if (eyes.length !== 2) throw new Error(`${name} tile ${tile} needs two eyes`);
    for (const { x, y } of eyes) bytes.push(Math.round(x * 4), Math.round(y * 4));
    bytes.push(Math.round((eyes[0]!.axis + eyes[1]!.axis) / 2));
  }
  return Buffer.from(bytes).toString("base64");
}

const file = new URL("components/threadCharacterMetrics.generated.ts", root);
const { code, errors } = await format(
  file.pathname,
  `// Generated by node scripts/generate-character-metrics.ts. Each row holds the hue
// in degrees and the RMS distances to the preceding tiles in sheet order.
export const characterMetrics: ReadonlyArray<readonly [number, string]> = [
${await measureSheet("thread-characters.webp")}
];
export const quarryMetrics: ReadonlyArray<readonly [number, string]> = [
${await measureSheet("thread-characters-quarry.webp", true)}
];
export const marbleMetrics: ReadonlyArray<readonly [number, string]> = [
${await measureSheet("thread-characters-marble.webp", true)}
];
export const legacyMetrics: ReadonlyArray<readonly [number, string]> = [
${await measureSheet("thread-characters-legacy.svg")}
];
// Eye positions for the painted sheets, which share one layout, and the originals.
export const characterEyes = atob("${await locateEyes("thread-characters.webp")}");
export const legacyEyes = atob("${await locateEyes("thread-characters-legacy.svg")}");
`,
);
if (errors.length) throw new Error(JSON.stringify(errors));
NodeFS.writeFileSync(file, code);
