import { Q, type Database } from '@nozbe/watermelondb';

import type Board from '@/database/models/Board';

export type StartScreen = { kind: 'today' } | { kind: 'last' } | { kind: 'board'; boardId: string; stackId?: string };

export const TODAY_HREF = '/(tabs)/today';

export type StartTarget = { boardId: string; stackId?: string };

export function startTargetOf(screen: StartScreen | undefined, lastBoardId: string | undefined): StartTarget | null {
  if (screen?.kind === 'board') return { boardId: screen.boardId, stackId: screen.stackId };
  if (screen?.kind === 'last' && lastBoardId) return { boardId: lastBoardId };
  return null;
}

export async function resolveStartHref(
  db: Database,
  accountId: string,
  target: StartTarget | null,
): Promise<string> {
  if (!target) return TODAY_HREF;
  const found = await db
    .get<Board>('boards')
    .query(Q.where('id', target.boardId), Q.where('account_id', accountId), Q.where('archived', false))
    .fetch()
    .catch(() => []);
  if (found.length === 0) return TODAY_HREF;
  const stack = target.stackId ? `?stack=${encodeURIComponent(target.stackId)}` : '';
  return `/(tabs)/boards/${target.boardId}${stack}`;
}
