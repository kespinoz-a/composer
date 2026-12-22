import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ServerProvider, ServerProviderUsageWindow } from "@t3tools/contracts";
import {
  planUsageWindows,
  elapsedShare,
  windowLimitsModel,
  type LimitPoolWindow,
} from "@t3tools/shared/usageLimits";
import { formatDuration, limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { useGT, useMessages } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { serverEnvironment } from "../../state/server";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { ThreadDetailsUsageInput } from "./ThreadDetailsUsage";
import {
  nextPoolReset,
  resolveThreadDetailsLimits,
  resolveThreadHttpQuotas,
} from "./ThreadDetailsUsage.logic";
import { usageReading, useUsageForecast } from "./useUsageForecast";
import type { Runout } from "./usageForecast";

type UsageWindow = ServerProviderUsageWindow | LimitPoolWindow;

function reading(window: UsageWindow, model: string | null, now: number) {
  const pooled = "members" in window;
  const source = pooled ? window.members[0]?.window : window;
  if (!source || !windowLimitsModel(source, model)) return null;
  if (source.modelIds && (!model || !source.modelIds.includes(model))) return null;
  if (source.providerIds && (!model || !source.providerIds.includes(model.split("/")[0]!)))
    return null;
  const reset = pooled
    ? nextPoolReset(window, now)?.at
    : window.resetsAt
      ? Date.parse(window.resetsAt)
      : undefined;
  if (reset && reset <= now) return null;
  if (pooled && !reset && window.resets.length && window.resets.every((clock) => clock.at <= now))
    return null;
  const elapsed = pooled
    ? window.paceRemainingPercent === null
      ? null
      : 1 - window.paceRemainingPercent / 100
    : elapsedShare(window, now);
  const used = window.usedPercent;
  const pace = elapsed === null ? null : 100 * elapsed;
  return { label: window.label, minutes: source.windowDurationMins, used, pace, reset };
}

function rankedLimits(
  environmentId: EnvironmentId,
  usage: ThreadDetailsUsageInput,
  providers: readonly ServerProvider[],
  now: number,
) {
  const { providerInstanceId, model, sources } = usage;
  const resolved = resolveThreadDetailsLimits(providerInstanceId, model, providers, sources, now);
  const limits = resolved?.kind === "instance" ? resolved.limits : undefined;
  const provider = providers.find((entry) => entry.instanceId === providerInstanceId);
  const driver = provider?.driver;
  const windows =
    resolved?.kind === "pool"
      ? resolved.windows
      : limits && !limitsNotice(limits)
        ? planUsageWindows(driver, limits.windows)
        : [];
  const quotas = resolveThreadHttpQuotas(providerInstanceId, sources);
  const hasClaudePlan =
    driver === "claudeAgent" && windows.some(({ id }) => id === "five_hour" || id === "seven_day");
  // A spent limit wins. Otherwise show the window furthest ahead of even use.
  return [...windows, ...quotas.map((quota) => quota.window)]
    .filter((entry) => !hasClaudePlan || entry.id !== "monthly_spend")
    .map((entry) => {
      const limit = reading(entry, model, now);
      return limit && { ...limit, sample: usageReading(environmentId, provider, limits, entry) };
    })
    .filter((entry) => entry !== null)
    .sort(
      (a, b) =>
        Number(b.used >= 100) - Number(a.used >= 100) ||
        Number(b.pace !== null) - Number(a.pace !== null) ||
        b.used - (b.pace ?? 0) - (a.used - (a.pace ?? 0)) ||
        b.used - a.used,
    );
}

// Context has a fixed ceiling. Usage also has a clock, so spending ahead
// of the reset pace can need attention even early in the window.
function meterTone(used: number, pace?: number | null) {
  if (pace == null) return used >= 90 ? "high" : used >= 70 ? "watch" : "normal";
  const ahead = used - pace;
  return used >= 95 || ahead >= 20 ? "high" : used >= 85 || ahead >= 5 ? "watch" : "normal";
}

function compactDuration(
  locale: string | undefined,
  value: number,
  unit: "minute" | "hour" | "day",
) {
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "narrow",
    maximumFractionDigits: 1,
  }).format(value);
}

function Meter({
  label,
  detail,
  value,
  used,
  pace,
  estimates,
}: {
  label: string;
  detail: string;
  value?: string;
  used: number;
  pace?: number | null;
  estimates?:
    | {
        averageLabel: string;
        shortLabel: string;
        average: string;
        lastHour: string;
        shortAverage: string;
        shortHour: string;
      }
    | undefined;
}) {
  const gt = useGT();
  const title = gt`Estimated time left`;
  const hourLabel = gt`Last hour`;
  const tone = meterTone(used, pace);
  return (
    <SharedTooltipTrigger
      className="pointer-events-none"
      label={
        estimates ? (
          <span className="grid gap-1 tabular-nums">
            <strong className="font-medium">{title}</strong>
            <span className="flex justify-between gap-3">
              <span className="opacity-75">{estimates.averageLabel}</span>
              <bdi>{estimates.average}</bdi>
            </span>
            <span className="flex justify-between gap-3">
              <span className="opacity-75">{hourLabel}</span>
              <bdi>{estimates.lastHour}</bdi>
            </span>
            <span className="mt-1 border-t border-current/15 pt-1.5 opacity-75">{detail}</span>
          </span>
        ) : (
          detail
        )
      }
      render={
        <span
          role="meter"
          aria-label={label}
          aria-valuenow={Math.round(used)}
          aria-valuetext={
            estimates
              ? [
                  detail,
                  title,
                  estimates.averageLabel,
                  estimates.average,
                  hourLabel,
                  estimates.lastHour,
                ].join(" · ")
              : detail
          }
          tabIndex={estimates ? 0 : undefined}
          aria-valuemin={0}
          aria-valuemax={100}
          className={cn(
            "grid min-w-0 gap-1 py-1 text-2xs leading-3 tabular-nums @max-[27rem]/footer:text-3xs",
            value ? "min-w-max flex-[1.4]" : "flex-1 @max-[24rem]/footer:min-w-max",
            estimates && "@container/quota grid-cols-1 @min-[32rem]/footer:flex-[2.2]",
          )}
        />
      }
    >
      <span className="flex justify-between gap-1 text-muted-foreground">
        <span
          className={cn(
            "truncate",
            value ? "@max-[37rem]/footer:hidden" : "@max-[31rem]/footer:hidden",
            estimates && "@min-[10rem]/quota:@max-[14rem]/quota:hidden",
          )}
        >
          {label}
        </span>
        {estimates ? (
          <span className="hidden min-w-0 items-baseline gap-2 @min-[10rem]/quota:flex">
            <span className="flex min-w-0 gap-1">
              <span className="truncate">{estimates.shortLabel}</span>
              <bdi className="min-w-0 truncate font-medium text-foreground/90">
                {estimates.shortAverage}
              </bdi>
            </span>
            <span className="flex min-w-0 gap-1">
              <span className="truncate">{gt`Last hr`}</span>
              <bdi className="min-w-0 truncate font-medium text-foreground/90">
                {estimates.shortHour}
              </bdi>
            </span>
          </span>
        ) : null}
        <bdi className="shrink-0 font-medium text-foreground/90">
          {value ?? `${Math.round(used)}%`}
        </bdi>
      </span>
      <span className="relative h-1 rounded-full bg-foreground/12">
        <span
          className={cn(
            "block h-full rounded-full",
            tone === "high"
              ? "bg-meter-high"
              : tone === "watch"
                ? "bg-meter-watch"
                : "bg-foreground",
          )}
          style={{ width: `${used}%` }}
        />
        {pace != null ? (
          <span
            className="absolute -inset-y-[3px] w-[1.5px] -translate-x-1/2 rounded-full bg-foreground ring-1 ring-background/80"
            style={{ left: `${pace}%` }}
          />
        ) : null}
      </span>
    </SharedTooltipTrigger>
  );
}

export function ComposerMeters({
  environmentId,
  usage,
  providers,
  newChat,
}: {
  environmentId: EnvironmentId;
  newChat: boolean;
  usage: ThreadDetailsUsageInput;
  providers: readonly ServerProvider[];
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const now = Date.parse(`${useNowMinute()}:00Z`);
  // The parent ignores timestamp-only updates. Equal percentages from two separate
  // checks still matter for the one-hour pace.
  const live = useAtomValue(serverEnvironment.providersValueAtom(environmentId));
  const windows = rankedLimits(environmentId, usage, live ?? providers, now);
  const limit = windows[0];
  const forecast = useUsageForecast(windows, now);
  function estimate(value: Runout) {
    if (value === null) return gt`Not enough recent data`;
    if (value === "reset") return gt`Resets first`;
    if (value === "flat") return gt`No measured use`;
    if (value === 0) return gt`Limit reached`;
    return formatDuration(value, m);
  }
  function shortEstimate(value: Runout) {
    if (value === null || value === "flat") return "–";
    if (value === "reset") return gt`Reset`;
    const minutes = value / 60_000;
    if (minutes < 60) return compactDuration(locale, Math.ceil(minutes), "minute");
    if (minutes < 1440) return compactDuration(locale, minutes / 60, "hour");
    return compactDuration(locale, minutes / 1440, "day");
  }
  const context = usage.contextWindow;
  const max = context?.maxTokens;
  const minutes = limit?.minutes;
  const duration = minutes
    ? compactDuration(
        locale,
        minutes % 1440 === 0 ? minutes / 1440 : minutes % 60 === 0 ? minutes / 60 : minutes,
        minutes % 1440 === 0 ? "day" : minutes % 60 === 0 ? "hour" : "minute",
      )
    : null;
  // A new draft is empty. An older conversation without a provider reading is unknown.
  const measured = context && max != null && max > 0;
  const showContext = measured || newChat;
  if (!showContext && !limit) return null;
  return (
    <div
      data-composer-meters=""
      className={cn(
        "me-3 flex shrink-0 gap-4 whitespace-nowrap @max-[32rem]/footer:me-1.5 @max-[32rem]/footer:gap-2 @max-[24rem]/footer:min-w-max @max-[24rem]/footer:gap-1.5 @max-[24rem]/footer:tracking-tight",
        showContext && limit
          ? "w-[clamp(10rem,calc(100cqw_-_18rem),20rem)] @max-[24rem]/footer:w-[clamp(8rem,calc(100cqw_-_11rem),10rem)]"
          : showContext
            ? "w-46 @max-[37rem]/footer:w-32"
            : "w-32 @max-[31rem]/footer:w-16",
        forecast &&
          (showContext
            ? "@min-[32rem]/footer:w-[min(27rem,calc(100cqw_-_16rem))] @min-[32rem]/footer:@max-[37rem]/footer:gap-2"
            : "@min-[32rem]/footer:w-[min(16rem,calc(100cqw_-_18rem))]"),
      )}
    >
      {measured ? (
        <Meter
          label={gt`Context`}
          value={`${context.usedTokens.toLocaleString(locale)} / ${max.toLocaleString(locale)}`}
          used={Math.min(100, Math.max(0, (context.usedTokens / max) * 100))}
          detail={gt`${{ used: context.usedTokens.toLocaleString(locale) }} of ${{ max: max.toLocaleString(locale) }} tokens`}
        />
      ) : newChat ? (
        <Meter label={gt`Context`} value="0" used={0} detail={gt`${{ used: "0" }} tokens`} />
      ) : null}
      {limit ? (
        <Meter
          label={duration ? gt`${{ duration }} Usage` : limit.label}
          used={limit.used}
          pace={limit.pace}
          estimates={
            forecast && duration
              ? {
                  averageLabel: minutes === 10080 ? gt`Week so far` : gt`${{ duration }} average`,
                  shortLabel: minutes === 10080 ? gt`Week` : gt`Avg`,
                  shortAverage: shortEstimate(forecast.average),
                  shortHour: shortEstimate(forecast.lastHour),
                  average: estimate(forecast.average),
                  lastHour: estimate(forecast.lastHour),
                }
              : undefined
          }
          detail={[
            gt`${{ label: limit.label }}: ${{ used: Math.round(limit.used) }}% used`,
            limit.pace === null
              ? null
              : gt`Even pace: ${{ elapsed: Math.round(limit.pace) }}% used by now`,
            limit.reset
              ? gt`Resets in ${{ duration: formatDuration(limit.reset - now, m) }}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      ) : null}
    </div>
  );
}
