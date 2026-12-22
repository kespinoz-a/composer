import { useGT } from "gt-react";
import { Textarea } from "../ui/textarea";

export function OutlineEditor({
  text,
  missing,
  onChange,
  onExit,
}: {
  text: string;
  missing: string[];
  onChange: (next: string) => void;
  onExit: (cancel: boolean) => void;
}) {
  const gt = useGT();
  return (
    <div className="flex w-[32%] min-w-44 max-w-96 flex-col border-e border-border/60 bg-muted/20 font-mono text-xs leading-relaxed">
      <Textarea
        autoFocus
        unstyled
        spellCheck={false}
        value={text}
        aria-label={gt`Outline`}
        placeholder={gt`Input\n  Filter - Remove empty rows\n    Preview -> Input\n    Archive`}
        className="flex min-h-0 flex-1 [&_textarea]:max-h-none [&_textarea]:min-h-0 [&_textarea]:resize-none"
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
            e.preventDefault();
            onExit(e.key === "Escape");
            return;
          }
          if (e.key !== "Tab" && e.key !== "Enter") return;
          e.preventDefault();
          const area = e.currentTarget;
          const { selectionStart: start, selectionEnd: end } = area;
          const before = text.slice(0, start);
          const left = before.lastIndexOf("\n") + 1;
          const indent = text.slice(left).match(/^[ \t]*/)?.[0] ?? "";
          if (e.key === "Enter") {
            area.setRangeText("\n" + indent, start, end, "end");
          } else {
            const lines = text.slice(left, end).split("\n");
            const replacement = lines
              .map((line) => (e.shiftKey ? line.replace(/^( {1,2}|\t)/, "") : "  " + line))
              .join("\n");
            area.setRangeText(replacement, left, end, "end");
            if (start !== end) area.setSelectionRange(left, left + replacement.length);
          }
          onChange(area.value);
        }}
      />
      <div className="border-t border-border/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        {missing.length ? (
          <span role="status" className="text-warning">
            {gt`Unknown block`} · {missing.join(", ")}
          </span>
        ) : (
          gt`Tab to branch. Type - for details or -> for a link.`
        )}
      </div>
    </div>
  );
}
