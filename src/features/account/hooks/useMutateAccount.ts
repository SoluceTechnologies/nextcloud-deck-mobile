import {useCallback} from 'react';

import {saveAccount, deleteAccount} from '@/services/nextcloud/auth';
import {revokeAppPassword, validateCredentials} from '@/services/nextcloud/nextcloud';
import {getAccounts, refreshAccounts} from '@/hooks/useAccounts';
import {useAsyncAction} from '@/hooks/useAsyncAction';
import {ClearDatabaseForAccount} from '@/database/DatabaseProvider';
import {storage} from '@/storage';
import {AccountFieldError} from '../utils/account';
import type {Account} from '@/types';


export function useReconnectAccount(account: Account) {
    return useAsyncAction<{ appPassword: string; username?: string; ownsAppPassword?: boolean }, Account>(
        useCallback(async ({appPassword, username, ownsAppPassword}) => {
            const password = appPassword.trim();
            if (!password) throw new AccountFieldError({appPassword: 'required'});

            if (username !== undefined && username.trim() !== account.username) {
                throw new AccountFieldError({username: 'accountMismatch'});
            }

            const {davUserId} = await validateCredentials({
                baseUrl: account.baseUrl,
                username: account.username,
                appPassword: password,
            });

            const next: Account = {
                ...account,
                appPassword: password,
                ownsAppPassword: Boolean(ownsAppPassword),
                davUserId: davUserId || account.davUserId,
            };
            await saveAccount(next);
            await refreshAccounts();
            return next;
        }, [account]),
    );
}

export function useDeleteAccount() {
    return useAsyncAction<string, { nextActiveId: string | null }>(
        useCallback(async (id: string) => {
            const account = getAccounts().find((candidate) => candidate.id === id);
            await ClearDatabaseForAccount(id);
            if (account?.ownsAppPassword) await revokeAppPassword(account).catch(() => undefined);
            await deleteAccount(id);
            storage.remove(`avatar:${id}`);
            const remaining = await refreshAccounts();
            return {nextActiveId: remaining.find((a) => a.id !== id)?.id ?? null};
        }, []),
    );
}
