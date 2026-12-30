import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/models";
import { createContext } from "react";
import * as Schema from "effect/Schema";
import { diagramError, SketchpadDiagram } from "@t3tools/shared/sketchpad";
import { compactDynamicToolOutput } from "@t3tools/shared/toolOutput";

export type DiagramRequest = { id: string; diagram: SketchpadDiagram; threadKey: string };
export const SketchpadLink = createContext<((request: DiagramRequest) => void) | null>(null);

const decode = Schema.decodeUnknownOption(SketchpadDiagram);
export function readAgentDiagram({ item, visibility }: ThreadStructureVisibleTurnItem) {
  if (item.type !== "dynamic_tool" || item.status !== "completed" || visibility !== "local") return;
  if (
    item.toolName !== "composer_sketchpad.draw_block_diagram" &&
    item.toolName !== "mcp__composer_sketchpad__draw_block_diagram" &&
    item.toolName !== "mcp__composer_sketchpad.draw_block_diagram"
  )
    return;
  if (compactDynamicToolOutput(item.output, item.toolName)?.isError) return;
  const input = decode(item.input);
  return input._tag === "Some" && !diagramError(input.value) ? input.value : undefined;
}

export const selectNewestDrawing = (rows: ReadonlyArray<ThreadStructureVisibleTurnItem>) =>
  rows.findLast((row) => readAgentDiagram(row) !== undefined);
