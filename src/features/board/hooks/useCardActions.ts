import { Q } from '@nozbe/watermelondb';
import { useMemo } from 'react';

import { useDatabase } from '@/database/DatabaseProvider';
import type Board from '@/database/models/Board';
import type Card from '@/database/models/Card';
import type CardAssignee from '@/database/models/CardAssignee';
import type CardLabel from '@/database/models/CardLabel';
import type Comment from '@/database/models/Comment';
import type Label from '@/database/models/Label';
import type Stack from '@/database/models/Stack';
import type { CardFieldName } from '@/database/writers';
import { parseArray, type Participant } from '@/features/card/participants';
import { mutate } from '@/sync/outbox/enqueue';

export type CardPatch = {
  title: string;
  description: string;
  duedate: number | null;
  startdate: number | null;
  doneAt: number | null;
  color: string | null;
};

export type CardActions = {
  create(input: {
    boardLocalId: string;
    stackLocalId: string;
    title: string;
    duedate?: number | null;
  }): Promise<void>;
  setDone(card: Card, done: boolean): Promise<void>;
  patch(card: Card, fields: Partial<CardPatch>): Promise<void>;
  setArchived(card: Card, archived: boolean): Promise<void>;
  remove(card: Card): Promise<void>;
  move(card: Card, toStackLocalId: string, order?: number, localOrder?: number): Promise<void>;
  clone(card: Card, toStackLocalId: string): Promise<void>;
  addLabel(card: Card, labelLocalId: string): Promise<void>;
  removeLabel(card: Card, labelLocalId: string): Promise<void>;
  createLabel(boardLocalId: string, input: { title: string; color: string | null }): Promise<string | null>;
  assignUser(card: Card, participant: Participant): Promise<void>;
  unassignUser(card: Card, participant: Participant): Promise<void>;
  addDependency(card: Card, dependentCardRemoteId: string): Promise<void>;
  removeDependency(card: Card, dependentCardRemoteId: string): Promise<void>;
  addComment(card: Card, message: string, parentRemoteId?: string | null): Promise<void>;
  editComment(comment: Comment, message: string): Promise<void>;
  removeComment(comment: Comment): Promise<void>;
};

export function useCardActions(accountId: string | null): CardActions {
  const db = useDatabase();

  return useMemo<CardActions>(() => {
    const create: CardActions['create'] = async ({ boardLocalId, stackLocalId, title, duedate }) => {
      if (!accountId) return;

      const siblings = await db
        .get<Card>('cards')
        .query(Q.where('account_id', accountId), Q.where('stack_id', stackLocalId))
        .fetch();
      const order = siblings.reduce((max, row) => Math.max(max, row.order), -1) + 1;

      const row = db.get<Card>('cards').prepareCreate((r) => {
        r.accountId = accountId;
        r.boardId = boardLocalId;
        r.stackId = stackLocalId;
        r.remoteId = '';
        r.title = title;
        r.description = '';
        r.type = 'plain';
        r.order = order;
        r.owner = '';
        r.archived = false;
        r.createdAt = Date.now();
        r.lastModified = 0;
        r.attachmentCount = 0;
        r.commentsCount = 0;
        r.dependentCardsJson = '[]';
        r.pending = true;
        r.duedate = duedate ?? undefined;
      });

      await mutate({
        db,
        accountId,
        intent: { kind: 'createCard', cardId: row.id },
        applyLocal: () => row,
      });
    };

    const patch: CardActions['patch'] = async (card, fields) => {
      if (!accountId) return;

      const keys = (Object.keys(fields) as (keyof CardPatch)[]).filter(
        (k) => fields[k] !== undefined,
      );
      if (keys.length === 0) return;
      const base: Record<string, unknown> = {};
      for (const key of keys) base[key] = card[key] ?? null;

      await mutate({
        db,
        accountId,
        intent: { kind: 'patchCard', cardId: card.id, fields: keys as CardFieldName[], base },
        applyLocal: () =>
          card.prepareUpdate((r: Card) => {
            const row = r as unknown as Record<string, unknown>;
            for (const key of keys) row[key] = fields[key] ?? undefined;
          }),
      });
    };

    const setDone: CardActions['setDone'] = (card, done) =>
      patch(card, { doneAt: done ? Math.floor(Date.now() / 1000) * 1000 : null });

    const setArchived: CardActions['setArchived'] = async (card, archived) => {
      if (!accountId) return;
      await mutate({
        db,
        accountId,
        intent: { kind: 'setCardArchived', cardId: card.id, archived },
        applyLocal: () =>
          card.prepareUpdate((r: Card) => {
            r.archived = archived;
          }),
      });
    };

    const move: CardActions['move'] = async (card, toStackLocalId, order, localOrder) => {
      if (!accountId) return;

      const stack = await db.get<Stack>('stacks').find(toStackLocalId);

      let resolvedOrder = order;
      if (resolvedOrder === undefined) {
        const siblings = await db
          .get<Card>('cards')
          .query(Q.where('account_id', accountId), Q.where('stack_id', toStackLocalId))
          .fetch();
        resolvedOrder = siblings.reduce((max, row) => Math.max(max, row.order), -1) + 1;
      }

      await mutate({
        db,
        accountId,
        intent: { kind: 'moveCard', cardId: card.id, toStackId: toStackLocalId, order: resolvedOrder },
        applyLocal: () =>
          card.prepareUpdate((r: Card) => {
            r.boardId = stack.boardId;
            r.stackId = toStackLocalId;
            r.order = localOrder ?? resolvedOrder;
          }),
      });
    };

    const remove: CardActions['remove'] = async (card) => {
      if (!accountId) return;

      const [board, stack] = await Promise.all([
        db.get<Board>('boards').find(card.boardId),
        db.get<Stack>('stacks').find(card.stackId),
      ]);

      await mutate({
        db,
        accountId,
        intent: {
          kind: 'deleteCard',
          cardId: card.id,
          ref: {
            boardRemoteId: board.remoteId,
            stackRemoteId: stack.remoteId,
            cardRemoteId: card.remoteId,
          },
        },
        applyLocal: () => card.prepareMarkAsDeleted(),
      });
    };

    const clone: CardActions['clone'] = async (card, toStackLocalId) => {
      if (!accountId) return;
      if (!card.remoteId) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'cloneCard', cardId: card.id, cardRemoteId: card.remoteId, toStackId: toStackLocalId },
        applyLocal: () => [],
      });
    };

    const addLabel: CardActions['addLabel'] = async (card, labelLocalId) => {
      if (!accountId) return;

      const [existing] = await db
        .get<CardLabel>('card_labels')
        .query(
          Q.where('account_id', accountId),
          Q.where('card_id', card.id),
          Q.where('label_id', labelLocalId),
        )
        .fetch();
      if (existing) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'assignLabel', cardId: card.id, labelId: labelLocalId },
        applyLocal: () =>
          db.get<CardLabel>('card_labels').prepareCreate((r: CardLabel) => {
            r.accountId = accountId;
            r.cardId = card.id;
            r.labelId = labelLocalId;
          }),
      });
    };

    const removeLabel: CardActions['removeLabel'] = async (card, labelLocalId) => {
      if (!accountId) return;

      const joins = await db
        .get<CardLabel>('card_labels')
        .query(
          Q.where('account_id', accountId),
          Q.where('card_id', card.id),
          Q.where('label_id', labelLocalId),
        )
        .fetch();
      if (!joins.length) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'removeLabel', cardId: card.id, labelId: labelLocalId },
        applyLocal: () => joins.map((j) => j.prepareMarkAsDeleted()),
      });
    };

    const createLabel: CardActions['createLabel'] = async (boardLocalId, input) => {
      if (!accountId) return null;

      const row = db.get<Label>('labels').prepareCreate((r: Label) => {
        r.accountId = accountId;
        r.boardId = boardLocalId;
        r.remoteId = '';
        r.title = input.title;
        r.color = input.color ?? undefined;
      });

      await mutate({
        db,
        accountId,
        intent: { kind: 'createLabel', labelId: row.id, boardId: boardLocalId },
        applyLocal: () => row,
      });

      return row.id;
    };

    const assignUser: CardActions['assignUser'] = async (card, p) => {
      if (!accountId) return;

      const [existing] = await db
        .get<CardAssignee>('card_assignees')
        .query(
          Q.where('account_id', accountId),
          Q.where('card_id', card.id),
          Q.where('participant', p.participant),
          Q.where('assignee_type', p.assigneeType),
        )
        .fetch();
      if (existing) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'assignUser', cardId: card.id, participant: p.participant, assigneeType: p.assigneeType },
        applyLocal: () =>
          db.get<CardAssignee>('card_assignees').prepareCreate((r: CardAssignee) => {
            r.accountId = accountId;
            r.cardId = card.id;
            r.participant = p.participant;
            r.assigneeType = p.assigneeType;
            r.displayName = p.displayName;
          }),
      });
    };

    const unassignUser: CardActions['unassignUser'] = async (card, p) => {
      if (!accountId) return;

      const joins = await db
        .get<CardAssignee>('card_assignees')
        .query(
          Q.where('account_id', accountId),
          Q.where('card_id', card.id),
          Q.where('participant', p.participant),
          Q.where('assignee_type', p.assigneeType),
        )
        .fetch();
      if (!joins.length) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'unassignUser', cardId: card.id, participant: p.participant, assigneeType: p.assigneeType },
        applyLocal: () => joins.map((j) => j.prepareMarkAsDeleted()),
      });
    };

    const addDependency: CardActions['addDependency'] = async (card, dependentCardRemoteId) => {
      if (!accountId) return;

      const ids = parseArray<string>(card.dependentCardsJson);
      if (ids.includes(dependentCardRemoteId)) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'addDependency', cardId: card.id, dependentCardRemoteId },
        applyLocal: () =>
          card.prepareUpdate((r: Card) => {
            r.dependentCardsJson = JSON.stringify([...ids, dependentCardRemoteId]);
          }),
      });
    };

    const removeDependency: CardActions['removeDependency'] = async (card, dependentCardRemoteId) => {
      if (!accountId) return;

      const ids = parseArray<string>(card.dependentCardsJson);
      if (!ids.includes(dependentCardRemoteId)) return;

      await mutate({
        db,
        accountId,
        intent: { kind: 'removeDependency', cardId: card.id, dependentCardRemoteId },
        applyLocal: () =>
          card.prepareUpdate((r: Card) => {
            r.dependentCardsJson = JSON.stringify(ids.filter((id) => id !== dependentCardRemoteId));
          }),
      });
    };

    const addComment: CardActions['addComment'] = async (card, message, parentRemoteId) => {
      if (!accountId) return;

      const trimmed = message.trim();
      if (!trimmed) return;

      const parent = parentRemoteId || undefined;
      const row = db.get<Comment>('comments').prepareCreate((r: Comment) => {
        r.accountId = accountId;
        r.cardId = card.id;
        r.remoteId = '';
        r.message = trimmed;
        r.actorId = '';
        r.actorDisplayName = '';
        r.createdAt = Date.now();
        r.parentId = parent;
      });

      await mutate({
        db,
        accountId,
        intent: {
          kind: 'createComment',
          commentId: row.id,
          cardId: card.id,
          message: trimmed,
          parentRemoteId: parent,
        },
        applyLocal: () => row,
      });
    };

    const editComment: CardActions['editComment'] = async (comment, message) => {
      if (!accountId) return;

      const trimmed = message.trim();
      if (!trimmed || trimmed === comment.message) return;

      await mutate({
        db,
        accountId,
        intent: {
          kind: 'updateComment',
          commentId: comment.id,
          cardId: comment.cardId,
          message: trimmed,
        },
        applyLocal: () => comment.prepareUpdate((r: Comment) => (r.message = trimmed)),
      });
    };

    const removeComment: CardActions['removeComment'] = async (comment) => {
      if (!accountId) return;

      const { id, cardId, remoteId } = comment;
      await mutate({
        db,
        accountId,
        intent: { kind: 'deleteComment', commentId: id, cardId, commentRemoteId: remoteId },
        applyLocal: () => comment.prepareMarkAsDeleted(),
      });
    };

    return {
      create,
      setDone,
      patch,
      setArchived,
      remove,
      move,
      clone,
      addLabel,
      removeLabel,
      createLabel,
      assignUser,
      unassignUser,
      addDependency,
      removeDependency,
      addComment,
      editComment,
      removeComment,
    };
  }, [db, accountId]);
}
