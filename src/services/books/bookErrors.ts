import { BookKind, FetchError } from '@types';

/** What to tell the user when working on a book or an opponent's profile fails. */
export function bookErrorText(error: any, kind: BookKind): string {
  if (error instanceof FetchError) return error.message;
  const message = String(error?.message ?? error);
  if (/malformed|not a database/i.test(message)) {
    return `This ${kind === 'opponent' ? 'profile' : 'book'} is damaged. Delete it and add it again.`;
  }
  return message;
}
