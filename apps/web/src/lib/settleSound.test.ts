import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

let now = 0;
let plays: number[] = [];
let faint = 0;

class FakeAudioContext {
  state = "suspended";
  sampleRate = 48_000;
  destination = {};
  resume = async () => void (this.state = "running");
  decodeAudioData = async () => ({ sound: true });
  createBuffer = () => ({ sound: false, getChannelData: () => new Float32Array(1) });
  createBufferSource = () => {
    const source = {
      buffer: undefined as { sound: boolean } | undefined,
      playbackRate: { value: 1 },
      connect: () => undefined,
      start: () => void (source.buffer?.sound ? plays.push(now) : faint++),
    };
    return source;
  };
}

async function awake() {
  const sound = await import("./settleSound");
  sound.wakeSettleSound();
  await vi.waitFor(() => expect(faint).toBe(1));
  return sound;
}

beforeEach(() => {
  vi.resetModules();
  now = 10_000;
  plays = [];
  faint = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(1) })),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("sounds on the press, in the same instant, and not again when the click settles", async () => {
  const sound = await awake();
  sound.pressSettleSound();
  expect(plays).toEqual([10_000]);
  now += 120;
  sound.playSettleSound();
  expect(plays).toEqual([10_000]);
});

it("sounds for every press of a run, even one that was backed out of", async () => {
  const sound = await awake();
  sound.pressSettleSound();
  now += 200;
  sound.pressSettleSound();
  now += 5;
  sound.playSettleSound();
  now += 200;
  sound.playSettleSound();
  expect(plays).toEqual([10_000, 10_200, 10_405]);
});

it("sounds once more when a press that spread over several agents lets go", async () => {
  const sound = await awake();
  sound.pressSettleSound();
  sound.spreadSettlePress();
  now += 400;
  // A busy machine takes a moment over each agent.
  for (let agent = 0; agent < 4; agent++, now += 90) sound.playSettleSound();
  expect(plays).toEqual([10_000, 10_400]);
});
