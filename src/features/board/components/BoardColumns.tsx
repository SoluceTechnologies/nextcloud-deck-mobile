import { useEffect, useRef, type ReactElement } from 'react';
import { type FlatList, type LayoutChangeEvent, type ListRenderItemInfo, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Reanimated, { useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle } from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';

import type Stack from '@/database/models/Stack';
import { Button, Spinner } from '@/ui/components';
import { nativeTabsEnabled } from '@/utils/nativeTabs';

import { useDrag, useDragActiveData } from '../dnd/DragContext';
import { edgeDirection } from '../dnd/dropTarget';
import { useStackDragGesture, type StackDragSource } from '../dnd/useStackDragGesture';

export const COLUMN_GAP = 12;
const PEEK = 40;
const TABLET_MIN_WIDTH = 600;
const TABLET_VISIBLE_COLUMNS = 3;
const DRAG_ZOOM = 0.9;

export function columnWidthFor(width: number): number {
  if (width < TABLET_MIN_WIDTH) return width - PEEK;
  return Math.floor((width - COLUMN_GAP * (TABLET_VISIBLE_COLUMNS + 1)) / TABLET_VISIBLE_COLUMNS);
}

export type BoardColumnsProps = {
  header: ReactElement;
  stacks: Stack[];
  orderVersion: number;
  columnWidth: number;
  windowWidth: number;
  renderStack: (info: ListRenderItemInfo<Stack>) => ReactElement;
  canReorder: boolean;
  stackSourceOf: (stackId: string) => StackDragSource | null;
  loading: boolean;
  onAddList?: () => void;
  initialStackId?: string;
};

export function BoardColumns({
  header,
  stacks,
  orderVersion,
  columnWidth,
  windowWidth,
  renderStack,
  canReorder,
  stackSourceOf,
  loading,
  onAddList,
  initialStackId,
}: BoardColumnsProps) {
  const { t } = useTranslation();
  const { frame, x, y, startX, target, zoom, stackOrder, scrollColumnBy } = useDrag();
  const activeData = useDragActiveData();
  const listRef = useAnimatedRef<FlatList<Stack>>();
  const listHeightRef = useRef(0);
  const insets = useSafeAreaInsets();
  const tabBarInset = nativeTabsEnabled() ? insets.bottom : 0;
  const bottomInset = 12 + tabBarInset;
  const boardRef = useRef<View>(null);
  const stackDragGesture = useStackDragGesture({
    enabled: canReorder,
    boardRef,
    listRef,
    viewportWidth: windowWidth,
    zoomOut: DRAG_ZOOM,
    bottomInset,
    sourceOf: stackSourceOf,
  });

  useEffect(() => {
    const stackIds = stacks.map((s) => s.id);
    const geometry = { gap: COLUMN_GAP, columnWidth, columnCount: stacks.length };
    frame.modify((f) => {
      'worklet';
      f.stackIds = stackIds;
      f.geometry = geometry;
      return f;
    });
    stackOrder.value = stackIds;
  }, [frame, stackOrder, stacks, columnWidth, orderVersion]);

  useEffect(() => {
    if (activeData === null || !('card' in activeData)) return undefined;

    let lastHorizontalScrollAt = 0;
    const interval = setInterval(() => {
      const dirX = edgeDirection(x.value, windowWidth, 48);
      if (dirX !== 0) {
        const now = Date.now();
        if (now - lastHorizontalScrollAt >= 600) {
          lastHorizontalScrollAt = now;
          listRef.current?.scrollToOffset({
            offset: frame.value.scrollX + dirX * (columnWidth + COLUMN_GAP),
            animated: true,
          });
        }
      }

      const dirY = edgeDirection(y.value - frame.value.listTopY, listHeightRef.current, 64);
      if (dirY !== 0) {
        const stackId = target.value?.stackId;
        if (stackId) scrollColumnBy(stackId, dirY * 120);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [activeData, x, y, target, frame, windowWidth, columnWidth, scrollColumnBy, listRef]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: startX.value * (1 - zoom.value) }, { scale: zoom.value }],
  }));

  const scrolledToInitial = useRef(false);
  useEffect(() => {
    if (scrolledToInitial.current || !initialStackId || stacks.length === 0) return undefined;
    scrolledToInitial.current = true;
    const index = stacks.findIndex((s) => s.id === initialStackId);
    if (index <= 0) return undefined;
    const id = requestAnimationFrame(() =>
      listRef.current?.scrollToOffset({ offset: index * (columnWidth + COLUMN_GAP), animated: false }),
    );
    return () => cancelAnimationFrame(id);
  }, [initialStackId, stacks, columnWidth, listRef]);

  const onScroll = useAnimatedScrollHandler((e) => {
    frame.modify((f) => {
      'worklet';
      f.scrollX = e.contentOffset.x;
      return f;
    });
  });

  return (
    <SafeAreaView edges={['top']} style={styles.flex}>
      {header}

      <GestureDetector gesture={stackDragGesture}>
        <View ref={boardRef} style={styles.flex} collapsable={false}>
          <Reanimated.View style={[styles.zoomable, zoomStyle]}>
            <Reanimated.FlatList<Stack>
              ref={listRef}
              horizontal
              style={styles.overflowVisible}
              data={stacks}
              keyExtractor={(item) => item.id}
              renderItem={renderStack}
              removeClippedSubviews={false}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onLayout={(e: LayoutChangeEvent) => {
                listHeightRef.current = e.nativeEvent.layout.height;
              }}
              contentContainerStyle={[styles.listContent, { paddingBottom: bottomInset }]}
              snapToInterval={columnWidth + COLUMN_GAP}
              snapToAlignment="start"
              decelerationRate="fast"
              disableIntervalMomentum
              showsHorizontalScrollIndicator={false}
              initialNumToRender={3}
              ListEmptyComponent={
                loading ? (
                  <View testID="board-loading" style={[styles.loading, { width: columnWidth }]}>
                    <Spinner />
                  </View>
                ) : null
              }
              ListFooterComponent={
                onAddList ? (
                  <View style={{ width: columnWidth }}>
                    <Button variant="secondary" title={t('board.addList')} onPress={onAddList} />
                  </View>
                ) : null
              }
            />
          </Reanimated.View>
        </View>
      </GestureDetector>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  zoomable: { flex: 1, transformOrigin: [0, 0, 0] },
  overflowVisible: { overflow: 'visible' },
  listContent: { paddingHorizontal: COLUMN_GAP, gap: COLUMN_GAP },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 48 },
});
