const minute = 60_000;
const hour = 60 * minute;
const tolerance = 5 * minute;

export interface UsageReading {
  /** Opaque identifier for a specific account, quota and reset. */
  readonly key: string;
  readonly checkedAt: number;
  readonly used: number;
  readonly reset: number;
  readonly minutes: number;
}

type Sample = readonly [checkedAt: number, used: number];
export type UsageHistory = Readonly<Record<string, readonly Sample[]>>;

// Keep one observation per minute per window. Only provider checks count as
// observations. Opening another chat must not turn a cached reading into a new one.
export function recordUsage(
  history: UsageHistory,
  readings: readonly UsageReading[],
  now: number,
): UsageHistory {
  const oldest = now - hour - tolerance;
  let next: Record<string, readonly Sample[]> | undefined;
  for (const { key, checkedAt, used, reset, minutes } of readings) {
    if (
      !Number.isFinite(checkedAt) ||
      checkedAt < oldest ||
      checkedAt > now + minute ||
      checkedAt < reset - minutes * minute ||
      checkedAt >= reset
    )
      continue;
    const series = (next ?? history)[key] ?? [];
    const last = series.at(-1);
    if (last && checkedAt <= last[0]) continue;
    const dropped = last && used < last[1];
    if (last && !dropped && checkedAt - last[0] < minute) continue;
    next ??= { ...history };
    next[key] = [...(dropped ? [] : series), [checkedAt, used]];
  }
  if (!next) return history;
  for (const [key, series] of Object.entries(next)) {
    if (!series.length || series[0]![0] < oldest) {
      const recent = series.filter(([at]) => at >= oldest);
      if (recent.length) next[key] = recent;
      else delete next[key];
    }
  }
  return next;
}

export type Runout = number | "reset" | "flat" | null;

export function usageForecast(
  reading: UsageReading,
  history: UsageHistory,
  now: number,
): { average: Runout; lastHour: Runout } {
  const { checkedAt, used, reset, minutes, key } = reading;
  const start = reset - minutes * minute;
  const unknown = { average: null, lastHour: null };
  if (
    now >= reset ||
    checkedAt < start ||
    checkedAt >= reset ||
    !Number.isFinite(checkedAt) ||
    checkedAt > now + minute
  )
    return unknown;
  if (used >= 100) return { average: 0, lastHour: 0 };
  if (now - checkedAt > tolerance) return unknown;

  function estimate(from: number, previous: number): Runout {
    if (from >= checkedAt || used < previous) return null;
    if (used === previous) return "flat";
    const at = checkedAt + ((100 - used) * (checkedAt - from)) / (used - previous);
    if (at >= reset) return "reset";
    // A stale projection isn't proof the user has actually hit the limit.
    return at <= now ? null : at - now;
  }

  const target = checkedAt - hour;
  const samples = history[key] ?? [];
  let baseline: Sample | undefined;
  for (const sample of samples) {
    const [at] = sample;
    if (at > target || at < target - tolerance || at < start) continue;
    baseline = sample;
  }
  return {
    average: estimate(start, 0),
    lastHour: baseline ? estimate(...baseline) : null,
  };
}
