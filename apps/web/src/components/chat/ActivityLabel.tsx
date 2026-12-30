import type { ReactNode } from "react";
import { observeVisibleAnimation } from "../../lib/visibleAnimation";
import type { TextDirection } from "../../textDirection";
import { ActivityShimmerOverlay } from "./TimelineRowParts";

export function ActivityLabel({
  children,
  dir,
}: {
  children: ReactNode;
  dir?: TextDirection | undefined;
}) {
  return (
    <span
      ref={observeVisibleAnimation}
      data-activity-label=""
      dir={dir}
      className="live-tool-shine relative block w-fit min-w-0 max-w-full truncate"
    >
      {children}
      <ActivityShimmerOverlay className="truncate">{children}</ActivityShimmerOverlay>
    </span>
  );
}
