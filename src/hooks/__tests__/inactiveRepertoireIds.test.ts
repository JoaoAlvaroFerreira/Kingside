jest.mock('@store', () => ({ useStore: jest.fn() }));

import { inactiveRepertoireIds } from '@hooks/useInactiveRepertoireIds';
import { Repertoire } from '@types';

it('lists only repertoires switched off', () => {
  const repertoires = [{ id: 'a' }, { id: 'b', inactive: true }, { id: 'c', inactive: false }] as Repertoire[];
  expect(inactiveRepertoireIds(repertoires)).toEqual(['b']);
});
