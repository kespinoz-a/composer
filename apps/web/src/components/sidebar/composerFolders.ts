import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import * as Schema from "effect/Schema";
import { useLocalStorage, writeLocalStorageValue } from "../../hooks/useLocalStorage";
import { randomUUID } from "../../lib/utils";

const storageKey = "composer:folders";
const savedFolders = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    closed: Schema.Boolean,
    threads: Schema.Array(Schema.String),
  }),
);
type SavedFolders = typeof savedFolders.Type;
const none: SavedFolders = [];

const threadKey = (thread: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

// Folders live outside React so the sidebar's drag callbacks can call these without depending on
// a render.
function change(update: (folders: SavedFolders) => SavedFolders) {
  writeLocalStorageValue(storageKey, update, none, savedFolders, { keepRejected: true });
}

/** Takes threads out of every folder. A thread is in one folder at most. */
function without(folders: SavedFolders, keys: ReadonlySet<string>) {
  return folders.map((folder) =>
    folder.threads.some((key) => keys.has(key))
      ? { ...folder, threads: folder.threads.filter((key) => !keys.has(key)) }
      : folder,
  );
}

export function addFolder(name: string, keys: readonly string[] = []) {
  const id = randomUUID();
  change((folders) => [
    ...without(folders, new Set(keys)),
    { id, name, closed: false, threads: keys },
  ]);
  return id;
}

/** Leaves the folder's agents in the list. */
export function removeFolder(id: string) {
  change((folders) => folders.filter((folder) => folder.id !== id));
}

export function renameFolder(id: string, name: string) {
  change((folders) => folders.map((folder) => (folder.id === id ? { ...folder, name } : folder)));
}

export function toggleFolder(id: string) {
  change((folders) =>
    folders.map((folder) => (folder.id === id ? { ...folder, closed: !folder.closed } : folder)),
  );
}

/** Puts a folder before another one, or last. */
export function moveFolder(id: string, before: string | null) {
  if (id === before) return;
  change((folders) => {
    const moved = folders.find((folder) => folder.id === id);
    if (!moved) return folders;
    const rest = folders.filter((folder) => folder !== moved);
    const at = rest.findIndex((folder) => folder.id === before);
    return at < 0 ? [...rest, moved] : rest.toSpliced(at, 0, moved);
  });
}

/** Puts threads in a folder before one of its threads, or last. */
export function putInFolder(id: string, keys: readonly string[], before: string | null) {
  const moving = new Set(keys);
  change((folders) =>
    without(folders, moving).map((folder, index) => {
      if (folder.id !== id) return folder;
      // The neighbor can be moving too, so the next thread that stays marks the place.
      const saved = folders[index]!.threads;
      const from = before === null ? -1 : saved.indexOf(before);
      const next = from < 0 ? undefined : saved.slice(from).find((key) => !moving.has(key));
      const at = next === undefined ? folder.threads.length : folder.threads.indexOf(next);
      return { ...folder, threads: folder.threads.toSpliced(at, 0, ...keys) };
    }),
  );
}

export function takeOutOfFolder(keys: readonly string[]) {
  const moving = new Set(keys);
  change((folders) =>
    folders.some((folder) => folder.threads.some((key) => moving.has(key)))
      ? without(folders, moving)
      : folders,
  );
}

/**
 * The saved folders with the threads each one lists now. Settled and snoozed threads keep their
 * saved place, so a thread that comes back returns to it.
 */
export function useComposerFolders(threads: readonly EnvironmentThreadShell[]) {
  const [saved] = useLocalStorage(storageKey, none, savedFolders);
  const byKey = new Map(threads.map((thread) => [threadKey(thread), thread]));
  const folders = saved.map((folder) => ({
    ...folder,
    members: folder.threads.flatMap((key) => byKey.get(key) ?? []),
  }));
  const folderByThreadKey = new Map(
    folders.flatMap((folder) =>
      folder.members.map((thread) => [threadKey(thread), folder] as const),
    ),
  );
  return {
    folders,
    folderByThreadKey,
    members: folders.flatMap((folder) => folder.members),
    unfiled: (list: readonly EnvironmentThreadShell[]) =>
      folderByThreadKey.size === 0
        ? list
        : list.filter((thread) => !folderByThreadKey.has(threadKey(thread))),
  };
}

export type ComposerFolder = ReturnType<typeof useComposerFolders>["folders"][number];

export type FolderDrop = {
  /** The row that shows where the drop lands. */
  readonly row: HTMLElement;
  readonly side: "into" | "before" | "after";
  readonly folder: string;
  readonly before: string | null;
};

const foldersIn = (list: HTMLElement) =>
  Array.from(
    list.querySelectorAll<HTMLElement>(
      ":scope > [data-composer-folders] > ul > [data-composer-folder]",
    ),
  );

/** Where a thread dropped at this height lands, or null when that is not in a folder. */
export function findFolderDrop(list: HTMLElement, y: number): FolderDrop | null {
  const viewport = list.closest('[data-slot="scroll-area-viewport"]')?.getBoundingClientRect();
  if (viewport && (y < viewport.top || y > viewport.bottom)) return null;
  const trays = foldersIn(list);
  const tray = trays.find((node) => node.getBoundingClientRect().bottom + 3 >= y);
  if (!tray) return null;
  const folder = tray.dataset.composerFolder!;
  const rows = Array.from(tray.querySelectorAll<HTMLElement>("[data-thread-item]"));
  const row = rows.find((node) => node.getBoundingClientRect().bottom >= y) ?? rows.at(-1);
  const first = rows[0];
  if (!row || !first || y < first.getBoundingClientRect().top) {
    return { row: tray, side: "into", folder, before: first?.dataset.threadItem ?? null };
  }
  const bounds = row.getBoundingClientRect();
  if (y < bounds.top + bounds.height / 2) {
    return { row, side: "before", folder, before: row.dataset.threadItem! };
  }
  const next = rows[rows.indexOf(row) + 1];
  return { row, side: "after", folder, before: next?.dataset.threadItem ?? null };
}

/** Where a folder dropped at this height lands among the others. */
export function findFolderPlace(list: HTMLElement, y: number): FolderDrop | null {
  const trays = foldersIn(list);
  const next = trays.find((node) => {
    const bounds = node.getBoundingClientRect();
    return y < bounds.top + bounds.height / 2;
  });
  const row = next ?? trays.at(-1);
  if (!row) return null;
  const folder = row.dataset.composerFolder!;
  return next
    ? { row, side: "before", folder, before: folder }
    : { row, side: "after", folder, before: null };
}

const dropAttribute = "data-folder-drop";
const sourceAttribute = "data-folder-drag-source";
const edge = 28;

/**
 * The marks a folder drag leaves on the list: where it would land and what it lifted. They are
 * attributes rather than state, so a drag renders nothing.
 */
export function createFolderDragMarks() {
  let marked: HTMLElement | null = null;
  let sources: HTMLElement[] = [];
  let frame = 0;
  const show = (drop: FolderDrop | null) => {
    if (marked !== drop?.row) marked?.removeAttribute(dropAttribute);
    marked = drop?.row ?? null;
    marked?.setAttribute(dropAttribute, drop!.side);
  };
  const lift = (list: HTMLElement | null, selectors: readonly string[]) => {
    if (sources.length > 0 || list === null || selectors.length === 0) return;
    sources = Array.from(list.querySelectorAll<HTMLElement>(selectors.join()));
    for (const source of sources) source.setAttribute(sourceAttribute, "");
  };
  const settle = () => {
    for (const source of sources) source.removeAttribute(sourceAttribute);
    sources = [];
  };
  /** Scrolls while the pointer rests at the top or bottom edge, which dnd-kit does for list rows. */
  const scroll = (viewport: Element | null | undefined, y: number, moved: () => void) => {
    cancelAnimationFrame(frame);
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const reach = Math.min(0, y - bounds.top - edge) + Math.max(0, y - bounds.bottom + edge);
    if (reach === 0) return;
    const step = () => {
      const top = viewport.scrollTop;
      viewport.scrollTop += Math.sign(reach) * Math.min(12, 1 + Math.abs(reach) / 3);
      if (viewport.scrollTop === top) return;
      moved();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  return {
    show,
    lift,
    settle,
    scroll,
    clear() {
      cancelAnimationFrame(frame);
      show(null);
      settle();
    },
  };
}
