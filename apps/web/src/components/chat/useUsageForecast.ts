import type {
  EnvironmentId,
  ServerProvider,
  ServerProviderUsageLimits,
  ServerProviderUsageWindow,
} from "@t3tools/contracts";
import type { LimitPoolWindow } from "@t3tools/shared/usageLimits";
import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { recordUsage, usageForecast, type UsageReading } from "./usageForecast";

const History = Schema.Record(
  Schema.String,
  Schema.Array(Schema.Tuple([Schema.Finite, Schema.Finite])),
);

export function usageReading(
  environmentId: EnvironmentId,
  provider: ServerProvider | undefined,
  limits: ServerProviderUsageLimits | undefined,
  window: ServerProviderUsageWindow | LimitPoolWindow,
): UsageReading | null {
  const members = "members" in window ? window.members : null;
  const source = "members" in window ? window.members[0]?.window : window;
  if (!provider || !source?.windowDurationMins || !source.resetsAt) return null;
  // A staggered pool can partially refill before the projected runout.
  if (
    members?.some(
      (member) =>
        member.window.resetsAt !== source.resetsAt ||
        member.window.windowDurationMins !== source.windowDurationMins,
    )
  )
    return null;
  const reset = Date.parse(source.resetsAt);
  const checkedAt = members
    ? Math.min(...members.map((member) => Date.parse(member.account.limits.checkedAt)))
    : Date.parse(limits?.checkedAt ?? "");
  if (!Number.isFinite(reset) || !Number.isFinite(checkedAt)) return null;
  const account = members
    ? members.map((member) => member.account.key).sort()
    : [
        provider.auth.workspaceId,
        provider.auth.profileId,
        provider.auth.email,
        limits?.credentialFingerprint,
      ];
  // Keep account names and credential identifiers out of browser storage.
  const key = String(
    Hash.string(
      JSON.stringify([
        environmentId,
        provider.instanceId,
        account,
        source.id,
        source.windowDurationMins,
        reset,
      ]),
    ),
  );
  return { key, checkedAt, used: window.usedPercent, reset, minutes: source.windowDurationMins };
}

export function useUsageForecast(windows: readonly { sample: UsageReading | null }[], now: number) {
  const [history, save] = useLocalStorage("composer:quota-history:v1", {}, History);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- persist provider observations to local storage for other chats and future sessions.
  useEffect(() => {
    const samples = windows.flatMap(({ sample }) => (sample ? [sample] : []));
    if (recordUsage(history, samples, now) !== history) {
      save((current) => recordUsage(current, samples, now));
    }
  }, [history, now, save, windows]);
  const selected = windows[0]?.sample;
  return selected ? usageForecast(selected, history, now) : null;
}
