import {
  columnIndexAt, edgeDirection, withUnmeasured, insertionIndexAt, orderFor, stackTileLayouts,
} from '../../../../src/features/board/dnd/dropTarget';

const g = { gap: 12, columnWidth: 350, columnCount: 3 };

describe('columnIndexAt', () => {
  it('finds the column under the finger with no scroll', () => {
    expect(columnIndexAt(100, 0, g)).toBe(0);
    expect(columnIndexAt(400, 0, g)).toBe(1);
  });
  it('accounts for the horizontal scroll offset', () => {
    expect(columnIndexAt(100, 362, g)).toBe(1);
  });
  it('clamps to the first and last column', () => {
    expect(columnIndexAt(-50, 0, g)).toBe(0);
    expect(columnIndexAt(2000, 0, g)).toBe(2);
  });
  it('treats the gap as belonging to the column on its left', () => {
    expect(columnIndexAt(365, 0, g)).toBe(0);
  });
  it('returns null when there are no columns', () => {
    expect(columnIndexAt(100, 0, { ...g, columnCount: 0 })).toBeNull();
  });
});

describe('insertionIndexAt', () => {
  const tiles = [
    { cardId: 'a', y: 0, height: 80 }, { cardId: 'b', y: 88, height: 80 }, { cardId: 'c', y: 176, height: 80 },
  ];
  it('inserts before the first tile above its midpoint', () => { expect(insertionIndexAt(10, tiles, 'x')).toBe(0); });
  it('inserts after a tile once past its midpoint', () => { expect(insertionIndexAt(50, tiles, 'x')).toBe(1); });
  it('inserts at the end below the last tile', () => { expect(insertionIndexAt(500, tiles, 'x')).toBe(3); });
  it('ignores the dragged tile itself', () => {
    expect(insertionIndexAt(500, tiles, 'c')).toBe(2);
    expect(insertionIndexAt(130, tiles, 'b')).toBe(1);
  });
  it('is zero for an empty column', () => { expect(insertionIndexAt(40, [], 'x')).toBe(0); });
});

describe('orderFor', () => {
  it('goes before the first card', () => { expect(orderFor(0, [3, 5, 9])).toEqual({ local: 2, remote: 0 }); });
  it('goes between two cards', () => { expect(orderFor(1, [3, 5, 9])).toEqual({ local: 4, remote: 1 }); });
  it('goes after the last card', () => { expect(orderFor(3, [3, 5, 9])).toEqual({ local: 10, remote: 3 }); });
  it('is zero in an empty column', () => { expect(orderFor(0, [])).toEqual({ local: 0, remote: 0 }); });
  it('still separates adjacent integer orders', () => { expect(orderFor(1, [3, 4]).local).toBeGreaterThan(3); expect(orderFor(1, [3, 4]).local).toBeLessThan(4); });
});

describe('edgeDirection', () => {
  it('reports the start edge, the end edge, and the middle', () => {
    expect(edgeDirection(10, 400, 48)).toBe(-1);
    expect(edgeDirection(380, 400, 48)).toBe(1);
    expect(edgeDirection(200, 400, 48)).toBe(0);
  });
});

describe('stackTileLayouts', () => {
  it('stacks tiles in card order below the list padding, one gap apart', () => {
    const heights = new Map([['a', 60], ['b', 100], ['c', 60]]);
    expect(stackTileLayouts(['a', 'b', 'c'], heights, 8, 8)).toEqual([
      { cardId: 'a', y: 8, height: 60 },
      { cardId: 'b', y: 76, height: 100 },
      { cardId: 'c', y: 184, height: 60 },
    ]);
  });

  it('lets a card dragged downward land between the cards below it', () => {
    const tiles = stackTileLayouts(['a', 'b', 'c'], new Map([['a', 60], ['b', 60], ['c', 60]]), 8, 8);
    expect(insertionIndexAt(120, tiles, 'a')).toBe(1);
  });

  it('estimates tiles not measured yet from the measured ones', () => {
    const tiles = stackTileLayouts(['a', 'b', 'c'], new Map([['a', 50]]), 0, 10);
    expect(tiles.map((t) => t.y)).toEqual([0, 60, 120]);
  });
});

describe('withUnmeasured', () => {
  const measured = (cardId: string, y: number) => ({ cardId, y, height: 40 });

  it('counts the cards never laid out above the pointer', () => {
    const tiles = withUnmeasured([{ cardId: 'a' }, { cardId: 'b' }, measured('c', 500), measured('d', 548)]);
    expect(insertionIndexAt(490, tiles, 'x')).toBe(2);
    expect(insertionIndexAt(530, tiles, 'x')).toBe(3);
  });

  it('does not count the cards never laid out below it', () => {
    const tiles = withUnmeasured([measured('a', 100), { cardId: 'b' }]);
    expect(insertionIndexAt(900, tiles, 'x')).toBe(1);
  });
});
