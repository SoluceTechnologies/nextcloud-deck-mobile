import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react-native';
import Typography from './Typography';
import IconButton from './IconButton';


interface ScreenHeaderProps {
  title?: string;
  onBack?: () => void;
  left?: React.ReactNode;
  right?: React.ReactNode;
}

function ScreenHeader({ title, onBack, left, right }: ScreenHeaderProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  const leftSlot = onBack ? (
    <IconButton variant="ghost" glass round size={44} onPress={onBack} accessibilityLabel={t('common.back')}>
      <ChevronLeft size={22} color={colors.text} />
    </IconButton>
  ) : (
    left
  );

  if (title && !leftSlot) {
    return (
      <View style={[styles.container, styles.titleRow]}>
        <Typography variant="h2" numberOfLines={2} accessibilityRole="header" style={styles.titleText}>
          {title}
        </Typography>
        {right}
      </View>
    );
  }

  const hasActions = Boolean(leftSlot || right);

  return (
    <View style={styles.container}>
      {hasActions && (
        <View style={styles.actions}>
          {leftSlot}
          <View style={styles.spacer} />
          {right}
        </View>
      )}
      {title ? (
        <Typography variant="h2" numberOfLines={2} accessibilityRole="header" style={styles.title}>
          {title}
        </Typography>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  titleText: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  spacer: { flex: 1 },
  title: { marginTop: 8 },
});

export default React.memo(ScreenHeader);
