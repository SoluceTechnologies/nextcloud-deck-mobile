import { listShift, targetAt, tileShift } from '../../../../src/features/board/dnd/dragController';

const frame = {
  stackIds: ['s1', 's2'], geometry: { gap: 12, columnWidth: 350, columnCount: 2 }, scrollX: 0, listTopY: 200,
  registry: {
    s1: { scrollY: 0, tiles: [{ cardId: 'a', y: 0, height: 80 }, { cardId: 'b', y: 88, height: 80 }] },
    s2: { scrollY: 100, tiles: [{ cardId: 'c', y: 0, height: 80 }] },
  },
};

it('targets the column under the finger and the slot under the finger', () => {
  expect(targetAt(100, 210, 'x', frame)).toEqual({ stackId: 's1', index: 0 });
  expect(targetAt(100, 260, 'x', frame)).toEqual({ stackId: 's1', index: 1 });
});
it('adds the target column\'s own scroll offset', () => {
  expect(targetAt(400, 210, 'x', frame)).toEqual({ stackId: 's2', index: 1 });
});
it('excludes the dragged card from its own column', () => {
  expect(targetAt(100, 400, 'b', frame)).toEqual({ stackId: 's1', index: 1 });
});
it('falls back to an empty column when it has no layout yet', () => {
  expect(targetAt(400, 210, 'x', { ...frame, registry: { s1: frame.registry.s1 } })).toEqual({ stackId: 's2', index: 0 });
});
it('is null when there are no columns', () => {
  expect(targetAt(100, 210, 'x', { ...frame, stackIds: [], geometry: { ...frame.geometry, columnCount: 0 } })).toBeNull();
});

describe('tileShift', () => {
  const board = {
    ...frame,
    registry: {
      s1: {
        scrollY: 0,
        tiles: [
          { cardId: 'a', y: 0, height: 80 }, { cardId: 'b', y: 88, height: 80 },
          { cardId: 'c', y: 176, height: 80 }, { cardId: 'd', y: 264, height: 80 },
        ],
      },
      s2: { scrollY: 0, tiles: [{ cardId: 'e', y: 0, height: 40 }, { cardId: 'f', y: 48, height: 40 }] },
    },
  };
  const shifts = (stackId: string, ids: string[], dragged: string, index: number) =>
    ids.map((id) => tileShift(id, stackId, dragged, { stackId, index }, board, 8));

  it('opens a gap the size of the dragged card in another list', () => {
    expect(shifts('s2', ['e', 'f'], 'b', 1)).toEqual([0, 88]);
    expect(shifts('s2', ['e', 'f'], 'b', 0)).toEqual([88, 88]);
    expect(shifts('s2', ['e', 'f'], 'b', 2)).toEqual([0, 0]);
  });
  it('moves the card up its own list, pushing the cards it passes down', () => {
    expect(shifts('s1', ['a', 'b', 'c', 'd'], 'c', 0)).toEqual([88, 88, -176, 0]);
  });
  it('moves the card down its own list, pulling the cards it passes up', () => {
    expect(shifts('s1', ['a', 'b', 'c', 'd'], 'b', 3)).toEqual([0, 176, -88, -88]);
  });
  it('leaves everything in place over the card\'s own slot or another list', () => {
    expect(shifts('s1', ['a', 'b', 'c'], 'b', 1)).toEqual([0, 0, 0]);
    expect(tileShift('a', 's1', 'b', { stackId: 's2', index: 0 }, board, 8)).toBe(0);
    expect(tileShift('a', 's1', null, { stackId: 's1', index: 0 }, board, 8)).toBe(0);
  });
});

describe('in the List layout', () => {
  const list = {
    ...frame, listTopY: 100, list: { scrollY: 50 }, stackIds: ['s1', 's2', 's3'],
    registry: {
      s1: { scrollY: 0, top: 0, headerBottom: 48, tiles: [{ cardId: 'a', y: 48, height: 80 }, { cardId: 'b', y: 136, height: 80 }] },
      s2: { scrollY: 0, top: 224, headerBottom: 272, tiles: [] },
      s3: { scrollY: 0, top: 272, headerBottom: 320, tiles: [{ cardId: 'c', y: 320, height: 80 }] },
    },
  };

  it('finds the list and the slot under the finger from the vertical position alone', () => {
    expect(targetAt(5, 100, 'x', list)).toEqual({ stackId: 's1', index: 0 });
    expect(targetAt(500, 150, 'x', list)).toEqual({ stackId: 's1', index: 1 });
    expect(targetAt(5, 300, 'x', list)).toEqual({ stackId: 's2', index: 0 });
    expect(targetAt(5, 800, 'x', list)).toEqual({ stackId: 's3', index: 1 });
  });

  it('leaves the dragged card out of the slots', () => {
    expect(targetAt(5, 250, 'b', list)).toEqual({ stackId: 's1', index: 1 });
  });

  const shift = (y: number, dragged: string, target: { stackId: string; index: number }, isDragged = false) =>
    listShift(y, isDragged, dragged, target, list, 8);

  it('opens the slot by moving the cards and the list titles between the two places', () => {
    const toTop = { stackId: 's1', index: 0 };
    expect([48, 136, 224, 272].map((y) => shift(y, 'c', toTop))).toEqual([88, 88, 88, 88]);
    expect(shift(0, 'c', toTop)).toBe(0);
    expect(shift(320, 'c', toTop, true)).toBe(48 - 320);
  });

  it('closes the gap left behind when a card goes down', () => {
    const toEnd = { stackId: 's3', index: 1 };
    expect([136, 224, 272, 320].map((y) => shift(y, 'a', toEnd))).toEqual([-88, -88, -88, -88]);
    expect(shift(48, 'a', toEnd, true)).toBe(408 - 88 - 48);
  });

  it('drops into an empty list right under its title', () => {
    const toEmpty = { stackId: 's2', index: 0 };
    expect([224, 272].map((y) => shift(y, 'a', toEmpty))).toEqual([-88, 0]);
    expect(shift(48, 'a', toEmpty, true)).toBe(272 - 88 - 48);
  });

  it('keeps the next list title in place despite sub-pixel layouts', () => {
    const rounded = { ...list, registry: { ...list.registry, s2: { ...list.registry.s2, top: 223.67 } } };
    expect(listShift(223.67, false, 'a', { stackId: 's1', index: 1 }, rounded, 8)).toBe(0);
    expect(listShift(47.67, false, 'c', { stackId: 's1', index: 0 }, list, 8)).toBe(88);
  });

  it('moves nothing while the card is over its own place', () => {
    expect(shift(136, 'a', { stackId: 's1', index: 0 })).toBe(0);
    expect(shift(48, 'a', { stackId: 's1', index: 0 }, true)).toBe(0);
  });
});
