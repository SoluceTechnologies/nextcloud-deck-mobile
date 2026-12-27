import { resolveStartHref, startTargetOf, TODAY_HREF } from '@/features/start/startScreen';

const db = (...boards: object[]) => ({ get: () => ({ query: () => ({ fetch: async () => boards }) }) }) as any;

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

  it('falls back to Today when the board is gone, archived or from another account', async () => {
    expect(await resolveStartHref(db(), 'a1', target)).toBe(TODAY_HREF);
  });

  it('never looks a board up by id alone, which would find a deleted one', async () => {
    const find = jest.fn(async () => ({ accountId: 'a1', archived: false }));
    const deleted = { get: () => ({ find, query: () => ({ fetch: async () => [] }) }) } as any;
    expect(await resolveStartHref(deleted, 'a1', target)).toBe(TODAY_HREF);
    expect(find).not.toHaveBeenCalled();
  });
});
