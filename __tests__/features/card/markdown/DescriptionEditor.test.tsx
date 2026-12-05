import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ThemeWrapper } from '../../../helpers/theme';
import { DescriptionEditor } from '../../../../src/features/card/markdown/DescriptionEditor';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (k: string) => k }),
}));

jest.mock('react-native-enriched-markdown', () => require('react-native-enriched-markdown/jest'));

const renderEditor = (props: Partial<React.ComponentProps<typeof DescriptionEditor>> = {}) => {
  const all = { markdown: '', onSave: jest.fn(), onToggleTask: jest.fn(), ...props };
  const utils = render(<DescriptionEditor {...all} />, { wrapper: ThemeWrapper });
  return { ...utils, ...all };
};

const editor = () => screen.getByTestId('rich-editor');

function type(text: string) {
  fireEvent(editor(), 'focus');
  fireEvent.changeText(editor(), text);
}

it('edits supported content in place, without opening anything', () => {
  renderEditor({ markdown: '**bold**' });
  expect(editor().props.value).toBe('**bold**');
  expect(screen.queryByTestId('raw-editor')).toBeNull();
  expect(screen.queryByTestId('md-bold')).toBeNull();
});

it('shows the formatting toolbar while the description is being edited', () => {
  renderEditor();
  fireEvent(editor(), 'focus');
  for (const id of [
    'bold', 'italic', 'strike', 'h1', 'h2', 'h3', 'ul', 'ol', 'indent', 'outdent',
    'task', 'quote', 'codeBlock', 'link',
  ]) {
    expect(screen.getByTestId(`md-${id}`)).toBeTruthy();
  }
  expect(screen.queryByTestId('md-code')).toBeNull();
  expect(screen.getByTestId('description-done')).toBeTruthy();
});

it('saves the edited markdown when editing ends', () => {
  const { onSave } = renderEditor({ markdown: 'before' });
  type('after');
  fireEvent(editor(), 'blur');
  expect(onSave).toHaveBeenCalledWith('after');
  expect(screen.queryByTestId('md-bold')).toBeNull();
});

it('does not save when nothing changed', () => {
  const { onSave } = renderEditor({ markdown: 'same' });
  fireEvent(editor(), 'focus');
  fireEvent(editor(), 'blur');
  type('same');
  fireEvent(editor(), 'blur');
  expect(onSave).not.toHaveBeenCalled();
});

it('saves an edit still in progress when the card is left', () => {
  const { onSave, unmount } = renderEditor({ markdown: 'before' });
  type('after');
  unmount();
  expect(onSave).toHaveBeenCalledWith('after');
});

it('shows a newer description from the server when it is not being edited', () => {
  const { rerender, onSave, onToggleTask } = renderEditor({ markdown: 'v1' });
  rerender(<DescriptionEditor markdown="v2" onSave={onSave} onToggleTask={onToggleTask} />);
  expect(editor().props.value).toBe('v2');
});

it('keeps what the user is typing when the server sends a newer description', () => {
  const { rerender, onSave, onToggleTask } = renderEditor({ markdown: 'v1' });
  type('mine');
  rerender(<DescriptionEditor markdown="v2" onSave={onSave} onToggleTask={onToggleTask} />);
  expect(editor().props.value).toBe('mine');
});

it('renders content the rich editor cannot hold, so its checkboxes stay tappable', () => {
  renderEditor({ markdown: '- [ ] a' });
  expect(screen.getByTestId('description-markdown')).toBeTruthy();
  expect(screen.queryByTestId('rich-editor')).toBeNull();
});

it('edits that content as Markdown in place and saves it when done', () => {
  const { onSave } = renderEditor({ markdown: '```\ncode\n```' });
  fireEvent.press(screen.getByTestId('description-edit'));

  expect(screen.getByText('card.rawEditorNotice')).toBeTruthy();
  expect(screen.getByTestId('raw-editor').props.value).toBe('```\ncode\n```');

  fireEvent.changeText(screen.getByTestId('raw-editor'), '```\nmore\n```');
  fireEvent.press(screen.getByTestId('description-done'));

  expect(onSave).toHaveBeenCalledWith('```\nmore\n```');
  expect(screen.queryByTestId('raw-editor')).toBeNull();
});

it('switches to Markdown with a checklist item when the rich editor cannot hold one', async () => {
  renderEditor({ markdown: 'Intro' });
  type('Intro');
  await act(async () => {
    fireEvent.press(screen.getByTestId('md-task'));
  });

  await waitFor(() => expect(screen.getByTestId('raw-editor')).toBeTruthy());
  expect(screen.getByTestId('raw-editor').props.value).toBe('Intro\n\n- [ ] ');
  expect(screen.queryByTestId('rich-editor')).toBeNull();
});
