import { useRef } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { State, type PanGesture } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { GanttView } from '@/features/board/gantt/GanttView';
import { ThemeWrapper } from '../../../helpers/theme';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const DAY = 86_400_000;
const noon = new Date().setHours(12, 0, 0, 0);
const card: any = { id: 'c1', stackId: 's1', title: 'Write the press kit', startdate: noon, duedate: noon + 6 * DAY, doneAt: null };

function renderGantt(over: Partial<React.ComponentProps<typeof GanttView>> = {}) {
  const props = {
    cards: [card],
    stacks: [{ id: 's1', title: 'To do' }],
    assigneesByCard: new Map(),
    scale: 'week' as const,
    viewport: 402,
    wide: false,
    bottomInset: 0,
    empty: <Text>empty</Text>,
    onScaleChange: jest.fn(),
    onOpenCard: jest.fn(),
    onMoveDates: jest.fn(),
    ...over,
  };
  render(<GanttView {...props} />, { wrapper: ThemeWrapper });
  return props;
}

it('opens a card from its bar', () => {
  const { onOpenCard } = renderGantt();
  fireEvent.press(screen.getByTestId('gantt-bar-c1'));
  expect(onOpenCard).toHaveBeenCalledWith('c1');
});

it('moves a card by a day with a screen reader', () => {
  const { onMoveDates } = renderGantt();
  fireEvent(screen.getByTestId('gantt-bar-c1'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  const [moved, dates] = (onMoveDates as jest.Mock).mock.calls[0];
  expect(moved).toBe(card);
  expect(new Date(dates.duedate).getDate()).toBe(new Date(noon + 7 * DAY).getDate());
});

it('shows no handle and no move action on a read-only board', () => {
  renderGantt({ onMoveDates: undefined });
  expect(screen.queryByTestId('gantt-handle-c1')).toBeNull();
  expect(screen.getByTestId('gantt-bar-c1').props.accessibilityActions).toBeUndefined();
});

it('changes the time scale', () => {
  const { onScaleChange } = renderGantt();
  fireEvent.press(screen.getByLabelText('gantt.scale: gantt.week'));
  fireEvent.press(screen.getByText('gantt.month'));
  expect(onScaleChange).toHaveBeenCalledWith('month');
});

it('shows the empty state without any dated card', () => {
  renderGantt({ cards: [] });
  expect(screen.getByText('empty')).toBeTruthy();
});

it('shows a card renamed or done elsewhere, though its record is the same object', () => {
  jest.spyOn(Reanimated, 'useSharedValue').mockImplementation((initial: any) => useRef({ value: initial } as any).current);
  const live = { ...card };
  const props = {
    stacks: [{ id: 's1', title: 'To do' }], assigneesByCard: new Map(), scale: 'week' as const, viewport: 402, wide: false,
    bottomInset: 0, empty: <Text>empty</Text>, onScaleChange: jest.fn(), onOpenCard: jest.fn(), onMoveDates: jest.fn(),
  };
  const { rerender } = render(<GanttView {...props} cards={[live]} />, { wrapper: ThemeWrapper });
  live.title = 'Renamed';
  rerender(<GanttView {...props} cards={[live]} />);
  expect(screen.getByText('Renamed')).toBeTruthy();
});

it('comes back to the same dates once a filter without result is removed', () => {
  const scrollTo = jest.spyOn(ScrollView.prototype as any, 'scrollTo').mockImplementation(() => undefined);
  jest.useFakeTimers();
  const props = {
    stacks: [{ id: 's1', title: 'To do' }], assigneesByCard: new Map(), scale: 'week' as const, viewport: 402, wide: false,
    bottomInset: 0, empty: <Text>empty</Text>, onScaleChange: jest.fn(), onOpenCard: jest.fn(),
  };
  const { rerender } = render(<GanttView {...props} cards={[card]} />, { wrapper: ThemeWrapper });
  jest.runAllTimers();
  rerender(<GanttView {...props} cards={[]} />);
  jest.runAllTimers();
  const before = scrollTo.mock.calls.length;
  rerender(<GanttView {...props} cards={[card]} />);
  jest.runAllTimers();
  jest.useRealTimers();
  expect(scrollTo.mock.calls.length).toBe(before + 1);
  scrollTo.mockRestore();
});

it('draws only the dates around the window, even for a card dated decades away', () => {
  renderGantt({ scale: 'day', cards: [{ ...card, duedate: noon + 20_000 * DAY }] });
  expect(screen.getAllByTestId('gantt-tick').length).toBeLessThan(60);
});

it('resizes when a long press starts on the handle, and moves from anywhere else', () => {
  const width = 7 * (402 / 42);
  const { onMoveDates } = renderGantt();
  const press = (x: number) =>
    fireGestureHandler<PanGesture>(getByGestureTestId('gantt-move-c1'), [
      { state: State.BEGAN, x },
      { state: State.ACTIVE, x, translationX: 0 },
      { translationX: 2 * (402 / 42) },
      { state: State.END },
    ]);
  press(width - 5);
  press(10);
  const [resized, moved] = (onMoveDates as jest.Mock).mock.calls.map(([, dates]) => Object.keys(dates).sort());
  expect(resized).toEqual(['duedate']);
  expect(moved).toContain('startdate');
});

it('keeps a quick resize when the long press of the bar gives up during it', () => {
  jest.spyOn(Reanimated, 'useSharedValue').mockImplementation((initial: any) => useRef({ value: initial } as any).current);
  const { onMoveDates } = renderGantt();
  const callbacks = (id: string) => (getByGestureTestId(id) as any).handlers;
  const grow = callbacks('gantt-grow-c1');
  const move = callbacks('gantt-move-c1');
  act(() => {
    grow.onStart({});
    grow.onUpdate({ translationX: 2 * (402 / 42) });
    move.onFinalize({}, false);
    grow.onEnd({}, true);
    grow.onFinalize({}, true);
  });
  expect(onMoveDates).toHaveBeenCalledTimes(1);
  expect(Object.keys((onMoveDates as jest.Mock).mock.calls[0][1])).toEqual(['duedate']);
});

it('gives each day its own column, with the weekday above the number', () => {
  renderGantt({ scale: 'day' });
  const [first, second] = screen.getAllByTestId('gantt-tick').map((tick) => ({
    text: tick.props.children, style: StyleSheet.flatten(tick.props.style),
  }));
  expect(first.text).toMatch(/^\S+\n\d+$/);
  expect(first.style.width).toBeCloseTo(402 / 10);
  expect(second.style.left - first.style.left).toBeCloseTo(first.style.width as number);
});
