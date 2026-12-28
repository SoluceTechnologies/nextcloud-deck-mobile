export type LabelSpot = { x: number; maxWidth: number; inside: boolean };

export const LABEL_WIDE = 210;
export const LABEL_NARROW = 124;
const GAP = 8;

export function labelSpot(barX: number, barWidth: number, labelWidth: number, scrollX: number, viewport: number, edge: number): LabelSpot {
  'worklet';
  const viewStart = scrollX + edge;
  const viewEnd = scrollX + viewport - edge;
  const after = Math.max(barX + barWidth + GAP, viewStart);
  const before = Math.min(barX - GAP, viewEnd);
  const roomAfter = viewEnd - after;
  const roomBefore = before - viewStart;
  if (roomAfter >= LABEL_NARROW) return { x: after, maxWidth: roomAfter >= LABEL_WIDE ? LABEL_WIDE : LABEL_NARROW, inside: false };
  if (roomBefore >= LABEL_NARROW) return { x: before - labelWidth, maxWidth: roomBefore >= LABEL_WIDE ? LABEL_WIDE : LABEL_NARROW, inside: false };
  const start = Math.max(barX + 22, viewStart + GAP);
  return { x: start, maxWidth: Math.max(60, Math.min(LABEL_WIDE, Math.min(barX + barWidth, viewEnd) - start - 26)), inside: true };
}
