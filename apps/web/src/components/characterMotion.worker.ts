/// <reference lib="webworker" />
import { performMotion, type Performance } from "./characterMotion";

export interface MotionRequest extends Performance {
  readonly id: number;
}
export type MotionReply =
  | { readonly id: number; readonly blob: Blob; readonly frames: number; readonly seconds: number }
  | { readonly id: number; readonly error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.addEventListener("message", async (event: MessageEvent<MotionRequest>) => {
  const { id } = event.data;
  try {
    const { pixels, width, height, frames, seconds } = performMotion(event.data);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")!.putImageData(new ImageData(pixels, width, height), 0, 0);
    const blob = await canvas.convertToBlob();
    scope.postMessage({ id, blob, frames, seconds } satisfies MotionReply, []);
  } catch (error) {
    scope.postMessage({ id, error: String(error) } satisfies MotionReply, []);
  }
});
