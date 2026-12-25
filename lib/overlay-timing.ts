import type { Overlay } from "./types";

export function isOverlayVisible(o: Overlay, videoTime: number, clipStart: number): boolean {
  if (o.startTime !== undefined) return videoTime >= o.startTime && videoTime <= (o.endTime ?? Infinity);
  // The tolerance keeps the first frame when a seek lands just before the clip start.
  const elapsed = videoTime - clipStart + 0.05;
  return elapsed >= (o.showFrom ?? 0) && elapsed <= (o.showTo ?? Infinity) + 0.05;
}
