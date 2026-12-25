import {
  CheckIcon,
  ChevronDown,
  CopyIcon,
  CornerDownLeft,
  ExternalLink,
  PanelBottom,
  Frame,
  Group,
  ListTree,
  Minus,
  MousePointer2,
  PencilLine,
  Plus,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Undo2,
  Ungroup,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { useGT, useMessages } from "gt-react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import {
  ANCHORED_COPY_TOAST_TIMEOUT_MS,
  showAnchoredCopyErrorToast,
} from "../ui/anchoredCopyToast";
import type { DiagramRequest } from "./agentDiagram";
import { importDiagram } from "./importDiagram";
import { openTab } from "./openTab";
import { toastManager } from "../ui/toast";
import { useTheme } from "~/hooks/useTheme";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { isMacPlatform } from "~/lib/utils";
import type { AttachPreviewFile } from "../media/mediaContent";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Button } from "../ui/button";
import { ButtonGroup, ButtonGroupSeparator } from "../ui/group";
import { DrawerTabs } from "../chat/DrawerTabs";
import { useDrawerSize } from "../chat/useDrawerSize";
import { DrawingSurface } from "./DrawingSurface";
import { LabelEditor } from "./DiagramLayer";
import { useDiagram } from "./useDiagram";
import { OutlineEditor } from "./OutlineEditor";
import { outlineOf, readOutline } from "./outline";
import { palettes, scene } from "./scene";
import {
  changeSketch,
  contents,
  exportSketch,
  fit,
  loadSketch,
  shownDrawing,
  saveSketch,
  zoom,
  type Sketch,
} from "./sketch";

const weights = [1.4, 3, 6];
const center = { x: 0, y: 0 };

function Tool({
  label,
  hint,
  icon: Icon,
  active,
  disabled,
  onClick,
  caption,
}: {
  label: string;
  hint?: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  caption?: string;
}) {
  return (
    <SharedTooltipTrigger
      label={hint ?? label}
      render={
        <Button
          size={caption ? "compact" : "icon-xs"}
          type="button"
          variant={active ? "secondary" : "ghost-muted"}
          aria-pressed={active}
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        />
      }
    >
      <Icon />
      {caption}
    </SharedTooltipTrigger>
  );
}

export default function SketchpadPanel({
  threadKey,
  request,
  newest = null,
  onOpened,
  onAttach,
  onOpenTerminal,
  onHide,
  tab,
  onDrawerChange,
  ...sizing
}: {
  threadKey: string;
  tab?: { initial: Sketch; change: (s: Sketch) => void };
  onDrawerChange?: (open: boolean) => void;
  /** The drawing the user asked for in the chat. */
  request: DiagramRequest | null;
  /** The latest drawing an agent made in this chat. */
  newest?: DiagramRequest | null;
  onOpened: () => void;
  onAttach: AttachPreviewFile | undefined;
  onOpenTerminal: (() => void) | undefined;
  onHide: () => void;
  height: number;
  composerHeight: number;
  onHeightChange: (height: number) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const copyRef = useRef<HTMLButtonElement>(null);
  const { copyPngToClipboard, isCopied } = useCopyToClipboard<void>({
    onError: (error) => showAnchoredCopyErrorToast(copyRef, error, m),
    timeout: ANCHORED_COPY_TOAST_TIMEOUT_MS,
  });
  const copyLabel = isCopied ? gt`Copied` : gt`Copy image`;
  const view = useOwnerWindow();
  const { drawerRef, resizeHandle, style } = useDrawerSize({
    ...sizing,
    isPanel: !!tab,
    visible: !tab,
  });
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
  const [sketch, update] = useState(() => tab?.initial ?? loadSketch(key));
  const latest = useRef(sketch);
  const cancelOpening = useRef<(() => void) | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hand over the latest committed drawing even when browser startup takes time.
  useLayoutEffect(() => {
    latest.current = sketch;
    tab?.change(sketch);
  }, [sketch, tab]);
  const [outline, setOutline] = useState<{
    base: ReturnType<typeof outlineOf>;
    text: string;
    initial: Sketch;
    missing: string[];
  } | null>(null);
  const editingOutline = !!outline;
  const { camera } = sketch;
  const tools = useDiagram(sketch, update, surface, ink);
  const { drawing, editor, selection } = tools;
  const selected =
    selection.length === 1
      ? [...drawing.blocks, ...drawing.groups, ...drawing.edges].find((o) => o.id === selection[0])
      : undefined;
  const mac = isMacPlatform(view.navigator.platform);
  const hint = gt`Drag with two fingers to pan. Pinch to zoom. Shift-drag or ⌘-drag to select. Enter adds to chat.`;
  const save = useEffectEvent(() => saveSketch(key, sketch));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- save session drawings on tab changes and reloads.
  useLayoutEffect(() => {
    if (tab) return;
    const persist = () => save();
    view.addEventListener("pagehide", persist);
    return () => {
      view.removeEventListener("pagehide", persist);
      cancelOpening.current?.();
      persist();
    };
  }, [view, tab]);
  const focus = () => surface.current?.focus({ preventScroll: true });
  const beginOutline = () => {
    tools.choosePen(false);
    const base = outlineOf(contents(sketch.past).diagram, gt`Block`);
    setOutline({ initial: sketch, base, text: base.text, missing: [] });
  };
  const refitOnExit = useRef(!!tab);
  const exitOutline = (cancel: boolean) => {
    refitOnExit.current = !cancel;
    if (cancel && outline) update(outline.initial);
    setOutline(null);
  };
  const fitOutline = useEffectEvent(() => {
    const rect = surface.current?.getBoundingClientRect();
    if (rect) update((s) => ({ ...s, camera: fit(drawing.bounds, rect) }));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fit the narrower preview and refocus the canvas after its inert attribute clears.
  useLayoutEffect(() => {
    if (editingOutline || refitOnExit.current) fitOutline();
    refitOnExit.current = false;
    if (!editingOutline) surface.current?.focus({ preventScroll: true });
  }, [editingOutline]);
  const openDiagram = useEffectEvent((incoming: DiagramRequest) => {
    const rect = surface.current?.getBoundingClientRect();
    if (!rect || incoming.threadKey !== threadKey) return;
    setOutline(null);
    update(importDiagram(sketch, incoming, rect));
    if (incoming !== request) {
      tools.clearSelection();
      return;
    }
    tools.choosePen(false);
    focus();
    onOpened();
  });
  const bringIn = useEffectEvent(() => {
    const incoming = request ?? (newest?.id === shownDrawing.get(key) ? null : newest);
    if (newest) shownDrawing.set(key, newest.id);
    if (incoming) openDiagram(incoming);
  });
  const newestId = newest?.id;
  const typing = editingOutline || !!editor;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the drawer loads lazily, so a drawing is fitted once its canvas has dimensions, and one that arrives while the user edits waits for them.
  useLayoutEffect(() => {
    if (!request && (!newestId || typing)) return;
    if (request || !surface.current?.matches(":active")) {
      bringIn();
      return;
    }
    const afterStroke = () => requestAnimationFrame(() => bringIn());
    view.addEventListener("pointerup", afterStroke, { once: true });
    return () => view.removeEventListener("pointerup", afterStroke);
  }, [request, newestId, typing, view]);
  const editOutline = (text: string) => {
    if (!outline) return;
    const { diagram, missing } = readOutline(text, outline.base, ink);
    setOutline({ ...outline, text, missing });
    const next =
      text === outline.base.text ? outline.initial : changeSketch(outline.initial, diagram);
    const rect = surface.current?.getBoundingClientRect();
    const bounds = scene(diagram, contents(next.past).marks).bounds;
    update(rect ? { ...next, camera: fit(bounds, rect) } : next);
  };
  const change = (action: "undo" | "redo" | "clear") => {
    tools.clearSelection();
    update((s) => changeSketch(s, action));
  };
  const magnify = (factor: number) =>
    update((s) => ({ ...s, camera: zoom(s.camera, factor, center) }));
  const attach = () => {
    if (!onAttach || !drawing.bounds || busy) return;
    setBusy(true);
    void onAttach(() => exportSketch(drawing, palette, gt`Unable to add to chat`)).finally(() =>
      setBusy(false),
    );
  };
  return (
    <aside
      data-sketchpad=""
      ref={drawerRef}
      style={tab ? { flex: 1 } : style}
      className="@container/pad relative z-45 flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden border-t border-foreground/17 bg-background select-none"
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
      {resizeHandle}
      <div
        className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border/60 px-2 py-1.5"
        onClick={(e) => {
          if (e.detail > 0 && !editingOutline) focus();
        }}
      >
        {!tab && <DrawerTabs active="sketchpad" onTerminal={onOpenTerminal} />}
        <Tool
          label={gt`Outline`}
          caption={gt`Outline`}
          icon={ListTree}
          active={editingOutline}
          onClick={() => (outline ? exitOutline(false) : beginOutline())}
        />
        {outline ? (
          <div className="ms-auto flex items-center gap-1">
            <Button
              variant="ghost-muted"
              size="compact"
              onClick={() => exitOutline(true)}
            >{gt`Cancel`}</Button>
            <Button size="compact" onClick={() => exitOutline(false)}>{gt`Done`}</Button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 @max-[60rem]/pad:order-1 @max-[60rem]/pad:basis-full">
            <div className="flex flex-1 flex-wrap items-center justify-center gap-0.5 @max-[60rem]/pad:justify-start">
              <Tool
                label={gt`Pen`}
                icon={PencilLine}
                active={tools.pen}
                onClick={() => tools.choosePen(true)}
              />
              <Tool
                label={gt`Select`}
                hint={gt`Shift-drag to select blocks. Double-click to edit a label.`}
                icon={MousePointer2}
                active={!tools.pen}
                onClick={() => tools.choosePen(false)}
              />
              <Tool label={gt`Add block`} icon={Square} onClick={() => tools.add(false)} />
              <Tool label={gt`Add note`} icon={StickyNote} onClick={() => tools.add(true)} />
              <Tool
                label={tools.ungroup ? gt`Ungroup` : gt`Group`}
                icon={tools.ungroup ? Ungroup : Group}
                disabled={!tools.canGroup}
                onClick={tools.groupSelection}
              />
              <Tool
                label={gt`Arrange`}
                icon={Workflow}
                disabled={drawing.blocks.length < 2}
                onClick={tools.tidy}
              />
              {drawing.ink.length > 0 ? (
                <Tool
                  label={gt`Convert sketch`}
                  caption={gt`Convert`}
                  icon={Frame}
                  onClick={tools.convert}
                />
              ) : null}
              {selection.length > 0 ? (
                <Tool label={gt`Delete selection`} icon={X} onClick={tools.erase} />
              ) : null}
            </div>
            <div className="flex items-center gap-0.5 @max-[36rem]/pad:order-1 @max-[36rem]/pad:basis-full @max-[36rem]/pad:justify-between">
              {palette.colors.map((color, i) => (
                <button
                  key={color}
                  type="button"
                  aria-label={colors[i]}
                  aria-pressed={i === (selected?.ink ?? ink)}
                  className="grid size-6 cursor-pointer place-items-center rounded-full outline-ring hover:bg-accent focus-visible:outline-1 aria-pressed:ring-1 aria-pressed:ring-foreground aria-pressed:ring-inset"
                  onClick={() => {
                    setInk(i);
                    tools.color(i);
                  }}
                >
                  <span className="size-3.5 rounded-full" style={{ backgroundColor: color }} />
                </button>
              ))}
              {tools.pen
                ? weights.map((weight, i) => (
                    <button
                      key={weight}
                      type="button"
                      aria-label={widths[i]}
                      aria-pressed={i === size}
                      className="grid size-6 cursor-pointer place-items-center rounded-md text-muted-foreground outline-ring hover:bg-accent focus-visible:outline-1 aria-pressed:bg-accent aria-pressed:text-foreground"
                      onClick={() => setSize(i)}
                    >
                      <span
                        className="rounded-full bg-current"
                        style={{ width: weight * 1.8 + 1, height: weight * 1.8 + 1 }}
                      />
                    </button>
                  ))
                : null}
            </div>
            <div className="ms-auto flex items-center gap-0.5">
              <Tool
                label={gt`Undo`}
                hint={gt`Undo` + (mac ? " (⌘Z)" : " (Ctrl+Z)")}
                icon={Undo2}
                disabled={!sketch.past.length}
                onClick={() => change("undo")}
              />
              <Tool
                label={gt`Redo`}
                hint={gt`Redo` + (mac ? " (⇧⌘Z)" : " (Ctrl+Shift+Z)")}
                icon={Redo2}
                disabled={!sketch.future.length}
                onClick={() => change("redo")}
              />
              <Tool
                label={gt`Clear drawing`}
                icon={Trash2}
                disabled={!drawing.bounds}
                onClick={() => change("clear")}
              />
            </div>
          </div>
        )}
        <div className="flex items-center gap-1 @max-[60rem]/pad:ms-auto">
          <ButtonGroup>
            <SharedTooltipTrigger
              label={copyLabel}
              render={
                <Button
                  ref={copyRef}
                  size="compact"
                  variant="outline"
                  aria-label={copyLabel}
                  disabled={!drawing.bounds}
                  onClick={() =>
                    copyPngToClipboard(
                      () => exportSketch(drawing, palette, gt`Failed to copy image`),
                      undefined,
                    )
                  }
                />
              }
            >
              {isCopied ? (
                <CheckIcon className="size-3.5 text-success" />
              ) : (
                <CopyIcon className="size-3.5" />
              )}
              {gt`Copy`}
            </SharedTooltipTrigger>
            <ButtonGroupSeparator />
            <SharedTooltipTrigger
              label={onAttach ? hint : gt`The chat isn't ready to accept input right now.`}
              render={
                <Button
                  size="compact"
                  variant="outline"
                  aria-label={gt`Add to chat`}
                  disabled={!onAttach || !drawing.bounds || busy}
                  onClick={attach}
                />
              }
            >
              {gt`Add to chat`}
              <CornerDownLeft className="size-3.5" />
            </SharedTooltipTrigger>
          </ButtonGroup>
          {tab ? (
            <Tool label={gt`Return to drawer`} icon={PanelBottom} onClick={onHide} />
          ) : (
            <>
              {onDrawerChange && (!window.desktopBridge || mac) && (
                <Tool
                  icon={ExternalLink}
                  label={gt`Open in browser`}
                  onClick={() => {
                    const cancel = openTab(
                      threadKey,
                      () => latest.current,
                      resolvedTheme,
                      onDrawerChange,
                      () =>
                        toastManager.add({ type: "error", title: gt`Unable to open in browser` }),
                      gt`Unable to add to chat`,
                    );
                    if (cancel) cancelOpening.current = cancel;
                  }}
                />
              )}
              <Tool label={gt`Hide sketchpad`} icon={ChevronDown} onClick={onHide} />
            </>
          )}
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        {outline ? (
          <OutlineEditor
            text={outline.text}
            missing={outline.missing}
            onChange={editOutline}
            onExit={exitOutline}
          />
        ) : null}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col" inert={editingOutline}>
            <DrawingSurface
              surface={surface}
              palette={palette}
              tools={tools}
              ink={ink}
              thickness={weights[size]!}
              camera={camera}
              update={update}
              onAttach={attach}
            />
          </div>
          {editor ? (
            <LabelEditor key={editor.id} editor={editor} camera={camera} focus={focus} />
          ) : null}
          {tools.miss || (!drawing.bounds && !outline) ? (
            <div
              role="status"
              className="pointer-events-none absolute inset-x-6 bottom-12 text-center text-xs text-balance text-muted-foreground"
            >
              {tools.miss
                ? gt`Draw a closed box or a line between two blocks, then try again.`
                : hint}
            </div>
          ) : null}
          <div
            className="absolute start-2 bottom-2 flex items-center rounded-lg border bg-background/85 p-0.5"
            onClick={(e) => {
              if (e.detail > 0 && !editingOutline) focus();
            }}
          >
            <Tool
              label={gt`Zoom out`}
              icon={Minus}
              disabled={camera.scale <= 1 / 64}
              onClick={() => magnify(0.8)}
            />
            <Button
              size="compact"
              variant="ghost-muted"
              aria-label={gt`Fit drawing`}
              onClick={() => {
                const rect = surface.current?.getBoundingClientRect();
                if (rect) update({ ...sketch, camera: fit(drawing.bounds, rect) });
              }}
            >
              <span className="min-w-9 text-center tabular-nums">
                {Math.round(camera.scale * 100)}%
              </span>
            </Button>
            <Tool
              label={gt`Zoom in`}
              icon={Plus}
              disabled={camera.scale >= 32}
              onClick={() => magnify(1.25)}
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
