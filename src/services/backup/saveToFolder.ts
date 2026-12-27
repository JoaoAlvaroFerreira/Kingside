import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Writes a file to a folder the user picks; false when they back out. `read` runs only after
 * that. Uses the Storage Access Framework rather than a share sheet so the file lands
 * somewhere the user can find again without any extra native module. A browser downloads text
 * files its own way. Not available on iOS.
 */
export async function saveToFolder(
  name: string,
  read: () => string | Promise<string>,
  encoding: FileSystem.EncodingType,
): Promise<boolean> {
  if (Platform.OS === 'web') {
    downloadText(name, await read());
    return true;
  }

  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted) return false;

  const contents = await read();
  // A generic type, or Android may add an extension of its own
  const uri = await FileSystem.StorageAccessFramework.createFileAsync(
    permission.directoryUri, name, 'application/octet-stream'
  );
  await FileSystem.writeAsStringAsync(uri, contents, { encoding });
  return true;
}

function downloadText(name: string, contents: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
