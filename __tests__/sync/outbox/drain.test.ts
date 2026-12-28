import { drainOutbox, backoffMs, MAX_ATTEMPTS } from '../../../src/sync/outbox/drain';
import { executeIntent, DeferredIntentError } from '../../../src/sync/outbox/handlers';
import { HttpError } from '../../../src/services/shared/errors';
import type { Account } from '../../../src/types';
import type { Intent } from '../../../src/sync/outbox/types';

jest.mock('../../../src/sync/outbox/handlers', () => {
  const actual = jest.requireActual('../../../src/sync/outbox/handlers');
  return { ...actual, executeIntent: jest.fn() };
});
jest.mock('../../../src/database/utils/safeTransaction', () => ({
  safeWrite: (_db: unknown, fn: () => Promise<unknown>) => fn(),
}));

const mockExecute = executeIntent as jest.Mock;

const account: Account = {
  id: 'acc-1',
  displayName: 'Work',
  baseUrl: 'https://cloud.example.com',
  username: 'john',
  appPassword: 'x',
  davUserId: 'john',
};

function entryRow(id: string, intent: Intent, over: Record<string, unknown> = {}) {
  const row: any = {
    id,
    accountId: 'acc-1',
    entityId: (intent as any).cardId ?? 'e1',
    kind: intent.kind,
    payloadJson: JSON.stringify(intent),
    serverValuesJson: '{}',
    createdAt: Number(id),
    attempts: 0,
    nextAttemptAt: 0,
    state: 'queued',
    lastError: undefined,
    destroyed: false,
  };
  row.destroyPermanently = jest.fn(async () => {
    row.destroyed = true;
  });
  row.update = jest.fn(async (writer: (r: any) => void) => writer(row));
  row.prepareUpdate = (writer: (r: any) => void) => () => writer(row);
  row.prepareDestroyPermanently = () => () => {
    row.destroyed = true;
  };
  Object.assign(row, over);
  return row;
}

function makeDb(rows: any[], card?: any) {
  return {
    batch: jest.fn(async (ops: (() => void)[]) => ops.forEach((op) => op())),
    get: jest.fn(() => ({
      find: jest.fn(async () => card),
      query: jest.fn(() => ({ fetch: jest.fn(async () => rows.filter((r) => !r.destroyed)) })),
    })),
    write: jest.fn(async (fn: any) => fn()),
  } as any;
}

const archive: Intent = { kind: 'setCardArchived', cardId: 'c1', archived: true };

beforeEach(() => jest.clearAllMocks());

describe('backoffMs', () => {
  it('grows exponentially from one second', () => {
    expect(backoffMs(0)).toBe(1000);
    expect(backoffMs(1)).toBe(2000);
    expect(backoffMs(4)).toBe(16000);
  });

  it('never exceeds five minutes', () => {
    expect(backoffMs(20)).toBe(300000);
  });
});

describe('drainOutbox', () => {
  it('sends a queued intent and removes the entry', async () => {
    const row = entryRow('1', archive);
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([row]), account });

    expect(mockExecute).toHaveBeenCalledWith(expect.anything(), archive, {});
    expect(row.destroyed).toBe(true);
  });

  it('drops redundant entries without sending them', async () => {
    const first = entryRow('1', archive);
    const second = entryRow('2', { kind: 'setCardArchived', cardId: 'c1', archived: false });
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([first, second]), account });

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(first.destroyed).toBe(true);
    expect(second.destroyed).toBe(true);
  });

  it('drops the conflicting field and reports it', async () => {
    const row = entryRow(
      '1',
      { kind: 'patchCard', cardId: 'c1', fields: ['title', 'duedate'], base: { title: 'a', duedate: null } },
      { serverValuesJson: JSON.stringify({ title: 'someone else' }) },
    );
    const onConflict = jest.fn();
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([row]), account, onConflict });

    expect(mockExecute.mock.calls[0][1]).toMatchObject({ fields: ['duedate'] });
    expect(onConflict).toHaveBeenCalledWith({ cardId: 'c1', fields: ['title'] });
  });

  it('hands the handler the server value of every field it dropped', async () => {
    const row = entryRow(
      '1',
      { kind: 'patchCard', cardId: 'c1', fields: ['title', 'duedate'], base: { title: 'a', duedate: null } },
      { serverValuesJson: JSON.stringify({ title: 'someone else' }) },
    );
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([row]), account });

    expect(mockExecute.mock.calls[0][2]).toEqual({ title: 'someone else' });
  });

  it('abandons an intent whose every field is in conflict', async () => {
    const row = entryRow(
      '1',
      { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: { title: 'a' } },
      { serverValuesJson: JSON.stringify({ title: 'theirs' }) },
    );

    await drainOutbox({ db: makeDb([row]), account });

    expect(mockExecute).not.toHaveBeenCalled();
    expect(row.destroyed).toBe(true);
  });

  it('backs off a deferred intent and goes on with the other entities', async () => {
    const first = entryRow('1', { kind: 'createCard', cardId: 'c1' });
    const second = entryRow('2', { kind: 'setCardArchived', cardId: 'c2', archived: true });
    mockExecute.mockRejectedValueOnce(new DeferredIntentError('card')).mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([first, second]), account, now: () => 5000 });

    expect(mockExecute).toHaveBeenCalledTimes(2);
    expect(first.state).toBe('queued');
    expect(first.attempts).toBe(1);
    expect(first.nextAttemptAt).toBe(6000);
    expect(second.destroyed).toBe(true);
  });

  it('never fails a row that is only waiting for its parent', async () => {
    const row = entryRow('1', archive, { attempts: MAX_ATTEMPTS + 5 });
    mockExecute.mockRejectedValue(new DeferredIntentError('stack'));

    await drainOutbox({ db: makeDb([row]), account, now: () => 0 });

    expect(row.state).toBe('queued');
    expect(row.nextAttemptAt).toBe(300_000);
  });

  it('sends a waiting row right after the create it depends on, without waiting for its backoff', async () => {
    const create = entryRow('1', { kind: 'createStack', stackId: 's1' }, { entityId: 's1' });
    const child = entryRow('2', { kind: 'createCard', cardId: 'c1' }, {
      nextAttemptAt: 90_000,
      lastError: String(new DeferredIntentError('stack')),
    });
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([create, child]), account, now: () => 5000 });

    expect(child.destroyed).toBe(true);
  });

  it('goes on with other cards after a server error on one of them', async () => {
    const first = entryRow('1', archive);
    const second = entryRow('2', { kind: 'setCardArchived', cardId: 'c2', archived: true });
    mockExecute.mockRejectedValueOnce(new HttpError(500, 'archiveCard')).mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([first, second]), account, now: () => 5000 });

    expect(first.state).toBe('queued');
    expect(second.destroyed).toBe(true);
  });

  it('holds the later changes of a card that is backing off', async () => {
    const first = entryRow('1', archive, { attempts: 1, nextAttemptAt: 9000 });
    const second = entryRow('2', { kind: 'assignLabel', cardId: 'c1', labelId: 'l1' });

    await drainOutbox({ db: makeDb([first, second]), account, now: () => 5000 });

    expect(mockExecute).not.toHaveBeenCalled();
    expect(second.destroyed).toBe(false);
  });

  it.each([401, 429, 503])('stops the pass on HTTP %s, which concerns the whole account', async (status) => {
    const first = entryRow('1', archive);
    const second = entryRow('2', { kind: 'setCardArchived', cardId: 'c2', archived: true });
    mockExecute.mockRejectedValue(new HttpError(status, 'archiveCard'));

    await drainOutbox({ db: makeDb([first, second]), account });

    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it('leaves a failed entry alone when nothing newer touches the same card', async () => {
    const row = entryRow('1', archive, { state: 'failed' });

    await drainOutbox({ db: makeDb([row]), account });

    expect(mockExecute).not.toHaveBeenCalled();
    expect(row.destroyed).toBe(false);
  });

  it('carries a failed edit into the next edit of the same card and drops the failed entry', async () => {
    const failed = entryRow('1', { kind: 'patchCard', cardId: 'c1', fields: ['doneAt'], base: { doneAt: null } }, { state: 'failed' });
    const next = entryRow('2', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: { title: 'a' } });
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([failed, next]), account });

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute.mock.calls[0][1]).toMatchObject({ fields: ['doneAt', 'title'], base: { doneAt: null, title: 'a' } });
    expect(failed.destroyed).toBe(true);
    expect(next.destroyed).toBe(true);
  });

  it('forgets a failed dependency once it is added again', async () => {
    const add: Intent = { kind: 'addDependency', cardId: 'c1', dependentCardRemoteId: '9' };
    const failed = entryRow('1', add, { state: 'failed' });
    const again = entryRow('2', add);
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([failed, again]), account });

    expect(failed.destroyed).toBe(true);
    expect(again.destroyed).toBe(true);
  });

  it('sends one create and one edit after three edits made offline', async () => {
    const rows = [
      entryRow('1', { kind: 'createCard', cardId: 'c1' }),
      entryRow('2', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: {} }),
      entryRow('3', { kind: 'patchCard', cardId: 'c1', fields: ['duedate'], base: {} }),
      entryRow('4', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: {} }),
    ];
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb(rows), account });

    expect(mockExecute.mock.calls.map((c) => c[1].kind)).toEqual(['createCard', 'patchCard']);
  });

  it('marks a permanent HTTP failure as failed instead of retrying forever', async () => {
    const row = entryRow('1', archive);
    mockExecute.mockRejectedValue(new HttpError(403, 'setCardArchived'));

    await drainOutbox({ db: makeDb([row]), account });

    expect(row.state).toBe('failed');
    expect(row.destroyed).toBe(false);
    expect(row.lastError).toContain('403');
  });

  it('backs off after a transient failure and stops the pass', async () => {
    const first = entryRow('1', archive);
    const second = entryRow('2', { kind: 'setCardArchived', cardId: 'c2', archived: true });
    mockExecute.mockRejectedValue(new Error('Network request failed'));

    await drainOutbox({ db: makeDb([first, second]), account, now: () => 5000 });

    expect(first.attempts).toBe(1);
    expect(first.nextAttemptAt).toBe(6000);
    expect(first.state).toBe('queued');
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it('gives up after the maximum number of attempts', async () => {
    const row = entryRow('1', archive, { attempts: MAX_ATTEMPTS - 1 });
    mockExecute.mockRejectedValue(new Error('Network request failed'));

    await drainOutbox({ db: makeDb([row]), account });

    expect(row.state).toBe('failed');
  });

  it('skips an entry whose backoff has not elapsed', async () => {
    const row = entryRow('1', archive, { attempts: 2, nextAttemptAt: 10_000 });

    await drainOutbox({ db: makeDb([row]), account, now: () => 5000 });

    expect(mockExecute).not.toHaveBeenCalled();
    expect(row.destroyed).toBe(false);
  });

  it('destroys an entry whose payload will not parse, instead of retrying it forever', async () => {
    const row = entryRow('1', archive, { payloadJson: '{not valid json' });

    await drainOutbox({ db: makeDb([row]), account });

    expect(mockExecute).not.toHaveBeenCalled();
    expect(row.destroyed).toBe(true);
  });

  it('shares one pass between two overlapping calls for the same account, so each queued intent runs once', async () => {
    const first = entryRow('1', archive);
    const second = entryRow('2', { kind: 'createCard', cardId: 'c2' });
    mockExecute.mockResolvedValue(undefined);
    const db = makeDb([first, second]);

    const [a, b] = [drainOutbox({ db, account }), drainOutbox({ db, account })];
    await Promise.all([a, b]);

    expect(mockExecute).toHaveBeenCalledTimes(2);
    expect(db.get).toHaveBeenCalledTimes(2);
    expect(first.destroyed).toBe(true);
    expect(second.destroyed).toBe(true);
  });

  it('runs one follow-up pass for a write that arrived while a pass was in flight', async () => {
    const first = entryRow('1', archive);
    const second = entryRow('2', { kind: 'createCard', cardId: 'c2' });
    const rows = [first, second];
    const db = makeDb(rows);

    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockExecute.mockImplementationOnce(() => held).mockResolvedValue(undefined);

    const pass = drainOutbox({ db, account });
    await new Promise((r) => setTimeout(r, 0));
    expect(mockExecute).toHaveBeenCalledTimes(1);

    const third = entryRow('3', { kind: 'setCardArchived', cardId: 'c3', archived: true });
    rows.push(third);
    const again = drainOutbox({ db, account });
    release();
    await Promise.all([pass, again]);

    expect(mockExecute).toHaveBeenCalledTimes(3);
    expect(third.destroyed).toBe(true);
    expect(db.get).toHaveBeenCalledTimes(2);
  });

  it('does not rerun after a pass that ended on a transient failure, so the backed-off row is not retried early', async () => {
    const row = entryRow('1', archive);
    const db = makeDb([row]);
    let fail!: (error: Error) => void;
    mockExecute.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );

    const pass = drainOutbox({ db, account, now: () => 5000 });
    await new Promise((r) => setTimeout(r, 0));
    const again = drainOutbox({ db, account, now: () => 5000 });
    fail(new Error('Network request failed'));
    await Promise.all([pass, again]);

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(db.get).toHaveBeenCalledTimes(1);
    expect(row.nextAttemptAt).toBe(6000);
  });

  it('releases the in-flight guard when a pass rejects, so the next call for that account still runs', async () => {
    const failingDb = {
      get: jest.fn(() => ({
        query: jest.fn(() => ({
          fetch: jest.fn(async () => {
            throw new Error('read failed');
          }),
        })),
      })),
    } as any;

    await expect(drainOutbox({ db: failingDb, account })).rejects.toThrow('read failed');

    const row = entryRow('1', archive);
    mockExecute.mockResolvedValue(undefined);
    await drainOutbox({ db: makeDb([row]), account });

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(row.destroyed).toBe(true);
  });
});

describe('edits merged into one request', () => {
  const patch = (field: string, base: unknown): Intent =>
    ({ kind: 'patchCard', cardId: 'c1', fields: [field], base: { [field]: base } }) as Intent;

  it('keeps every field of a refused edit, with what the server said about each', async () => {
    const title = entryRow('1', patch('title', 'a'), { state: 'failed', serverValuesJson: JSON.stringify({ title: 'a' }) });
    const color = entryRow('2', patch('color', null));
    mockExecute.mockRejectedValue(new HttpError(403, 'Forbidden'));

    await drainOutbox({ db: makeDb([title, color]), account });

    expect(title.destroyed).toBe(true);
    expect(color.state).toBe('failed');
    expect(JSON.parse(color.payloadJson).fields).toEqual(['title', 'color']);
    expect(JSON.parse(color.payloadJson).base).toEqual({ title: 'a', color: null });
    expect(JSON.parse(color.serverValuesJson)).toEqual({ title: 'a' });
  });

  it('still reports a conflict recorded on an older edit', async () => {
    const title = entryRow('1', patch('title', 'a'), { state: 'failed', serverValuesJson: JSON.stringify({ title: 'theirs' }) });
    const color = entryRow('2', patch('color', null));
    const onConflict = jest.fn();
    mockExecute.mockResolvedValue(undefined);

    await drainOutbox({ db: makeDb([title, color], entryRow('9', patch('title', 'a'))), account, onConflict });

    expect(onConflict).toHaveBeenCalledWith({ cardId: 'c1', fields: ['title'] });
    expect(mockExecute.mock.calls[0][1]).toMatchObject({ fields: ['color'] });
  });

  it('sends the edited text of a comment again after a failure', async () => {
    const create = entryRow('1', { kind: 'createComment', commentId: 'm1', cardId: 'c1', message: 'first', parentRemoteId: null } as any, { entityId: 'm1' });
    const edit = entryRow('2', { kind: 'updateComment', commentId: 'm1', cardId: 'c1', message: 'edited' } as any, { entityId: 'm1' });
    mockExecute.mockRejectedValueOnce(new HttpError(500, 'Oops'));

    await drainOutbox({ db: makeDb([create, edit]), account });

    expect(JSON.parse(create.payloadJson).message).toBe('edited');
  });

  it('shows the server value once an edit lost its conflict', async () => {
    const card = entryRow('9', patch('title', 'a'), { title: 'mine', color: '111111' });
    const row = entryRow('1', patch('title', 'a'), { serverValuesJson: JSON.stringify({ title: 'theirs' }) });

    await drainOutbox({ db: makeDb([row], card), account });

    expect(card.title).toBe('theirs');
    expect(card.color).toBe('111111');
    expect(row.destroyed).toBe(true);
  });
});

it('sends another card changed while a refused one backs off, without waiting', async () => {
  const slow = entryRow('1', archive);
  const rows = [slow];
  let fail!: (error: Error) => void;
  mockExecute.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; })).mockResolvedValue(undefined);

  const pass = drainOutbox({ db: makeDb(rows), account, now: () => 5000 });
  await new Promise((r) => setTimeout(r, 0));
  const other = entryRow('2', { kind: 'setCardArchived', cardId: 'c2', archived: true });
  rows.push(other);
  const again = drainOutbox({ db: makeDb(rows), account, now: () => 5000 });
  fail(new HttpError(500, 'Oops'));
  await Promise.all([pass, again]);

  expect(other.destroyed).toBe(true);
  expect(mockExecute).toHaveBeenCalledTimes(2);
});

it('settles a conflict once, so the text typed afterwards is sent', async () => {
  const both: Intent = { kind: 'patchCard', cardId: 'c1', fields: ['title', 'description'], base: { title: 'a', description: 'b' } };
  const card = entryRow('9', both, { title: 'mine', description: 'new' });
  const first = entryRow('1', both, { serverValuesJson: JSON.stringify({ title: 'theirs', description: 'b' }) });
  const rows = [first];
  const onConflict = jest.fn();
  mockExecute.mockRejectedValueOnce(new HttpError(502, 'Bad gateway')).mockResolvedValue(undefined);

  await drainOutbox({ db: makeDb(rows, card), account, onConflict, now: () => 5000 });
  expect(card.title).toBe('theirs');

  card.title = 'my new title';
  rows.push(entryRow('2', { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: { title: 'theirs' } }));
  await drainOutbox({ db: makeDb(rows, card), account, onConflict, now: () => 900_000 });

  expect(card.title).toBe('my new title');
  expect(mockExecute.mock.calls[1][1].fields).toEqual(['description', 'title']);
  expect(onConflict).toHaveBeenCalledTimes(1);
});

it('shows the server title even if another field was changed meanwhile, but not over a newer title', async () => {
  const title: Intent = { kind: 'patchCard', cardId: 'c1', fields: ['title'], base: { title: 'a' } };
  const run = async (newer: Intent) => {
    const card = entryRow('9', title, { title: 'mine' });
    const old = entryRow('1', title, { serverValuesJson: JSON.stringify({ title: 'theirs' }) });
    const db = makeDb([old], card);
    let reads = 0;
    db.get = jest.fn(() => ({
      find: async () => card,
      query: () => ({ fetch: async () => (reads++ === 0 ? [old] : [old, entryRow('2', newer)]) }),
    }));
    await drainOutbox({ db, account });
    return card.title;
  };
  expect(await run({ kind: 'patchCard', cardId: 'c1', fields: ['color'], base: { color: null } })).toBe('theirs');
  expect(await run(title)).toBe('mine');
});
