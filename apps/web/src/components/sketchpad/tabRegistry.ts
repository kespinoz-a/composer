import type { AttachPreviewFile } from "../media/mediaContent";

// A tab can outlive its chat view. Only the original, mounted view may
// receive an attachment, even when two environments share a thread name.
export const browserPads = new Map<
  string,
  {
    reclaim: () => void;
    availability: () => void;
  }
>();
export const activePads = new Map<string, AttachPreviewFile>();
export function registerPad(key: string, attach: AttachPreviewFile) {
  activePads.set(key, attach);
  browserPads.get(key)?.availability();
  return () => {
    if (activePads.get(key) !== attach) return;
    activePads.delete(key);
    browserPads.get(key)?.availability();
  };
}
