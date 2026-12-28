import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { ThemeWrapper } from '../helpers/theme';
import { useAccountStore } from '../../src/stores/accountStore';
import { useSettingsStore } from '../../src/stores/settingsStore';
import { boardContentKey, useUiStore } from '../../src/stores/uiStore';
import BoardScreen from '../../app/(tabs)/boards/[id]';

jest.mock('../../src/database/hooks/useBoards', () => ({
  useBoards: jest.fn(() => [
    { id: 'b1', accountId: 'a1', remoteId: 'B1', title: 'Team', color: null, archived: false, shared: false, canEdit: true, canManage: true, lastModified: 0 },
  ]),
  useBoardCards: jest.fn(() => [
    { id: 'c1', stackId: 's1', title: 'Alpha', order: 0, color: null, archived: false, doneAt: null, duedate: null, startdate: null, attachmentCount: 0, commentsCount: 0, pending: false },
    { id: 'c2', stackId: 's2', title: 'Beta', order: 0, color: null, archived: false, doneAt: null, duedate: null, startdate: null, attachmentCount: 0, commentsCount: 0, pending: false },
  ]),
}));

jest.mock('../../src/database/hooks/useBoardContent', () => ({
  useBoardStacks: jest.fn(() => [
    { id: 's1', title: 'À faire', order: 0 },
    { id: 's2', title: 'En cours', order: 1 },
  ]),
}));

jest.mock('../../src/database/hooks/useBoardRelations', () => ({
  useBoardCardRelations: jest.fn(() => ({ labelsByCard: new Map(), assigneesByCard: new Map() })),
}));

const mockStackCreate = jest.fn(() => Promise.resolve());
const mockStackRename = jest.fn(() => Promise.resolve());
const mockStackMove = jest.fn(() => Promise.resolve());
const mockStackRemove = jest.fn(() => Promise.resolve());
jest.mock('../../src/features/board/hooks/useStackActions', () => ({
  useStackActions: () => ({
    create: mockStackCreate,
    rename: mockStackRename,
    move: mockStackMove,
    remove: mockStackRemove,
  }),
}));

const mockCardCreate = jest.fn(() => Promise.resolve());
const mockCardMove = jest.fn(() => Promise.resolve());
const mockCardSetDone = jest.fn(() => Promise.resolve());
const mockCardSetArchived = jest.fn(() => Promise.resolve());
const mockCardRemove = jest.fn(() => Promise.resolve());
jest.mock('../../src/features/board/hooks/useCardActions', () => ({
  useCardActions: () => ({
    create: mockCardCreate,
    setDone: mockCardSetDone,
    patch: jest.fn(() => Promise.resolve()),
    setArchived: mockCardSetArchived,
    remove: mockCardRemove,
    move: mockCardMove,
    clone: jest.fn(() => Promise.resolve()),
  }),
}));

let capturedDragProps: {
  enabled: boolean;
  onDrop: (result: any) => void;
  onStackDrop?: (stackId: string, index: number) => void;
} | null = null;
const mockDragContextValue = {
  activeId: { value: null },
  x: { value: 0 },
  y: { value: 0 },
  originX: { value: 0 },
  originY: { value: 0 },
  width: { value: 0 },
  startX: { value: 0 },
  startY: { value: 0 },
  target: { value: null },
  zoom: { value: 1 },
  lift: { value: 0 },
  stackOrder: { value: [] as string[] },
  frame: {
    value: { stackIds: [], geometry: { gap: 0, columnWidth: 0, columnCount: 0 }, scrollX: 0, listTopY: 0, registry: {} },
    modify: jest.fn((updater?: (f: any) => any) => {
      if (updater && typeof (updater as any).__workletHash !== 'number') {
        throw new Error(
          '[Worklets] Tried to synchronously call a Remote Function. ' +
            'SharedValue.modify() requires a worklet modifier.',
        );
      }
      if (updater) mockDragContextValue.frame.value = updater(mockDragContextValue.frame.value);
    }),
  },
  activeData: null,
  setActiveData: jest.fn(),
  reportColumn: jest.fn(),
  reportListTop: jest.fn(),
  registerScroller: jest.fn(() => jest.fn()),
  scrollColumnBy: jest.fn(),
  onDrop: jest.fn(),
  enabled: true,
};
jest.mock('../../src/features/board/dnd/DragContext', () => ({
  DragProvider: (props: any) => {
    capturedDragProps = {
      enabled: props.enabled,
      onDrop: props.onDrop,
      onStackDrop: props.onStackDrop,
    };
    return props.children;
  },
  useDrag: () => mockDragContextValue,
  useOptionalDrag: () => mockDragContextValue,
  useDragActiveData: () => mockDragContextValue.activeData,
}));

jest.mock('../../src/sync/scheduler', () => ({ requestBoardSnapshot: jest.fn() }));

jest.mock('../../src/services/shared/network', () => ({ useIsOnline: jest.fn(() => true) }));

jest.mock('../../src/features/today/recentBoards', () => ({ recordRecentBoard: jest.fn(async () => {}) }));

jest.mock('../../src/utils/haptics', () => ({ haptic: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('expo-router', () => {
  const router = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn() };
  return {
    ...jest.requireActual('expo-router'),
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({ id: 'b1' }),
    useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  };
});

const renderScreen = () => render(<BoardScreen />, { wrapper: ThemeWrapper });

beforeEach(() => {
  jest.clearAllMocks();
  capturedDragProps = null;
  const { useBoards } = require('../../src/database/hooks/useBoards');
  (useBoards as jest.Mock).mockReturnValue([
    { id: 'b1', accountId: 'a1', remoteId: 'B1', title: 'Team', color: null, archived: false, shared: false, canEdit: true, canManage: true, lastModified: 0 },
  ]);
  const { useBoardStacks } = require('../../src/database/hooks/useBoardContent');
  (useBoardStacks as jest.Mock).mockReturnValue([
    { id: 's1', title: 'À faire', order: 0 },
    { id: 's2', title: 'En cours', order: 1 },
  ]);
  act(() => useAccountStore.getState().setActiveAccountId('a1'));
  const { useIsOnline } = require('../../src/services/shared/network');
  (useIsOnline as jest.Mock).mockReturnValue(true);
  act(() => useUiStore.setState({ boardContentFetchedAt: {} }));
  act(() => useSettingsStore.setState({ boardLayout: 'board', cardTrash: false }));
});

it('shows one column per stack, in order', () => {
  renderScreen();
  const columns = screen.getAllByTestId('stack-column');
  expect(columns).toHaveLength(2);
  expect(screen.getByText('À faire')).toBeTruthy();
  expect(screen.getByText('En cours')).toBeTruthy();
});

it('puts each card in its own stack', () => {
  renderScreen();
  expect(screen.getByText('Alpha')).toBeTruthy();
  expect(screen.getByText('Beta')).toBeTruthy();
});

it('renders cached content immediately, with no loading state', () => {
  renderScreen();
  expect(screen.queryByTestId('board-spinner')).toBeNull();
  expect(screen.getByText('Alpha')).toBeTruthy();
});

it('requests a full snapshot for this board on open', () => {
  const { requestBoardSnapshot } = require('../../src/sync/scheduler');
  renderScreen();
  expect(requestBoardSnapshot).toHaveBeenCalledWith('a1', 'B1');
});

it('records the board as recently opened on mount', () => {
  const { recordRecentBoard } = require('../../src/features/today/recentBoards');
  renderScreen();
  expect(recordRecentBoard).toHaveBeenCalledWith(expect.anything(), 'a1', 'b1');
});

it('still records an offline-created board (no remote id yet), but does not request its snapshot', () => {
  const { useBoards } = require('../../src/database/hooks/useBoards');
  (useBoards as jest.Mock).mockReturnValue([
    { id: 'b1', accountId: 'a1', remoteId: '', title: 'Team', color: null, archived: false, shared: false, canEdit: true, canManage: true, lastModified: 0 },
  ]);
  const { recordRecentBoard } = require('../../src/features/today/recentBoards');
  const { requestBoardSnapshot } = require('../../src/sync/scheduler');

  renderScreen();

  expect(recordRecentBoard).toHaveBeenCalledWith(expect.anything(), 'a1', 'b1');
  expect(requestBoardSnapshot).not.toHaveBeenCalled();
});

it('opens a card when its tile is tapped', () => {
  const { router } = require('expo-router');
  renderScreen();
  fireEvent.press(screen.getByText('Alpha'));
  expect(router.push).toHaveBeenCalledWith('/card/c1');
});

it('offers an add-list affordance after the last column', () => {
  renderScreen();
  expect(screen.getByText('board.addList')).toBeTruthy();
});

it('enables dragging only when the board can be edited', () => {
  renderScreen();
  expect(capturedDragProps?.enabled).toBe(true);
});

it('disables dragging when the board cannot be edited', () => {
  const { useBoards } = require('../../src/database/hooks/useBoards');
  (useBoards as jest.Mock).mockReturnValue([
    { id: 'b1', accountId: 'a1', remoteId: 'B1', title: 'Team', color: null, archived: false, shared: false, canEdit: false, canManage: true, lastModified: 0 },
  ]);
  renderScreen();
  expect(capturedDragProps?.enabled).toBe(false);
});

it('wires draggable to StackColumn when the board can be edited', () => {
  renderScreen();
  expect(getByGestureTestId('drag-c1')).toBeTruthy();
});

it('does not wire draggable to StackColumn when the board cannot be edited', () => {
  const { useBoards } = require('../../src/database/hooks/useBoards');
  (useBoards as jest.Mock).mockReturnValue([
    { id: 'b1', accountId: 'a1', remoteId: 'B1', title: 'Team', color: null, archived: false, shared: false, canEdit: false, canManage: true, lastModified: 0 },
  ]);
  renderScreen();
  expect(() => getByGestureTestId('drag-c1')).toThrow();
});

it('commits a drop as one move with the computed orders', () => {
  renderScreen();
  act(() => capturedDragProps?.onDrop({ cardId: 'c1', fromStackId: 's1', toStackId: 's2', index: 0 }));
  expect(mockCardMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), 's2', 0, expect.any(Number));
});

it('ignores a drop that leaves the card where it was', () => {
  renderScreen();
  act(() => capturedDragProps?.onDrop({ cardId: 'c1', fromStackId: 's1', toStackId: 's1', index: 0 }));
  expect(mockCardMove).not.toHaveBeenCalled();
});

describe('the empty board', () => {
  const emptyBoard = () => {
    const { useBoardStacks } = require('../../src/database/hooks/useBoardContent');
    (useBoardStacks as jest.Mock).mockReturnValue([]);
  };

  it('waits on the first content fetch rather than claiming the board is empty', () => {
    emptyBoard();
    renderScreen();
    expect(screen.getByTestId('board-loading')).toBeTruthy();
  });

  it('stops waiting as soon as the fetch has been attempted', () => {
    emptyBoard();
    act(() =>
      useUiStore.setState({ boardContentFetchedAt: { [boardContentKey('a1', 'B1')]: 1 } }),
    );
    renderScreen();
    expect(screen.queryByTestId('board-loading')).toBeNull();
  });

  it('does not wait while offline', () => {
    emptyBoard();
    const { useIsOnline } = require('../../src/services/shared/network');
    (useIsOnline as jest.Mock).mockReturnValue(false);
    renderScreen();
    expect(screen.queryByTestId('board-loading')).toBeNull();
  });

  it('does not wait on a board that has never been pushed', () => {
    emptyBoard();
    const { useBoards } = require('../../src/database/hooks/useBoards');
    (useBoards as jest.Mock).mockReturnValue([
      { id: 'b1', remoteId: '', title: 'Team', color: null, archived: false, shared: false, canEdit: true, canManage: true, lastModified: 0 },
    ]);
    renderScreen();
    expect(screen.queryByTestId('board-loading')).toBeNull();
  });
});

it('creates a list from the add-list sheet', () => {
  renderScreen();
  fireEvent.press(screen.getByText('board.addList'));

  fireEvent.changeText(screen.getByPlaceholderText('board.listTitle'), '  Backlog  ');
  fireEvent.press(screen.getByText('board.form.save'));

  expect(mockStackCreate).toHaveBeenCalledWith('Backlog');
  expect(mockCardCreate).not.toHaveBeenCalled();
});

it('creates a card from the same sheet when it was opened from a column', () => {
  renderScreen();
  fireEvent.press(screen.getAllByText('board.addCard')[0]);

  fireEvent.changeText(screen.getByPlaceholderText('board.cardTitle'), 'Alpha 2');
  fireEvent.press(screen.getByText('board.form.save'));

  expect(mockCardCreate).toHaveBeenCalledWith({
    boardLocalId: 'b1',
    stackLocalId: 's1',
    title: 'Alpha 2',
  });
  expect(mockStackCreate).not.toHaveBeenCalled();
});

describe('list actions', () => {
  const cardRow = (id: string, stackId: string, doneAt: number | null) => ({
    id, stackId, title: id, order: 0, color: null, archived: false, doneAt, duedate: null, startdate: null,
    attachmentCount: 0, commentsCount: 0, pending: false,
  });

  beforeEach(() => {
    const { useBoardCards } = require('../../src/database/hooks/useBoards');
    (useBoardCards as jest.Mock).mockReturnValue([
      cardRow('open', 's1', null),
      cardRow('done', 's1', 1000),
      cardRow('other', 's2', null),
    ]);
  });

  afterAll(() => {
    const { useBoardCards } = require('../../src/database/hooks/useBoards');
    (useBoardCards as jest.Mock).mockReset();
  });

  const openMenu = (index = 0) => fireEvent.press(screen.getAllByLabelText('board.actions.menu')[index]);

  it('marks only the list\'s unfinished cards as done', async () => {
    renderScreen();
    openMenu();
    await act(async () => fireEvent.press(screen.getByText('board.actions.markAllDone')));
    expect(mockCardSetDone.mock.calls.map(([card]: any) => card.id)).toEqual(['open']);
  });

  it('archives every card of the list after confirmation', async () => {
    const { Alert } = require('react-native');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    renderScreen();
    openMenu();
    fireEvent.press(screen.getByText('board.actions.archiveAll'));
    await act(async () => (alert.mock.calls[0][2] as any[]).find((b: any) => b.style === 'destructive').onPress());
    expect(mockCardSetArchived.mock.calls).toEqual([
      [expect.objectContaining({ id: 'open' }), true],
      [expect.objectContaining({ id: 'done' }), true],
    ]);
  });

  it('renames through the list form, prefilled with the current title', () => {
    renderScreen();
    openMenu(1);
    fireEvent.press(screen.getByText('board.actions.rename'));
    expect(screen.getByDisplayValue('En cours')).toBeTruthy();
    fireEvent.changeText(screen.getByDisplayValue('En cours'), 'Doing');
    fireEvent.press(screen.getByText('board.form.save'));
    expect(mockStackRename).toHaveBeenCalledWith(expect.objectContaining({ id: 's2' }), 'Doing');
  });

  it('shows the lists in database order', () => {
    renderScreen();
    expect(mockDragContextValue.stackOrder.value).toEqual(['s1', 's2']);
  });

  it('puts the lists back in database order when a drop cannot be saved', async () => {
    renderScreen();
    mockStackMove.mockRejectedValueOnce(new Error('offline'));
    mockDragContextValue.stackOrder.value = ['s2', 's1'];
    await act(async () => capturedDragProps?.onStackDrop?.('s1', 1));
    expect(mockDragContextValue.stackOrder.value).toEqual(['s1', 's2']);
  });

  it('moves a dropped list to the column it landed on', () => {
    renderScreen();
    act(() => capturedDragProps?.onStackDrop?.('s1', 1));
    expect(mockStackMove).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }), 1);
  });

  it('hides the list menu when the board cannot be edited', () => {
    const { useBoards } = require('../../src/database/hooks/useBoards');
    (useBoards as jest.Mock).mockReturnValue([
      { id: 'b1', accountId: 'a1', remoteId: 'B1', title: 'Team', color: null, archived: false, shared: false, canEdit: false, canManage: false, lastModified: 0 },
    ]);
    renderScreen();
    expect(screen.queryByLabelText('board.actions.menu')).toBeNull();
    expect(screen.queryByText('board.addCard')).toBeNull();
    expect(screen.queryByText('board.addList')).toBeNull();
  });
});

describe('the layouts', () => {
  beforeEach(() => {
    const { useBoardCards } = require('../../src/database/hooks/useBoards');
    const card = (id: string, stackId: string, title: string) => ({
      id, stackId, boardId: 'b1', title, description: '', order: 0, color: null, archived: false, doneAt: null,
      duedate: null, startdate: null, attachmentCount: 0, commentsCount: 0, pending: false,
    });
    (useBoardCards as jest.Mock).mockReturnValue([card('c1', 's1', 'Alpha'), card('c2', 's2', 'Beta')]);
  });

  it('opens on the columns, and remembers another choice', () => {
    renderScreen();
    expect(screen.getAllByTestId('stack-column')).toHaveLength(2);

    fireEvent.press(screen.getByTestId('board-layout'));
    fireEvent.press(screen.getByTestId('layout-list'));

    expect(screen.queryByTestId('stack-column')).toBeNull();
    expect(screen.getByTestId('list-header-s1')).toBeTruthy();
    expect(useSettingsStore.getState().boardLayout).toBe('list');
  });

  it.each(['board', 'list'] as const)('deletes a card from its trash can in the %s layout, once turned on', (boardLayout) => {
    act(() => useSettingsStore.setState({ boardLayout }));
    renderScreen();
    expect(screen.queryByTestId('card-trash-c1')).toBeNull();

    act(() => useSettingsStore.getState().setCardTrash(true));
    fireEvent.press(screen.getByTestId('card-trash-c1'));
    expect(mockCardRemove).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('card-trash-c1'));
    expect(mockCardRemove.mock.calls).toEqual([[expect.objectContaining({ id: 'c1' })]]);
  });

  it.each(['board', 'list'] as const)('shows no trash can in the %s layout of a read-only board', (boardLayout) => {
    const { useBoards } = require('../../src/database/hooks/useBoards');
    (useBoards as jest.Mock).mockReturnValue([
      { id: 'b1', accountId: 'a1', remoteId: 'B1', title: 'Team', color: null, archived: false, shared: false, canEdit: false, canManage: false, lastModified: 0 },
    ]);
    act(() => useSettingsStore.setState({ boardLayout, cardTrash: true }));
    renderScreen();
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.queryByTestId('card-trash-c1')).toBeNull();
  });

  it('shows only the chosen list as a column', () => {
    renderScreen();
    fireEvent.press(screen.getByTestId('board-filter-list'));
    fireEvent.press(screen.getAllByText('En cours')[0]);
    expect(screen.getAllByTestId('stack-column')).toHaveLength(1);
    expect(screen.queryByText('Alpha')).toBeNull();
  });

  it('opens the search on this board', () => {
    renderScreen();
    fireEvent.press(screen.getByTestId('board-search'));
    expect(require('expo-router').router.navigate).toHaveBeenCalledWith({ pathname: '/search', params: { board: 'b1' } });
  });

  it('keeps the hidden cards in place when a card is dropped in a filtered list', () => {
    const { useBoardCards } = require('../../src/database/hooks/useBoards');
    const card = (id: string, order: number, duedate: number | null) => ({
      id, stackId: 's1', boardId: 'b1', title: id, description: '', order, color: null, archived: false, doneAt: null,
      duedate, startdate: null, attachmentCount: 0, commentsCount: 0, pending: false,
    });
    const late = Date.now() - 86_400_000;
    (useBoardCards as jest.Mock).mockReturnValue([card('a', 0, late), card('hidden', 1, null), card('b', 2, late), card('c', 3, late)]);
    renderScreen();
    fireEvent.press(screen.getByTestId('board-filter-date'));
    fireEvent.press(screen.getByText('search.date.overdue'));

    act(() => capturedDragProps?.onDrop({ cardId: 'c', fromStackId: 's1', toStackId: 's1', index: 1 }));

    expect(mockCardMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }), 's1', 1, 0.5);
  });
});

it('goes back to the boards when this one no longer exists', () => {
  const { useBoardCards } = require('../../src/database/hooks/useBoards');
  (useBoardCards as jest.Mock).mockReturnValue([]);
  const { useBoards } = require('../../src/database/hooks/useBoards');
  (useBoards as jest.Mock).mockReturnValue([{ id: 'other', remoteId: 'B2', title: 'Other', canEdit: true, canManage: true }]);
  renderScreen();
  expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith('/(tabs)/boards');
});

it('goes back to the boards when the only board disappears', () => {
  const { useBoards, useBoardCards } = require('../../src/database/hooks/useBoards');
  (useBoardCards as jest.Mock).mockReturnValue([]);
  const { rerender } = renderScreen();
  expect(require('expo-router').router.dismissTo).not.toHaveBeenCalled();
  (useBoards as jest.Mock).mockReturnValue([]);
  rerender(<BoardScreen />);
  expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith('/(tabs)/boards');
});

it('does not save the board of the previous account as the last one of the new account', () => {
  const { useBoardCards } = require('../../src/database/hooks/useBoards');
  (useBoardCards as jest.Mock).mockReturnValue([]);
  act(() => useAccountStore.getState().setActiveAccountId('a2'));
  act(() => useSettingsStore.setState({ lastBoard: {} }));
  renderScreen();
  expect(useSettingsStore.getState().lastBoard).toEqual({});
});
