import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { terminalOutputText } from "@t3tools/client-runtime/state/terminal";
import {
  AuthTerminalOperateScope,
  AuthTerminalReadScope,
  type EnvironmentId,
} from "@t3tools/contracts";
import { Atom, AsyncResult } from "effect/reactivity";

import { randomUUID } from "../lib/utils";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readPrimaryEnvironmentId } from "./environments";
import { readHostEnvironmentId } from "./primaryEnvironment";
import { readEnvironmentScope } from "./session";
import { terminalEnvironment } from "./terminal";

type Phase = "checking" | "building" | "applying";
type Outcome = "updated" | "current" | "busy" | "incompatible" | "diverged" | "failed";

export const composerBuildPhase = Atom.make<Phase | null>(null).pipe(Atom.keepAlive);

async function observeBuild(
  environmentId: EnvironmentId,
  input: { threadId: string; terminalId: string },
) {
  const atom = terminalEnvironment.observe({ environmentId, input });
  const completion = Promise.withResolvers<Outcome>();
  const unsubscribe = appAtomRegistry.subscribe(
    atom,
    (result) => {
      if (AsyncResult.isFailure(result)) return completion.resolve("failed");
      if (!AsyncResult.isSuccess(result) || result.value.version === 0) return;
      const { output, status } = result.value;
      const state = terminalOutputText(output).match(/composer-build:([a-z]+)\s*$/)?.[1];
      switch (state) {
        case "updated":
        case "current":
        case "busy":
        case "incompatible":
        case "diverged":
        case "failed":
          return completion.resolve(state);
        case "building":
        case "applying":
          appAtomRegistry.set(composerBuildPhase, state);
      }
      if (status === "error" || status === "closed" || status === "exited")
        completion.resolve("failed");
    },
    { immediate: true },
  );
  const timeout = window.setTimeout(() => completion.resolve("failed"), 10 * 60_000);
  try {
    return await completion.promise;
  } finally {
    window.clearTimeout(timeout);
    unsubscribe();
  }
}

// An isolated, short-lived session like provider setup. Never use the selected
// thread, its working directory, or a command supplied by the project.
export async function updateComposerBuild(): Promise<Outcome> {
  if (appAtomRegistry.get(composerBuildPhase)) return "busy";
  const environmentId = readPrimaryEnvironmentId();
  const host = readHostEnvironmentId();
  if (
    !environmentId ||
    (host !== null && host !== environmentId) ||
    !window.desktopBridge?.isCustomFrontend?.() ||
    window.desktopBridge.getClientPlatform() !== "darwin" ||
    !readEnvironmentScope(environmentId, AuthTerminalOperateScope) ||
    !readEnvironmentScope(environmentId, AuthTerminalReadScope)
  )
    return "failed";

  const session = { threadId: "composer-build", terminalId: randomUUID() };
  appAtomRegistry.set(composerBuildPhase, "checking");
  try {
    const opened = await runAtomCommand(appAtomRegistry, terminalEnvironment.open, {
      environmentId,
      input: { ...session, cwd: "/" },
    });
    if (opened._tag !== "Success" || !opened.value.pid) return "failed";
    const sent = await runAtomCommand(appAtomRegistry, terminalEnvironment.write, {
      environmentId,
      input: {
        ...session,
        expectedPid: opened.value.pid,
        data: 'exec /bin/bash "$HOME/Library/Application Support/Composer Frontends/Updater/update.sh"\r',
      },
    });
    if (sent._tag !== "Success") return "failed";
    return await observeBuild(environmentId, session);
  } catch {
    return "failed";
  } finally {
    appAtomRegistry.set(composerBuildPhase, null);
    if (readEnvironmentScope(environmentId, AuthTerminalOperateScope)) {
      void runAtomCommand(appAtomRegistry, terminalEnvironment.close, {
        environmentId,
        input: { ...session, deleteHistory: true },
      });
    }
  }
}
