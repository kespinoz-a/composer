import { sketchpadColors, type SketchpadDiagram } from "@t3tools/shared/sketchpad";
import { randomUUID } from "../../lib/randomUuid";
import { arrange, blockAt, type Diagram } from "./diagram";

/** Lays out an agent's diagram. The app and the agent's own picture of it both start here. */
export function layoutDiagram(diagram: SketchpadDiagram, revision?: string): Diagram {
  const groups = new Map<string, Diagram["groups"][number]>();
  const blocks = diagram.blocks.map(({ name, color, description, group, note }) => {
    const ink = sketchpadColors.indexOf(color ?? "neutral");
    if (group && !groups.has(group)) groups.set(group, { id: randomUUID(), ink, text: group });
    return {
      ...blockAt({ x: 0, y: 0 }, ink, name, note),
      description,
      group: group ? groups.get(group)!.id : undefined,
      ...(revision === undefined ? {} : { revision, drawing: diagram.title }),
    };
  });
  const byName = new Map(blocks.map((b) => [b.text, b]));
  const edges = diagram.arrows.map(({ from, to, color, label }) => {
    const source = byName.get(from)!;
    return {
      id: randomUUID(),
      from: source.id,
      to: byName.get(to)!.id,
      label,
      ink: color ? sketchpadColors.indexOf(color) : source.ink,
    };
  });
  return arrange({ blocks, groups: [...groups.values()], edges, consumed: [] });
}
