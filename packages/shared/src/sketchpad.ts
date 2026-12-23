import * as Schema from "effect/Schema";

export const sketchpadColors = ["neutral", "blue", "red", "yellow", "green", "purple"] as const;
const label = (max: number) =>
  Schema.Trimmed.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(max),
    Schema.isPattern(/^[^\r\n]+$/u),
  );
const name = label(60);
const color = Schema.optional(Schema.Literals(sketchpadColors));

/** A complete editable revision. Its owning conversation comes from the tool event. */
export const SketchpadDiagram = Schema.Struct({
  title: label(80),
  blocks: Schema.Array(
    Schema.Struct({
      name,
      description: Schema.optional(label(160)),
      group: Schema.optional(label(32)),
      note: Schema.optional(Schema.Boolean),
      color,
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(40)),
  arrows: Schema.Array(
    Schema.Struct({ from: name, to: name, color, label: Schema.optional(label(60)) }),
  ).check(Schema.isMaxLength(80)),
});
export type SketchpadDiagram = typeof SketchpadDiagram.Type;

export function diagramError(diagram: SketchpadDiagram): string | undefined {
  // WireProjection summarizes larger tool arguments instead of sending the diagram.
  if (new TextEncoder().encode(JSON.stringify(diagram)).byteLength > 16_384) {
    return "Split this into smaller diagrams below 16 KiB each.";
  }
  const names = new Set(diagram.blocks.map((block) => block.name));
  if (names.size !== diagram.blocks.length) return "Give each block a unique name.";
  const seen = new Set<string>();
  for (const { from, to } of diagram.arrows) {
    if (!names.has(from) || !names.has(to))
      return "Use exact block names for both ends of every arrow.";
    if (from === to) return "Each arrow must connect two different blocks.";
    const key = JSON.stringify([from, to]);
    if (seen.has(key)) return "Remove duplicate arrows between the same two blocks.";
    seen.add(key);
  }
  return undefined;
}
