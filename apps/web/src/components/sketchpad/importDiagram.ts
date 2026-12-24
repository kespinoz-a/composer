import type { DiagramRequest } from "./agentDiagram";
import { layoutDiagram } from "./agentLayout";
import { enclose, remove, type Block, type Diagram } from "./diagram";
import { scene } from "./scene";
import { changeSketch, contents, fit, type Sketch } from "./sketch";

const boundsOf = (diagram: Diagram, keep: (block: Block) => boolean) =>
  scene(
    remove(
      diagram,
      diagram.blocks.filter((b) => !keep(b)).map((b) => b.id),
    ),
    [],
  ).bounds;

/**
 * Puts an agent's drawing in the sketch and looks at it. A drawing with a title already here
 * replaces that one. Others, and the user's own work, stay where they are. The whole swap,
 * including any edited connections, is one undo step.
 */
export function importDiagram(sketch: Sketch, request: DiagramRequest, view: DOMRect): Sketch {
  const { diagram, marks } = contents(sketch.past);
  const shown = boundsOf(diagram, (b) => b.revision === request.id);
  if (shown) return { ...sketch, camera: fit(shown, view) };

  const { title } = request.diagram;
  const earlier = (b: Block) => b.revision !== undefined && (b.drawing ?? title) === title;
  const kept = remove(
    diagram,
    diagram.blocks.filter(earlier).map((b) => b.id),
  );
  const others = scene(kept, marks).bounds;
  const last = boundsOf(diagram, earlier);
  const next = layoutDiagram(request.diagram, request.id);
  const box = scene(next, []).bounds!;
  // A revision takes its old place, unless it has outgrown it.
  let at = last ?? { x: box.x, y: box.y };
  if (others) {
    const both = enclose([others, { ...box, x: at.x, y: at.y }]);
    const apart =
      both.width >= others.width + box.width + 24 || both.height >= others.height + box.height + 24;
    if (!last || !apart) {
      at = {
        x: others.x + others.width + 72,
        y: others.y + others.height / 2 - box.height / 2,
      };
    }
  }
  const dx = at.x - box.x;
  const dy = at.y - box.y;
  const merged = {
    ...kept,
    blocks: [...kept.blocks, ...next.blocks.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }))],
    groups: [...kept.groups, ...next.groups],
    edges: [...kept.edges, ...next.edges],
  };
  return {
    ...changeSketch(sketch, merged),
    camera: fit({ ...box, x: at.x, y: at.y }, view),
  };
}
