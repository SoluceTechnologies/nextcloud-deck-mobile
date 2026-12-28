import { fireEvent, render, screen } from '@testing-library/react-native';

import { BoardToolbar } from '@/features/board/components/BoardToolbar';
import { ThemeWrapper } from '../../helpers/theme';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const options = {
  assigned: [{ value: 'ann', label: 'Ann' }],
  tag: [],
  date: [{ value: 'overdue', label: 'Overdue' }],
  list: [{ value: 's1', label: 'To do', color: '#fff' }],
};

function renderToolbar(over: Partial<React.ComponentProps<typeof BoardToolbar>> = {}) {
  const props = {
    layout: 'board' as const,
    onLayoutChange: jest.fn(),
    filters: {},
    onFiltersChange: jest.fn(),
    options,
    undatedCards: [{ id: 'c1', title: 'Someday' }],
    onOpenCard: jest.fn(),
    onSearch: jest.fn(),
    ...over,
  };
  render(<BoardToolbar {...props} />, { wrapper: ThemeWrapper });
  return props;
}

it('switches between List, Board and Gantt', () => {
  const { onLayoutChange } = renderToolbar();
  fireEvent.press(screen.getByTestId('board-layout'));
  fireEvent.press(screen.getByTestId('layout-gantt'));
  expect(onLayoutChange).toHaveBeenCalledWith('gantt');
});

it('sets a filter from its sheet and hides a filter that has no value to offer', () => {
  const { onFiltersChange } = renderToolbar();
  expect(screen.queryByTestId('board-filter-tag')).toBeNull();
  fireEvent.press(screen.getByTestId('board-filter-assigned'));
  fireEvent.press(screen.getByText('Ann'));
  expect(onFiltersChange).toHaveBeenCalledWith({ assigned: 'ann' });
});

it('removes an active filter in one tap', () => {
  const { onFiltersChange } = renderToolbar({ filters: { assigned: 'ann' } });
  fireEvent.press(screen.getByTestId('board-filter-assigned'));
  expect(onFiltersChange).toHaveBeenCalledWith({ assigned: undefined });
});

it('clears everything once two filters are active', () => {
  const { onFiltersChange } = renderToolbar({ filters: { assigned: 'ann', list: 's1' } });
  fireEvent.press(screen.getByTestId('board-clear'));
  expect(onFiltersChange).toHaveBeenCalledWith({});
});

it('lists the cards without dates only in the Gantt layout', () => {
  renderToolbar();
  expect(screen.queryByTestId('board-undated')).toBeNull();
  screen.unmount();
  const { onOpenCard } = renderToolbar({ layout: 'gantt' });
  fireEvent.press(screen.getByTestId('board-undated'));
  fireEvent.press(screen.getByText('Someday'));
  expect(onOpenCard).toHaveBeenCalledWith('c1');
});

it('hands the search over', () => {
  const { onSearch } = renderToolbar();
  fireEvent.press(screen.getByTestId('board-search'));
  expect(onSearch).toHaveBeenCalledTimes(1);
});
