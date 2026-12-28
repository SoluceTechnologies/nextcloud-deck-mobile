import { Platform } from 'react-native';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';

import { openFile, previewKindOf, saveAttachment } from '@/features/card/attachmentFile';
import { downloadAttachment } from '@/services/deck/attachments';

jest.mock('@/services/deck/attachments', () => ({ downloadAttachment: jest.fn(async () => undefined) }));

const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const account = { id: 'a1' } as any;
const ref = { boardRemoteId: '1', stackRemoteId: '2', cardRemoteId: '3' };
const attachment = (fileName: string) => ({ remoteId: '9', attachmentType: 'file', fileName }) as any;

beforeEach(() => jest.clearAllMocks());
afterEach(() => setOS('ios'));

it('shows images everywhere, and PDF or Office files where the system can draw them', () => {
  expect(previewKindOf('image/png')).toBe('image');
  expect(previewKindOf('image/svg+xml')).toBeNull();
  expect(previewKindOf('application/pdf')).toBe('document');
  expect(previewKindOf('application/zip')).toBeNull();
  setOS('android');
  expect(previewKindOf('application/pdf')).toBeNull();
});

it('never lets a file name leave the attachments folder', async () => {
  const uri = await saveAttachment(account, ref, attachment('../../etc/passwd'));
  expect(uri).toMatch(/^file:\/\/\/cache\/attachments\/\d+\/[^/]+$/);
  expect(downloadAttachment).toHaveBeenCalledWith(account, ref, expect.anything(), uri);
});

it('keeps the file name and its extension', async () => {
  expect(await saveAttachment(account, ref, attachment('été photo.png'))).toMatch(/\/été photo\.png$/);
  expect(await saveAttachment(account, ref, attachment(`${'a'.repeat(300)}.pdf`))).toMatch(/\/a{116}\.pdf$/);
});

it('opens the share sheet on iOS', async () => {
  await openFile('file:///cache/a.pdf', 'application/pdf', 'a.pdf');
  expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/a.pdf', { mimeType: 'application/pdf', dialogTitle: 'a.pdf' });
});

it('opens the right app on Android, and shares when there is none', async () => {
  setOS('android');
  await openFile('file:///cache/a.pdf', 'application/pdf', 'a.pdf');
  expect(IntentLauncher.startActivityAsync).toHaveBeenCalledWith('android.intent.action.VIEW', expect.objectContaining({ type: 'application/pdf', flags: 1 }));
  expect(Sharing.shareAsync).not.toHaveBeenCalled();

  (IntentLauncher.startActivityAsync as jest.Mock).mockRejectedValueOnce(new Error('No Activity found'));
  await openFile('file:///cache/a.xyz', 'application/xyz', 'a.xyz');
  expect(Sharing.shareAsync).toHaveBeenCalled();
});
