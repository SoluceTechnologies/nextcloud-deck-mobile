import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import { ThemeProvider } from 'expo-router';

import { lightTheme } from '@/theme';
import { SyncStatus } from '@/features/settings/components/SyncStatus';
import { useDatabase } from '@/database/DatabaseProvider';
import { safeWrite } from '@/database/utils/safeTransaction';
import { useAccountStore } from '@/stores/accountStore';
import { useUiStore } from '@/stores/uiStore';
import { discardEntry } from '@/sync/outbox/discard';
import { OUTBOX_FAILED, OUTBOX_QUEUED } from '@/sync/outbox/enqueue';
import { onLocalWrite } from '@/sync/localWrites';
import i18n from '@/utils/i18n';

// No precedent in this repo for full WatermelonDB wiring in a component
// test; a hand-rolled fake collection (same shape the sync task tests use)
// plus a hand-rolled observable is enough to drive the component.
jest.mock('@/database/DatabaseProvider', () => ({ useDatabase: jest.fn() }));
jest.mock('@/database/utils/safeTransaction', () => ({
  safeWrite: jest.fn((_db: unknown, fn: () => Promise<unknown>) => fn()),
}));

jest.mock('@/sync/outbox/discard', () => ({ discardEntry: jest.fn(async () => undefined) }));
jest.mock('@/hooks/useAccounts', () => ({ useActiveAccount: () => ({ id: 'acc-1' }) }));

const mockUseDatabase = useDatabase as jest.Mock;
const mockSafeWrite = safeWrite as jest.Mock;

function fakeEntry(over: Record<string, unknown> = {}) {
  const row: any = {
    id: 'o1',
    kind: 'createCard',
    state: OUTBOX_FAILED,
    attempts: 3,
    nextAttemptAt: 999_999,
    lastError: 'HttpError: createCard HTTP 500',
    payloadJson: JSON.stringify({ kind: 'createCard', cardId: 'card-1' }),
    ...over,
  };
  row.update = jest.fn(async (writer: (r: any) => void) => writer(row));
  row.destroyPermanently = jest.fn(async () => {
    row.destroyed = true;
  });
  return row;
}

/** Mirrors `database.get(table).query(...).observeWithColumns(...).subscribe(cb)`. */
function makeDatabase(rows: any[], titles: Record<string, string> = {}) {
  const subscribe = jest.fn((cb: (rows: any[]) => void) => {
    cb(rows);
    return { unsubscribe: jest.fn() };
  });
  const observeWithColumns = jest.fn(() => ({ subscribe }));
  const query = jest.fn(() => ({ observeWithColumns }));
  const find = jest.fn(async (id: string) => {
    if (!(id in titles)) throw new Error('not found');
    return { title: titles[id] };
  });
  const get = jest.fn(() => ({ query, find }));
  return { get } as any;
}

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(ThemeProvider, { value: lightTheme, children });
}

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUseDatabase.mockReturnValue(makeDatabase([]));
  act(() => useAccountStore.getState().setActiveAccountId('acc-1'));
  act(() => useUiStore.setState({ conflicts: [] }));
});

describe('SyncStatus', () => {
  it('shows the empty state when nothing is queued or failed', () => {
    const { getByText } = render(<SyncStatus />, { wrapper });
    expect(getByText('Everything is in sync.')).toBeTruthy();
  });

  it('filters entries into queued and failed sections', () => {
    const queuedRow = fakeEntry({ id: 'q1', state: OUTBOX_QUEUED });
    const failedRow = fakeEntry({ id: 'f1', state: OUTBOX_FAILED });
    mockUseDatabase.mockReturnValue(makeDatabase([queuedRow, failedRow]));

    const { getByText, getAllByText, getByLabelText } = render(<SyncStatus />, { wrapper });

    expect(getByText('Queued changes')).toBeTruthy();
    expect(getByLabelText('Retry now: Create card')).toBeTruthy();
    expect(getByText('Failed changes')).toBeTruthy();
    expect(getAllByText('Create card')).toHaveLength(2);
  });

  it('names a failed change by its action, the local title, and a readable error', async () => {
    const failedRow = fakeEntry({
      kind: 'patchCard',
      lastError: 'HttpError: patchCard HTTP 403',
      payloadJson: JSON.stringify({ kind: 'patchCard', cardId: 'card-1', fields: ['title'], base: {} }),
    });
    mockUseDatabase.mockReturnValue(makeDatabase([failedRow], { 'card-1': 'Release notes' }));

    const { getByText, findByText } = render(<SyncStatus />, { wrapper });

    expect(getByText('Edit card')).toBeTruthy();
    expect(
      await findByText("Release notes · Permission denied. You don't have edit access to this board."),
    ).toBeTruthy();
  });

  it('retry resets state, attempts, nextAttemptAt and lastError through safeWrite', async () => {
    const failedRow = fakeEntry();
    mockUseDatabase.mockReturnValue(makeDatabase([failedRow]));
    const database = mockUseDatabase();

    const { getByLabelText } = render(<SyncStatus />, { wrapper });
    await act(async () => {
      fireEvent.press(getByLabelText('Retry: Create card'));
    });

    expect(mockSafeWrite).toHaveBeenCalledWith(
      database,
      expect.any(Function),
      10000,
      'syncStatus:retry',
    );
    expect(failedRow.update).toHaveBeenCalledTimes(1);
    expect(failedRow.state).toBe(OUTBOX_QUEUED);
    expect(failedRow.attempts).toBe(0);
    expect(failedRow.nextAttemptAt).toBe(0);
    expect(failedRow.lastError).toBeUndefined();
  });

  it('sends a retried change right away instead of waiting for the next sync trigger', async () => {
    const onWrite = jest.fn();
    const off = onLocalWrite(onWrite);
    const failedRow = fakeEntry();
    mockUseDatabase.mockReturnValue(makeDatabase([failedRow]));

    const { getByLabelText } = render(<SyncStatus />, { wrapper });
    await act(async () => {
      fireEvent.press(getByLabelText('Retry: Create card'));
    });

    expect(onWrite).toHaveBeenCalledTimes(1);
    off();
  });

  it('shows a change still waiting for its first send as waiting, not as an error', () => {
    const queuedRow = fakeEntry({ id: 'q1', state: OUTBOX_QUEUED, attempts: 0, lastError: undefined });
    mockUseDatabase.mockReturnValue(makeDatabase([queuedRow]));

    const { getByText } = render(<SyncStatus />, { wrapper });

    expect(getByText('Waiting to be sent')).toBeTruthy();
  });

  it('discard asks for confirmation instead of destroying the entry immediately', () => {
    const failedRow = fakeEntry();
    mockUseDatabase.mockReturnValue(makeDatabase([failedRow]));
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    const { getByLabelText } = render(<SyncStatus />, { wrapper });
    fireEvent.press(getByLabelText('Discard: Create card'));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe('Discard Change?');
    expect(discardEntry).not.toHaveBeenCalled();

    alertSpy.mockRestore();
  });

  it('discards the entry once the destructive confirmation button is pressed', async () => {
    const failedRow = fakeEntry();
    mockUseDatabase.mockReturnValue(makeDatabase([failedRow]));
    const database = mockUseDatabase();
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons?: any[]) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });

    const { getByLabelText } = render(<SyncStatus />, { wrapper });
    await act(async () => {
      fireEvent.press(getByLabelText('Discard: Create card'));
    });

    expect(discardEntry).toHaveBeenCalledWith({ db: database, account: { id: 'acc-1' }, entry: failedRow });
  });

  it('leaves the entry alone when the confirmation is cancelled', async () => {
    const failedRow = fakeEntry();
    mockUseDatabase.mockReturnValue(makeDatabase([failedRow]));
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons?: any[]) => {
      buttons?.find((b) => b.style === 'cancel')?.onPress?.();
    });

    const { getByLabelText } = render(<SyncStatus />, { wrapper });
    await act(async () => {
      fireEvent.press(getByLabelText('Discard: Create card'));
    });

    expect(discardEntry).not.toHaveBeenCalled();
  });

  it('shows a conflict reported for the active account, and clears it on dismiss', () => {
    act(() => {
      useUiStore.getState().reportConflict({ accountId: 'acc-1', cardId: 'card-1', fields: ['title'] });
    });

    const { getByText } = render(<SyncStatus />, { wrapper });

    expect(getByText('Conflicts')).toBeTruthy();
    expect(getByText('title')).toBeTruthy(); // card title unknown locally: field only

    fireEvent.press(getByText('Dismiss'));

    expect(useUiStore.getState().conflicts).toEqual([]);
  });

  it('retries every failed change at once', async () => {
    const rows = [fakeEntry({ id: 'f1' }), fakeEntry({ id: 'f2' })];
    mockUseDatabase.mockReturnValue(makeDatabase(rows));

    const { getByText } = render(<SyncStatus />, { wrapper });
    await act(async () => {
      fireEvent.press(getByText('Retry all'));
    });

    expect(rows.map((row) => row.state)).toEqual([OUTBOX_QUEUED, OUTBOX_QUEUED]);
  });

  it('says the server refused a change it answered with 400', () => {
    mockUseDatabase.mockReturnValue(makeDatabase([fakeEntry({ lastError: 'HttpError: updateCard HTTP 400' })]));

    const { getByText } = render(<SyncStatus />, { wrapper });

    expect(getByText('The server refused this change.')).toBeTruthy();
  });

  it('shows a change held back by its parent as waiting, not as an error', () => {
    mockUseDatabase.mockReturnValue(
      makeDatabase([fakeEntry({ state: OUTBOX_QUEUED, lastError: 'DeferredIntentError: Deferred: stack has no remote id yet' })]),
    );

    const { getByText } = render(<SyncStatus />, { wrapper });

    expect(getByText('Waiting to be sent')).toBeTruthy();
  });

  it('ignores a conflict reported for a different account', () => {
    act(() => {
      useUiStore.getState().reportConflict({ accountId: 'acc-2', cardId: 'card-1', fields: ['title'] });
    });

    const { getByText, queryByText } = render(<SyncStatus />, { wrapper });

    expect(queryByText('Conflicts')).toBeNull();
    expect(getByText('Everything is in sync.')).toBeTruthy();
  });
});
