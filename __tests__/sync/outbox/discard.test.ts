import { discardEntry } from '../../../src/sync/outbox/discard';
import { syncBoardContent } from '../../../src/sync/tasks/syncBoardContent';
import { syncBoards } from '../../../src/sync/tasks/syncBoards';
import type { Account } from '../../../src/types';

jest.mock('../../../src/sync/tasks/syncBoardContent', () => ({ syncBoardContent: jest.fn(async () => true) }));
jest.mock('../../../src/sync/tasks/syncBoards', () => ({ syncBoards: jest.fn(async () => true) }));
jest.mock('../../../src/database/utils/safeTransaction', () => ({
  safeWrite: (_db: unknown, fn: () => Promise<unknown>) => fn(),
}));

const account = { id: 'acc-1' } as Account;

function record(over: Record<string, unknown>) {
  const row: any = { ...over };
  row.prepareMarkAsDeleted = jest.fn(() => ({ gone: row.id }));
  row.prepareDestroyPermanently = jest.fn(() => ({ gone: row.id }));
  return row;
}

function makeDb(tables: Record<string, any[]>) {
  const batch = jest.fn(async () => undefined);
  const db = {
    batch,
    get: (table: string) => ({
      find: async (id: string) => {
        const found = (tables[table] ?? []).find((r) => r.id === id);
        if (!found) throw new Error('not found');
        return found;
      },
      query: (...clauses: any[]) => ({
        fetch: async () => {
          const wanted = clauses.map((c) => [c.left, c.comparison.right.value] as const);
          const column: Record<string, string> = {
            board_id: 'boardId', stack_id: 'stackId', card_id: 'cardId', label_id: 'labelId', entity_id: 'entityId', account_id: 'accountId',
          };
          return (tables[table] ?? []).filter((r) => wanted.every(([left, value]) => r[column[left]] === value));
        },
      }),
    }),
  } as any;
  const removed = () => (batch.mock.calls as any[]).flatMap(([ops]) => ops.map((op: any) => op.gone)).sort();
  return { db, removed };
}

function entry(id: string, intent: Record<string, unknown>, entityId: string) {
  return record({ id, accountId: 'acc-1', kind: intent.kind, entityId, payloadJson: JSON.stringify(intent) });
}

beforeEach(() => jest.clearAllMocks());

describe('discardEntry', () => {
  it('drops a refused edit and reads the board again to restore the server value', async () => {
    const refused = entry('o1', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: {} }, 'c1');
    const { db, removed } = makeDb({
      outbox: [refused],
      cards: [record({ id: 'c1', boardId: 'b1', remoteId: '42' })],
      boards: [record({ id: 'b1', remoteId: '7' })],
    });

    await discardEntry({ db, account, entry: refused });

    expect(removed()).toEqual(['o1']);
    expect(syncBoardContent).toHaveBeenCalledWith({ db, account, boardRemoteId: '7', full: true });
  });

  it('uses the coordinates of a refused delete, whose local card is gone', async () => {
    const refused = entry('o1', { kind: 'deleteCard', cardId: 'c1', ref: { boardRemoteId: '7', stackRemoteId: '5', cardRemoteId: '42' } }, 'c1');
    const { db } = makeDb({ outbox: [refused] });

    await discardEntry({ db, account, entry: refused });

    expect(syncBoardContent).toHaveBeenCalledWith({ db, account, boardRemoteId: '7', full: true });
  });

  it('reads the board list again after a refused board change', async () => {
    const refused = entry('o1', { kind: 'updateBoard', boardId: 'b1', title: 'x', color: null, archived: false }, 'b1');
    const { db } = makeDb({ outbox: [refused], boards: [record({ id: 'b1', remoteId: '7' })] });

    await discardEntry({ db, account, entry: refused });

    expect(syncBoards).toHaveBeenCalledWith({ db, account, full: true });
  });

  it('removes a card that never reached the server, with everything attached to it', async () => {
    const refused = entry('o1', { kind: 'createCard', cardId: 'c1' }, 'c1');
    const { db, removed } = makeDb({
      outbox: [refused, entry('o2', { kind: 'createComment', commentId: 'm1', cardId: 'c1', message: 'x' }, 'm1'), entry('o3', { kind: 'setCardArchived', cardId: 'c2', archived: true }, 'c2')],
      cards: [record({ id: 'c1', boardId: 'b1', remoteId: '', accountId: 'acc-1' })],
      comments: [record({ id: 'm1', cardId: 'c1', remoteId: '', accountId: 'acc-1' })],
    });

    await discardEntry({ db, account, entry: refused });

    expect(removed()).toEqual(['c1', 'm1', 'o1', 'o2']);
    expect(syncBoardContent).not.toHaveBeenCalled();
  });

  it('keeps an already synced card when its new list is discarded', async () => {
    const refused = entry('o1', { kind: 'createStack', stackId: 's1' }, 's1');
    const { db, removed } = makeDb({
      outbox: [refused],
      stacks: [record({ id: 's1', boardId: 'b1', remoteId: '', accountId: 'acc-1' })],
      cards: [
        record({ id: 'new', stackId: 's1', remoteId: '', accountId: 'acc-1' }),
        record({ id: 'synced', stackId: 's1', remoteId: '42', accountId: 'acc-1' }),
      ],
    });

    await discardEntry({ db, account, entry: refused });

    expect(removed()).toEqual(['new', 'o1', 's1']);
  });

  it('still drops the entry when the server cannot be reached', async () => {
    (syncBoardContent as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
    const refused = entry('o1', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: {} }, 'c1');
    const { db, removed } = makeDb({
      outbox: [refused],
      cards: [record({ id: 'c1', boardId: 'b1', remoteId: '42' })],
      boards: [record({ id: 'b1', remoteId: '7' })],
    });

    await expect(discardEntry({ db, account, entry: refused })).resolves.toBeUndefined();
    expect(removed()).toEqual(['o1']);
  });
});

it('sends a card back to its real list when the new list it was moved to is discarded', async () => {
  const refused = entry('o1', { kind: 'createStack', stackId: 's9', title: 'New' }, 's9');
  const move = entry('o2', { kind: 'moveCard', cardId: 'c1', toStackId: 's9', order: 0 }, 'c1');
  const rename = entry('o3', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: {} }, 'c1');
  const { db, removed } = makeDb({
    outbox: [refused, move, rename],
    stacks: [record({ id: 's9', accountId: 'acc-1', boardId: 'b1', remoteId: '' })],
    cards: [record({ id: 'c1', accountId: 'acc-1', stackId: 's9', boardId: 'b1', remoteId: '42' })],
    boards: [record({ id: 'b1', remoteId: '7' })],
  });

  await discardEntry({ db, account, entry: refused });

  expect(removed()).toEqual(['o1', 'o2', 's9']);
  expect(syncBoardContent).toHaveBeenCalledWith({ db, account, boardRemoteId: '7', full: true });
});
