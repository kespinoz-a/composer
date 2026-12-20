import { useAtomValue } from "@effect/atom-react";
import { managedUpdatesDenial } from "@t3tools/client-runtime/contract-labels";
import { AuthTerminalOperateScope, AuthTerminalReadScope } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { RefreshCwIcon } from "lucide-react";

import { composerBuildPhase, updateComposerBuild } from "../../state/composerBuild";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { usePrimaryManagedPolicy } from "../../state/managedPolicy";
import { useEnvironmentScope } from "../../state/session";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";

export function ComposerBuildButton({ artwork }: { artwork: boolean }) {
  const gt = useGT();
  const m = useMessages();
  const phase = useAtomValue(composerBuildPhase);
  const local = usePrimaryEnvironmentId();
  const canRun = useEnvironmentScope(local, AuthTerminalOperateScope);
  const canRead = useEnvironmentScope(local, AuthTerminalReadScope);
  const denied = managedUpdatesDenial(usePrimaryManagedPolicy(), m);
  if (denied || !canRun || !canRead) return null;

  const label =
    phase === "checking"
      ? gt`Checking…`
      : phase === "building"
        ? gt`Building…`
        : phase === "applying"
          ? gt`Updating…`
          : gt`Update build`;
  const update = async () => {
    const result = await updateComposerBuild();
    // Desktop watches the build folder and reloads when the new index is in place.
    if (result === "updated") return;
    if (result === "current" || result === "busy") {
      toastManager.add(
        stackedThreadToast({
          type: result === "current" ? "success" : "info",
          title: result === "current" ? gt`Already up to date` : gt`Updating…`,
        }),
      );
      return;
    }
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Update failed`,
        description:
          result === "incompatible"
            ? gt`Update the Composer desktop app first.`
            : result === "diverged"
              ? gt`The build branch has diverged. Your current build is unchanged.`
              : gt`Your current build is unchanged. Check your connection and try again.`,
      }),
    );
  };

  return (
    <div className="relative z-10 ms-auto hidden md:flex">
      <SharedTooltipTrigger
        side="bottom"
        label={label}
        render={
          <Button
            variant={artwork ? "media-action" : "ghost-muted"}
            size="icon-sm"
            aria-label={label}
            aria-busy={phase !== null}
            disabled={phase !== null}
            onClick={update}
          />
        }
      >
        {phase ? <Spinner aria-hidden /> : <RefreshCwIcon aria-hidden />}
      </SharedTooltipTrigger>
      <span role="status" className="sr-only">
        {phase ? label : null}
      </span>
    </div>
  );
}
