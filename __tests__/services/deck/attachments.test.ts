import {
  fetchAttachments,
  normalizeAttachment,
  deleteAttachment,
  downloadAttachment,
  uploadAttachment,
} from '../../../src/services/deck/attachments';
import { utf8ToBase64 } from '../../../src/services/shared/base64';
import { TlsTrust } from '../../../src/services/shared/nativeTlsTrust';

const account = {
  baseUrl: 'https://cloud.example.com',
  username: 'john',
  appPassword: 'secret',
};

const ref = { boardRemoteId: '1', stackRemoteId: '2', cardRemoteId: '42' };

const mockFetch = jest.fn();
(globalThis as any).fetch = mockFetch;

function ok(body: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  };
}

function notModified() {
  return { ok: false, status: 304, headers: { get: () => null }, text: async () => '' };
}

function emptyBody() {
  return { ok: true, status: 200, headers: { get: () => null }, text: async () => '' };
}

beforeEach(() => jest.clearAllMocks());

it('requests the REST attachments route for the card', async () => {
  mockFetch.mockResolvedValue(ok([]));
  await fetchAttachments(account, { boardRemoteId: '1', stackRemoteId: '2', cardRemoteId: '42' });
  expect(mockFetch.mock.calls[0][0]).toContain(
    '/index.php/apps/deck/api/v1.1/boards/1/stacks/2/cards/42/attachments',
  );
});

it('normalizes the wire shape, reading the size out of extendedData', async () => {
  mockFetch.mockResolvedValue(ok([{
    id: 3, type: 'deck_file', data: 'contract.pdf',
    createdBy: 'alice', createdAt: 1755000000,
    extendedData: { filesize: 20480, mimetype: 'application/pdf' },
  }]));

  const [a] = (await fetchAttachments(account, ref))!;
  expect(a).toMatchObject({
    remoteId: '3', attachmentType: 'deck_file',
    fileName: 'contract.pdf', mime: 'application/pdf', size: 20480,
  });
});

it('returns null on 304 and on a body-less 200', async () => {
  mockFetch.mockResolvedValue(notModified());
  await expect(fetchAttachments(account, ref)).resolves.toBeNull();

  mockFetch.mockResolvedValue(emptyBody());
  await expect(fetchAttachments(account, ref)).resolves.toBeNull();
});

it('downloads straight to a file, with the account credentials', async () => {
  const download = TlsTrust.download as jest.Mock;
  download.mockResolvedValue({ type: 'response', status: 200, headers: {}, bodyBase64: '' });

  await downloadAttachment(account, ref, { remoteId: '3', attachmentType: 'deck_file' }, 'file:///cache/a.pdf');

  expect(download).toHaveBeenCalledWith(expect.objectContaining({
    url: 'https://cloud.example.com/index.php/apps/deck/api/v1.1/boards/1/stacks/2/cards/42/attachments/deck_file/3',
    fileUri: 'file:///cache/a.pdf',
    headers: expect.objectContaining({ Authorization: expect.stringContaining('Basic ') }),
  }));

  download.mockResolvedValue({ type: 'response', status: 404, headers: {}, bodyBase64: '' });
  await expect(downloadAttachment(account, ref, { remoteId: '3', attachmentType: 'file' }, 'file:///cache/a.pdf')).rejects.toMatchObject({ status: 404 });
});

it('deletes with the type segment before the id', async () => {
  mockFetch.mockResolvedValue(ok({}));
  await deleteAttachment(account, ref, { remoteId: '3', attachmentType: 'file' });
  expect(mockFetch.mock.calls[0][0]).toMatch(/\/cards\/42\/attachments\/file\/3$/);
  expect(mockFetch.mock.calls[0][1].method).toBe('DELETE');
});

it('defaults an unknown mime rather than emitting undefined', () => {
  expect(normalizeAttachment({ id: 3, data: 'x' } as never).mime).toBe('application/octet-stream');
});

it('defaults a missing size to zero', () => {
  expect(normalizeAttachment({ id: 3, data: 'x' } as never).size).toBe(0);
});

describe('uploadAttachment', () => {
  const upload = TlsTrust.upload as jest.Mock;
  const file = { uri: 'file:///cache/plan.pdf', name: 'plan.pdf', mimeType: 'application/pdf', size: 10 };
  const answer = (status: number, body: unknown) => ({
    type: 'response',
    status,
    headers: {},
    bodyBase64: utf8ToBase64(JSON.stringify(body)),
  });

  it('stores the file in Nextcloud Files, like Deck on the web', async () => {
    upload.mockResolvedValue(answer(200, { id: 3, type: 'file', data: 'plan.pdf', createdAt: 1, createdBy: 'john', extendedData: { filesize: 10, mimetype: 'application/pdf' } }));

    const attachment = await uploadAttachment(account, ref, file);

    expect(attachment).toMatchObject({ remoteId: '3', attachmentType: 'file', fileName: 'plan.pdf', size: 10 });
    expect(upload.mock.calls[0][0]).toMatchObject({
      url: 'https://cloud.example.com/index.php/apps/deck/api/v1.1/boards/1/stacks/2/cards/42/attachments',
      fields: { type: 'file' },
      fileName: 'plan.pdf',
    });
    expect(upload.mock.calls[0][0].headers['OCS-APIRequest']).toBe('true');
  });

  it('throws the HTTP status when the server refuses the file', async () => {
    upload.mockResolvedValue(answer(413, {}));

    await expect(uploadAttachment(account, ref, file)).rejects.toMatchObject({ status: 413 });
  });
});
