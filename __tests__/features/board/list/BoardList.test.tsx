import { FlatList, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { DragProvider } from '@/features/board/dnd/DragContext';
import { BoardList } from '@/features/board/list/BoardList';
import { ThemeWrapper } from '../../../helpers/theme';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string, options?: { title?: string }) => (options?.title ? `${key}:${options.title}` : key) }),
}));

const tile = (id: string, doneAt: number | null = null) => ({
  card: { id, title: id, color: null, duedate: null, doneAt, attachmentCount: 0, commentsCount: 0 },
  labels: [],
  assignees: [],
});
const stacks = [{ id: 's1', title: 'To do' }, { id: 's2', title: 'Doing' }];

function renderList(over: Partial<React.ComponentProps<typeof BoardList>> = {}) {
  const props = {
    stacks,
    cardsByStack: new Map([['s1', [tile('Alpha'), tile('Beta', 1000)]]]),
    filtered: false,
    draggable: true,
    bottomInset: 0,
    empty: <Text>empty</Text>,
    onOpenCard: jest.fn(),
    onToggleDone: jest.fn(),
    onAddCard: jest.fn(),
    onOpenMenu: jest.fn(),
    onAddList: jest.fn(),
    ...over,
  };
  render(
    <DragProvider enabled onDrop={jest.fn()}>
      <BoardList {...props} />
    </DragProvider>,
    { wrapper: ThemeWrapper },
  );
  return props;
}

it('shows every list with its cards, and an empty list too', () => {
  renderList();
  expect(['To do', 'Doing', 'Alpha', 'Beta'].map((text) => Boolean(screen.getByText(text)))).toEqual([true, true, true, true]);
});

it('folds a list and keeps its count', () => {
  renderList();
  fireEvent.press(screen.getByTestId('list-header-s1'));
  expect(screen.queryByText('Alpha')).toBeNull();
  expect(screen.getByText('2')).toBeTruthy();
  fireEvent.press(screen.getByTestId('list-header-s1'));
  expect(screen.getByText('Alpha')).toBeTruthy();
});

it('opens a card, and marks it done from its checkbox', () => {
  const { onOpenCard, onToggleDone } = renderList();
  fireEvent.press(screen.getByText('Alpha'));
  fireEvent.press(screen.getByTestId('card-toggle-Alpha'));
  expect(onOpenCard).toHaveBeenCalledWith('Alpha');
  expect(onToggleDone).toHaveBeenCalledWith('Alpha');
});

it('adds a card to a list and opens its menu', () => {
  const { onAddCard, onOpenMenu } = renderList();
  fireEvent.press(screen.getByLabelText('board.addCardTo:Doing'));
  fireEvent.press(screen.getByLabelText('board.actionsFor:Doing'));
  expect(onAddCard).toHaveBeenCalledWith('s2');
  expect(onOpenMenu).toHaveBeenCalledWith('s2');
});

it('hides the lists without a match while filtering, and says when nothing matches', () => {
  renderList({ filtered: true });
  expect(screen.queryByText('Doing')).toBeNull();
  screen.unmount();
  renderList({ filtered: true, cardsByStack: new Map() });
  expect(screen.getByText('empty')).toBeTruthy();
});

it('offers no change on a read-only board', () => {
  renderList({ draggable: false, onToggleDone: undefined, onAddCard: undefined, onOpenMenu: undefined, onAddList: undefined });
  expect(screen.queryByTestId('card-toggle-Alpha')).toBeNull();
  expect(screen.queryByLabelText('board.addCardTo:Doing')).toBeNull();
  expect(screen.queryByText('board.addList')).toBeNull();
});

it('stays on the start list while cards grow above it, until the user touches the list', () => {
  const scrollToIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
  renderList({ initialStackId: 's2' });
  const list = screen.getByTestId('board-list');
  fireEvent(list, 'contentSizeChange', 400, 900);
  fireEvent(list, 'contentSizeChange', 400, 1200);
  expect(scrollToIndex.mock.calls.map(([args]) => args.index)).toEqual([3, 3]);
  fireEvent(list, 'touchStart');
  fireEvent(list, 'contentSizeChange', 400, 1300);
  expect(scrollToIndex).toHaveBeenCalledTimes(2);
  scrollToIndex.mockRestore();
});

it.each(['scrollBeginDrag', 'time'])('lets go of the start list without a touch, on %s', (how) => {
  jest.useFakeTimers();
  const scrollToIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
  renderList({ initialStackId: 's2' });
  const list = screen.getByTestId('board-list');
  if (how === 'time') jest.advanceTimersByTime(2000);
  else fireEvent(list, 'scrollBeginDrag');
  fireEvent(list, 'contentSizeChange', 400, 900);
  expect(scrollToIndex).not.toHaveBeenCalled();
  scrollToIndex.mockRestore();
  jest.useRealTimers();
});
