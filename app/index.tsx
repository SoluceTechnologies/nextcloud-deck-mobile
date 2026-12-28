import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';

import { useDatabase } from '@/database/DatabaseProvider';
import { resolveStartHref, startTargetOf, TODAY_HREF } from '@/features/start/startScreen';
import { useAccounts } from '@/hooks/useAccounts';
import { useAccountStore } from '@/stores/accountStore';
import { useSettingsStore } from '@/stores/settingsStore';

export default function Index() {
  const accounts = useAccounts();
  const db = useDatabase();
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    const accountId = useAccountStore.getState().activeAccountId;
    const { startScreen, lastBoard } = useSettingsStore.getState();
    const target = accountId ? startTargetOf(startScreen[accountId], lastBoard[accountId]) : null;
    if (!accountId || !target) {
      setHref(TODAY_HREF);
      return undefined;
    }
    let mounted = true;
    void resolveStartHref(db, accountId, target).then((resolved) => {
      if (mounted) setHref(resolved);
    });
    return () => {
      mounted = false;
    };
  }, [db]);

  if (accounts.length === 0) return <Redirect href="/(auth)/setup" />;
  if (href === null) return null;
  return <Redirect href={href as never} withAnchor />;
}
