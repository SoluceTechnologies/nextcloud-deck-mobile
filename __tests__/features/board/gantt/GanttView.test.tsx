import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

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
