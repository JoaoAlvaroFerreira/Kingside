import * as FileSystem from 'expo-file-system/legacy';

/**
 * Writes a file to a folder the user picks; false when they back out. `read` runs only after
 * that. Uses the Storage Access Framework rather than a share sheet so the file lands
 * somewhere the user can find again without any extra native module. Android only.
 */
export async function saveToFolder(
  name: string,
  read: () => string | Promise<string>,
  encoding: FileSystem.EncodingType,
): Promise<boolean> {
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
