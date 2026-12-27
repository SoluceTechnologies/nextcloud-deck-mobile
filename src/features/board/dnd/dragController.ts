import { columnIndexAt, insertionIndexAt, type ColumnGeometry, type TileLayout } from './dropTarget';

export type ColumnState = { scrollY: number; tiles: TileLayout[]; top?: number; headerBottom?: number };
export type DragRegistry = Record<string, ColumnState>;
export type DragFrame = {
  stackIds: string[];
  geometry: ColumnGeometry;
  scrollX: number;
  listTopY: number;
  registry: DragRegistry;
  list?: { scrollY: number };
};
export type DragTarget = { stackId: string; index: number };
export type DropResult = { cardId: string; fromStackId: string; toStackId: string; index: number };

const SUB_PIXEL = 1;

function listTargetAt(absoluteY: number, draggedId: string, frame: DragFrame): DragTarget | null {
  'worklet';
  if (frame.stackIds.length === 0) return null;
  const localY = absoluteY - frame.listTopY + (frame.list?.scrollY ?? 0);
  let stackId = frame.stackIds[0];
  for (const id of frame.stackIds) {
    const top = frame.registry[id]?.top;
    if (top !== undefined && top <= localY) stackId = id;
  }
  return { stackId, index: insertionIndexAt(localY, frame.registry[stackId]?.tiles ?? [], draggedId) };
}

export function listShift(
  rowY: number | undefined,
  isDragged: boolean,
  draggedId: string | null,
  target: DragTarget | null,
  frame: DragFrame,
  gap: number,
): number {
  'worklet';
  if (rowY === undefined || !draggedId || !target) return 0;
  const section = frame.registry[target.stackId];
  if (!section) return 0;
  let dragged: TileLayout | undefined;
  for (const id of frame.stackIds) {
    dragged = frame.registry[id]?.tiles.find((tile) => tile.cardId === draggedId);
    if (dragged) break;
  }
  if (!dragged) return 0;

  const step = dragged.height + gap;
  const others = section.tiles.filter((tile) => tile.cardId !== draggedId);
  const next = others[target.index];
  const previous = others[target.index - 1];
  let slotY = section.headerBottom ?? 0;
  if (next && Number.isFinite(next.y)) slotY = next.y;
  else if (previous && Number.isFinite(previous.y)) slotY = previous.y + previous.height + gap;
  if (Math.abs(slotY - dragged.y - step) < SUB_PIXEL) slotY = dragged.y;

  if (isDragged) return slotY > dragged.y ? slotY - step - dragged.y : slotY - dragged.y;
  if (slotY <= dragged.y) return rowY > slotY - SUB_PIXEL && rowY < dragged.y ? step : 0;
  return rowY > dragged.y && rowY < slotY - SUB_PIXEL ? -step : 0;
}

export function targetAt(
  absoluteX: number,
  absoluteY: number,
  draggedId: string,
  frame: DragFrame,
): DragTarget | null {
  'worklet';
  if (frame.list) return listTargetAt(absoluteY, draggedId, frame);
  const columnIndex = columnIndexAt(absoluteX, frame.scrollX, frame.geometry);
  if (columnIndex === null) return null;

  const stackId = frame.stackIds[columnIndex];
  const column = frame.registry[stackId];
  const localY = absoluteY - frame.listTopY + (column?.scrollY ?? 0);
  const index = insertionIndexAt(localY, column?.tiles ?? [], draggedId);
  return { stackId, index };
}

export function headerIndexAt(absoluteX: number, absoluteY: number, frame: DragFrame): number | null {
  'worklet';
  if (absoluteY >= frame.listTopY) return null;
  const { gap, columnWidth, columnCount } = frame.geometry;
  const contentX = absoluteX + frame.scrollX - gap;
  if (contentX < 0) return null;
  const index = Math.floor(contentX / (columnWidth + gap));
  if (index >= columnCount || contentX - index * (columnWidth + gap) > columnWidth) return null;
  return index;
}

export function tileShift(
  cardId: string,
  stackId: string,
  draggedId: string | null,
  target: DragTarget | null,
  frame: DragFrame,
  gap: number,
): number {
  'worklet';
  if (!draggedId || !target) return 0;
  if (frame.list) {
    const tile = frame.registry[stackId]?.tiles.find((candidate) => candidate.cardId === cardId);
    return listShift(tile?.y, cardId === draggedId, draggedId, target, frame, gap);
  }
  if (target.stackId !== stackId) return 0;
  let dragged: TileLayout | null = null;
  for (const id of frame.stackIds) {
    const found = (frame.registry[id]?.tiles ?? []).find((tile) => tile.cardId === draggedId);
    if (found) {
      dragged = found;
      break;
    }
  }
  if (!dragged) return 0;

  const tiles = frame.registry[stackId]?.tiles ?? [];
  const others = tiles.filter((tile) => tile.cardId !== draggedId);
  const ghost = tiles.findIndex((tile) => tile.cardId === draggedId);
  const step = dragged.height + gap;
  const slot = target.index;

  if (cardId === draggedId) {
    if (ghost === -1 || slot === ghost) return 0;
    if (slot < ghost) return others[slot].y - dragged.y;
    const previous = others[slot - 1];
    return previous.y + previous.height - dragged.height - dragged.y;
  }

  const index = others.findIndex((tile) => tile.cardId === cardId);
  if (index === -1) return 0;
  if (ghost === -1) return index >= slot ? step : 0;
  if (slot <= ghost) return index >= slot && index < ghost ? step : 0;
  return index >= ghost && index < slot ? -step : 0;
}
