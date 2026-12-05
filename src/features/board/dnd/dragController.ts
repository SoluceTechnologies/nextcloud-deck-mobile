import { columnIndexAt, insertionIndexAt, type ColumnGeometry, type TileLayout } from './dropTarget';

export type ColumnState = { scrollY: number; tiles: TileLayout[] };
export type DragRegistry = Record<string, ColumnState>;
export type DragFrame = {
  stackIds: string[];
  geometry: ColumnGeometry;
  scrollX: number;
  listTopY: number;
  registry: DragRegistry;
};
export type DragTarget = { stackId: string; index: number };
export type DropResult = { cardId: string; fromStackId: string; toStackId: string; index: number };

export function targetAt(
  absoluteX: number,
  absoluteY: number,
  draggedId: string,
  frame: DragFrame,
): DragTarget | null {
  'worklet';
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
  if (!draggedId || !target || target.stackId !== stackId) return 0;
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
