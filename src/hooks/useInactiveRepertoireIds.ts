import { useMemo } from 'react';
import { useStore } from '@store';
import { isRepertoireActive, Repertoire } from '@types';

export const inactiveRepertoireIds = (repertoires: Repertoire[]): string[] =>
  repertoires.filter(r => !isRepertoireActive(r)).map(r => r.id);

export function useInactiveRepertoireIds(): string[] {
  const repertoires = useStore(s => s.repertoires);
  return useMemo(() => inactiveRepertoireIds(repertoires), [repertoires]);
}
