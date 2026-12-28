import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import Reanimated, { runOnJS, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';

import type Card from '@/database/models/Card';
import { Select, Typography } from '@/ui/components';

import { stackColors } from '../boardFilters';
import type { CardTileData } from '../components/CardTile';
import { GanttRow, ROW_HEIGHT } from './GanttRow';
import { buildTimeline, dayWidth, daysBetween, type GanttRowData, type GanttScale } from './timeline';

const HorizontalScroll = Reanimated.createAnimatedComponent(ScrollView);
const SCALES: readonly GanttScale[] = ['day', 'week', 'month'];
const TODAY_POSITION = 0.28;
const PAGE = 0.8;
const NO_PEOPLE: CardTileData['assignees'] = [];

export interface GanttViewProps {
  cards: Card[];
  stacks: { id: string; title: string }[];
  assigneesByCard: ReadonlyMap<string, CardTileData['assignees']>;
  scale: GanttScale;
  viewport: number;
  wide: boolean;
  bottomInset: number;
  empty: ReactElement;
  onScaleChange: (scale: GanttScale) => void;
  onOpenCard: (cardId: string) => void;
  onMoveDates?: (card: Card, dates: { startdate?: number; duedate?: number }) => void;
}

export function GanttView({
  cards, stacks, assigneesByCard, scale, viewport, wide, bottomInset, empty, onScaleChange, onOpenCard, onMoveDates,
}: GanttViewProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const scrollRef = useRef<any>(null);
  const scrollX = useSharedValue(0);
  const reportedDay = useSharedValue(-1);
  const today = dayjs().startOf('day').valueOf();

  const { origin, totalDays, rows, ticks } = useMemo(() => buildTimeline(cards, scale, today), [cards, scale, today]);
  const colorByStack = useMemo(() => stackColors(stacks), [stacks]);

  const pxPerDay = dayWidth(scale, viewport, wide);
  const chartWidth = totalDays * pxPerDay;
  const todayX = (daysBetween(origin, today) + 0.5) * pxPerDay;
  const home = Math.max(0, todayX - viewport * TODAY_POSITION);

  const [firstDate, setFirstDate] = useState(() => dayjs(origin).add(Math.round(home / pxPerDay), 'day').valueOf());
  const firstDateRef = useRef(firstDate);

  const scrollTo = useCallback((x: number, animated = true) => {
    scrollRef.current?.scrollTo({ x: Math.max(0, x), animated });
  }, []);

  const hasRows = rows.length > 0;
  useEffect(() => {
    if (!hasRows) return undefined;
    const id = requestAnimationFrame(() => scrollTo(daysBetween(origin, firstDateRef.current) * pxPerDay, false));
    return () => cancelAnimationFrame(id);
  }, [hasRows, origin, pxPerDay, scrollTo]);

  const reportDay = useCallback(
    (day: number) => {
      const date = dayjs(origin).add(day, 'day').valueOf();
      firstDateRef.current = date;
      setFirstDate(date);
    },
    [origin],
  );

  const onScroll = useAnimatedScrollHandler(
    (event) => {
      scrollX.value = event.contentOffset.x;
      const day = Math.round(event.contentOffset.x / pxPerDay);
      if (day === reportedDay.value) return;
      reportedDay.value = day;
      runOnJS(reportDay)(day);
    },
    [pxPerDay, reportDay],
  );

  const reveal = useCallback((x: number) => scrollTo(x - viewport * TODAY_POSITION), [scrollTo, viewport]);

  const renderItem = useCallback(
    ({ item }: { item: GanttRowData<Card> }) => (
      <GanttRow
        card={item.card}
        title={item.card.title}
        duedate={item.card.duedate ?? null}
        doneAt={item.card.doneAt ?? null}
        startDay={item.startDay}
        days={item.days}
        origin={origin}
        pxPerDay={pxPerDay}
        color={colorByStack.get(item.card.stackId) ?? colors.primary}
        people={assigneesByCard.get(item.card.id) ?? NO_PEOPLE}
        viewport={viewport}
        scrollX={scrollX}
        scrollRef={scrollRef}
        onOpen={onOpenCard}
        onReveal={reveal}
        onMoveDates={onMoveDates}
      />
    ),
    [assigneesByCard, colorByStack, colors.primary, onMoveDates, onOpenCard, origin, pxPerDay, reveal, scrollX, viewport],
  );

  const daysShown = Math.ceil(viewport / pxPerDay);
  const windowIndex = Math.floor(daysBetween(origin, firstDate) / daysShown);
  const visibleTicks = useMemo(
    () => ticks.filter(({ day }) => day >= (windowIndex - 1) * daysShown && day <= (windowIndex + 3) * daysShown),
    [ticks, windowIndex, daysShown],
  );

  if (!hasRows) return empty;

  const from = dayjs(firstDate);
  const to = from.add(Math.round(viewport / pxPerDay) - 1, 'day');
  const range = `${from.format('D MMM')} – ${to.format(to.year() === dayjs().year() ? 'D MMM' : 'D MMM YYYY')}`;

  return (
    <View style={styles.root}>
      <View style={styles.controls}>
        <Select
          value={scale}
          options={SCALES.map((value) => ({ value, label: t(`gantt.${value}`) }))}
          onChange={onScaleChange}
          menuWidth={176}
          accessibilityLabel={`${t('gantt.scale')}: ${t(`gantt.${scale}`)}`}
          trigger={
            <View style={styles.scale}>
              <Typography variant="caption" weight="700">{t(`gantt.${scale}`)}</Typography>
              <ChevronDown size={14} color={colors.textSecondary} />
            </View>
          }
        />
        <View style={styles.range}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('gantt.earlier')}
            style={styles.arrow}
            onPress={() => scrollTo(scrollX.value - viewport * PAGE)}
          >
            <ChevronLeft size={18} color={colors.textTertiary} />
          </Pressable>
          <Typography variant="caption" weight="600" color={colors.textSecondary} align="center" nowrap>
            {range}
          </Typography>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('gantt.later')}
            style={styles.arrow}
            onPress={() => scrollTo(scrollX.value + viewport * PAGE)}
          >
            <ChevronRight size={18} color={colors.textTertiary} />
          </Pressable>
        </View>
        <Pressable testID="gantt-today" accessibilityRole="button" style={styles.today} onPress={() => scrollTo(home)}>
          <Typography variant="caption" weight="700">{t('gantt.today')}</Typography>
        </Pressable>
      </View>
      <HorizontalScroll
        ref={scrollRef}
        horizontal
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        style={styles.root}
      >
        <View style={{ width: chartWidth }}>
          <View style={[styles.ticks, scale === 'day' && styles.dayTicks, { borderColor: colors.border }]}>
            {visibleTicks.map((tick) => (
              <Typography
                key={tick.day}
                testID="gantt-tick"
                variant="caption"
                weight={tick.current ? '700' : '500'}
                color={tick.current ? 'primary' : colors.textSecondary}
                align={scale === 'day' ? 'center' : undefined}
                style={[
                  styles.tick,
                  scale === 'day'
                    ? { left: tick.day * pxPerDay, width: pxPerDay }
                    : { left: tick.day * pxPerDay + 6 },
                ]}
              >
                {tick.label}
              </Typography>
            ))}
          </View>
          <View style={styles.root}>
            <View
              pointerEvents="none"
              style={[styles.todayLine, { left: todayX - 1, backgroundColor: colors.primary }]}
            />
            <FlatList
              data={rows}
              keyExtractor={(row) => row.card.id}
              renderItem={renderItem}
              getItemLayout={(_data, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
              initialNumToRender={14}
              windowSize={5}
              contentContainerStyle={{ paddingBottom: bottomInset + 24 }}
            />
          </View>
        </View>
      </HorizontalScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 16 },
  scale: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  range: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  today: { height: 44, justifyContent: 'center' },
  ticks: { height: 28, borderBottomWidth: StyleSheet.hairlineWidth },
  dayTicks: { height: 46 },
  tick: { position: 'absolute', top: 4, fontSize: 13, lineHeight: 18 },
  todayLine: { position: 'absolute', top: 0, bottom: 0, width: 2 },
});
