import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadAttentionKind } from "@t3tools/client-runtime/state/thread-status";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import { T, useGT, useMessages } from "gt-react";
import { type ComponentProps, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { useUiStateStore } from "../../uiStateStore";
import {
  hasUnreadSidebarTurn,
  isThreadCharacterWorking,
  resolveThreadLastVisitedAt,
  sidebarRowStatus,
} from "../Sidebar.logic";
import { ThreadCharacter } from "../ThreadCharacter";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarGroup } from "../ui/sidebar";
import type { ComposerFolder } from "./composerFolderState";
import { FailureDot, FOLDER_DOT_LABEL, UnreadTurnMark } from "./SidebarStatusDot";
import { useActiveRowTint } from "./SidebarThreadRow";

/** The folder's sidebar tree row; its thread rows name it as their parent. */
export const composerFolderRowId = (id: string) => `composer-folder:${id}`;

// One face and the gap after it, in rem. A count or a failure dot takes a face's place.
const faceWidth = 1.25;
const faceGap = 0.1875;
/** The line never holds fewer places than this, however long the folder's name. */
const minPlaces = 6;

type Face = {
  readonly key: string;
  readonly threadRef: ScopedThreadRef;
  readonly title: string;
  readonly status: keyof typeof FOLDER_DOT_LABEL | null;
};

function faceOf(thread: EnvironmentThreadShell, visits: Readonly<Record<string, string>>): Face {
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const key = scopedThreadKey(threadRef);
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, visits[key]);
  const attention = threadAttentionKind(sidebarRowStatus({ ...thread, lastVisitedAt }));
  return {
    key,
    threadRef,
    title: thread.title,
    status: hasUnreadSidebarTurn(thread, lastVisitedAt)
      ? "unread"
      : (attention ?? (isThreadCharacterWorking(thread, attention) ? "working" : null)),
  };
}

/** Whoever is waiting always shows; the rest fill the line in the folder's order. */
function shownFaces(faces: readonly Face[], places: number) {
  if (faces.length <= places) return faces;
  const waits = (face: Face) => face.status !== null && face.status !== "working";
  const shown = new Set(
    [...faces.filter(waits), ...faces.filter((face) => !waits(face))].slice(0, places - 1),
  );
  return faces.filter((face) => shown.has(face));
}

/** A closed folder's agents, as many as fit beside its name. */
function FolderFaces({
  faces,
  failed,
  onOpenThread,
}: {
  faces: readonly Face[];
  failed: boolean;
  onOpenThread: (thread: ScopedThreadRef) => void;
}) {
  const m = useMessages();
  const [places, setPlaces] = useState(minPlaces);
  const lineRef = (line: HTMLElement | null) =>
    line
      ? observeResize(line, () => {
          const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
          // clientWidth is rounded, so allow it a pixel.
          const width = (line.clientWidth + 1) / rem;
          setPlaces(Math.floor((width + faceGap) / (faceWidth + faceGap)));
        })
      : undefined;
  const dot = failed ? 1 : 0;
  const shown = shownFaces(faces, places - dot);
  const least = Math.min(faces.length, minPlaces) + dot;
  return (
    <span
      ref={lineRef}
      style={{ minWidth: `${least * (faceWidth + faceGap) - faceGap}rem` }}
      className="ms-1 flex flex-1 items-center justify-end gap-0.75"
    >
      {failed ? (
        <span className="me-1 flex">
          <FailureDot />
        </span>
      ) : null}
      {shown.map((face) => (
        <SharedTooltipTrigger
          key={face.key}
          side="top"
          label={face.title}
          render={
            <button
              type="button"
              // The agents are a step away with the arrow keys once the folder is open.
              tabIndex={-1}
              aria-label={`${face.title}${face.status ? m(FOLDER_DOT_LABEL[face.status]) : ""}`}
              data-folder-face={face.status ?? "idle"}
              onClick={(event) => {
                event.stopPropagation();
                onOpenThread(face.threadRef);
              }}
              className={cn(
                "flex cursor-pointer transition-[opacity,filter] duration-200 hover:opacity-100 hover:saturate-100 motion-reduce:transition-none",
                face.status === null && "opacity-30 saturate-50",
                face.status === "working" && "opacity-75",
              )}
            />
          }
        >
          <ThreadCharacter thread={face.threadRef} working={face.status === "working"} />
        </SharedTooltipTrigger>
      ))}
      {faces.length > shown.length ? (
        <span className="ps-0.5 text-xs text-secondary-label tabular-nums">
          +{faces.length - shown.length}
        </span>
      ) : null}
    </span>
  );
}

function FolderNameInput(props: { name: string; onDone: (name: string | null) => void }) {
  const gt = useGT();
  // Enter and Escape blur the input as it unmounts; that blur must not finish it again.
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    props.onDone(name?.trim() || null);
  };
  return (
    <input
      autoFocus
      defaultValue={props.name}
      dir="auto"
      maxLength={60}
      aria-label={gt`Folder name`}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        finish(event.key === "Enter" ? event.currentTarget.value : null);
      }}
      onBlur={(event) => finish(event.currentTarget.value || props.name)}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      className="-mx-1 h-6 min-w-0 flex-1 rounded-sm bg-card px-1 text-xs font-medium text-card-foreground outline-none ring-1 ring-inset ring-input focus:ring-foreground"
    />
  );
}

interface FolderHandlers {
  readonly onToggle: (id: string) => void;
  /** Null leaves the name as it was. */
  readonly onNamed: (id: string, name: string | null) => void;
  readonly onRename: (id: string) => void;
  readonly onOpenThread: (thread: ScopedThreadRef) => void;
  readonly onDragStart: (id: string, name: string, event: PointerEvent) => void;
  readonly onContextMenu: (
    id: string,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}

function Folder({
  folder,
  rows,
  naming,
  routeThreadKey,
  revealRow,
  onToggle,
  onNamed,
  onRename,
  onOpenThread,
  onDragStart,
  onContextMenu,
}: FolderHandlers & {
  folder: ComposerFolder;
  rows: readonly ReactNode[];
  naming: boolean;
  routeThreadKey: string | null;
  revealRow: (row: HTMLElement | null, threadKey: string) => (() => void) | undefined;
}) {
  const m = useMessages();
  const { id, name, closed, members, above } = folder;
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const faces = members.map((thread) => faceOf(thread, visits));
  // A closed folder stands in for the open thread's row.
  const openFace = closed ? faces.find((face) => face.key === routeThreadKey) : undefined;
  const tint = useActiveRowTint(openFace?.threadRef ?? null, openFace !== undefined);
  const status = (["unread", "attention", "failed"] as const).find((kind) =>
    faces.some((face) => face.status === kind),
  );
  // A finished run or a question: either way an agent has something for the user.
  const calls = status === "unread" || status === "attention";
  const headingRef = (row: HTMLElement | null) =>
    openFace ? revealRow(row, openFace.key) : undefined;
  return (
    <li
      data-composer-folder={id}
      data-above={above}
      className="relative list-none rounded-lg bg-foreground/5"
    >
      <div
        ref={headingRef}
        style={tint}
        role={naming ? undefined : "button"}
        tabIndex={naming ? undefined : 0}
        data-sidebar-row={composerFolderRowId(id)}
        aria-expanded={naming ? undefined : !closed}
        aria-label={naming ? undefined : `${name}${status ? m(FOLDER_DOT_LABEL[status]) : ""}`}
        onClick={() => {
          if (!naming) onToggle(id);
        }}
        onKeyDown={(event) => {
          if (naming || event.target !== event.currentTarget) return;
          if (event.key === "F2") onRename(id);
          else if (event.key === "Enter" || event.key === " ") onToggle(id);
          else return;
          event.preventDefault();
        }}
        onPointerDown={(event) => {
          if (!naming && event.isPrimary && event.button === 0)
            onDragStart(id, name, event.nativeEvent);
        }}
        onContextMenu={(event) => {
          if (naming) return;
          event.preventDefault();
          onContextMenu(id, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
        }}
        className={cn(
          "relative flex h-9 cursor-pointer items-center gap-2 rounded-lg px-(--sidebar-row-content-inset) text-sidebar-foreground outline-none select-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        )}
      >
        {calls ? <UnreadTurnMark /> : null}
        {naming ? (
          <FolderNameInput name={name} onDone={(next) => onNamed(id, next)} />
        ) : (
          <span
            dir={textDirection(name)}
            className={cn(
              "min-w-0 truncate text-xs leading-5",
              !(closed && members.length > 0) && "flex-1",
              calls ? "font-semibold" : "font-medium",
            )}
          >
            {name}
          </span>
        )}
        {status === "failed" && !closed ? <FailureDot /> : null}
        {naming || members.length === 0 ? null : closed ? (
          <FolderFaces faces={faces} failed={status === "failed"} onOpenThread={onOpenThread} />
        ) : (
          <span className="shrink-0 text-xs text-secondary-label tabular-nums">
            {members.length}
          </span>
        )}
      </div>
      {closed ? null : rows.length > 0 ? (
        <ul role="presentation" className="flex flex-col gap-px pb-px">
          {rows}
        </ul>
      ) : (
        <p className="flex h-8 items-center px-(--sidebar-row-content-inset) text-xs text-secondary-label select-none">
          <T>Drag agents here</T>
        </p>
      )}
    </li>
  );
}

/** Slides rows to a new place in their folder, and folders to a new place in the block. */
function useFolderMotion(layoutKey: string) {
  const blockRef = useRef<HTMLLIElement | null>(null);
  const lastRef = useRef<{ layoutKey: string; tops: ReadonlyMap<string, number> } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the committed folder rows and animates the ones that moved
  useLayoutEffect(() => {
    const block = blockRef.current;
    const previous = lastRef.current?.tops;
    if (!block || lastRef.current?.layoutKey === layoutKey) return;
    const nodes = Array.from(
      block.querySelectorAll<HTMLElement>("[data-composer-folder], [data-thread-item]"),
    );
    // A row's offset is within its folder, so a folder that moves carries its rows along.
    const next = new Map<string, number>();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const moves: [HTMLElement, number | undefined][] = [];
    for (const node of nodes) {
      const folder = node.closest<HTMLElement>("[data-composer-folder]")!.dataset.composerFolder!;
      const key = `${folder}\n${node.dataset.threadItem ?? ""}`;
      const top = node.offsetTop;
      const before = previous?.get(key);
      next.set(key, top);
      if (previous && !still && before !== top)
        moves.push([node, before === undefined ? undefined : before - top]);
    }
    lastRef.current = { layoutKey, tops: next };
    for (const [node, offset] of moves) {
      if (offset === undefined) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
      else
        node.animate([{ transform: `translateY(${offset}px)` }, { transform: "none" }], {
          duration: 200,
          easing: "cubic-bezier(.2,.8,.2,1)",
        });
    }
  }, [layoutKey]);
  return blockRef;
}

/** Everything that decides where the folder block's rows sit. */
export const composerFolderLayoutKey = (folders: readonly ComposerFolder[]) =>
  folders
    .map((folder) =>
      [
        folder.id,
        folder.closed,
        folder.above,
        ...folder.members.map((thread) => `${thread.environmentId}:${thread.id}`),
      ].join(),
    )
    .join("\n");

/** Folders that stand together: on top of the list, between its agents, or below it all. */
export function ComposerFolders({
  place,
  folders,
  rowsOf,
  namingId,
  heldTop = null,
  ...folderProps
}: FolderHandlers & {
  place: "top" | "list" | "bottom";
  folders: readonly ComposerFolder[];
  rowsOf: (folder: ComposerFolder) => readonly ReactNode[];
  namingId: string | null;
  /**
   * How far below the viewport's top to keep the block while a list row is dragged. The list opens
   * section labels then and scrolls to make up for them, which would slide the folders out from
   * under the pointer.
   */
  heldTop?: number | null;
  routeThreadKey: string | null;
  revealRow: (row: HTMLElement | null, threadKey: string) => (() => void) | undefined;
}) {
  const blockRef = useFolderMotion(composerFolderLayoutKey(folders));
  return (
    <li
      ref={blockRef}
      data-composer-folders={place}
      className={cn(
        "relative list-none",
        place === "top" && "pb-1.5",
        place === "list" && "py-1",
        heldTop !== null && "sticky z-10 bg-sidebar",
      )}
      style={heldTop === null ? undefined : { top: heldTop }}
    >
      <ul role="presentation" className="flex flex-col gap-1.5">
        {folders.map((folder) => (
          <Folder
            key={folder.id}
            folder={folder}
            rows={folder.closed ? [] : rowsOf(folder)}
            naming={namingId === folder.id}
            {...folderProps}
          />
        ))}
      </ul>
    </li>
  );
}

/** The folders below the list. They have a spot of their own, so nothing in the list moves them. */
export function DockedComposerFolders(
  props: Omit<ComponentProps<typeof ComposerFolders>, "place" | "heldTop">,
) {
  return (
    <ScrollArea
      hideScrollbars
      scrollFade
      scrollFadePadding={false}
      viewportTabIndex={-1}
      className="-mt-1.5 flex h-auto shrink flex-col"
    >
      <SidebarGroup>
        <ul role="presentation">
          <ComposerFolders {...props} place="bottom" />
        </ul>
      </SidebarGroup>
    </ScrollArea>
  );
}
