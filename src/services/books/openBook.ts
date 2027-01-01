import { Platform } from 'react-native';

const SQLite: any = Platform.OS === 'web' ? null : require('expo-sqlite');

/**
 * Opens a book file on a connection of its own.
 *
 * By default expo-sqlite gives every opener of a file the same native handle, and garbage
 * collecting one of them closes it for the others, whose next query is a
 * NullPointerException. The board and a refresh do have the same book open at once.
 */
export async function openBook(fileName: string): Promise<any> {
  const db = await SQLite.openDatabaseAsync(fileName, { useNewConnection: true });
  // Separate connections can lock each other out for a moment
  await db.execAsync('PRAGMA busy_timeout = 10000');
  return db;
}
