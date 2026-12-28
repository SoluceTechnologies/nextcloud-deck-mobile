import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { Button, IconButton, ScreenHeader } from '@/ui/components';
import { isLargeWindow } from '@/utils/device';
import { ThemeWrapper } from '../helpers/theme';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));

it('announces buttons as buttons, and disabled ones as disabled', () => {
  render(
    <>
      <Button title="Save" disabled />
      <IconButton accessibilityLabel="Send"><Text>x</Text></IconButton>
    </>,
    { wrapper: ThemeWrapper },
  );
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
});

it('names the back button', () => {
  render(<ScreenHeader title="Sync" onBack={jest.fn()} />, { wrapper: ThemeWrapper });
  expect(screen.getByRole('button', { name: 'common.back' })).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Sync' })).toBeTruthy();
});

it('treats an unfolded phone like a tablet, and a folded one like a phone', () => {
  expect(isLargeWindow({ width: 402, height: 874 })).toBe(false);
  expect(isLargeWindow({ width: 874, height: 402 })).toBe(false);
  expect(isLargeWindow({ width: 744, height: 1133 })).toBe(true);
});

it('keeps the name of a button while it is busy and after', () => {
  const { rerender } = render(<Button title="Log in" loading />, { wrapper: ThemeWrapper });
  expect(screen.getByRole('button', { name: 'Log in', busy: true })).toBeTruthy();
  rerender(<Button title="Log in" />);
  expect(screen.getByRole('button').props.accessibilityLabel).toBe('Log in');
});
