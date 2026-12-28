import { StyleSheet, View } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Plus } from 'lucide-react-native';

import { IconButton, Typography } from '@/ui/components';

export interface BoardHeaderProps {
  title: string;
  overdue: number;
  done: number;
  total: number;
  onBack: () => void;
  onAddCard?: () => void;
}

export function BoardHeader({ title, overdue, done, total, onBack, onAddCard }: BoardHeaderProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <View style={styles.root}>
      <IconButton
        variant="ghost"
        glass
        round
        size={44}
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        onPress={onBack}
      >
        <ChevronLeft size={24} color={colors.text} />
      </IconButton>
      <View style={styles.titles}>
        <Typography variant="h4" numberOfLines={1} accessibilityRole="header">
          {title}
        </Typography>
        <View style={styles.stats}>
          {overdue > 0 ? (
            <Typography variant="caption" color="danger" weight="600" style={styles.stat}>
              {t('board.overdue', { number: overdue })}
            </Typography>
          ) : null}
          <Typography variant="caption" color="secondary" style={styles.stat}>
            {t('board.doneOf', { done, total })}
          </Typography>
        </View>
      </View>
      {onAddCard ? (
        <IconButton
          variant="ghost"
          glass
          round
          size={44}
          accessibilityRole="button"
          accessibilityLabel={t('today.addCard')}
          onPress={onAddCard}
        >
          <Plus size={24} color={colors.primary} />
        </IconButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 4 },
  titles: { flex: 1 },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { fontSize: 13, lineHeight: 17 },
});
