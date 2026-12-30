import { useAtom, useAtomValue } from "@effect/atom-react";
import { msg, useMessages } from "gt-react";
import { useLayoutEffect, useEffect, useState, useRef } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { IssueListCursors } from "@t3tools/contracts/issue";
import type { IssueListTarget } from "~/state/issues";
import {
  applyIssueContinuations,
  createIssuePageRereader,
  holdIssuePages,
  issueCursorsForHost,
  type HeldIssuePage,
} from "@t3tools/client-runtime/issue-list";
import { useAtomCommand } from "~/state/use-atom-command";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useLiveRefresh } from "~/hooks/useLiveRefresh";
import * as Atom from "effect/reactivity/Atom";
import { environmentSummaries } from "~/state/presentation";
import { issueEnvironment, useIssueList } from "~/state/issues";

export function usePagedIssues(targets: readonly IssueListTarget[]) {
  const resolve = useMessages();
  const connections = useAtomValue(environmentSummaries.environmentsAtom);
  const read = useIssueList(targets);
  // A saved list settles while its machine connects. It counts as loading then, as without one, but
  // not once connecting has failed before the first answer: a machine that is down holds up no other.
  const list = {
    ...read,
    isPending:
      read.isPending ||
      read.answers.some(([environmentId, answer]) =>
        connections.some(
          (each) =>
            each.environmentId === environmentId &&
            (each.connectionState === "connecting" || each.connectionState === "reconnecting") &&
            (each.connectionError === null || !("saved" in answer)),
        ),
      ),
  };
  // Refreshing a list still loading would cancel it and start over, losing the scopes already read.
  useLiveRefresh(
    () => {
      if (!list.isPending) list.reload();
    },
    { key: JSON.stringify(targets) },
  );

  const [pagesAtom] = useState(() =>
    Atom.make<ReadonlyMap<EnvironmentId, HeldIssuePage>>(new Map()),
  );
  const [pages, setPages] = useAtom(pagesAtom);
  // A peer joining or leaving does not change the pages loaded for this machine.
  const keys = new Map(
    targets.map(({ environmentId, input }) => [environmentId, JSON.stringify(input)] as const),
  );
  const held = holdIssuePages(list.answers, pages, keys);
  const activeList = useRef<{ keys: typeof keys; readAnswers: typeof list.readAnswers } | null>(
    null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Read the mounted targets and their latest answers when a continuation settles.
  useLayoutEffect(() => {
    activeList.current = { keys, readAnswers: list.readAnswers };
    return () => {
      activeList.current = null;
    };
  });
  const loadPage = useAtomCommand(issueEnvironment.listPage, { reportFailure: false });
  const readPage = async (environmentId: EnvironmentId, cursors: IssueListCursors) => {
    const input = targets.find((target) => target.environmentId === environmentId)?.input;
    if (!input) return { failure: resolve(msg("The next page failed.")) };
    const result = await loadPage({ environmentId, input: { ...input, cursors } });
    if (result._tag !== "Failure") return result.value;
    const failure = squashAtomCommandFailure(result);
    return {
      failure: failure instanceof Error ? failure.message : resolve(msg("The next page failed.")),
    };
  };
  const [rereadPages] = useState(createIssuePageRereader);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A refreshed first page reads the pages "Load more" had reached again from the server, so they show what changed.
  useEffect(() => {
    rereadPages(held, readPage, (environmentId, next) =>
      setPages((current) => new Map(current).set(environmentId, next)),
    );
  });
  const [loadingMore, setLoadingMore] = useState<string | null>(null);
  // One tracker group's button carries on that tracker's scopes only.
  const loadMore = async (environmentId: EnvironmentId, host: string) => {
    const page = held.get(environmentId);
    const cursors = page ? issueCursorsForHost(page.nextCursors, host) : {};
    if (!page || page.rereading || Object.keys(cursors).length === 0 || loadingMore !== null)
      return;
    setLoadingMore(`${environmentId} ${host}`);
    const result = await readPage(environmentId, cursors);
    setLoadingMore(null);
    const active = activeList.current;
    if (active?.keys.get(environmentId) !== page.list) return;
    setPages((current) =>
      applyIssueContinuations(current, active.readAnswers(), active.keys, [
        { environmentId, page, result, cursors },
      ]),
    );
  };

  return { list, held, loadingMore, loadMore };
}
