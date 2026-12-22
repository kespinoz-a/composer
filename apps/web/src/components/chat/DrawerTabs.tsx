import { useGT } from "gt-react";
import { PencilLine, SquareTerminal } from "lucide-react";
import { Button } from "../ui/button";

export function DrawerTabs(
  props:
    | { active: "terminal"; onSketchpad: () => void }
    | { active: "sketchpad"; onTerminal: (() => void) | undefined },
) {
  const gt = useGT();
  const pad = props.active === "sketchpad";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        size="compact"
        variant={pad ? "ghost-muted" : "secondary"}
        aria-pressed={!pad}
        disabled={pad && !props.onTerminal}
        onClick={pad ? props.onTerminal : undefined}
      >
        <SquareTerminal />
        {gt`Terminal`}
      </Button>
      <Button
        size="compact"
        variant={pad ? "secondary" : "ghost-muted"}
        aria-pressed={pad}
        onClick={pad ? undefined : props.onSketchpad}
      >
        <PencilLine />
        {gt`Sketchpad`}
      </Button>
    </div>
  );
}
