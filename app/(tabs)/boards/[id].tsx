import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ListRenderItemInfo, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CalendarRange, ListFilter } from 'lucide-react-native';

import { useDatabase } from '@/database/DatabaseProvider';
import { useBoardStacks } from '@/database/hooks/useBoardContent';
import { useBoardCardRelations } from '@/database/hooks/useBoardRelations';
import { useBoardCards, useBoards } from '@/database/hooks/useBoards';
import type Card from '@/database/models/Card';
import type Stack from '@/database/models/Stack';
import {
  facetOptions, filterCards, fullIndexOf, hasFilters, NO_FILTERS, type BoardFilters,
} from '@/features/board/boardFilters';
import { BoardColumns, COLUMN_GAP, columnWidthFor } from '@/features/board/components/BoardColumns';
import { BoardHeader } from '@/features/board/components/BoardHeader';
import { BoardToolbar } from '@/features/board/components/BoardToolbar';
import { toCardTileCard, type CardTileData } from '@/features/board/components/CardTile';
import { StackActionsSheet } from '@/features/board/components/StackActionsSheet';
import { StackColumn } from '@/features/board/components/StackColumn';
import { StackFormSheet } from '@/features/board/components/StackFormSheet';
import { DragProvider } from '@/features/board/dnd/DragContext';
import type { DropResult } from '@/features/board/dnd/dragController';
import { DragOverlay } from '@/features/board/dnd/DragOverlay';
import { orderFor } from '@/features/board/dnd/dropTarget';
import { StackSlot } from '@/features/board/dnd/StackSlot';
import type { StackDragSource } from '@/features/board/dnd/useStackDragGesture';
import { GanttView } from '@/features/board/gantt/GanttView';
import { useCardActions } from '@/features/board/hooks/useCardActions';
import { useStackActions } from '@/features/board/hooks/useStackActions';
import { BoardList } from '@/features/board/list/BoardList';
import { QuickAddCardFlow } from '@/features/card/components/QuickAddCardFlow';
import { dueStateOf } from '@/features/card/dueState';
import { recordRecentBoard } from '@/features/today/recentBoards';
import { WIDE_LAYOUT_MIN_WIDTH } from '@/hooks/useWideLayout';
import { useIsOnline } from '@/services/shared/network';
import { useAccountStore } from '@/stores/accountStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { boardContentKey, useUiStore } from '@/stores/uiStore';
import { requestBoardSnapshot } from '@/sync/scheduler';
import { EmptyState, ScreenHeader, Spinner, ViewContainer } from '@/ui/components';

type FormTarget = { kind: 'list' } | { kind: 'card'; stackId: string } | { kind: 'rename'; stack: Stack };

export default function BoardScreen() {
  const { id, stack: initialStackId } = useLocalSearchParams<{ id: string; stack?: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const contentWidth = windowWidth - insets.left - insets.right;
  const accountId = useAccountStore((s) => s.activeAccountId);

  const boards = useBoards(accountId);
  const board = boards.find((b) => b.id === id);
  const boardLocalId = board?.id ?? null;

  const stacks = useBoardStacks(accountId, boardLocalId);
  const cards = useBoardCards(accountId, boardLocalId);
  const layout = useSettingsStore((s) => s.boardLayout);
  const setLayout = useSettingsStore((s) => s.setBoardLayout);
  const ganttScale = useSettingsStore((s) => s.ganttScale);
  const setGanttScale = useSettingsStore((s) => s.setGanttScale);
  const cardTrash = useSettingsStore((s) => s.cardTrash);
  const [filters, setFilters] = useState<BoardFilters>(NO_FILTERS);
  const [addVisible, setAddVisible] = useState(false);
  const { labelsByCard, assigneesByCard } = useBoardCardRelations(accountId, boardLocalId);
  const stackActions = useStackActions(accountId, boardLocalId);
  const cardActions = useCardActions(accountId);

  const [formTarget, setFormTarget] = useState<FormTarget | null>(null);
  const [menuStackId, setMenuStackId] = useState<string | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [orderVersion, setOrderVersion] = useState(0);
  const anchors = useRef(new Map<string, number>()).current;
  stacks.forEach((stack, index) => {
    if (!anchors.has(stack.id)) anchors.set(stack.id, index);
  });

  const db = useDatabase();
  const boardRemoteId = board?.remoteId ?? '';
  useEffect(() => {
    if (accountId && board?.id && board.accountId === accountId) {
      void recordRecentBoard(db, accountId, board.id).catch(() => undefined);
      useSettingsStore.getState().setLastBoard(accountId, board.id);
    }
    if (!accountId || !boardRemoteId) return;
    requestBoardSnapshot(accountId, boardRemoteId);
    return () => useUiStore.getState().setActiveBoardRemoteId(null);
  }, [accountId, boardRemoteId, board?.id, board?.accountId, db]);

  const seen = useRef(false);
  if (board) seen.current = true;
  const missing = !board && (seen.current || boards.length > 0);
  useFocusEffect(
    useCallback(() => {
      if (missing) router.dismissTo('/(tabs)/boards');
    }, [missing, router]),
  );

  const relations = useMemo(() => ({ labelsByCard, assigneesByCard }), [labelsByCard, assigneesByCard]);
  const visibleCards = useMemo(
    () => filterCards(cards, stacks, relations, filters, Date.now()),
    [cards, stacks, relations, filters],
  );
  const options = useMemo(
    () => facetOptions(stacks, cards, relations, (preset) => t(`search.date.${preset}`)),
    [stacks, cards, relations, t],
  );
  const filtered = hasFilters(filters);

  const cardTilesByStack = useMemo(() => {
    const map = new Map<string, CardTileData[]>();
    for (const card of visibleCards) {
      const data: CardTileData = {
        card: toCardTileCard(card),
        labels: (labelsByCard.get(card.id) ?? []).map((label) => ({
          id: label.id,
          title: label.title,
          color: label.color ?? null,
        })),
        assignees: (assigneesByCard.get(card.id) ?? []).map((assignee) => ({
          participant: assignee.participant,
          displayName: assignee.displayName,
        })),
      };
      const list = map.get(card.stackId);
      if (list) list.push(data);
      else map.set(card.stackId, [data]);
    }
    return map;
  }, [visibleCards, labelsByCard, assigneesByCard]);

  const handleCardPress = useCallback((cardId: string) => router.push(`/card/${cardId}`), [router]);
  const handleAddCard = useCallback((stackId: string) => setFormTarget({ kind: 'card', stackId }), []);
  const handleOpenMenu = useCallback((stackId: string) => {
    setMenuStackId(stackId);
    setMenuVisible(true);
  }, []);

  const handleDeleteCard = useCallback(
    (cardId: string) => {
      const card = cards.find((c) => c.id === cardId);
      if (card) void cardActions.remove(card).catch(() => undefined);
    },
    [cards, cardActions],
  );
  const onDeleteCard = board?.canEdit && cardTrash ? handleDeleteCard : undefined;

  const columnWidth = columnWidthFor(windowWidth);

  const online = useIsOnline();
  const fetchedAt = useUiStore((s) =>
    accountId ? s.boardContentFetchedAt[boardContentKey(accountId, boardRemoteId)] : undefined,
  );
  const loadingContent = boardRemoteId !== '' && online && fetchedAt === undefined;

  const renderStack = useCallback(
    ({ item, index }: ListRenderItemInfo<Stack>) => (
      <StackSlot stackId={item.id} index={index} anchor={anchors.get(item.id) ?? index} step={columnWidth + COLUMN_GAP}>
        <StackColumn
          stack={item}
          cards={cardTilesByStack.get(item.id) ?? []}
          width={columnWidth}
          onCardPress={handleCardPress}
          onAddCard={board?.canEdit ? handleAddCard : undefined}
          draggable={board?.canEdit}
          reorderable={board?.canManage}
          onOpenMenu={board?.canEdit ? handleOpenMenu : undefined}
          onDeleteCard={onDeleteCard}
        />
      </StackSlot>
    ),
    [
      anchors, cardTilesByStack, columnWidth, handleCardPress, handleAddCard, handleOpenMenu, onDeleteCard,
      board?.canEdit, board?.canManage,
    ],
  );

  const handleDrop = useCallback(
    ({ cardId, fromStackId, toStackId, index }: DropResult) => {
      const card = cards.find((c) => c.id === cardId);
      if (!card) return;

      const others = cards.filter((c) => c.stackId === toStackId && c.id !== cardId);
      const visibleIds = visibleCards.filter((c) => c.stackId === toStackId && c.id !== cardId).map((c) => c.id);
      const position = fullIndexOf(visibleIds, others.map((c) => c.id), index);
      if (toStackId === fromStackId) {
        const currentIndex = others.filter((c) => c.order < card.order).length;
        const visibleIndex = visibleCards.filter((c) => c.stackId === toStackId).findIndex((c) => c.id === cardId);
        if (currentIndex === position || visibleIndex === index) return;
      }

      const { local, remote } = orderFor(position, others.map((c) => c.order));
      void cardActions.move(card, toStackId, remote, local).catch(() => undefined);
    },
    [cards, visibleCards, cardActions],
  );

  const handleStackDrop = useCallback(
    (stackId: string, index: number) => {
      const revert = () => setOrderVersion((v) => v + 1);
      const stack = stacks.find((s) => s.id === stackId);
      if (!stack) return revert();
      void stackActions.move(stack, index).catch(revert);
    },
    [stacks, stackActions],
  );

  const stackSourceOf = useCallback(
    (stackId: string): StackDragSource | null => {
      const stack = stacks.find((s) => s.id === stackId);
      return stack ? { stack, cards: cardTilesByStack.get(stackId) ?? [] } : null;
    },
    [stacks, cardTilesByStack],
  );

  const handleToggleDone = useCallback(
    (cardId: string) => {
      const card = cards.find((c) => c.id === cardId);
      if (card) void cardActions.setDone(card, !card.doneAt).catch(() => undefined);
    },
    [cards, cardActions],
  );

  const handleMoveDates = useCallback(
    (card: Card, dates: { startdate?: number; duedate?: number }) =>
      void cardActions.patch(card, dates).catch(() => undefined),
    [cardActions],
  );

  const datedCards = useMemo(() => visibleCards.filter((c) => c.startdate || c.duedate), [visibleCards]);
  const undatedCards = useMemo(() => visibleCards.filter((c) => !c.startdate && !c.duedate), [visibleCards]);
  const visibleStacks = useMemo(
    () => (filters.list ? stacks.filter((s) => s.id === filters.list) : stacks),
    [stacks, filters.list],
  );

  const menuStack = stacks.find((s) => s.id === menuStackId) ?? null;
  const menuCards = menuStack ? visibleCards.filter((c) => c.stackId === menuStack.id) : [];

  if (!board) {
    return (
      <ViewContainer>
        <SafeAreaView edges={['top']} style={styles.flex}>
          <ScreenHeader onBack={() => router.back()} />
          <View style={styles.loading}>
            <Spinner />
          </View>
        </SafeAreaView>
      </ViewContainer>
    );
  }

  const done = cards.filter((c) => c.doneAt).length;
  const overdue = cards.filter(
    (c) => dueStateOf(c.duedate ?? null, c.doneAt ?? null, Date.now()).kind === 'overdue',
  ).length;

  const header = (
    <View style={styles.header}>
      <BoardHeader
        title={board.title}
        overdue={overdue}
        done={done}
        total={cards.length}
        onBack={() => router.back()}
        onAddCard={board.canEdit && stacks.length > 0 ? () => setAddVisible(true) : undefined}
      />
      <BoardToolbar
        layout={layout}
        onLayoutChange={setLayout}
        filters={filters}
        onFiltersChange={setFilters}
        options={options}
        undatedCards={undatedCards}
        onOpenCard={handleCardPress}
        onSearch={() => router.navigate({ pathname: '/search', params: { board: board.id } })}
      />
    </View>
  );

  const empty = filtered ? (
    <EmptyState icon={<ListFilter />} title={t('board.noMatch')} description={t('board.noMatchHint')} />
  ) : layout === 'gantt' ? (
    <EmptyState icon={<CalendarRange />} title={t('gantt.empty')} description={t('gantt.emptyHint')} />
  ) : (
    <EmptyState loading={loadingContent} title={t('board.emptyList')} />
  );

  const addList = board.canManage ? () => setFormTarget({ kind: 'list' }) : undefined;

  return (
    <ViewContainer>
      {layout === 'gantt' ? (
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.flex}>
          {header}
          <GanttView
            cards={datedCards}
            stacks={stacks}
            assigneesByCard={assigneesByCard}
            scale={ganttScale}
            viewport={contentWidth}
            wide={contentWidth >= WIDE_LAYOUT_MIN_WIDTH}
            bottomInset={insets.bottom}
            empty={empty}
            onScaleChange={setGanttScale}
            onOpenCard={handleCardPress}
            onMoveDates={board.canEdit ? handleMoveDates : undefined}
          />
        </SafeAreaView>
      ) : layout === 'list' ? (
        <DragProvider key="list" enabled={board.canEdit} onDrop={handleDrop}>
          <SafeAreaView edges={['top', 'left', 'right']} style={styles.flex}>
            {header}
            <BoardList
              stacks={visibleStacks}
              cardsByStack={cardTilesByStack}
              filtered={filtered}
              draggable={board.canEdit}
              bottomInset={insets.bottom}
              empty={empty}
              onOpenCard={handleCardPress}
              onToggleDone={board.canEdit ? handleToggleDone : undefined}
              onDeleteCard={onDeleteCard}
              onAddCard={board.canEdit ? handleAddCard : undefined}
              onOpenMenu={board.canEdit ? handleOpenMenu : undefined}
              onAddList={addList}
              initialStackId={initialStackId}
            />
          </SafeAreaView>
          <DragOverlay tinted checkbox trash={onDeleteCard !== undefined} />
        </DragProvider>
      ) : (
      <DragProvider
        key="board"
        enabled={board.canEdit}
        onDrop={handleDrop}
        onStackDrop={handleStackDrop}
      >
        <BoardColumns
          header={header}
          stacks={visibleStacks}
          orderVersion={orderVersion}
          columnWidth={columnWidth}
          windowWidth={windowWidth}
          renderStack={renderStack}
          canReorder={board.canManage && !filters.list}
          stackSourceOf={stackSourceOf}
          loading={loadingContent}
          onAddList={filtered ? undefined : addList}
          initialStackId={initialStackId}
        />
        <DragOverlay trash={onDeleteCard !== undefined} />
      </DragProvider>
      )}

      {menuStack ? (
        <StackActionsSheet
          title={menuStack.title}
          cardCount={menuCards.length}
          canManage={board.canManage}
          visible={menuVisible}
          onClose={() => setMenuVisible(false)}
          onRename={() => setFormTarget({ kind: 'rename', stack: menuStack })}
          onMarkAllDone={() => {
            void (async () => {
              for (const card of menuCards) if (!card.doneAt) await cardActions.setDone(card, true);
            })().catch(() => undefined);
          }}
          onArchiveAll={() => {
            void (async () => {
              for (const card of menuCards) await cardActions.setArchived(card, true);
            })().catch(() => undefined);
          }}
          onDelete={() => void stackActions.remove(menuStack).catch(() => undefined)}
        />
      ) : null}

      <QuickAddCardFlow
        visible={addVisible}
        accountId={accountId}
        boardLocalId={board.id}
        onClose={() => setAddVisible(false)}
      />

      <StackFormSheet
        visible={formTarget !== null}
        initial={formTarget?.kind === 'rename' ? { title: formTarget.stack.title } : undefined}
        heading={formTarget?.kind === 'card' ? t('board.form.newCard') : undefined}
        placeholder={formTarget?.kind === 'card' ? t('board.cardTitle') : undefined}
        onClose={() => setFormTarget(null)}
        onSubmit={({ title }) => {
          if (formTarget?.kind === 'card') {
            void cardActions
              .create({ boardLocalId: board.id, stackLocalId: formTarget.stackId, title })
              .catch(() => undefined);
          } else if (formTarget?.kind === 'rename') {
            if (title !== formTarget.stack.title) {
              void stackActions.rename(formTarget.stack, title).catch(() => undefined);
            }
          } else {
            void stackActions.create(title).catch(() => undefined);
          }
        }}
      />
    </ViewContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 4, paddingBottom: 8 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 48 },
});
