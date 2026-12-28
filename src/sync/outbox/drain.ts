import { Q, type Database } from '@nozbe/watermelondb';

import type Card from '@/database/models/Card';
import type OutboxEntry from '@/database/models/OutboxEntry';
import { safeWrite } from '@/database/utils/safeTransaction';
import { HttpError } from '@/services/shared/errors';
import { CleartextNotConsentedError, UntrustedCertError } from '@/services/shared/trustedFetch';
import { bumpWriteEpoch } from '@/sync/localWrites';
import type { Account } from '@/types';

import { coalesceIntents, type CoalesceEntry } from './coalesce';
import { resolveConflict } from './conflict';
import { OUTBOX_FAILED, OUTBOX_QUEUED } from './enqueue';
import { DeferredIntentError, executeIntent } from './handlers';
import type { Intent } from './types';

export const MAX_ATTEMPTS = 10;

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 300_000;

export function backoffMs(attempts: number): number {
  return Math.min(BASE_BACKOFF_MS * 2 ** attempts, MAX_BACKOFF_MS);
}

const ACCOUNT_WIDE_STATUSES = [401, 429, 503];
const CREATE_KINDS: ReadonlySet<Intent['kind']> = new Set([
  'createCard',
  'createStack',
  'createBoard',
  'createLabel',
  'createComment',
]);

function concernsWholeAccount(error: unknown): boolean {
  if (error instanceof HttpError) return ACCOUNT_WIDE_STATUSES.includes(error.status);
  if (error instanceof UntrustedCertError || error instanceof CleartextNotConsentedError) return true;
  return error instanceof Error && error.message === 'Network request failed';
}

function waitsForParent(row: OutboxEntry): boolean {
  return row.lastError?.startsWith('DeferredIntentError') === true;
}

function isPermanent(error: unknown): boolean {
  return error instanceof HttpError && [400, 403, 404].includes(error.status);
}

export type DrainParams = {
  db: Database;
  account: Account;
  now?: () => number;
  onConflict?: (info: { cardId: string; fields: string[] }) => void;
};

export async function nextRetryAt(db: Database, accountId: string, now: number): Promise<number | null> {
  const rows = await db
    .get<OutboxEntry>('outbox')
    .query(Q.where('account_id', accountId), Q.where('state', OUTBOX_QUEUED))
    .fetch();
  const later = rows.map((r) => r.nextAttemptAt).filter((at) => at > now);
  return later.length > 0 ? Math.min(...later) : null;
}

function serverValuesIn(row: OutboxEntry): Record<string, unknown> {
  try {
    const parsed = JSON.parse(row.serverValuesJson);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function storeMerged(
  db: Database,
  group: CoalesceEntry[],
  send: CoalesceEntry[],
  drop: string[],
  byId: ReadonlyMap<string, OutboxEntry>,
): Promise<void> {
  const rowOf = (entry: CoalesceEntry) => byId.get(entry.id)!;
  await safeWrite(
    db,
    () => {
      const patches = group.filter((entry) => entry.intent.kind === 'patchCard').map(rowOf);
      const merged = send.filter((entry) => !group.includes(entry));
      return db.batch([
        ...merged.map((entry) =>
          rowOf(entry).prepareUpdate((row: OutboxEntry) => {
            row.payloadJson = JSON.stringify(entry.intent);
            if (entry.intent.kind === 'patchCard') {
              row.serverValuesJson = JSON.stringify(Object.assign({}, ...patches.map(serverValuesIn)));
            }
          }),
        ),
        ...drop.map((id) => byId.get(id)!.prepareDestroyPermanently()),
      ]);
    },
    10000,
    'outbox:coalesce',
  );
}

const PATCHED_FIELDS = ['title', 'description', 'duedate', 'startdate', 'doneAt', 'color'] as const;

type PatchIntent = Extract<Intent, { kind: 'patchCard' }>;

function patchedFieldsIn(row: OutboxEntry): string[] {
  try {
    const intent = JSON.parse(row.payloadJson) as Intent;
    return intent.kind === 'patchCard' ? intent.fields : [];
  } catch {
    return [];
  }
}

async function settleConflict(
  db: Database,
  row: OutboxEntry,
  intent: PatchIntent,
  conflicted: readonly string[],
  serverValues: Record<string, unknown>,
  known: ReadonlyMap<string, OutboxEntry>,
): Promise<void> {
  await safeWrite(
    db,
    async () => {
      const entries = await db.get<OutboxEntry>('outbox').query(Q.where('entity_id', intent.cardId)).fetch();
      const newer = new Set(entries.filter((entry) => !known.has(entry.id)).flatMap(patchedFieldsIn));
      const settled = PATCHED_FIELDS.filter((field) => conflicted.includes(field) && !newer.has(field));
      const isSettled = (field: string) => (settled as string[]).includes(field);
      const card = await db.get<Card>('cards').find(intent.cardId).catch(() => null);
      await db.batch([
        ...(card
          ? [card.prepareUpdate((r: any) => settled.forEach((field) => (r[field] = serverValues[field])))]
          : []),
        row.prepareUpdate((r: OutboxEntry) => {
          r.payloadJson = JSON.stringify({ ...intent, fields: intent.fields.filter((field) => !isSettled(field)) });
          r.serverValuesJson = JSON.stringify(
            Object.fromEntries(Object.entries(serverValues).filter(([field]) => !isSettled(field))),
          );
        }),
      ]);
    },
    10000,
    'outbox:conflict',
  );
}

const inFlight = new Map<string, Promise<void>>();
const rerun = new Set<string>();

export function drainOutbox(params: DrainParams): Promise<void> {
  const id = params.account.id;
  const existing = inFlight.get(id);
  if (existing) {
    rerun.add(id);
    return existing;
  }

  let requested = false;
  const run = drainOnce(params)
    .finally(() => {
      inFlight.delete(id);
      requested = rerun.delete(id);
    })
    .then((accountBlocked) => {
      if (requested && !accountBlocked) return drainOutbox(params);
    });
  inFlight.set(id, run);
  return run;
}

async function drainOnce({ db, account, now, onConflict }: DrainParams): Promise<boolean> {
  const clock = now ?? (() => Date.now());
  const collection = db.get<OutboxEntry>('outbox');

  const rows = await collection
    .query(Q.where('account_id', account.id), Q.where('state', Q.oneOf([OUTBOX_QUEUED, OUTBOX_FAILED])))
    .fetch();
  if (!rows.some((row) => row.state === OUTBOX_QUEUED)) return false;

  const ordered = [...rows].sort((a, b) => a.createdAt - b.createdAt);
  const byId = new Map(ordered.map((row) => [row.id, row]));

  const groups = new Map<string, CoalesceEntry[]>();
  for (const row of ordered) {
    let intent: Intent;
    try {
      intent = JSON.parse(row.payloadJson) as Intent;
    } catch {
      await safeWrite(db, () => row.destroyPermanently(), 10000, 'outbox:dropUnparsable');
      continue;
    }
    const group = groups.get(row.entityId) ?? [];
    group.push({ id: row.id, intent });
    groups.set(row.entityId, group);
  }

  const sendable = new Map<string, Intent>();
  for (const group of groups.values()) {
    const { send, drop } = coalesceIntents(group);
    if (drop.length > 0) await storeMerged(db, group, send, drop, byId);
    for (const entry of send) sendable.set(entry.id, entry.intent);
  }

  const blocked = new Set<string>();
  let createdSomething = false;

  for (const row of ordered) {
    const intent = sendable.get(row.id);
    if (!intent || row.state !== OUTBOX_QUEUED || blocked.has(row.entityId)) continue;
    if (row.nextAttemptAt > clock() && !(createdSomething && waitsForParent(row))) {
      blocked.add(row.entityId);
      continue;
    }

    const serverValues = serverValuesIn(row);
    const resolved = resolveConflict(intent, serverValues);
    if (resolved.conflictedFields.length > 0 && intent.kind === 'patchCard') {
      onConflict?.({ cardId: intent.cardId, fields: resolved.conflictedFields });
      await settleConflict(db, row, intent, resolved.conflictedFields, serverValues, byId);
    }
    if (resolved.intent === null) {
      await safeWrite(db, () => row.destroyPermanently(), 10000, 'outbox:conflictDrop');
      continue;
    }

    try {
      await executeIntent(
        { db, account },
        resolved.intent,
        Object.fromEntries(resolved.conflictedFields.map((f) => [f, serverValues[f]])),
      );
      await safeWrite(db, () => row.destroyPermanently(), 10000, 'outbox:sent');
      bumpWriteEpoch();
      if (CREATE_KINDS.has(intent.kind)) createdSomething = true;
    } catch (error) {
      const attempts = row.attempts + 1;
      const deferred = error instanceof DeferredIntentError;
      const permanent = !deferred && (isPermanent(error) || attempts >= MAX_ATTEMPTS);
      const nextAttemptAt = permanent ? 0 : clock() + backoffMs(row.attempts);

      await safeWrite(
        db,
        () =>
          row.update((r: OutboxEntry) => {
            r.attempts = attempts;
            r.lastError = String(error);
            r.state = permanent ? OUTBOX_FAILED : OUTBOX_QUEUED;
            r.nextAttemptAt = nextAttemptAt;
          }),
        10000,
        'outbox:failure',
      );
      if (permanent) continue;
      if (concernsWholeAccount(error)) return true;
      blocked.add(row.entityId);
    }
  }
  return false;
}
