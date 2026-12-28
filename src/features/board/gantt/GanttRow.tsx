import { memo, useEffect, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, { runOnJS, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react-native';

import type Card from '@/database/models/Card';
import { dueStateOf } from '@/features/card/dueState';
import { Avatar, Typography } from '@/ui/components';
import { haptic } from '@/utils/haptics';

import type { CardTileData } from '../components/CardTile';
import { labelSpot } from './geometry';
import { shiftDates } from './timeline';

export const ROW_HEIGHT = 52;
const BAR_HEIGHT = 28;
const MIN_BAR_WIDTH = 20;
const MIN_WIDTH_FOR_HANDLE = 44;
const HANDLE_WIDTH = 24;
const EDGE = 12;
const LABEL_GAP = 6;
const LONG_PRESS_MS = 250;

export type GanttRowProps = {
  card: Card;
  title: string;
  duedate: number | null;
  doneAt: number | null;
  startDay: number;
  days: number;
  origin: number;
  pxPerDay: number;
  color: string;
  people: CardTileData['assignees'];
  viewport: number;
  scrollX: SharedValue<number>;
  scrollRef: RefObject<any>;
  onOpen: (cardId: string) => void;
  onReveal: (x: number) => void;
  onMoveDates?: (card: Card, dates: { startdate?: number; duedate?: number }) => void;
};

function GanttRowImpl({
  card, title, duedate, doneAt, startDay, days, origin, pxPerDay, color, people, viewport, scrollX, scrollRef,
  onOpen, onReveal, onMoveDates,
}: GanttRowProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const x = startDay * pxPerDay;
  const width = Math.max(days * pxPerDay, MIN_BAR_WIDTH);
  const editable = onMoveDates !== undefined;
  const resizable = editable && Boolean(duedate) && width >= MIN_WIDTH_FOR_HANDLE;
  const done = Boolean(doneAt);
  const overdue = dueStateOf(duedate, doneAt, Date.now()).kind === 'overdue';

  const moveX = useSharedValue(0);
  const growX = useSharedValue(0);
  const active = useSharedValue<'move' | 'grow' | null>(null);
  const resizing = useSharedValue(false);
  const labelWidth = useSharedValue(120);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    moveX.value = 0;
    growX.value = 0;
  }, [x, width, moveX, growX]);

  const describe = (moveDays: number, growDays: number) => {
    haptic();
    const start = dayjs(origin).add(startDay + moveDays, 'day');
    const end = start.add(days - 1 + growDays, 'day');
    setPreview(start.isSame(end, 'day') ? end.format('ddd D MMM') : `${start.format('D MMM')} – ${end.format('D MMM')}`);
  };

  const commit = (moveDays: number, growDays: number) => {
    setPreview(null);
    const dates = shiftDates(card, moveDays, growDays);
    if (Object.keys(dates).length > 0) onMoveDates?.(card, dates);
  };

  const cancel = () => setPreview(null);

  const stretch = (translationX: number) => {
    'worklet';
    const next = Math.max((1 - days) * pxPerDay, Math.round(translationX / pxPerDay) * pxPerDay);
    if (next === growX.value) return;
    growX.value = next;
    runOnJS(describe)(0, Math.round(next / pxPerDay));
  };

  const move = Gesture.Pan()
    .withTestId(`gantt-move-${card.id}`)
    .enabled(editable)
    .activateAfterLongPress(LONG_PRESS_MS)
    .onStart((event) => {
      active.value = 'move';
      resizing.value = resizable && event.x > width - HANDLE_WIDTH;
      runOnJS(describe)(0, 0);
    })
    .onUpdate((event) => {
      if (resizing.value) {
        stretch(event.translationX);
        return;
      }
      const next = Math.round(event.translationX / pxPerDay) * pxPerDay;
      if (next === moveX.value) return;
      moveX.value = next;
      runOnJS(describe)(Math.round(next / pxPerDay), 0);
    })
    .onEnd(() => {
      runOnJS(commit)(Math.round(moveX.value / pxPerDay), Math.round(growX.value / pxPerDay));
    })
    .onFinalize((_event, success) => {
      if (active.value !== 'move') return;
      active.value = null;
      if (!success) {
        moveX.value = 0;
        growX.value = 0;
        runOnJS(cancel)();
      }
    });

  const grow = Gesture.Pan()
    .withTestId(`gantt-grow-${card.id}`)
    .enabled(resizable)
    .activeOffsetX([-3, 3])
    .failOffsetY([-14, 14])
    .hitSlop({ left: 8, right: 12, top: 8, bottom: 8 })
    .blocksExternalGesture(scrollRef)
    .onStart(() => {
      active.value = 'grow';
      runOnJS(describe)(0, 0);
    })
    .onUpdate((event) => stretch(event.translationX))
    .onEnd(() => {
      runOnJS(commit)(0, Math.round(growX.value / pxPerDay));
    })
    .onFinalize((_event, success) => {
      if (active.value !== 'grow') return;
      active.value = null;
      if (!success) {
        growX.value = 0;
        runOnJS(cancel)();
      }
    });

  const barStyle = useAnimatedStyle(() => ({
    width: width + growX.value,
    transform: [{ translateX: x + moveX.value }, { scale: active.value ? 1.03 : 1 }],
  }));

  const background = colors.background;
  const labelStyle = useAnimatedStyle(() => {
    const spot = labelSpot(x + moveX.value, width + growX.value, labelWidth.value, scrollX.value, viewport, EDGE);
    return {
      maxWidth: spot.maxWidth,
      transform: [{ translateX: spot.x }],
      backgroundColor: spot.inside ? 'transparent' : background,
    };
  });
  const beforeStyle = useAnimatedStyle(() => {
    const hidden = x + width < scrollX.value;
    return { width: hidden ? 14 : 0, marginRight: hidden ? LABEL_GAP : 0, opacity: hidden ? 1 : 0 };
  });
  const afterStyle = useAnimatedStyle(() => {
    const hidden = x > scrollX.value + viewport;
    return { width: hidden ? 14 : 0, marginLeft: hidden ? LABEL_GAP : 0, opacity: hidden ? 1 : 0 };
  });

  const pressTitle = () => {
    const offscreen = x + width < scrollX.value || x > scrollX.value + viewport;
    if (offscreen) onReveal(x);
    else onOpen(card.id);
  };

  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      <GestureDetector gesture={move}>
        <Reanimated.View style={[styles.bar, { backgroundColor: background }, barStyle]}>
          <Pressable
            testID={`gantt-bar-${card.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${title}, ${dayjs(origin).add(startDay, 'day').format('LL')} – ${dayjs(origin).add(startDay + days - 1, 'day').format('LL')}`}
            accessibilityActions={
              editable
                ? [
                    { name: 'decrement', label: t('gantt.moveEarlier') },
                    { name: 'increment', label: t('gantt.moveLater') },
                  ]
                : undefined
            }
            onAccessibilityAction={(event) => commit(event.nativeEvent.actionName === 'increment' ? 1 : -1, 0)}
            style={[styles.fill, { backgroundColor: `${color}2b` }, done && styles.done]}
            onPress={() => onOpen(card.id)}
          >
            {done ? (
              <Check size={12} color={color} strokeWidth={3} />
            ) : (
              <View style={[styles.dot, { backgroundColor: color }]} />
            )}
          </Pressable>
          {resizable ? (
            <GestureDetector gesture={grow}>
              <View testID={`gantt-handle-${card.id}`} style={styles.handle}>
                <View style={[styles.grip, { backgroundColor: color }]} />
                <View style={[styles.grip, { backgroundColor: color }]} />
              </View>
            </GestureDetector>
          ) : null}
        </Reanimated.View>
      </GestureDetector>
      <Reanimated.View
        style={[styles.label, labelStyle]}
        onLayout={(event) => {
          labelWidth.value = event.nativeEvent.layout.width;
        }}
      >
        <Pressable accessible={false} style={styles.labelContent} disabled={preview !== null} onPress={pressTitle}>
          <Reanimated.View style={[styles.arrow, beforeStyle]}>
            <ChevronLeft size={14} color={colors.textTertiary} />
          </Reanimated.View>
          <Typography
            variant="caption"
            weight="600"
            numberOfLines={2}
            color={preview !== null ? 'primary' : overdue ? 'danger' : 'text'}
            style={[styles.title, done && preview === null && styles.titleDone]}
          >
            {preview ?? title}
          </Typography>
          {preview === null && people.length > 0 ? (
            <View style={styles.people}>
              {people.slice(0, 2).map((person, index) => (
                <View
                  key={person.participant}
                  style={[styles.avatar, { borderColor: background }, index > 0 && styles.avatarOverlap]}
                >
                  <Avatar name={person.displayName} size={20} />
                </View>
              ))}
            </View>
          ) : null}
          <Reanimated.View style={[styles.arrow, afterStyle]}>
            <ChevronRight size={14} color={colors.textTertiary} />
          </Reanimated.View>
        </Pressable>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { position: 'absolute', top: (ROW_HEIGHT - BAR_HEIGHT) / 2, height: BAR_HEIGHT, borderRadius: 9, overflow: 'hidden' },
  fill: { flex: 1, justifyContent: 'center', paddingLeft: 7 },
  done: { opacity: 0.55 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  handle: {
    position: 'absolute', right: 0, top: 0, bottom: 0, width: HANDLE_WIDTH,
    flexDirection: 'row', gap: 3, alignItems: 'center', justifyContent: 'center',
  },
  grip: { width: 1.5, height: 10, borderRadius: 1, opacity: 0.55 },
  label: { position: 'absolute', left: 0, top: (ROW_HEIGHT - 36) / 2, height: 36 },
  labelContent: { height: 36, flexDirection: 'row', alignItems: 'center' },
  title: { flexShrink: 1, lineHeight: 17 },
  titleDone: { opacity: 0.5, textDecorationLine: 'line-through' },
  arrow: { overflow: 'hidden' },
  people: { flexDirection: 'row', marginLeft: LABEL_GAP },
  avatar: { borderWidth: 1.5, borderRadius: 12 },
  avatarOverlap: { marginLeft: -7 },
});

export const GanttRow = memo(GanttRowImpl);
