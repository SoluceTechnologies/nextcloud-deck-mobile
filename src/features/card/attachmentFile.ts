import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';

import type Attachment from '@/database/models/Attachment';
import { downloadAttachment } from '@/services/deck/attachments';
import type { CardRemoteRef } from '@/sync/outbox/types';
import type { Account } from '@/types';

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const MAX_NAME_LENGTH = 120;
const IOS_DOCUMENTS = [
  'application/pdf',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.',
];

export type PreviewKind = 'image' | 'document';

export function previewKindOf(mime: string): PreviewKind | null {
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') return 'image';
  if (Platform.OS === 'ios' && IOS_DOCUMENTS.some((type) => mime.startsWith(type))) return 'document';
  return null;
}

export function clearAttachmentFiles(): void {
  const directory = new Directory(Paths.cache, 'attachments');
  if (directory.exists) directory.delete();
}

function localName(fileName: string): string {
  const safe = fileName.replace(/[/\\:\0]/g, '_').replace(/^\.+/, '');
  return safe.slice(-MAX_NAME_LENGTH) || 'file';
}

export async function saveAttachment(account: Account, ref: CardRemoteRef, attachment: Attachment): Promise<string> {
  clearAttachmentFiles();
  const directory = new Directory(Paths.cache, 'attachments', `${Date.now()}`);
  directory.create({ intermediates: true });
  const { uri } = new File(directory, localName(attachment.fileName));
  await downloadAttachment(account, ref, attachment, uri);
  return uri;
}

export async function openFile(uri: string, mimeType: string, name: string): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: new File(uri).contentUri,
        type: mimeType,
        flags: FLAG_GRANT_READ_URI_PERMISSION,
      });
      return;
    } catch (error) {
      console.warn('[attachment] no app opens this type, sharing instead', String(error));
    }
  }
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: name });
}
