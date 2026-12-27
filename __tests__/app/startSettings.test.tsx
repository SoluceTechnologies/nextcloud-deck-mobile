import { act, fireEvent, render, screen } from '@testing-library/react-native';

import StartScreenSettings from '../../app/(tabs)/settings/start';
import { useAccountStore } from '../../src/stores/accountStore';
import { useSettingsStore } from '../../src/stores/settingsStore';
import { ThemeWrapper } from '../helpers/theme';

jest.mock('../../src/database/hooks/useBoards', () => ({
  useBoards: jest.fn(() => [{ id: 'b1', title: 'Team', canEdit: false }]),
  useBoardCards: jest.fn(() => []),
}));
jest.mock('../../src/database/hooks/useBoardContent', () => ({
  useBoardStacks: jest.fn((_account: string, board: string | null) => (board ? [{ id: 's1', title: 'Doing' }] : [])),
}));
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => ({ back: jest.fn() }),
}));

beforeEach(() => {
  act(() => useAccountStore.getState().setActiveAccountId('a1'));
  act(() => useSettingsStore.setState({ startScreen: {} }));
  render(<StartScreenSettings />, { wrapper: ThemeWrapper });
});

it('remembers the choice for this account only', () => {
  fireEvent.press(screen.getByTestId('start-last'));
  expect(useSettingsStore.getState().startScreen).toEqual({ a1: { kind: 'last' } });
});

it('picks a board and a list, even on a read-only board', () => {
  fireEvent.press(screen.getByTestId('start-board'));
  fireEvent.press(screen.getByText('Team'));
  fireEvent.press(screen.getByText('Doing'));
  expect(useSettingsStore.getState().startScreen.a1).toEqual({ kind: 'board', boardId: 'b1', stackId: 's1' });
  expect(screen.getByText('Team › Doing')).toBeTruthy();
});
