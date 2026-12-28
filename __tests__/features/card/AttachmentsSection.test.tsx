import { Modal } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeWrapper } from '../../helpers/theme';
import { AttachmentsSection, formatSize } from '../../../src/features/card/components/AttachmentsSection';

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (k: string) => k }),
}));

const pdf: any = {
  id: 'a1',
  remoteId: '10',
  attachmentType: 'deck_file',
  fileName: 'contract.pdf',
  mime: 'application/pdf',
  size: 20480,
  createdAt: 1000,
  createdBy: 'alice',
};

const image: any = {
  id: 'a2',
  remoteId: '11',
  attachmentType: 'deck_file',
  fileName: 'photo.jpg',
  mime: 'image/jpeg',
  size: 40960,
  createdAt: 2000,
  createdBy: 'alice',
};

const renderSection = (props: any) =>
  render(<AttachmentsSection {...props} />, { wrapper: ThemeWrapper });

it('lists each attachment with its name and size', () => {
  renderSection({ attachments: [pdf], onOpen: jest.fn() });
  expect(screen.getByText('contract.pdf')).toBeTruthy();
  expect(screen.getByText('20 KB')).toBeTruthy();
});

it('leaves the technical file type out', () => {
  renderSection({ attachments: [image], onOpen: jest.fn() });
  expect(screen.queryByText(/image\/jpeg/)).toBeNull();
});

it('says there are none rather than rendering an empty block', () => {
  renderSection({ attachments: [], onOpen: jest.fn() });
  expect(screen.getByText('card.noFiles')).toBeTruthy();
});

it('opens an attachment by identity, not by index', () => {
  const onOpen = jest.fn();
  renderSection({ attachments: [pdf, image], onOpen });
  fireEvent.press(screen.getByText('photo.jpg'));
  expect(onOpen).toHaveBeenCalledWith(image);
});

it('offers no upload control', () => {
  renderSection({ attachments: [], onOpen: jest.fn() });
  expect(screen.queryByText('card.addFile')).toBeNull();
});

it('formats a size in bytes without a unit jump', () => {
  renderSection({ attachments: [{ ...pdf, size: 512 }], onOpen: jest.fn() });
  expect(screen.getByText('512 B')).toBeTruthy();
});

it('shows a zero-byte file as 0 B rather than blank', () => {
  renderSection({ attachments: [{ ...pdf, size: 0 }], onOpen: jest.fn() });
  expect(screen.getByText('0 B')).toBeTruthy();
});

it('formats a size just under the MB boundary in whole KB', () => {
  expect(formatSize(1048575)).toBe('1024 KB');
});

it('formats a size at the MB boundary in MB with one decimal', () => {
  expect(formatSize(1048576)).toBe('1.0 MB');
});

it('waits when the card claims files this device has not received yet', () => {
  renderSection({ attachments: [], loading: true, expectedCount: 3, onOpen: jest.fn() });
  expect(screen.getByTestId('files-empty-loading')).toBeTruthy();
  expect(screen.queryByText('card.noFiles')).toBeNull();
});

it('does not flash a loader for a card the server says has no files', () => {
  renderSection({ attachments: [], loading: true, expectedCount: 0, onOpen: jest.fn() });
  expect(screen.queryByTestId('files-empty-loading')).toBeNull();
  expect(screen.getByText('card.noFiles')).toBeTruthy();
});

it('says there are none once the fetch has answered with nothing', () => {
  renderSection({ attachments: [], loading: false, expectedCount: 3, onOpen: jest.fn() });
  expect(screen.getByText('card.noFiles')).toBeTruthy();
  expect(screen.queryByTestId('files-empty-loading')).toBeNull();
});

it('keeps showing the files it has while a further page loads', () => {
  renderSection({ attachments: [pdf], loading: true, expectedCount: 3, onOpen: jest.fn() });
  expect(screen.getByText('contract.pdf')).toBeTruthy();
  expect(screen.queryByTestId('files-empty-loading')).toBeNull();
});

describe('adding files', () => {
  it('offers photos and files behind one discreet button', () => {
    const onAdd = jest.fn();
    renderSection({ attachments: [], onOpen: jest.fn(), onAdd });
    expect(screen.queryByText('card.photos')).toBeNull();

    fireEvent.press(screen.getByLabelText('card.addFiles'));
    fireEvent.press(screen.getByText('card.photos'));
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent(screen.UNSAFE_getByType(Modal), 'dismiss');
    expect(onAdd.mock.calls).toEqual([['photos']]);
  });

  it('explains why a file cannot be added now', () => {
    renderSection({ attachments: [], onOpen: jest.fn(), onAdd: jest.fn(), addBlockedReason: 'offline' });

    expect(screen.getByLabelText('card.addFiles')).toBeDisabled();
    expect(screen.getByText('offline')).toBeTruthy();
  });

  it('only says there is no file on a read-only board', () => {
    renderSection({ attachments: [], onOpen: jest.fn() });

    expect(screen.getByText('card.noFiles')).toBeTruthy();
    expect(screen.queryByLabelText('card.addFiles')).toBeNull();
  });

  it('shows a file being sent, and a failed one with its way out', () => {
    const onRetryUpload = jest.fn();
    const onDismissUpload = jest.fn();
    const upload = (id: string, status: string, error?: Error) => ({ id, cardLocalId: 'c1', status, error, file: { uri: 'file:///x', name: `${id}.pdf`, mimeType: 'application/pdf', size: 10 } });
    renderSection({
      attachments: [],
      onOpen: jest.fn(),
      onAdd: jest.fn(),
      uploads: [upload('u1', 'sending'), upload('u2', 'failed', new Error('Network request failed'))],
      onRetryUpload,
      onDismissUpload,
    });

    expect(screen.getByText('card.sendingFile')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('sync.retry: u2.pdf'));
    fireEvent.press(screen.getByLabelText('common.remove: u2.pdf'));
    expect(onRetryUpload).toHaveBeenCalledWith('u2');
    expect(onDismissUpload).toHaveBeenCalledWith('u2');
  });
});

it('removes a file from its row, and never offers it on a read-only board', () => {
  const onRemove = jest.fn();
  const onOpen = jest.fn();
  const { rerender } = renderSection({ attachments: [pdf, image], onOpen, onRemove });
  fireEvent.press(screen.getByLabelText('common.remove: photo.jpg'));
  expect(onRemove).toHaveBeenCalledWith(image);
  expect(onOpen).not.toHaveBeenCalled();

  rerender(<AttachmentsSection attachments={[pdf]} onOpen={onOpen} />);
  expect(screen.queryByLabelText('common.remove: contract.pdf')).toBeNull();
});
