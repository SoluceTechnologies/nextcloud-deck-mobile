import { renderHook, act } from '@testing-library/react-native';

import { useDeleteAccount } from '@/features/account/hooks/useMutateAccount';
import { ClearDatabaseForAccount } from '@/database/DatabaseProvider';
import { deleteAccount } from '@/services/nextcloud/auth';
import { getAccounts, refreshAccounts } from '@/hooks/useAccounts';
import { revokeAppPassword } from '@/services/nextcloud/nextcloud';
import type { Account } from '@/types';
import { storage } from '@/storage';

jest.mock('@/database/DatabaseProvider', () => ({ ClearDatabaseForAccount: jest.fn() }));
jest.mock('@/services/nextcloud/auth', () => ({ deleteAccount: jest.fn(), saveAccount: jest.fn() }));
jest.mock('@/services/nextcloud/nextcloud', () => ({
  validateCredentials: jest.fn(),
  revokeAppPassword: jest.fn(async () => undefined),
}));
jest.mock('@/hooks/useAccounts', () => ({
  refreshAccounts: jest.fn(async () => []),
  getAccounts: jest.fn(() => []),
}));

const clearDb = ClearDatabaseForAccount as jest.MockedFunction<typeof ClearDatabaseForAccount>;
const dropCredentials = deleteAccount as jest.MockedFunction<typeof deleteAccount>;

const revokePassword = revokeAppPassword as jest.MockedFunction<typeof revokeAppPassword>;

const appCreatedAccount: Account = {
  id: 'acc1',
  displayName: 'Alice',
  baseUrl: 'https://cloud.example.com',
  username: 'alice',
  appPassword: 'app-pw',
  davUserId: 'alice',
  ownsAppPassword: true,
};

describe('useDeleteAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storage.clearAll();
    (refreshAccounts as jest.Mock).mockResolvedValue([]);
    (getAccounts as jest.Mock).mockReturnValue([]);
  });

  it('revokes an app password the app created once the account is gone, so no sync can write it back', async () => {
    const order: string[] = [];
    (getAccounts as jest.Mock).mockReturnValue([appCreatedAccount]);
    clearDb.mockImplementation(async () => { order.push('db'); });
    revokePassword.mockImplementation(async () => { order.push('revoke'); });
    dropCredentials.mockImplementation(async () => { order.push('credentials'); });

    const { result } = renderHook(() => useDeleteAccount());
    await act(async () => { await result.current.mutateAsync('acc1'); });

    expect(order).toEqual(['db', 'credentials', 'revoke']);
    expect(revokePassword).toHaveBeenCalledWith(appCreatedAccount);
  });

  it('leaves an app password typed by hand alone, since other clients may share it', async () => {
    (getAccounts as jest.Mock).mockReturnValue([{ ...appCreatedAccount, ownsAppPassword: undefined }]);

    const { result } = renderHook(() => useDeleteAccount());
    await act(async () => { await result.current.mutateAsync('acc1'); });

    expect(revokePassword).not.toHaveBeenCalled();
    expect(dropCredentials).toHaveBeenCalledWith('acc1');
  });

  it('still removes the account when the revocation fails', async () => {
    (getAccounts as jest.Mock).mockReturnValue([appCreatedAccount]);
    revokePassword.mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useDeleteAccount());
    await act(async () => { await result.current.mutateAsync('acc1'); });

    expect(dropCredentials).toHaveBeenCalledWith('acc1');
  });

  it('purges local data, then drops credentials and the cached avatar', async () => {
    const order: string[] = [];
    clearDb.mockImplementation(async () => { order.push('db'); });
    dropCredentials.mockImplementation(async () => { order.push('credentials'); });

    storage.set('avatar:acc1', 'file://a.png');

    const { result } = renderHook(() => useDeleteAccount());
    await act(async () => { await result.current.mutateAsync('acc1'); });

    expect(order).toEqual(['db', 'credentials']);
    expect(clearDb).toHaveBeenCalledWith('acc1');
    expect(storage.getString('avatar:acc1')).toBeUndefined();
  });

  it('keeps the account when the purge fails, so the rows stay reachable for a retry', async () => {
    clearDb.mockRejectedValue(new Error('timed out'));
    storage.set('avatar:acc1', 'file://a.png');

    const { result } = renderHook(() => useDeleteAccount());
    await act(async () => {
      await expect(result.current.mutateAsync('acc1')).rejects.toThrow('timed out');
    });

    expect(dropCredentials).not.toHaveBeenCalled();
    expect(storage.getString('avatar:acc1')).toBe('file://a.png');
  });
});
