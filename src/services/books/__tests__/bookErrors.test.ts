import { FetchError } from '@types';
import { bookErrorText } from '../bookErrors';

it('says what to do about a damaged file, and leaves other errors alone', () => {
  const damaged = new Error("Call to function 'NativeDatabase.execAsync' has been rejected. → Caused by: database disk image is malformed");
  expect(bookErrorText(damaged, 'opponent')).toBe('This profile is damaged. Delete it and add it again.');
  expect(bookErrorText(damaged, 'master')).toBe('This book is damaged. Delete it and add it again.');
  expect(bookErrorText(new FetchError('network', 'Could not reach lichess.org'), 'opponent')).toBe('Could not reach lichess.org');
  expect(bookErrorText('disk full', 'opponent')).toBe('disk full');
});
