import { Q, type Database, type Model } from '@nozbe/watermelondb';

import type Board from '@/database/models/Board';
import type Card from '@/database/models/Card';
import type OutboxEntry from '@/database/models/OutboxEntry';
import type Stack from '@/database/models/Stack';
import { safeWrite } from '@/database/utils/safeTransaction';
import { syncBoardContent } from '@/sync/tasks/syncBoardContent';
import { syncBoards } from '@/sync/tasks/syncBoards';
import type { Account } from '@/types';

import type { Intent } from './types';

type Table = 'boards' | 'stacks' | 'cards' | 'labels' | 'comments' | 'card_labels' | 'card_assignees';
type LocalRow = Model & { remoteId?: string };

const CREATED_ROW: Partial<Record<Intent['kind'], (intent: any) => [Table, string]>> = {
  createBoard: (intent) => ['boards', intent.boardId],
  createStack: (intent) => ['stacks', intent.stackId],
  createCard: (intent) => ['cards', intent.cardId],
  createLabel: (intent) => ['labels', intent.labelId],
  createComment: (intent) => ['comments', intent.commentId],
};

const CHILDREN: Partial<Record<Table, [Table, string][]>> = {
  boards: [['stacks', 'board_id'], ['cards', 'board_id'], ['labels', 'board_id']],
  stacks: [['cards', 'stack_id']],
  cards: [['comments', 'card_id'], ['card_labels', 'card_id'], ['card_assignees', 'card_id']],
  labels: [['card_labels', 'label_id']],
};

async function collectUnsynced(
  db: Database,
  accountId: string,
  table: Table,
  row: LocalRow,
  found: Map<string, LocalRow>,
): Promise<void> {
  if (row.remoteId || found.has(row.id)) return;
  found.set(row.id, row);
  for (const [childTable, column] of CHILDREN[table] ?? []) {
    const children = await db
      .get<LocalRow>(childTable)
      .query(Q.where('account_id', accountId), Q.where(column, row.id))
      .fetch();
    for (const child of children) await collectUnsynced(db, accountId, childTable, child, found);
  }
}

async function boardRemoteIdOf(db: Database, intent: Intent): Promise<string | null> {
  if (intent.kind === 'deleteCard') return intent.ref.boardRemoteId;
  if (intent.kind === 'deleteStack') return intent.boardRemoteId;
  try {
    if ('cardId' in intent) {
      const card = await db.get<Card>('cards').find(intent.cardId);
      return (await db.get<Board>('boards').find(card.boardId)).remoteId;
    }
    if ('stackId' in intent) {
      const stack = await db.get<Stack>('stacks').find(intent.stackId);
      return (await db.get<Board>('boards').find(stack.boardId)).remoteId;
    }
  } catch {
    return null;
  }
  return null;
}

async function restoreFromServer(
  db: Database,
  account: Account,
  intent: Intent,
  boardRemoteId: string | null,
): Promise<void> {
  if (intent.kind === 'updateBoard' || intent.kind === 'deleteBoard') {
    await syncBoards({ db, account, full: true });
  } else if (boardRemoteId) {
    await syncBoardContent({ db, account, boardRemoteId, full: true });
  }
}

export type DiscardParams = { db: Database; account: Account; entry: OutboxEntry };

export async function discardEntry({ db, account, entry }: DiscardParams): Promise<void> {
  let intent: Intent | null = null;
  try {
    intent = JSON.parse(entry.payloadJson) as Intent;
  } catch {
    intent = null;
  }

  const boardRemoteId = intent ? await boardRemoteIdOf(db, intent) : null;
  const unsynced = new Map<string, LocalRow>();
  let misplaced = false;
  const created = intent && CREATED_ROW[intent.kind]?.(intent);

  await safeWrite(
    db,
    async () => {
      if (created) {
        const [table, id] = created;
        const row = await db.get<LocalRow>(table).find(id).catch(() => null);
        if (row) await collectUnsynced(db, account.id, table, row, unsynced);
      }
      const entries = new Map([[entry.id, entry]]);
      for (const id of unsynced.keys()) {
        const related = await db
          .get<OutboxEntry>('outbox')
          .query(Q.where('account_id', account.id), Q.where('entity_id', id))
          .fetch();
        for (const row of related) entries.set(row.id, row);
      }
      for (const id of unsynced.keys()) {
        const movedHere = await db
          .get<Card>('cards')
          .query(Q.where('account_id', account.id), Q.where('stack_id', id))
          .fetch();
        for (const card of movedHere) {
          if (!card.remoteId) continue;
          misplaced = true;
          const related = await db
            .get<OutboxEntry>('outbox')
            .query(Q.where('account_id', account.id), Q.where('entity_id', card.id))
            .fetch();
          for (const row of related) if (row.kind === 'moveCard') entries.set(row.id, row);
        }
      }
      await db.batch([
        ...[...entries.values()].map((row) => row.prepareDestroyPermanently()),
        ...[...unsynced.values()].map((row) => row.prepareDestroyPermanently()),
      ]);
    },
    15000,
    'outbox:discard',
  );

  if (!intent || (created && !misplaced)) return;
  await restoreFromServer(db, account, intent, boardRemoteId).catch((error) =>
    console.warn('[outbox] the server value will come back with the next sync:', String(error)),
  );
}
