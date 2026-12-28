import { dismissUpload, enqueueUploads, retryUpload, useUploadStore } from '@/features/card/attachmentUploads';
import { uploadAttachment } from '@/services/deck/attachments';
import { HttpError } from '@/services/shared/errors';

jest.mock('@/services/deck/attachments', () => ({ uploadAttachment: jest.fn() }));

const upload = uploadAttachment as jest.Mock;
const account = { id: 'acc-1' } as any;
const ref = { boardRemoteId: '1', stackRemoteId: '2', cardRemoteId: '42' };
const file = (name: string) => ({ uri: `file:///${name}`, name, mimeType: 'image/jpeg', size: 1 });
const states = () => useUploadStore.getState().uploads.map((u) => [u.file.name, u.status]);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  upload.mockReset();
  useUploadStore.setState({ uploads: [] });
});

it('sends the files one at a time and forgets each one once it is on the server', async () => {
  let release!: () => void;
  upload.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; })).mockResolvedValue({});
  const onUploaded = jest.fn();

  enqueueUploads({ account, ref, cardLocalId: 'c1', files: [file('a'), file('b')], onUploaded });
  await settle();
  expect(upload).toHaveBeenCalledTimes(1);

  release();
  await settle();
  expect(upload).toHaveBeenCalledTimes(2);
  expect(states()).toEqual([]);
  expect(onUploaded).toHaveBeenCalledTimes(2);
});

it('keeps a failed file with its reason and still sends the next one', async () => {
  upload.mockRejectedValueOnce(new HttpError(413, 'uploadAttachment')).mockResolvedValue({});

  enqueueUploads({ account, ref, cardLocalId: 'c1', files: [file('big'), file('small')], onUploaded: jest.fn() });
  await settle();

  expect(states()).toEqual([['big', 'failed']]);
  expect(useUploadStore.getState().uploads[0].error).toBeInstanceOf(HttpError);
});

it('retries only the failed file', async () => {
  upload.mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValue({});
  enqueueUploads({ account, ref, cardLocalId: 'c1', files: [file('a'), file('b')], onUploaded: jest.fn() });
  await settle();

  retryUpload(useUploadStore.getState().uploads[0].id);
  await settle();

  expect(upload.mock.calls.map((call) => call[2].name)).toEqual(['a', 'b', 'a']);
  expect(states()).toEqual([]);
});

it('drops a failed file on request', async () => {
  upload.mockRejectedValue(new Error('Network request failed'));
  enqueueUploads({ account, ref, cardLocalId: 'c1', files: [file('a')], onUploaded: jest.fn() });
  await settle();

  dismissUpload(useUploadStore.getState().uploads[0].id);

  expect(states()).toEqual([]);
});
