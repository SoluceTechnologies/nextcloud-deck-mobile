import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Check, History, LayoutGrid, Sun, type LucideIcon } from 'lucide-react-native';

import { useBoardStacks } from '@/database/hooks/useBoardContent';
import { useBoards } from '@/database/hooks/useBoards';
import { CardPickerSheet } from '@/features/card/components/CardPickerSheet';
import { SettingsPage } from '@/features/settings/components/SettingsPage';
import type { StartScreen } from '@/features/start/startScreen';
import { useAccountStore } from '@/stores/accountStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { IconTile, Item, List, Typography } from '@/ui/components';

const OPTIONS: { kind: StartScreen['kind']; Icon: LucideIcon }[] = [
  { kind: 'today', Icon: Sun },
  { kind: 'last', Icon: History },
  { kind: 'board', Icon: LayoutGrid },
];

export default function StartScreenSettings() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const accountId = useAccountStore((s) => s.activeAccountId);
  const current = useSettingsStore((s) => (accountId ? s.startScreen[accountId] : undefined));
  const setStartScreen = useSettingsStore((s) => s.setStartScreen);
  const [picking, setPicking] = useState(false);

  const chosen = current?.kind === 'board' ? current : null;
  const board = useBoards(accountId).find((b) => b.id === chosen?.boardId);
  const stack = useBoardStacks(accountId, chosen?.boardId ?? null).find((s) => s.id === chosen?.stackId);
  const kind = current?.kind ?? 'today';

  const choose = (next: StartScreen['kind']) => {
    if (!accountId) return;
    if (next === 'board') setPicking(true);
    else setStartScreen(accountId, { kind: next });
  };

  return (
    <SettingsPage title={t('settings.start.title')}>
      <View style={styles.page}>
        <Typography variant="caption" color="secondary" style={styles.intro}>
          {t('settings.start.description')}
        </Typography>
        <List>
          {OPTIONS.map(({ kind: option, Icon }) => (
            <Item
              key={option}
              testID={`start-${option}`}
              title={t(`settings.start.${option}`)}
              description={
                option === 'board' && board
                  ? [board.title, stack?.title].filter(Boolean).join(' › ')
                  : t(`settings.start.${option}Hint`)
              }
              accessibilityRole="radio"
              leading={<IconTile tint={kind === option ? 'primary' : 'default'}><Icon /></IconTile>}
              trailing={kind === option ? <Check size={20} color={colors.primary} /> : undefined}
              onPress={() => choose(option)}
            />
          ))}
        </List>
      </View>
      <CardPickerSheet
        visible={picking}
        accountId={accountId}
        mode="stack"
        includeReadOnly
        onClose={() => setPicking(false)}
        onPick={({ boardLocalId, stackLocalId }) => {
          setPicking(false);
          if (accountId) setStartScreen(accountId, { kind: 'board', boardId: boardLocalId, stackId: stackLocalId });
        }}
      />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  page: { marginHorizontal: 16, gap: 16 },
  intro: { paddingHorizontal: 6 },
});
