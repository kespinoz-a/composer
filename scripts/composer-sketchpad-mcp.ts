// Run `vp run sketchpad:build` in scripts and copy .t3/sketchpad.cjs to a folder of its own. In that folder, run
// `npm install @napi-rs/canvas@1.0.13`. Then register composer_sketchpad with Node and the copy's absolute path.
// The caller’s transcript owns the diagram. This process keeps no session state.
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeStdio from "@effect/platform-node/NodeStdio";
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2";
import { diagramError, SketchpadDiagram } from "@t3tools/shared/sketchpad";
import * as McpProtocol from "effect/ai/McpProtocol";
// oxlint-disable-next-line t3code/no-raw-mcp-registration -- standalone local stdio process, never registered on the server's /mcp endpoint.
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { layoutDiagram } from "../apps/web/src/components/sketchpad/agentLayout.ts";
import {
  paintPicture,
  palettes,
  pictureSize,
  scene,
} from "../apps/web/src/components/sketchpad/scene.ts";

class PictureError extends Schema.TaggedError<PictureError>()("PictureError", {
  cause: Schema.Defect(),
}) {}
const failed = (cause: unknown) => new PictureError({ cause });

/** The drawing as Sketchpad lays it out and paints it. */
const picture = Effect.fn("picture")(function* (diagram: SketchpadDiagram) {
  // Every agent session starts this process and few of them draw, so the canvas loads with a drawing.
  const { createCanvas, GlobalFonts, Path2D } = yield* Effect.tryPromise({
    try: () => import("@napi-rs/canvas"),
    catch: failed,
  });
  const paint = () => {
    // Sketchpad uses the Mac's own font. Inter is close to it, and lines break by a fixed table.
    if (!GlobalFonts.has("system-ui")) GlobalFonts.register(Buffer.from(inter), "system-ui");
    Object.assign(globalThis, { Path2D });
    const drawing = scene(layoutDiagram(diagram), []);
    const { width, height } = pictureSize(drawing.bounds!);
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    paintPicture(context, drawing, drawing.bounds!, palettes.dark);
    return canvas.toBuffer("image/png");
  };
  return yield* Effect.try({ try: paint, catch: failed });
});

const draw = Tool.make("draw_block_diagram", {
  description:
    "Draw an editable block diagram for discussing architecture or flows. The user gets it in this conversation's Composer Sketchpad, and you get a picture of the same drawing. Check the picture before you tell the user about it. If lines are hard to follow, labels crowd each other or the drawing is too wide to read, change the blocks, groups, labels or arrows and draw it again. Supply a short title, uniquely named blocks, and arrows using the exact names. An arrow may include a short label naming the data it carries, such as message or result. Use group for a shared frame, note for an annotation. Layout is automatic and feedback arrows are allowed. To revise, send the complete diagram again under the same title. Another title puts another diagram beside it. This tool cannot read what the user changes in the Sketchpad.",
  parameters: SketchpadDiagram,
  success: Schema.Struct({
    message: Schema.String,
    picture: Schema.optional(Schema.Uint8ArrayFromBase64),
  }),
  failure: Schema.String,
  failureMode: "return",
})
  .annotate(Tool.Destructive, false)
  .annotate(Tool.OpenWorld, false);
const toolkit = Toolkit.make(draw);
const handlers = toolkit.toLayer({
  draw_block_diagram: (diagram) => {
    const error = diagramError(diagram);
    if (error) return Effect.fail(error);
    const where = `"${diagram.title}" is in the chat and in this conversation's Sketchpad.`;
    return picture(diagram).pipe(
      Effect.map((png) => ({
        message: `${where} The user sees the drawing in this picture.`,
        picture: new Uint8Array(png),
      })),
      Effect.catch((cause) =>
        Effect.succeed({
          message: `${where} Its picture could not be made here, so you have not seen the layout. ${String(cause.cause)}`,
        }),
      ),
    );
  },
});
McpServer.layerStdio({
  name: "composer_sketchpad",
  version: "1.2.0",
  protocols: [
    McpProtocol.v2025_11_25,
    McpProtocol.v2025_06_18,
    McpProtocol.v2025_03_26,
    McpProtocol.v2024_11_05,
  ],
  // oxlint-disable-next-line t3code/no-raw-mcp-registration -- only this stdio client can call the stateless diagram validator.
  registrations: McpServer.toolkit(toolkit, {
    content: {
      draw_block_diagram: (result) => [
        { type: "text", text: result.message },
        ...(result.picture
          ? [{ type: "image" as const, data: result.picture, mimeType: "image/png" }]
          : []),
      ],
    },
  }).pipe(Layer.provide(handlers)),
  onStdinEnd: "interrupt",
}).pipe(Layer.provide(NodeStdio.layer), Layer.launch, NodeRuntime.runMain);
