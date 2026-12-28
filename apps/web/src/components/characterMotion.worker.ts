/// <reference lib="webworker" />
import { gaits, legacyGaits } from "./characterGaits";
import { performMotion, temperaments, type Performance } from "./characterMotion";
import type { LegacyShape, Silhouette } from "./threadCharacterArt";

export type MotionRequest = Performance & {
  readonly id: number;
} & (
    | { readonly original: true; readonly shape: LegacyShape }
    | { readonly original: false; readonly shape: Silhouette }
  );
export type MotionReply =
  | { readonly id: number; readonly blob: Blob; readonly frames: number; readonly seconds: number }
  | { readonly id: number; readonly error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.addEventListener("message", async (event: MessageEvent<MotionRequest>) => {
  const request = event.data;
  const { id } = request;
  try {
    const gait = request.original
      ? legacyGaits[request.shape]
      : gaits[request.shape][temperaments.indexOf(request.temperament)]!;
    const { pixels, width, height, frames, seconds } = performMotion(request, gait);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")!.putImageData(new ImageData(pixels, width, height), 0, 0);
    const blob = await canvas.convertToBlob();
    scope.postMessage({ id, blob, frames, seconds } satisfies MotionReply, []);
  } catch (error) {
    scope.postMessage({ id, error: String(error) } satisfies MotionReply, []);
  }
});
