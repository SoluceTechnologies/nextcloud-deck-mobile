import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { Trash2 } from 'lucide-react-native';

import { ThemeWrapper } from '../../helpers/theme';
import { lightTheme } from '../../../src/theme';
import { CardTile, toCardTileCard, TRASH_OPEN_MS } from '../../../src/features/board/components/CardTile';
import { TrashOpen } from '../../../src/features/board/components/TrashOpen';

const mockUseTranslation = jest.fn(() => ({
  t: (k: string, o?: any) => (o?.count != null ? `${k}:${o.count}` : k),
}));
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => mockUseTranslation(),
}));

const data = (over: Partial<any> = {}) => ({
  card: {
    id: 'c1', title: 'Payer le loyer', color: null, duedate: null,
    attachmentCount: 0, commentsCount: 0, doneAt: null, ...over.card,
  },
  labels: over.labels ?? [],
  assignees: over.assignees ?? [],
});

function daysAgo(n: number): number {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.getTime();
}

it('toCardTileCard normalizes undefined color, duedate, and doneAt to null', () => {
  const model: any = { id: 'c1', title: 'Payer le loyer', attachmentCount: 0, commentsCount: 0 };
  expect(toCardTileCard(model)).toEqual({
    id: 'c1', title: 'Payer le loyer', color: null, duedate: null, doneAt: null,
    attachmentCount: 0, commentsCount: 0, tasks: { done: 0, total: 0 },
  });
});

it('shows the card title', () => {
  render(<CardTile data={data() as never} onPress={jest.fn()} />, { wrapper: ThemeWrapper });
  expect(screen.getByText('Payer le loyer')).toBeTruthy();
});

it('names an untitled card rather than rendering an empty row', () => {
  render(<CardTile data={data({ card: { title: '' } }) as never} onPress={jest.fn()} />, {
    wrapper: ThemeWrapper,
  });
  expect(screen.getByText('card.noTitle')).toBeTruthy();
});

it('shows a chip per label', () => {
  render(
    <CardTile
      data={data({ labels: [
        { id: 'l1', title: 'FACTURATION', color: '#ff0000' },
        { id: 'l2', title: 'URGENT', color: null },
      ] }) as never}
      onPress={jest.fn()}
    />,
    { wrapper: ThemeWrapper },
  );
  expect(screen.getByText('FACTURATION')).toBeTruthy();
  expect(screen.getByText('URGENT')).toBeTruthy();
});

it('hides the attachment and comment counters at zero', () => {
  render(<CardTile data={data() as never} onPress={jest.fn()} />, { wrapper: ThemeWrapper });
  expect(screen.queryByTestId('card-attachments')).toBeNull();
  expect(screen.queryByTestId('card-comments')).toBeNull();
});

it('shows the counters when there is something to count', () => {
  render(
    <CardTile
      data={data({ card: { attachmentCount: 2, commentsCount: 5 } }) as never}
      onPress={jest.fn()}
    />,
    { wrapper: ThemeWrapper },
  );
  expect(screen.getByText('2')).toBeTruthy();
  expect(screen.getByText('5')).toBeTruthy();
});

it('shows the overdue badge with the number of days late', () => {
  render(
    <CardTile data={data({ card: { duedate: daysAgo(7) } }) as never} onPress={jest.fn()} />,
    { wrapper: ThemeWrapper },
  );
  expect(screen.getByText('card.overdue:7')).toBeTruthy();
});

it('shows no due badge for a done card, however overdue', () => {
  render(
    <CardTile
      data={data({ card: { duedate: daysAgo(7), doneAt: Date.now() } }) as never}
      onPress={jest.fn()}
    />,
    { wrapper: ThemeWrapper },
  );
  expect(screen.queryByTestId('card-due')).toBeNull();
});

it('calls onPress when tapped', () => {
  const onPress = jest.fn();
  render(<CardTile data={data() as never} onPress={onPress} />, { wrapper: ThemeWrapper });
  fireEvent.press(screen.getByText('Payer le loyer'));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('shows a colour edge only when the card has a colour', () => {
  const { rerender } = render(<CardTile data={data() as never} onPress={jest.fn()} />, {
    wrapper: ThemeWrapper,
  });
  expect(screen.queryByTestId('card-edge')).toBeNull();

  rerender(<CardTile data={data({ card: { color: '#00ff00' } }) as never} onPress={jest.fn()} />);
  expect(screen.getByTestId('card-edge')).toHaveStyle({ backgroundColor: '#00ff00' });
});

it("washes a coloured label's pill instead of filling it solid", () => {
  render(
    <CardTile
      data={data({ labels: [{ id: 'l1', title: 'FACTURATION', color: '#ff0000' }] }) as never}
      onPress={jest.fn()}
    />,
    { wrapper: ThemeWrapper },
  );
  expect(screen.getByTestId('label-chip-l1')).toHaveStyle({ backgroundColor: '#ff00002b' });
});

it('gives a colourless label a neutral pill', () => {
  render(
    <CardTile
      data={data({ labels: [{ id: 'l2', title: 'URGENT', color: null }] }) as never}
      onPress={jest.fn()}
    />,
    { wrapper: ThemeWrapper },
  );
  expect(screen.getByTestId('label-chip-l2')).toHaveStyle({ backgroundColor: lightTheme.colors.border });
});

it('does not re-render when a new data object carries identical primitives', () => {
  const onPress = jest.fn();
  const { rerender } = render(<CardTile data={data() as never} onPress={onPress} />, {
    wrapper: ThemeWrapper,
  });
  const callsAfterMount = mockUseTranslation.mock.calls.length;

  rerender(<CardTile data={data() as never} onPress={onPress} />);

  expect(mockUseTranslation.mock.calls.length).toBe(callsAfterMount);
});

it('re-renders and shows the new title when the underlying model is mutated', () => {
  const onPress = jest.fn();
  const model: any = {
    id: 'c1', title: 'Before', color: null, duedate: null, doneAt: null,
    attachmentCount: 0, commentsCount: 0,
  };
  const { rerender } = render(
    <CardTile data={{ card: toCardTileCard(model), labels: [], assignees: [] } as never} onPress={onPress} />,
    { wrapper: ThemeWrapper },
  );

  model.title = 'After';
  rerender(
    <CardTile data={{ card: toCardTileCard(model), labels: [], assignees: [] } as never} onPress={onPress} />,
  );

  expect(screen.getByText('After')).toBeTruthy();
});

it('shows that a card is done', () => {
  render(<CardTile data={data({ card: { doneAt: 1000 } }) as never} onPress={jest.fn()} />, { wrapper: ThemeWrapper });
  expect(screen.getByTestId('card-done-mark')).toBeTruthy();
  expect(screen.getByText('Payer le loyer')).toHaveStyle({ textDecorationLine: 'line-through' });
});

it('counts the tasks of the description', () => {
  render(<CardTile data={data({ card: { tasks: { done: 9, total: 17 } } }) as never} onPress={jest.fn()} />, { wrapper: ThemeWrapper });
  expect(screen.getByText('9/17')).toBeTruthy();
});

it('toggles done from its own checkbox without opening the card', () => {
  const onPress = jest.fn();
  const onToggleDone = jest.fn();
  render(<CardTile data={data() as never} onPress={onPress} onToggleDone={onToggleDone} />, { wrapper: ThemeWrapper });
  fireEvent.press(screen.getByTestId('card-toggle-c1'));
  expect(onToggleDone).toHaveBeenCalledTimes(1);
  expect(onPress).not.toHaveBeenCalled();
});

it('lets a screen reader mark the card done, since its checkbox is inside the card', () => {
  const onToggleDone = jest.fn();
  render(<CardTile data={data() as never} onPress={jest.fn()} onToggleDone={onToggleDone} />, { wrapper: ThemeWrapper });
  const tile = screen.getAllByRole('button')[0];
  expect(tile.props.accessibilityActions).toEqual([{ name: 'toggleDone', label: 'card.markDone' }]);
  fireEvent(tile, 'accessibilityAction', { nativeEvent: { actionName: 'toggleDone' } });
  expect(onToggleDone).toHaveBeenCalled();
});

describe('the trash can', () => {
  const setup = () => {
    const onPress = jest.fn();
    const onDelete = jest.fn();
    render(<CardTile data={data() as never} onPress={onPress} onDelete={onDelete} />, { wrapper: ThemeWrapper });
    return { onPress, onDelete };
  };
  const tapTrash = () => fireEvent.press(screen.getByTestId('card-trash-c1'));

  it('is absent unless the card can be deleted from its tile', () => {
    render(<CardTile data={data() as never} onPress={jest.fn()} />, { wrapper: ThemeWrapper });
    expect(screen.queryByTestId('card-trash-c1')).toBeNull();
  });

  it('opens on the first tap and deletes on the second, without opening the card', () => {
    const { onPress, onDelete } = setup();
    expect(screen.UNSAFE_getByType(Trash2)).toBeTruthy();
    tapTrash();
    expect(screen.UNSAFE_getByType(TrashOpen)).toBeTruthy();
    expect(screen.getByLabelText('card.confirmDelete: Payer le loyer')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    tapTrash();
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('closes by itself, so that a later tap does not delete', () => {
    jest.useFakeTimers();
    const { onDelete } = setup();
    tapTrash();
    act(() => jest.advanceTimersByTime(TRASH_OPEN_MS));
    expect(screen.UNSAFE_getByType(Trash2)).toBeTruthy();
    tapTrash();
    expect(onDelete).not.toHaveBeenCalled();
    screen.unmount();
    jest.useRealTimers();
  });

  it('asks a screen reader for the same two steps', () => {
    const { onDelete } = setup();
    const tile = () => screen.getAllByRole('button')[0];
    const activate = () => fireEvent(tile(), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    expect(tile().props.accessibilityActions).toEqual([{ name: 'delete', label: 'card.menu.delete' }]);
    activate();
    expect(tile().props.accessibilityActions).toEqual([{ name: 'delete', label: 'card.confirmDelete' }]);
    expect(onDelete).not.toHaveBeenCalled();
    activate();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
