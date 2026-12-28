import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  type CellRendererProps, FlatList, type LayoutChangeEvent, Pressable, StyleSheet, View,
} from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Ellipsis, Plus } from 'lucide-react-native';
import Reanimated, {
  useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, withTiming,
} from 'react-native-reanimated';

import { Button, IconButton, Typography } from '@/ui/components';
import { useSettingsStore } from '@/stores/settingsStore';
import { haptic } from '@/utils/haptics';

import { stackColors } from '../boardFilters';
import { CardTile, type CardTileData } from '../components/CardTile';
import { useDrag, useDragActiveData } from '../dnd/DragContext';
import { DraggableCard, SHIFT_MS } from '../dnd/DraggableCard';
import { listShift, targetAt, type DragRegistry } from '../dnd/dragController';
import { edgeDirection, withUnmeasured } from '../dnd/dropTarget';

const ROW_GAP = 8;
const START_HOLD_MS = 2000;
const AUTO_SCROLL_EDGE = 72;
const AUTO_SCROLL_STEP = 90;

type StackLike = { id: string; title: string };
type Row =
  | { kind: 'header'; stack: StackLike; count: number; color: string; collapsed: boolean }
  | { kind: 'card'; stackId: string; data: CardTileData };

const keyOf = (row: Row) => (row.kind === 'header' ? `list-${row.stack.id}` : row.data.card.id);

const AnimatedFlatList = Reanimated.createAnimatedComponent(FlatList<Row>);

function ShiftingHeader({ stackId, children }: { stackId: string; children: ReactNode }) {
  const { activeId, target, frame } = useDrag();
  const reduceMotion = useSettingsStore((state) => state.reduceMotion);
  const style = useAnimatedStyle(() => {
    const shift = listShift(frame.value.registry[stackId]?.top, false, activeId.value, target.value, frame.value, ROW_GAP);
    return {
      transform: [
        { translateY: target.value === null || reduceMotion ? shift : withTiming(shift, { duration: SHIFT_MS }) },
      ],
    };
  });
  return <Reanimated.View style={[styles.header, style]}>{children}</Reanimated.View>;
}

export interface BoardListProps {
  stacks: StackLike[];
  cardsByStack: ReadonlyMap<string, CardTileData[]>;
  filtered: boolean;
  draggable: boolean;
  bottomInset: number;
  empty: ReactElement;
  onOpenCard: (cardId: string) => void;
  onToggleDone?: (cardId: string) => void;
  onDeleteCard?: (cardId: string) => void;
  onAddCard?: (stackId: string) => void;
  onOpenMenu?: (stackId: string) => void;
  onAddList?: () => void;
  initialStackId?: string;
}

export function BoardList({
  stacks, cardsByStack, filtered, draggable, bottomInset, empty, onOpenCard, onToggleDone, onDeleteCard, onAddCard, onOpenMenu,
  onAddList, initialStackId,
}: BoardListProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { frame, target, x, y, reportListTop } = useDrag();
  const activeData = useDragActiveData();
  const listRef = useAnimatedRef<FlatList<Row>>();
  const containerRef = useRef<View>(null);
  const listHeight = useRef(0);
  const layouts = useRef(new Map<string, { y: number; height: number }>()).current;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const rows = useMemo(() => {
    const stackColor = stackColors(stacks);
    return stacks.flatMap((stack): Row[] => {
      const cards = cardsByStack.get(stack.id) ?? [];
      if (filtered && cards.length === 0) return [];
      const isCollapsed = collapsed.has(stack.id);
      const header: Row = {
        kind: 'header', stack, count: cards.length, color: stackColor.get(stack.id)!, collapsed: isCollapsed,
      };
      return isCollapsed ? [header] : [header, ...cards.map((data): Row => ({ kind: 'card', stackId: stack.id, data }))];
    });
  }, [stacks, cardsByStack, filtered, collapsed]);

  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const publish = useCallback(() => {
    const stackIds: string[] = [];
    const registry: DragRegistry = {};
    const cardsByStackId: Record<string, Parameters<typeof withUnmeasured>[0]> = {};
    for (const row of rowsRef.current) {
      const layout = layouts.get(keyOf(row));
      if (row.kind === 'header') {
        stackIds.push(row.stack.id);
        cardsByStackId[row.stack.id] = [];
        registry[row.stack.id] = {
          scrollY: 0,
          tiles: [],
          top: layout?.y,
          headerBottom: layout ? layout.y + layout.height : undefined,
        };
      } else {
        cardsByStackId[row.stackId].push({
          cardId: row.data.card.id, ...(layout && { y: layout.y, height: layout.height - ROW_GAP }),
        });
      }
    }
    for (const id of stackIds) registry[id].tiles = withUnmeasured(cardsByStackId[id]);
    frame.modify((f) => {
      'worklet';
      return { ...f, stackIds, registry, list: f.list ?? { scrollY: 0 } };
    });
  }, [frame, layouts]);

  const pending = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  const publishSoon = useCallback(() => {
    if (!draggable || pending.current !== null) return;
    pending.current = requestAnimationFrame(() => {
      pending.current = null;
      publish();
    });
  }, [draggable, publish]);

  useEffect(() => {
    publishSoon();
  }, [rows, publishSoon]);

  useEffect(
    () => () => {
      if (pending.current !== null) cancelAnimationFrame(pending.current);
    },
    [],
  );

  const Cell = useMemo(
    () =>
      function BoardListCell({ item, onLayout, children, style }: CellRendererProps<Row>) {
        return (
          <View
            style={style}
            onLayout={(event: LayoutChangeEvent) => {
              const { y: top, height } = event.nativeEvent.layout;
              layouts.set(keyOf(item), { y: top, height });
              onLayout?.(event);
              publishSoon();
            }}
          >
            {children}
          </View>
        );
      },
    [layouts, publishSoon],
  );

  const startStackId = useRef(initialStackId);
  const holdStartList = useCallback(() => {
    if (!startStackId.current) return;
    const index = rowsRef.current.findIndex((row) => row.kind === 'header' && row.stack.id === startStackId.current);
    if (index > 0) listRef.current?.scrollToIndex({ index, animated: false });
  }, [listRef]);
  const releaseStartList = useCallback(() => {
    startStackId.current = undefined;
  }, []);
  useEffect(() => {
    const id = setTimeout(releaseStartList, START_HOLD_MS);
    return () => clearTimeout(id);
  }, [releaseStartList]);

  const onScroll = useAnimatedScrollHandler((event) => {
    const scrollY = event.contentOffset.y;
    frame.modify((f) => {
      'worklet';
      f.list = { scrollY };
      return f;
    });
  });

  useEffect(() => {
    if (activeData === null || !('card' in activeData)) return undefined;
    const cardId = activeData.card.id;
    const interval = setInterval(() => {
      const f = frame.value;
      const direction = edgeDirection(y.value - f.listTopY, listHeight.current, AUTO_SCROLL_EDGE);
      if (direction === 0) return;
      const offset = Math.max(0, (f.list?.scrollY ?? 0) + direction * AUTO_SCROLL_STEP);
      listRef.current?.scrollToOffset({ offset, animated: true });
      target.value = targetAt(x.value, y.value, cardId, f);
    }, 100);
    return () => clearInterval(interval);
  }, [activeData, frame, listRef, target, x, y]);

  const toggleSection = useCallback((stackId: string) => {
    haptic();
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(stackId)) next.add(stackId);
      return next;
    });
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      if (item.kind === 'card') {
        const cardId = item.data.card.id;
        const shared = {
          data: item.data,
          tinted: true,
          onPress: () => onOpenCard(cardId),
          onToggleDone: onToggleDone && (() => onToggleDone(cardId)),
          onDelete: onDeleteCard && (() => onDeleteCard(cardId)),
        };
        return (
          <View style={styles.card}>
            {draggable ? <DraggableCard {...shared} stackId={item.stackId} gap={ROW_GAP} /> : <CardTile {...shared} />}
          </View>
        );
      }
      const Chevron = item.collapsed ? ChevronRight : ChevronDown;
      return (
        <ShiftingHeader stackId={item.stack.id}>
          <Pressable
            testID={`list-header-${item.stack.id}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: !item.collapsed }}
            accessibilityLabel={`${item.stack.title}, ${t('board.cardCount', { count: item.count })}`}
            style={styles.headerTitle}
            onPress={() => toggleSection(item.stack.id)}
          >
            <Chevron size={18} color={colors.textTertiary} />
            <Typography variant="title" weight="700" numberOfLines={1} style={styles.title}>
              {item.stack.title}
            </Typography>
            <View style={[styles.count, { backgroundColor: `${item.color}26` }]}>
              <Typography variant="caption" weight="700" style={styles.countText}>
                {String(item.count)}
              </Typography>
            </View>
          </Pressable>
          {onAddCard ? (
            <IconButton
              variant="plain"
              accessibilityRole="button"
              accessibilityLabel={t('board.addCardTo', { title: item.stack.title })}
              onPress={() => onAddCard(item.stack.id)}
            >
              <Plus size={20} color={colors.textSecondary} />
            </IconButton>
          ) : null}
          {onOpenMenu ? (
            <IconButton
              variant="plain"
              accessibilityRole="button"
              accessibilityLabel={t('board.actionsFor', { title: item.stack.title })}
              onPress={() => onOpenMenu(item.stack.id)}
            >
              <Ellipsis size={20} color={colors.textSecondary} />
            </IconButton>
          ) : null}
        </ShiftingHeader>
      );
    },
    [colors, draggable, onAddCard, onDeleteCard, onOpenCard, onOpenMenu, onToggleDone, t, toggleSection],
  );

  return (
    <View
      ref={containerRef}
      style={styles.root}
      onLayout={(event) => {
        listHeight.current = event.nativeEvent.layout.height;
        containerRef.current?.measureInWindow?.((_x, top) => reportListTop(top));
      }}
    >
      <AnimatedFlatList
        ref={listRef}
        data={rows}
        keyExtractor={keyOf}
        renderItem={renderItem}
        CellRendererComponent={Cell}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={14}
        testID="board-list"
        onContentSizeChange={holdStartList}
        onTouchStart={releaseStartList}
        onScrollBeginDrag={releaseStartList}
        onScrollToIndexFailed={({ index, averageItemLength }) =>
          listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })
        }
        windowSize={9}
        contentContainerStyle={[styles.content, { paddingBottom: bottomInset + 24 }]}
        ListEmptyComponent={empty}
        ListFooterComponent={
          onAddList && !filtered ? (
            <Button variant="secondary" title={t('board.addList')} style={styles.addList} onPress={onAddList} />
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  content: { paddingHorizontal: 16, paddingTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', height: 48, marginRight: -12 },
  headerTitle: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1 },
  count: { minWidth: 28, height: 22, borderRadius: 11, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 13, lineHeight: 17 },
  card: { paddingBottom: ROW_GAP },
  addList: { marginTop: 16 },
});
