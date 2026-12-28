import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import type { PickedFile } from '@/services/deck/attachments';

export type FileSource = 'photos' | 'files';

const UNKNOWN_TYPE = 'application/octet-stream';

export async function pickFiles(source: FileSource): Promise<PickedFile[]> {
  if (source === 'files') {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (result.canceled) return [];
    return result.assets.map((asset) => ({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? UNKNOWN_TYPE,
      size: asset.size ?? 0,
    }));
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    quality: 1,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.fileName ?? asset.uri.slice(asset.uri.lastIndexOf('/') + 1),
    mimeType: asset.mimeType ?? UNKNOWN_TYPE,
    size: asset.fileSize ?? 0,
  }));
}
