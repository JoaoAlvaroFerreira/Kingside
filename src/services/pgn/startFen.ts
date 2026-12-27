import { Chess } from 'chess.js';
import { normalizeFen } from '@/types/repertoire.types';

/** The normal starting position, without move counters. */
export const START_FEN = normalizeFen(new Chess().fen());
