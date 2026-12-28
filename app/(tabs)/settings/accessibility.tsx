import { useTranslation } from 'react-i18next';

import { useSettingsStore } from '@/stores/settingsStore';
import { SettingsPage } from '@/features/settings/components/SettingsPage';
import { ToggleRow } from '@/features/settings/components/ToggleRow';
import { Divider, Stack } from '@/ui/components';

const cardOuter = { marginHorizontal: 16, marginBottom: 12 };

export default function AccessibilitySettingsScreen() {
  const { t } = useTranslation();
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = useSettingsStore((s) => s.setHapticsEnabled);
  const reduceMotion = useSettingsStore((s) => s.reduceMotion);
  const setReduceMotion = useSettingsStore((s) => s.setReduceMotion);

  return (
    <SettingsPage title={t('settings.accessibility.title')}>
      <Stack card gap={12} padding={16} hAlign="stretch" style={cardOuter}>
        <ToggleRow
          label={t('settings.accessibility.haptics')}
          hint={t('settings.accessibility.hapticsHint')}
          value={hapticsEnabled}
          onValueChange={setHapticsEnabled}
        />
        <Divider />
        <ToggleRow
          label={t('settings.accessibility.reduceMotion')}
          hint={t('settings.accessibility.reduceMotionHint')}
          value={reduceMotion}
          onValueChange={setReduceMotion}
        />
      </Stack>
    </SettingsPage>
  );
}
