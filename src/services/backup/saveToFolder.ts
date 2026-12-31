import { NativeModules, Platform } from 'react-native';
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

  const folder = await pickFolder();
  if (!folder) return false;

  const contents = await read();
  await FileSystem.writeAsStringAsync(await createFile(folder, name), contents, { encoding });
  return true;
}

/** The same for a file already on disk, which may be too large to hold in memory. Android only. */
export async function copyToFolder(name: string, path: string): Promise<boolean> {
  const folder = await pickFolder();
  if (!folder) return false;

  const uri = await createFile(folder, name);
  try {
    await NativeModules.FileCopy.copyToDocument(path, uri);
  } catch (error) {
    // Half a backup must not be left looking like a whole one
    await FileSystem.StorageAccessFramework.deleteAsync(uri).catch(() => {});
    throw error;
  }
  return true;
}

async function pickFolder(): Promise<string | null> {
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  return permission.granted ? permission.directoryUri : null;
}

// A generic type, or Android may add an extension of its own
const createFile = (folder: string, name: string): Promise<string> =>
  FileSystem.StorageAccessFramework.createFileAsync(folder, name, 'application/octet-stream');

function downloadText(name: string, contents: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
