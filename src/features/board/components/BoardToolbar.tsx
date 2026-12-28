import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChartGantt, Check, ChevronDown, Columns3, Rows3, Search, X, type LucideIcon } from 'lucide-react-native';

import { AnimatedPressable, Avatar, IconTile, Item, List, Sheet, Typography } from '@/ui/components';
import type { BoardLayout } from '@/stores/settingsStore';

import { FACETS, NO_FILTERS, type BoardFilters, type Facet, type FacetOption } from '../boardFilters';

const LAYOUTS: { value: BoardLayout; Icon: LucideIcon }[] = [
  { value: 'list', Icon: Rows3 },
  { value: 'board', Icon: Columns3 },
  { value: 'gantt', Icon: ChartGantt },
];

export interface BoardToolbarProps {
  layout: BoardLayout;
  onLayoutChange: (layout: BoardLayout) => void;
  filters: BoardFilters;
  onFiltersChange: (filters: BoardFilters) => void;
  options: Record<Facet, FacetOption[]>;
  undatedCards: { id: string; title: string }[];
  onOpenCard: (cardId: string) => void;
  onSearch: () => void;
}

type PillProps = { label: string; active?: boolean; onPress: () => void; testID?: string; children: ReactNode };

function Pill({ label, active = false, onPress, testID, children }: PillProps) {
  const { colors } = useTheme();
  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      style={[styles.pill, { backgroundColor: active ? `${colors.primary}1f` : colors.surface }]}
    >
      {children}
    </AnimatedPressable>
  );
}

export function BoardToolbar({
  layout,
  onLayoutChange,
  filters,
  onFiltersChange,
  options,
  undatedCards,
  onOpenCard,
  onSearch,
}: BoardToolbarProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState<Facet | 'layout' | 'undated' | null>(null);

  const close = () => setOpen(null);
  const facet = open !== null && open !== 'layout' && open !== 'undated' ? open : null;
  const CurrentIcon = LAYOUTS.find((option) => option.value === layout)!.Icon;
  const activeCount = FACETS.filter((key) => filters[key] !== undefined).length;

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.bar}
        contentContainerStyle={styles.content}
      >
        <AnimatedPressable
          testID="board-search"
          accessibilityRole="button"
          accessibilityLabel={t('board.searchCards')}
          hitSlop={{ left: 8, right: 4 }}
          style={styles.search}
          onPress={onSearch}
        >
          <Search size={20} color={colors.text} />
        </AnimatedPressable>
        <Pill
          testID="board-layout"
          label={`${t('board.layout.title')}: ${t(`board.layout.${layout}`)}`}
          onPress={() => setOpen('layout')}
        >
          <CurrentIcon size={16} color={colors.text} />
          <Typography variant="caption" weight="600">{t(`board.layout.${layout}`)}</Typography>
          <ChevronDown size={14} color={colors.textSecondary} />
        </Pill>
        <View style={[styles.separator, { backgroundColor: colors.border }]} />
        {layout === 'gantt' && undatedCards.length > 0 ? (
          <Pill testID="board-undated" label={t('board.undatedTitle')} onPress={() => setOpen('undated')}>
            <Typography variant="caption" weight="600">
              {t('board.undated', { number: undatedCards.length })}
            </Typography>
          </Pill>
        ) : null}
        {FACETS.filter((key) => options[key].length > 0).map((key) => {
          const label = t(`search.short.${key}`);
          const chosen = options[key].find((option) => option.value === filters[key]);
          return (
            <Pill
              key={key}
              testID={`board-filter-${key}`}
              label={chosen ? `${label}: ${chosen.label}` : label}
              active={chosen !== undefined}
              onPress={() => (chosen ? onFiltersChange({ ...filters, [key]: undefined }) : setOpen(key))}
            >
              {chosen?.color ? <View style={[styles.dot, { backgroundColor: chosen.color }]} /> : null}
              <Typography
                variant="caption"
                weight="600"
                color={chosen ? 'primary' : 'text'}
                numberOfLines={1}
                style={styles.pillText}
              >
                {chosen?.label ?? label}
              </Typography>
              {chosen ? (
                <X size={14} color={colors.primary} />
              ) : (
                <ChevronDown size={14} color={colors.textSecondary} />
              )}
            </Pill>
          );
        })}
        {activeCount > 1 ? (
          <Pill testID="board-clear" label={t('common.clear')} onPress={() => onFiltersChange(NO_FILTERS)}>
            <Typography variant="caption" weight="600">{t('common.clear')}</Typography>
          </Pill>
        ) : null}
      </ScrollView>

      <Sheet visible={open === 'layout'} onClose={close} title={t('board.layout.title')}>
        <List>
          {LAYOUTS.map(({ value, Icon }) => (
            <Item
              key={value}
              testID={`layout-${value}`}
              title={t(`board.layout.${value}`)}
              description={t(`board.layout.${value}Hint`)}
              leading={<IconTile tint={value === layout ? 'primary' : 'default'}><Icon /></IconTile>}
              trailing={value === layout ? <Check size={20} color={colors.primary} /> : undefined}
              onPress={() => {
                close();
                onLayoutChange(value);
              }}
            />
          ))}
        </List>
      </Sheet>

      <Sheet visible={facet !== null} onClose={close} title={facet ? t(`search.filter.${facet}`) : undefined}>
        <List>
          {facet
            ? options[facet].map((option) => (
                <Item
                  key={option.value}
                  title={option.label}
                  leading={
                    facet === 'assigned' ? (
                      <Avatar name={option.label} size={28} />
                    ) : option.color ? (
                      <View style={[styles.swatch, { backgroundColor: option.color }]} />
                    ) : undefined
                  }
                  onPress={() => {
                    close();
                    onFiltersChange({ ...filters, [facet]: option.value });
                  }}
                />
              ))
            : null}
        </List>
      </Sheet>

      <Sheet visible={open === 'undated'} onClose={close} title={t('board.undatedTitle')}>
        <List>
          {undatedCards.map((card) => (
            <Item
              key={card.id}
              title={card.title}
              onPress={() => {
                close();
                onOpenCard(card.id);
              }}
            />
          ))}
        </List>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, height: 44 },
  content: { alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  search: { width: 28, height: 44, alignItems: 'center', justifyContent: 'center' },
  pill: { height: 32, borderRadius: 16, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillText: { maxWidth: 140 },
  separator: { width: 1, height: 20 },
  dot: { width: 8, height: 8, borderRadius: 3 },
  swatch: { width: 16, height: 16, borderRadius: 5 },
});
