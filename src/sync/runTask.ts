import { Q, type Database } from '@nozbe/watermelondb';

import type Board from '@/database/models/Board';
import { useUiStore } from '@/stores/uiStore';
import type { Account } from '@/types';

import type { SyncTask } from './dueTasks';
import { syncBoardContent } from './tasks/syncBoardContent';
import { syncBoards } from './tasks/syncBoards';
import { boardSignature, syncChangedBoards } from './tasks/syncChangedBoards';
import { syncUpcoming } from './tasks/syncUpcoming';

export function createTaskRunner(
  db: Database,
  account: Account,
): (task: SyncTask) => Promise<boolean> {
  const seen = new Map<string, string>();

  return async (task) => {
    switch (task.kind) {
      case 'boards':
        return syncBoards({ db, account, full: task.full });
      case 'changedBoards':
        return syncChangedBoards({
          db,
          account,
          seen,
          all: task.all,
          skip: task.skip,
          onBoardSynced: (boardRemoteId) =>
            useUiStore.getState().markBoardContentFetched(account.id, boardRemoteId),
        });
      case 'upcoming':
        return syncUpcoming({ db, account });
      case 'boardContent':
        try {
          const [board] = await db
            .get<Board>('boards')
            .query(Q.where('account_id', account.id), Q.where('remote_id', task.boardRemoteId))
            .fetch();
          const signature = board ? boardSignature(board) : null;
          const full = task.full || (signature !== null && seen.get(task.boardRemoteId) !== signature);
          const synced = await syncBoardContent({
            db,
            account,
            boardRemoteId: task.boardRemoteId,
            full,
          });
          if (synced && full && signature !== null) seen.set(task.boardRemoteId, signature);
          return synced;
        } finally {
          useUiStore.getState().markBoardContentFetched(account.id, task.boardRemoteId);
        }
    }
  };
}
