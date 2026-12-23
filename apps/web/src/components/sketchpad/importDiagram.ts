import { sketchpadColors } from "@t3tools/shared/sketchpad";
import { randomUUID } from "~/lib/utils";
import type { DiagramRequest } from "./agentDiagram";
import { arrange, blockAt, remove, type Diagram } from "./diagram";
import { scene } from "./scene";
import { changeSketch, contents, fit, type Sketch } from "./sketch";

function layout({ id, diagram }: DiagramRequest): Diagram {
  const groups = new Map<string, Diagram["groups"][number]>();
  const blocks = diagram.blocks.map(({ name, color, description, group, note }) => {
    const ink = sketchpadColors.indexOf(color ?? "neutral");
    if (group && !groups.has(group)) groups.set(group, { id: randomUUID(), ink, text: group });
    return {
      ...blockAt({ x: 0, y: 0 }, ink, name, note),
      description,
      group: group ? groups.get(group)!.id : undefined,
      revision: id,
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

export function importDiagram(sketch: Sketch, request: DiagramRequest, view: DOMRect): Sketch {
  const { diagram, marks } = contents(sketch.past);
  const imported = diagram.blocks.filter((b) => b.revision !== undefined);
  if (imported.some((b) => b.revision === request.id)) {
    return { ...sketch, camera: fit(scene(diagram, marks).bounds, view) };
  }
  // Replace only the last agent revision. Position it beside the user's work
  // and keep the entire swap, including any edited connections, undoable.
  const kept = remove(
    diagram,
    imported.map((b) => b.id),
  );
  const existing = scene(kept, marks).bounds;
  const next = layout(request);
  const box = scene(next, []).bounds!;
  const dx = existing ? existing.x + existing.width + 72 - box.x : 0;
  const dy = existing ? existing.y + existing.height / 2 - (box.y + box.height / 2) : 0;
  const merged = {
    ...kept,
    blocks: [...kept.blocks, ...next.blocks.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }))],
    groups: [...kept.groups, ...next.groups],
    edges: [...kept.edges, ...next.edges],
  };
  return { ...changeSketch(sketch, merged), camera: fit(scene(merged, marks).bounds, view) };
}
