import { resolveStartHref, startTargetOf, TODAY_HREF } from '@/features/start/startScreen';

const db = (board?: object) =>
  ({
    get: () => ({
      find: async () => {
        if (!board) throw new Error('not found');
        return board;
      },
    }),
  }) as any;

describe('startTargetOf', () => {
  it('starts on Today unless something else was chosen', () => {
    expect(startTargetOf(undefined, 'b1')).toBeNull();
    expect(startTargetOf({ kind: 'today' }, 'b1')).toBeNull();
    expect(startTargetOf({ kind: 'last' }, undefined)).toBeNull();
  });

  it('starts on the last board, or on the chosen board and list', () => {
    expect(startTargetOf({ kind: 'last' }, 'b1')).toEqual({ boardId: 'b1' });
    expect(startTargetOf({ kind: 'board', boardId: 'b2', stackId: 's1' }, 'b1')).toEqual({ boardId: 'b2', stackId: 's1' });
  });
});

describe('resolveStartHref', () => {
  const target = { boardId: 'b1', stackId: 's1' };

  it('opens the board on the chosen list', async () => {
    expect(await resolveStartHref(db({ accountId: 'a1', archived: false }), 'a1', target)).toBe('/(tabs)/boards/b1?stack=s1');
  });

  it.each([
    ['was deleted', undefined],
    ['was archived', { accountId: 'a1', archived: true }],
    ['belongs to another account', { accountId: 'a2', archived: false }],
  ])('falls back to Today when the board %s', async (_reason, board) => {
    expect(await resolveStartHref(db(board), 'a1', target)).toBe(TODAY_HREF);
  });
});
