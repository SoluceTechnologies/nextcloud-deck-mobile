import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { ThemeWrapper } from '../helpers/theme';
import { useAccountStore } from '../../src/stores/accountStore';
import { DECK_PALETTE } from '../../src/features/board/palette';
import CardDetailScreen from '../../app/card/[id]';

jest.mock('../../src/services/deck/attachments', () => ({
  downloadAttachment: jest.fn(async () => undefined),
  deleteAttachment: jest.fn(async () => undefined),
}));
jest.mock('../../src/database/DatabaseProvider', () => ({ useDatabase: () => ({ batch: jest.fn(async () => undefined) }) }));
jest.mock('../../src/database/utils/safeTransaction', () => ({ safeWrite: (_db: unknown, work: () => unknown) => work() }));

let mockOnTaskListItemPress: ((e: { index: number; checked: boolean; text: string }) => void) | null = null;

jest.mock('react-native-enriched-markdown', () => {
  const actual = require('react-native-enriched-markdown/jest');
  return {
    ...actual,
    EnrichedMarkdownText: (props: any) => {
      mockOnTaskListItemPress = props.onTaskListItemPress ?? null;
      const ActualText = actual.EnrichedMarkdownText;
      return <ActualText {...props} />;
    },
  };
});

function fireTaskPress(e: { index: number; checked: boolean; text: string }) {
  act(() => {
    mockOnTaskListItemPress?.(e);
  });
}

jest.mock('../../src/database/hooks/useCard', () => ({
  useCard: jest.fn(),
}));

jest.mock('../../src/database/hooks/useBoards', () => ({
  useBoards: jest.fn(() => [{ id: 'b1', title: 'Finance & Juridique', remoteId: 'B1' }]),
  useBoardCards: jest.fn(() => []),
  useAccountCards: jest.fn(() => []),
}));

jest.mock('../../src/database/hooks/useBoardContent', () => ({
  useBoardStacks: jest.fn(() => [{ id: 's1', title: 'En cours', remoteId: 'S1' }]),
}));

jest.mock('../../src/database/hooks/useCardRelations', () => ({
  useBoardLabels: jest.fn(() => []),
  useCardLabels: jest.fn(() => []),
  useCardAssignees: jest.fn(() => []),
}));

jest.mock('../../src/database/hooks/useCardDetail', () => ({
  useCardComments: jest.fn(() => []),
  useCardAttachments: jest.fn(() => []),
}));

jest.mock('../../src/features/card/hooks/useCardDetailSync', () => ({
  useCardDetailSync: jest.fn(() => ({ hasMore: false, loadMore: jest.fn(), refresh: jest.fn(), loading: false })),
}));

jest.mock('../../src/hooks/useAccounts', () => ({
  useActiveAccount: jest.fn(() => null),
}));

const mockCardActions = {
  create: jest.fn(() => Promise.resolve()),
  setDone: jest.fn(() => Promise.resolve()),
  patch: jest.fn(() => Promise.resolve()),
  setArchived: jest.fn(() => Promise.resolve()),
  remove: jest.fn(() => Promise.resolve()),
  move: jest.fn(() => Promise.resolve()),
  clone: jest.fn(() => Promise.resolve()),
  addLabel: jest.fn(() => Promise.resolve()),
  removeLabel: jest.fn(() => Promise.resolve()),
  createLabel: jest.fn(() => Promise.resolve('new-label-id')),
  assignUser: jest.fn(() => Promise.resolve()),
  unassignUser: jest.fn(() => Promise.resolve()),
  addDependency: jest.fn(() => Promise.resolve()),
  removeDependency: jest.fn(() => Promise.resolve()),
  addComment: jest.fn(() => Promise.resolve()),
};
jest.mock('../../src/features/board/hooks/useCardActions', () => ({
  useCardActions: () => mockCardActions,
}));

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (k: string, o?: any) => (o?.count != null ? `${k}:${o.count}` : k) }),
}));

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('expo-router', () => {
  const router = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
  return {
    ...jest.requireActual('expo-router'),
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({ id: 'c1' }),
  };
});

function mockCard(over: any = {}) {
  const { useCard } = require('../../src/database/hooks/useCard');
  const card = {
    id: 'c1',
    boardId: 'b1',
    stackId: 's1',
    title: 'Payer le loyer',
    remoteId: '7',
    doneAt: null,
    duedate: null,
    startdate: null,
    color: null,
    description: '',
    archived: false,
    ...over,
  };
  (useCard as jest.Mock).mockReturnValue(card);
  return card;
}

function requireCardActionsMock() {
  return mockCardActions;
}

function daysAgo(n: number): number {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.getTime();
}

const renderScreen = () => render(<CardDetailScreen />, { wrapper: ThemeWrapper });

beforeEach(() => {
  jest.clearAllMocks();
  mockCard();
  const { useCardLabels, useCardAssignees } = require('../../src/database/hooks/useCardRelations');
  (useCardLabels as jest.Mock).mockReturnValue([]);
  (useCardAssignees as jest.Mock).mockReturnValue([]);
  const { useAccountCards } = require('../../src/database/hooks/useBoards');
  (useAccountCards as jest.Mock).mockReturnValue([]);
  const { useCardComments, useCardAttachments } = require('../../src/database/hooks/useCardDetail');
  (useCardComments as jest.Mock).mockReturnValue([]);
  (useCardAttachments as jest.Mock).mockReturnValue([]);
  const { useActiveAccount } = require('../../src/hooks/useAccounts');
  (useActiveAccount as jest.Mock).mockReturnValue(null);
  act(() => useAccountStore.getState().setActiveAccountId('a1'));
});

it('shows the card title exactly once, as text', () => {
  renderScreen();
  expect(screen.getAllByText('Payer le loyer')).toHaveLength(1);
  expect(screen.queryByTestId('card-title-input')).toBeNull();
});

it('turns the title into an input when tapped', () => {
  renderScreen();
  fireEvent.press(screen.getByTestId('card-title'));
  expect(screen.getByDisplayValue('Payer le loyer')).toBeTruthy();
});

it('shows the board and list as the identity subtitle', () => {
  renderScreen();
  expect(screen.getByText('Finance & Juridique · En cours')).toBeTruthy();
});

it('says the card is gone rather than rendering a stale one', () => {
  const { useCard } = require('../../src/database/hooks/useCard');
  (useCard as jest.Mock).mockReturnValue(null);
  renderScreen();

  expect(screen.getByText('card.deleted')).toBeTruthy();
  expect(screen.queryByText('card.markDone')).toBeNull();
});

it('closes on the × control', () => {
  const { router } = require('expo-router');
  renderScreen();
  fireEvent.press(screen.getByTestId('card-close'));
  expect(router.back).toHaveBeenCalled();
});

it('commits a title edit through the card actions, trimmed', () => {
  const { patch } = requireCardActionsMock();
  renderScreen();

  fireEvent.press(screen.getByTestId('card-title'));
  fireEvent.changeText(screen.getByTestId('card-title-input'), '  Renamed  ');
  fireEvent(screen.getByTestId('card-title-input'), 'blur');

  expect(patch).toHaveBeenCalledWith(expect.anything(), { title: 'Renamed' });
});

it('does not commit an empty title', () => {
  const { patch } = requireCardActionsMock();
  renderScreen();

  fireEvent.press(screen.getByTestId('card-title'));
  fireEvent.changeText(screen.getByTestId('card-title-input'), '   ');
  fireEvent(screen.getByTestId('card-title-input'), 'blur');

  expect(patch).not.toHaveBeenCalled();
});

it('does not commit when the title is unchanged', () => {
  const { patch } = requireCardActionsMock();
  renderScreen();
  fireEvent.press(screen.getByTestId('card-title'));
  fireEvent(screen.getByTestId('card-title-input'), 'blur');
  expect(patch).not.toHaveBeenCalled();
});

it('does not revert a remote rename on an untouched blur after a focused pull', () => {
  const { patch } = requireCardActionsMock();
  mockCard({ title: 'Old' });
  const { rerender } = renderScreen();

  fireEvent.press(screen.getByTestId('card-title'));
  fireEvent(screen.getByTestId('card-title-input'), 'focus');

  mockCard({ title: 'New' });
  rerender(<CardDetailScreen />);

  fireEvent(screen.getByTestId('card-title-input'), 'blur');

  expect(patch).not.toHaveBeenCalled();
});

it('toggles done through the card actions', () => {
  const { setDone } = requireCardActionsMock();
  renderScreen();
  fireEvent.press(screen.getByText('card.markDone'));
  expect(setDone).toHaveBeenCalledWith(expect.anything(), true);
});

it('offers to un-mark a card that is already done', () => {
  mockCard({ doneAt: 1757000000000 });
  renderScreen();
  expect(screen.getByText('card.markNotDone')).toBeTruthy();
});

it('renders the done checkbox in the state the card is actually in', () => {
  renderScreen();
  expect(screen.getByTestId('card-done')).toHaveAccessibilityState({ checked: false });

  mockCard({ doneAt: 1757000000000 });
  renderScreen();
  expect(screen.getByTestId('card-done')).toHaveAccessibilityState({ checked: true });
});

it('toggles done from the checkbox as well as the row', () => {
  const { setDone } = requireCardActionsMock();
  renderScreen();
  fireEvent.press(screen.getByTestId('card-done'));
  expect(setDone).toHaveBeenCalledWith(expect.anything(), true);
});

it('shows the overdue line for a late card', () => {
  mockCard({ duedate: daysAgo(7), doneAt: null });
  renderScreen();
  expect(screen.getByText(/card.overdue/)).toBeTruthy();
});

it('shows no overdue line once the card is done', () => {
  mockCard({ duedate: daysAgo(7), doneAt: Date.now() });
  renderScreen();
  expect(screen.queryByText(/card.overdue/)).toBeNull();
});

it('opens the colour sheet from the colour row', () => {
  renderScreen();
  fireEvent.press(screen.getByText('card.color'));
  expect(screen.getByText('card.clearColor')).toBeTruthy();
});

it('commits a chosen swatch through the card actions', () => {
  const { patch } = requireCardActionsMock();
  renderScreen();
  fireEvent.press(screen.getByText('card.color'));
  fireEvent.press(screen.getByTestId(`color-swatch-${DECK_PALETTE[0]}`));
  expect(patch).toHaveBeenCalledWith(expect.anything(), { color: DECK_PALETTE[0] });
});

it('lists the card labels as the labels row subtitle', () => {
  const { useCardLabels } = require('../../src/database/hooks/useCardRelations');
  (useCardLabels as jest.Mock).mockReturnValue([
    { id: 'l1', title: 'FACTURATION' },
    { id: 'l2', title: 'URGENT' },
  ]);
  renderScreen();
  expect(screen.getByText('FACTURATION, URGENT')).toBeTruthy();
});

it('shows the empty label when the card has no labels', () => {
  renderScreen();
  expect(screen.getByText('card.noLabels')).toBeTruthy();
});

it('lists the card assignees as the assignees row subtitle', () => {
  const { useCardAssignees } = require('../../src/database/hooks/useCardRelations');
  (useCardAssignees as jest.Mock).mockReturnValue([
    { participant: 'alice', displayName: 'Alice', assigneeType: 0 },
    { participant: 'devs', displayName: 'Devs', assigneeType: 1 },
  ]);
  renderScreen();
  expect(screen.getByText('Alice, Devs')).toBeTruthy();
});

it('shows the empty assignees label when the card has no assignees', () => {
  renderScreen();
  expect(screen.getByText('card.noAssignees')).toBeTruthy();
});

it('opens the card menu from the … button', () => {
  renderScreen();
  fireEvent.press(screen.getByTestId('card-menu'));
  expect(screen.getByText('card.menu.move')).toBeTruthy();
});

it('archives the card and leaves the screen, rather than stranding the user on a card that just left the board', () => {
  const { setArchived } = requireCardActionsMock();
  const { router } = require('expo-router');
  renderScreen();

  fireEvent.press(screen.getByTestId('card-menu'));
  fireEvent.press(screen.getByText('card.menu.archive'));

  expect(setArchived).toHaveBeenCalledWith(expect.anything(), true);
  expect(router.back).toHaveBeenCalled();
});

it('lists the resolved dependency titles as the dependencies row subtitle', () => {
  mockCard({ dependentCardsJson: JSON.stringify(['9', '42']) });
  const { useAccountCards } = require('../../src/database/hooks/useBoards');
  (useAccountCards as jest.Mock).mockReturnValue([{ id: 'c9', remoteId: '9', title: 'Nine' }]);
  renderScreen();
  expect(screen.getByText('Nine, #42')).toBeTruthy();
});

it('shows the empty dependencies label when the card has no dependencies', () => {
  renderScreen();
  expect(screen.getByText('card.noDependencies')).toBeTruthy();
});

it('commits a task toggle in the description through the card actions', () => {
  const { patch } = requireCardActionsMock();
  mockCard({ description: '- [ ] a' });
  renderScreen();

  fireTaskPress({ index: 0, checked: true, text: 'a' });

  expect(patch).toHaveBeenCalledWith(expect.anything(), { description: '- [x] a' });
});

it('edits the description in place and saves it through the card actions', () => {
  const { patch } = requireCardActionsMock();
  renderScreen();

  const editor = screen.getByTestId('rich-editor');
  fireEvent(editor, 'focus');
  fireEvent.changeText(editor, 'New notes');
  fireEvent(editor, 'blur');

  expect(patch).toHaveBeenCalledWith(expect.anything(), { description: 'New notes' });
});

it('renders the comments section with the observed comments', () => {
  const { useCardComments } = require('../../src/database/hooks/useCardDetail');
  (useCardComments as jest.Mock).mockReturnValue([
    { id: 'k1', remoteId: 'r1', message: 'Hello there', actorId: 'alice', actorDisplayName: 'Alice', createdAt: 1000 },
  ]);
  renderScreen();
  expect(screen.getByText('Hello there')).toBeTruthy();
});

it('submits a new comment through the card actions', () => {
  const { addComment } = requireCardActionsMock();
  renderScreen();

  fireEvent.changeText(screen.getByTestId('comment-input'), 'hello');
  fireEvent.press(screen.getByTestId('comment-send'));

  expect(addComment).toHaveBeenCalledWith(expect.anything(), 'hello', null);
});

it('renders the attachments section with the observed attachments', () => {
  const { useCardAttachments } = require('../../src/database/hooks/useCardDetail');
  (useCardAttachments as jest.Mock).mockReturnValue([
    {
      id: 'f1',
      remoteId: '3',
      attachmentType: 'deck_file',
      fileName: 'contract.pdf',
      mime: 'application/pdf',
      size: 20480,
      createdAt: 1000,
      createdBy: 'alice',
    },
  ]);
  renderScreen();
  expect(screen.getByText('contract.pdf')).toBeTruthy();
});

function mockAttachment(over: Record<string, unknown> = {}) {
  const { useCardAttachments } = require('../../src/database/hooks/useCardDetail');
  (useCardAttachments as jest.Mock).mockReturnValue([
    {
      id: 'f1',
      remoteId: '3',
      attachmentType: 'deck_file',
      fileName: 'contract.pdf',
      mime: 'application/pdf',
      size: 20480,
      createdAt: 1000,
      createdBy: 'alice',
      prepareDestroyPermanently: () => 'destroyed',
      ...over,
    },
  ]);
  const { useActiveAccount } = require('../../src/hooks/useAccounts');
  (useActiveAccount as jest.Mock).mockReturnValue({
    id: 'a1',
    baseUrl: 'https://cloud.example.com',
    username: 'alice',
    appPassword: 'secret',
    davUserId: 'alice',
  });
}

describe('opening and removing an attachment', () => {
  const { downloadAttachment, deleteAttachment } = jest.requireMock('../../src/services/deck/attachments');
  const Sharing = jest.requireMock('expo-sharing');
  const { Alert } = jest.requireActual('react-native');

  it('shows an image, whatever its size, from the downloaded file', async () => {
    mockAttachment({ fileName: 'shot.png', mime: 'image/png', size: 200 * 1024 * 1024 });
    renderScreen();
    fireEvent.press(screen.getByText('shot.png'));
    expect(await screen.findByTestId('preview-image')).toHaveProp('source', { uri: expect.stringMatching(/^file:.*shot\.png$/) });
  });

  it('shows a PDF in the app on iOS', async () => {
    mockAttachment();
    renderScreen();
    fireEvent.press(screen.getByText('contract.pdf'));
    expect(await screen.findByTestId('preview-document')).toHaveProp('source', { uri: expect.stringMatching(/contract\.pdf$/) });
  });

  it('downloads a file it cannot show, then hands the local copy to the system', async () => {
    mockAttachment({ fileName: 'backup.zip', mime: 'application/zip' });
    renderScreen();
    fireEvent.press(screen.getByText('backup.zip'));
    expect(downloadAttachment).not.toHaveBeenCalled();

    await act(async () => fireEvent.press(screen.getByTestId('preview-open-externally')));
    expect(Sharing.shareAsync).toHaveBeenCalledWith(expect.stringMatching(/^file:.*backup\.zip$/), expect.anything());
  });

  it('says why a file could not be opened', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockAttachment({ fileName: 'backup.zip', mime: 'application/zip' });
    downloadAttachment.mockRejectedValueOnce(new Error('Network request failed'));
    renderScreen();
    fireEvent.press(screen.getByText('backup.zip'));
    await act(async () => fireEvent.press(screen.getByTestId('preview-open-externally')));
    expect(alert).toHaveBeenCalledWith('card.preview.failed', expect.any(String));
    alert.mockRestore();
  });

  it.each([['file', 'card.removeFile.keeps'], ['deck_file', 'card.removeFile.deletes']])(
    'asks before removing a %s, and says what happens to it',
    async (attachmentType, message) => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockAttachment({ attachmentType });
      const card: any = mockCard({ attachmentCount: 1 });
      card.prepareUpdate = (write: (row: any) => void) => write(card);
      renderScreen();
      fireEvent.press(screen.getByLabelText('common.remove: contract.pdf'));
      expect(alert.mock.calls[0].slice(0, 2)).toEqual(['card.removeFile.title', message]);
      expect(deleteAttachment).not.toHaveBeenCalled();

      await act(async () => (alert.mock.calls[0][2] as any[])[1].onPress());
      expect(deleteAttachment).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ fileName: 'contract.pdf' }));
      expect(alert).toHaveBeenCalledTimes(1);
      expect(card.attachmentCount).toBe(0);
      alert.mockRestore();
    },
  );
});

describe('the details block', () => {
  it('shows who created the card and when it changed', () => {
    mockCard({ owner: 'alice', createdAt: 1757000000000, lastModified: 1757600000000 });
    renderScreen();

    expect(screen.getByText('card.details.createdBy')).toBeTruthy();
    expect(screen.getByText('card.details.created')).toBeTruthy();
    expect(screen.getByText('card.details.modified')).toBeTruthy();
  });

  it('names the owner rather than printing their raw id', () => {
    const { useBoards } = require('../../src/database/hooks/useBoards');
    (useBoards as jest.Mock).mockReturnValue([
      {
        id: 'b1',
        title: 'Finance & Juridique',
        remoteId: 'B1',
        usersJson: JSON.stringify([{ uid: 'keycloak-3ddbe54d', displayName: 'Charles Gauthereau' }]),
        aclJson: '[]',
      },
    ]);
    mockCard({ owner: 'keycloak-3ddbe54d', createdAt: 1757000000000 });
    renderScreen();

    expect(screen.getByText('Charles Gauthereau')).toBeTruthy();
    expect(screen.queryByText('keycloak-3ddbe54d')).toBeNull();
  });

  it('omits a timestamp the card has never received from the server', () => {
    mockCard({ owner: '', createdAt: 0, lastModified: 0 });
    renderScreen();

    expect(screen.queryByText('card.details.createdBy')).toBeNull();
    expect(screen.queryByText('card.details.created')).toBeNull();
    expect(screen.queryByText('card.details.modified')).toBeNull();
  });
});

describe('the empty states', () => {
  it('offers to add files when there are none', () => {
    renderScreen();
    expect(screen.getByLabelText('card.addFiles')).toBeTruthy();
  });

  it('explains an empty comment thread', () => {
    renderScreen();
    expect(screen.getByTestId('comments-empty')).toBeTruthy();
    expect(screen.getByText('card.noCommentsHint')).toBeTruthy();
  });
});

describe('on a read-only board', () => {
  beforeEach(() => {
    const { useBoards } = require('../../src/database/hooks/useBoards');
    (useBoards as jest.Mock).mockReturnValue([{ id: 'b1', title: 'Team', remoteId: 'B1', canEdit: false }]);
    mockCard({ description: 'Body' });
    render(<CardDetailScreen />, { wrapper: ThemeWrapper });
  });

  afterEach(() => {
    const { useBoards } = require('../../src/database/hooks/useBoards');
    (useBoards as jest.Mock).mockReturnValue([{ id: 'b1', title: 'Finance & Juridique', remoteId: 'B1' }]);
  });

  it('says so', () => {
    expect(screen.getByText('card.readOnly')).toBeTruthy();
  });

  it('ignores a press on the done row, the title and the fields', () => {
    fireEvent.press(screen.getByText('card.markDone'));
    fireEvent.press(screen.getByText('Payer le loyer'));
    fireEvent.press(screen.getByText('card.labels'));
    fireEvent.press(screen.getByText('card.dueDate'));

    expect(requireCardActionsMock().setDone).not.toHaveBeenCalled();
    expect(screen.queryByTestId('card-title-input')).toBeNull();
    expect(screen.queryByText('card.newLabel')).toBeNull();
    expect(screen.queryByTestId('description-edit')).toBeNull();
  });

  it('offers no change in the menu', () => {
    fireEvent.press(screen.getByTestId('card-menu'));

    expect(screen.queryByText('card.menu.move')).toBeNull();
    expect(screen.queryByText('card.menu.archive')).toBeNull();
    expect(screen.queryByText('card.menu.delete')).toBeNull();
  });
});
