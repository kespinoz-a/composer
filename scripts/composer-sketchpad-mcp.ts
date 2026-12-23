// Run `vp run sketchpad:build` in scripts, then register composer_sketchpad with Node and the absolute .t3/sketchpad.cjs path.
// The caller’s transcript owns the diagram. This process keeps no session state.
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeStdio from "@effect/platform-node/NodeStdio";
import { diagramError, SketchpadDiagram } from "@t3tools/shared/sketchpad";
// oxlint-disable-next-line t3code/no-raw-mcp-registration -- standalone local stdio process, never registered on the server's /mcp endpoint.
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

const draw = Tool.make("draw_block_diagram", {
  description:
    "Create an editable block diagram in this conversation's Composer Sketchpad for discussing architecture or flows. Supply a short title, uniquely named blocks, and arrows using the exact names. An arrow may include a short label naming the data it carries, such as message or result. Use group for a shared frame, note for an annotation. Layout is automatic and feedback arrows are allowed. To revise, send the complete diagram again. The user opens the result from chat. This tool cannot read local drawings.",
  parameters: SketchpadDiagram,
  success: Schema.Struct({ message: Schema.String }),
  failure: Schema.String,
  failureMode: "return",
})
  .annotate(Tool.Destructive, false)
  .annotate(Tool.OpenWorld, false);
const toolkit = Toolkit.make(draw);
const handlers = toolkit.toLayer({
  draw_block_diagram: (diagram) => {
    const error = diagramError(diagram);
    return error
      ? Effect.fail(error)
      : Effect.succeed({ message: "Diagram ready to open in this conversation's Sketchpad." });
  },
});
McpServer.layerStdio({
  name: "composer_sketchpad",
  version: "1.1.0",
  protocols: [
    McpProtocol.v2025_11_25,
    McpProtocol.v2025_06_18,
    McpProtocol.v2025_03_26,
    McpProtocol.v2024_11_05,
  ],
  // oxlint-disable-next-line t3code/no-raw-mcp-registration -- only this stdio client can call the stateless diagram validator.
  registrations: McpServer.toolkit(toolkit).pipe(Layer.provide(handlers)),
  onStdinEnd: "interrupt",
}).pipe(Layer.provide(NodeStdio.layer), Layer.launch, NodeRuntime.runMain);
