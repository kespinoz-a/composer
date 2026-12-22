import { CornerDownLeft, Minus, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { useGT } from "gt-react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "~/hooks/useTheme";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { isMacPlatform } from "~/lib/utils";
import type { AttachPreviewFile } from "../media/mediaContent";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Button } from "../ui/button";
import { DrawingSurface } from "./DrawingSurface";
import {
  changeSketch,
  exportSketch,
  fit,
  loadSketch,
  palettes,
  saveSketch,
  visibleMarks,
  zoom,
} from "./sketch";

const weights = [1.4, 3, 6];
const center = { x: 0, y: 0 };

export default function SketchpadPanel({
  threadKey,
  onAttach,
}: {
  threadKey: string;
  onAttach: AttachPreviewFile | undefined;
}) {
  const gt = useGT();
  const view = useOwnerWindow();
  const { resolvedTheme } = useTheme();
  const palette = palettes[resolvedTheme];
  const colors = [
    resolvedTheme === "dark" ? gt`White` : gt`Black`,
    gt`Blue`,
    gt`Red`,
    gt`Yellow`,
    gt`Green`,
    gt`Purple`,
  ];
  const widths = [gt`Thin pen`, gt`Medium pen`, gt`Thick pen`];
  const [ink, setInk] = useState(0);
  const [size, setSize] = useState(1);
  const surface = useRef<SVGSVGElement>(null);
  const [busy, setBusy] = useState(false);
  const key = "composer:sketchpad:v1:" + threadKey;
  const [sketch, update] = useState(() => loadSketch(key));
  const marks = visibleMarks(sketch.past);
  const { camera } = sketch;
  const mac = isMacPlatform(view.navigator.platform);
  const hint = gt`Scroll to zoom. Hold Space and drag to pan. Press Enter to add the drawing to chat.`;

  const save = useEffectEvent(() => saveSketch(key, sketch));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- save session drawings on tab changes and reloads, outside the input path.
  useLayoutEffect(() => {
    const persist = () => save();
    view.addEventListener("pagehide", persist);
    return () => {
      view.removeEventListener("pagehide", persist);
      persist();
    };
  }, [view]);

  const change = (action: "undo" | "redo" | "clear") => update((s) => changeSketch(s, action));
  const magnify = (factor: number) =>
    update((s) => ({ ...s, camera: zoom(s.camera, factor, center) }));
  const attach = () => {
    if (!onAttach || !marks.length || busy) return;
    setBusy(true);
    void onAttach(() => exportSketch(marks, palette, gt`Unable to add to chat`)).finally(() =>
      setBusy(false),
    );
  };
  return (
    <div
      data-sketchpad=""
      className="@container/pad flex min-h-0 flex-1 flex-col overflow-hidden bg-background select-none"
      onClick={(event) => {
        if (event.detail > 0) surface.current?.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          !(event.metaKey || event.ctrlKey)
        )
          return;
        const key = event.key.toLowerCase();
        if (key !== "z" && key !== "y") return;
        event.preventDefault();
        event.stopPropagation();
        change(key === "y" || event.shiftKey ? "redo" : "undo");
      }}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-y-1 border-b border-border/60 px-2 py-1.5">
        <div className="flex items-center gap-1 @max-[20rem]/pad:w-full @max-[20rem]/pad:justify-between @min-[25rem]/pad:gap-2">
          <div className="flex items-center">
            {palette.colors.map((color, i) => (
              <button
                key={color}
                type="button"
                aria-label={colors[i]}
                aria-pressed={i === ink}
                className="grid size-6 cursor-pointer place-items-center rounded-full aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-foreground outline-ring hover:bg-accent focus-visible:outline-1 @min-[25rem]/pad:size-7"
                onClick={() => setInk(i)}
              >
                <span className="size-3.5 rounded-full" style={{ backgroundColor: color }} />
              </button>
            ))}
          </div>
          <span className="h-3.5 w-px bg-border" />
          <div className="flex items-center">
            {weights.map((weight, i) => (
              <button
                key={weight}
                type="button"
                aria-label={widths[i]}
                aria-pressed={i === size}
                className="grid size-6 cursor-pointer place-items-center rounded-md text-muted-foreground outline-ring hover:bg-accent focus-visible:outline-1 aria-pressed:bg-accent aria-pressed:text-foreground @min-[25rem]/pad:size-7"
                onClick={() => setSize(i)}
              >
                <span
                  className="rounded-full bg-current"
                  style={{ width: weight * 1.8 + 1, height: weight * 1.8 + 1 }}
                />
              </button>
            ))}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <SharedTooltipTrigger
            label={gt`Undo` + (mac ? " (⌘Z)" : " (Ctrl+Z)")}
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Undo`}
                disabled={!sketch.past.length}
                onClick={() => change("undo")}
              />
            }
          >
            <Undo2 />
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            label={gt`Redo` + (mac ? " (⇧⌘Z)" : " (Ctrl+Shift+Z)")}
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Redo`}
                disabled={!sketch.future.length}
                onClick={() => change("redo")}
              />
            }
          >
            <Redo2 />
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            label={gt`Clear drawing`}
            render={
              <Button
                size="icon-xs"
                variant="ghost-destructive"
                aria-label={gt`Clear drawing`}
                disabled={!marks.length}
                onClick={() => change("clear")}
              />
            }
          >
            <Trash2 />
          </SharedTooltipTrigger>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <DrawingSurface
          surface={surface}
          palette={palette}
          ink={ink}
          thickness={weights[size]!}
          camera={camera}
          marks={marks}
          update={update}
          onAttach={attach}
        />
        {marks.length === 0 ? (
          <div className="pointer-events-none absolute inset-x-5 bottom-4 text-center text-xs text-muted-foreground text-balance">
            {hint}
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-1 border-t border-border/60 px-2 py-1.5">
        <div className="flex items-center">
          <SharedTooltipTrigger
            label={gt`Zoom out`}
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Zoom out`}
                disabled={camera.scale <= 1 / 64}
                onClick={() => magnify(0.8)}
              />
            }
          >
            <Minus />
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            label={gt`Fit drawing`}
            render={
              <Button
                size="compact"
                variant="ghost-muted"
                aria-label={gt`Fit drawing`}
                onClick={() => {
                  const rect = surface.current?.getBoundingClientRect();
                  if (rect) update({ ...sketch, camera: fit(marks, rect) });
                }}
              />
            }
          >
            <span className="min-w-9 text-center tabular-nums">
              {Math.round(camera.scale * 100)}%
            </span>
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            label={gt`Zoom in`}
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Zoom in`}
                disabled={camera.scale >= 32}
                onClick={() => magnify(1.25)}
              />
            }
          >
            <Plus />
          </SharedTooltipTrigger>
        </div>
        <SharedTooltipTrigger
          label={onAttach ? hint : gt`The chat isn't ready to accept input right now.`}
          render={
            <Button size="compact" disabled={!onAttach || !marks.length || busy} onClick={attach} />
          }
        >
          {gt`Add to chat`} <CornerDownLeft className="size-3 opacity-65" />
        </SharedTooltipTrigger>
      </div>
    </div>
  );
}
