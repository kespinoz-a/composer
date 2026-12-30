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
    /** The agent rows listed above it. Unset, it stands below the whole list. */
    above: Schema.optionalKey(Schema.Number),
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

/** Puts a folder at a place, before another folder there or after them all. */
export function moveFolder(id: string, { above, before }: FolderPlace) {
  change((folders) => {
    const saved = folders.find((folder) => folder.id === id);
    if (!saved) return folders;
    const { above: _, ...rest } = saved;
    const moved = above === null ? rest : { ...rest, above };
    if (id === before) return folders.map((folder) => (folder === saved ? moved : folder));
    const others = folders.filter((folder) => folder !== saved);
    const at = others.findIndex((folder) => folder.id === before);
    return at < 0 ? [...others, moved] : others.toSpliced(at, 0, moved);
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
  const place = (folder: SavedFolders[number]) => folder.above ?? Number.POSITIVE_INFINITY;
  const folders = saved
    .toSorted((left, right) => (place(left) === place(right) ? 0 : place(left) - place(right)))
    .map((folder) => ({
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

/** A heading in the list. Collapsed, it hides its threads except the open one. */
type Heading = { readonly id: string; readonly collapsed: boolean };

/** The agents above the shelves, as blocks a folder can stand between. */
export function folderListBlocks(
  threads: readonly EnvironmentThreadShell[],
  groups: ReadonlyMap<string, Heading>,
  issues: ReadonlyMap<EnvironmentThreadShell, Heading>,
  openKey: string | null,
) {
  const blocks: {
    /** The tree rows it starts and ends with. */
    readonly row: string;
    last: string;
    /** The agents listed above it. */
    readonly above: number;
    readonly keys: string[];
  }[] = [];
  let count = 0;
  for (const thread of threads) {
    const key = threadKey(thread);
    const heading = groups.get(key) ?? issues.get(thread);
    const hidden = heading?.collapsed === true && key !== openKey;
    const block = blocks.at(-1);
    if (heading && block?.row === heading.id) {
      block.keys.push(key);
      if (hidden) continue;
      if (block.last !== heading.id) count += 1;
      block.last = key;
      continue;
    }
    blocks.push({
      row: heading?.id ?? key,
      last: heading && hidden ? heading.id : key,
      above: count,
      keys: [key],
    });
    // A collapsed group still takes a place, or a folder could not stand under it.
    count += 1;
  }
  return { blocks, count };
}
export type FolderListBlocks = ReturnType<typeof folderListBlocks>;

/**
 * Sorts folders into their spots. A folder in the list keeps its height there: agents come and go
 * around it, and it only moves up when too few are left above it.
 */
export function placeFolders(
  folders: readonly ComposerFolder[],
  { blocks }: FolderListBlocks,
  /** Project folders own the list's order, so a folder there stands on top instead. */
  inOrder: boolean,
) {
  const top: ComposerFolder[] = [];
  const bottom: ComposerFolder[] = [];
  /** By the first thread of the block a folder stands above, or null for the end of the list. */
  const inList = new Map<string | null, ComposerFolder[]>();
  for (const folder of folders) {
    const { above } = folder;
    if (above === undefined) bottom.push(folder);
    else if (above === 0 || !inOrder) top.push(folder);
    else {
      const next = blocks.find((block) => block.above >= above)?.keys[0] ?? null;
      const spot = inList.get(next);
      if (spot) spot.push(folder);
      else inList.set(next, [folder]);
    }
  }
  const keysIn = (list: readonly ComposerFolder[] | undefined) =>
    list?.flatMap((folder) => folder.members.map(threadKey)) ?? [];
  return {
    top,
    inList,
    bottom,
    /** Every thread from the top of the sidebar to the bottom, with drafts under the top folders. */
    order: (drafts: readonly string[], unfiled: readonly string[]) => {
      const listed = new Set(unfiled);
      const above = blocks.flatMap(({ keys }) => [
        ...keysIn(inList.get(keys[0]!)),
        ...keys.filter((key) => listed.has(key)),
      ]);
      const placed = new Set(above);
      return [
        ...keysIn(top),
        ...drafts,
        ...above,
        ...keysIn(inList.get(null)),
        ...unfiled.filter((key) => !placed.has(key)),
        ...keysIn(bottom),
      ];
    },
  };
}

/** The room folders take between the list's rows, for the rows a drag slides past them. */
export function measureFolderGaps(list: HTMLElement, rowIds: ReadonlySet<string>) {
  const gaps: { readonly rows: number; readonly height: number }[] = [];
  let rows = 0;
  for (const node of list.children) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.dataset.composerFolders === "list") {
      const { height } = node.getBoundingClientRect();
      gaps.push({ rows, height: height + 1 });
      continue;
    }
    const id =
      node.dataset.threadItem ??
      node.querySelector<HTMLElement>("[data-sidebar-row]")?.dataset.sidebarRow;
    if (id !== undefined && rowIds.has(id)) rows += 1;
  }
  return gaps;
}

/** Where a folder is dropped: under this many agent rows, or null for below the whole list. */
export type FolderPlace = { readonly above: number | null; readonly before: string | null };

type Mark = {
  /** The element that shows where the drop lands. */
  readonly row: HTMLElement;
  readonly side: "into" | "before" | "after";
};
export type FolderDrop = Mark & { readonly folder: string; readonly before: string | null };

const dockSelector = "[data-composer-folder-dock]";
/** Where the folders below the list are drawn. It is outside the list, so scrolling leaves it be. */
export const folderDock = (list: HTMLElement) =>
  list.ownerDocument.querySelector<HTMLElement>(dockSelector);

const viewportOf = (node: Element) => node.closest('[data-slot="scroll-area-viewport"]');
const isOver = (node: Element | null, y: number) => {
  const bounds = node?.getBoundingClientRect();
  return bounds !== undefined && y >= bounds.top && y <= bounds.bottom;
};

const folderSelector = "[data-composer-folders] > ul > [data-composer-folder]";
const foldersIn = (root: HTMLElement | null) =>
  root ? Array.from(root.querySelectorAll<HTMLElement>(folderSelector)) : [];

/** Where a thread dropped at this height lands, or null when that is not in a folder. */
export function findFolderDrop(list: HTMLElement, y: number): FolderDrop | null {
  const dock = folderDock(list);
  const root = isOver(dock, y) ? dock : isOver(viewportOf(list), y) ? list : null;
  const trays = foldersIn(root);
  // The gaps between folders and the space above the first one belong to the folder below.
  const reachesUp = (node: HTMLElement) =>
    node.previousElementSibling
      ? 3
      : root === dock || node.closest("[data-composer-folders='top']")
        ? Number.POSITIVE_INFINITY
        : 0;
  const tray = trays.find((node) => {
    const bounds = node.getBoundingClientRect();
    return (
      y <= bounds.bottom + (node.nextElementSibling ? 3 : 0) && y >= bounds.top - reachesUp(node)
    );
  });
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

/** Where a folder dropped at this height lands: among the agents, or below the list. */
export function findFolderPlace(
  list: HTMLElement,
  { blocks, count }: FolderListBlocks,
  y: number,
): (Mark & FolderPlace) | null {
  type Stop = { readonly row: HTMLElement; readonly end: HTMLElement; readonly above: number };
  const isAbove = ({ row, end }: Stop) => {
    const { top } = row.getBoundingClientRect();
    return y < top + (end.getBoundingClientRect().bottom - top) / 2;
  };
  const folderStop = (row: HTMLElement): Stop => ({
    row,
    end: row,
    above: Number(row.dataset.above ?? 0),
  });
  const dock = folderDock(list);
  const docked = foldersIn(dock).map(folderStop);
  const below = (): (Mark & FolderPlace) | null => {
    const next = docked.find(isAbove)?.row;
    const row = next ?? docked.at(-1)?.row ?? dock;
    return row
      ? {
          row,
          side: next ? "before" : "after",
          above: null,
          before: next?.dataset.composerFolder ?? null,
        }
      : null;
  };
  if (dock && y >= dock.getBoundingClientRect().top) return below();

  const itemOf = (row: string) =>
    list
      .querySelector<HTMLElement>(`[data-sidebar-row="${CSS.escape(row)}"]`)
      ?.closest<HTMLElement>("li");
  const stops = foldersIn(list).map(folderStop);
  for (const { row, last, above } of blocks) {
    const start = itemOf(row);
    if (start) stops.push({ row: start, end: itemOf(last) ?? start, above });
  }
  stops.sort((left, right) =>
    left.row.compareDocumentPosition(right.row) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );
  const at = stops.findIndex(isAbove);
  const next = stops[at];
  const previous = at < 0 ? stops.at(-1) : stops[at - 1];
  // Past the last agent is the end of the list. The open space and the shelves are below it.
  if (!next && (!previous || y > previous.end.getBoundingClientRect().bottom + 12)) return below();
  const before = next?.row.dataset.composerFolder ?? null;
  // A folder can wait for a place further down than its list reaches. One dropped under it follows.
  const follows = previous?.row.dataset.composerFolder === undefined ? 0 : previous.above;
  return {
    row: next?.row ?? previous!.end,
    side: next ? "before" : "after",
    above: next && before !== null ? next.above : Math.max(next?.above ?? count, follows),
    before,
  };
}

/** What scrolls while a drag rests near its edge at this height. */
export function folderScroller(list: HTMLElement, y: number) {
  const dock = folderDock(list);
  const docked =
    dock && y >= dock.getBoundingClientRect().top
      ? dock.querySelector('[data-slot="scroll-area-viewport"]')
      : null;
  return docked ?? viewportOf(list);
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
  const show = (drop: Mark | null) => {
    if (marked !== drop?.row) marked?.removeAttribute(dropAttribute);
    marked = drop?.row ?? null;
    marked?.setAttribute(dropAttribute, drop!.side);
  };
  const lift = (list: HTMLElement | null, selectors: readonly string[]) => {
    if (sources.length > 0 || list === null || selectors.length === 0) return;
    sources = [list, folderDock(list)].flatMap((root) =>
      root ? Array.from(root.querySelectorAll<HTMLElement>(selectors.join())) : [],
    );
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
