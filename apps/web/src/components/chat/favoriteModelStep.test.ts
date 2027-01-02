import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";
import { stepFavoriteModel } from "./favoriteModelStep";

const claude = ProviderInstanceId.make("claudeAgent");
const codex = ProviderInstanceId.make("codex");
const models = [
  { instanceId: codex, slug: "astra" },
  { instanceId: codex, slug: "plain" },
  { instanceId: claude, slug: "opus" },
  { instanceId: claude, slug: "haiku" },
];
const step = (
  instanceId: ProviderInstanceId,
  slug: string,
  direction: 1 | -1,
  favorites = [
    { provider: codex, model: "astra" },
    { provider: claude, model: "haiku" },
    { provider: claude, model: "gone" },
    { provider: claude, model: "opus" },
  ],
) =>
  stepFavoriteModel({
    models,
    favorites,
    instanceOrder: [claude, codex],
    current: { instanceId, slug },
    direction,
  })?.slug ?? null;

it("steps through the favorites as the picker lists them and wraps at both ends", () => {
  expect(step(claude, "opus", 1)).toBe("haiku");
  expect(step(claude, "haiku", 1)).toBe("astra");
  expect(step(codex, "astra", 1)).toBe("opus");
  expect(step(claude, "opus", -1)).toBe("astra");
  expect(step(codex, "astra", -1)).toBe("haiku");
});

it("enters the list at its near end from a model that is no favorite", () => {
  expect(step(codex, "plain", 1)).toBe("opus");
  expect(step(codex, "plain", -1)).toBe("astra");
});

it("stays put without another favorite to go to", () => {
  expect(step(claude, "opus", 1, [])).toBeNull();
  expect(step(claude, "opus", 1, [{ provider: claude, model: "opus" }])).toBeNull();
  expect(step(codex, "plain", -1, [{ provider: claude, model: "opus" }])).toBe("opus");
});
