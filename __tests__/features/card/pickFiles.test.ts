import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { pickFiles } from '@/features/card/pickFiles';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
}));

describe('pickFiles', () => {
  it('returns the chosen documents with their own names', async () => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///c/Devis%20sign%C3%A9.pdf', name: 'Devis signé.pdf', mimeType: 'application/pdf', size: 52 }],
    });

    expect(await pickFiles('files')).toEqual([
      { uri: 'file:///c/Devis%20sign%C3%A9.pdf', name: 'Devis signé.pdf', mimeType: 'application/pdf', size: 52 },
    ]);
  });

  it('names a photo that comes without a file name', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///c/1.jpeg', fileName: null, mimeType: undefined, fileSize: undefined }],
    });

    expect(await pickFiles('photos')).toEqual([
      { uri: 'file:///c/1.jpeg', name: '1.jpeg', mimeType: 'application/octet-stream', size: 0 },
    ]);
  });

  it.each(['photos', 'files'] as const)('returns nothing when the %s picker is cancelled', async (source) => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({ canceled: true, assets: null });
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({ canceled: true, assets: null });

    expect(await pickFiles(source)).toEqual([]);
  });
});
