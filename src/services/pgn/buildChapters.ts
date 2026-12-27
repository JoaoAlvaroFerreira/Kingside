/**
 * Turns a repertoire file's games into chapters: one merged move tree each, plus the
 * lines to drill from it in the order the author wrote them.
 */
import { MoveTree, MoveNode, SerializedMoveTree } from '@utils/MoveTree';
import { normalizeFen } from '@/types/repertoire.types';
import { START_FEN as START } from './startFen';
import type { RepertoireColor } from '@types';
import { openingOf } from '@services/openings/openingNames';
import { PGNService, ParsedGame, Drills } from './PGNService';
import { Grouping, groupByAuthor, groupByOpening, describeChapter, countLines, countMoves } from './chapterGrouping';

export interface BuiltChapter {
  name: string;
  moveTree: SerializedMoveTree;
  lines: string[];
}

/** What decided the chapters. */
export type ChapterSource = Grouping<ParsedGame>['source'];

export interface BuiltRepertoire {
  chapters: BuiltChapter[];
  source: ChapterSource;
}

/** Chapters and games to read, not to be tested on. */
const MODEL_GAMES = /model game|reference game|additional game/i;
const READING_ONLY = /quickstart|introduction|preface|exercise|test your/i;
/** A course has many games: a handful of small trees is someone's own repertoire. */
const COURSE_MIN_GAMES = 50;
/** In a course, most lines sit in games no larger than this... */
const COURSE_GAME_LINES = 15;
/** ...and few games start part-way through an opening. */
const COURSE_MIDLINE_SHARE = 0.25;
const BAD_MOVE_NAGS = [2, 4, 6];
/** Work between checkpoints: often enough to see progress, rarely enough not to add to it. */
const MOVES_PER_CHECKPOINT = 250;
const GAMES_PER_CHECKPOINT = 25;

export type BuildPhase = 'Naming chapters' | 'Reading moves';
export type Checkpoint = (done: number, total: number, phase: BuildPhase) => Promise<void>;

/** One tree, so one start position; a chapter has a section per start it cannot join up. */
interface Section {
  tree: MoveTree;
  ends: { game: number; node: MoveNode }[];
}

interface Draft {
  name: string;
  sections: Map<string, Section>;
}

const startsMidline = (game: ParsedGame): boolean =>
  !!game.headers.FEN && normalizeFen(game.headers.FEN) !== START;

const isModel = (chapter: string, game: ParsedGame): boolean =>
  [chapter, game.headers.Event, game.headers.White].some(text => MODEL_GAMES.test(text ?? ''));

/**
 * A course gives a game per line; a book gives large trees, often cut where a chapter
 * moves on. Judged by where the bulk of the lines sit, since books also hold many stubs.
 */
function isCourse(games: ParsedGame[]): boolean {
  if (games.length < COURSE_MIN_GAMES) return false;
  const sizes = games.map(game => countLines(game.moves)).sort((a, b) => a - b);
  const half = sizes.reduce((sum, size) => sum + size, 0) / 2;
  let running = 0;
  const typical = sizes.find(size => (running += size) >= half) ?? 0;
  const midline = games.filter(startsMidline).length / games.length;
  return typical <= COURSE_GAME_LINES && midline < COURSE_MIDLINE_SHARE;
}

/**
 * Courses give a line per game, so their variations are notes. Books give a tree, where
 * every opponent reply is to be learnt but only the first choice for your own side.
 */
function drillRule(course: boolean, color: RepertoireColor): Drills {
  if (course) return (_node, startsVariation) => !startsVariation;
  return (node, startsVariation) => {
    const own = node.isBlack === (color === 'black');
    return !own || (!startsVariation && !node.nags?.some(nag => BAD_MOVE_NAGS.includes(nag)));
  };
}

/** Line ends in book order, without those another line already runs through. */
function drillLines(section: Section): string[] {
  const passedThrough = new Set<MoveNode>();
  for (const { node } of section.ends) {
    for (let up = node.parent; up; up = up.parent) passedThrough.add(up);
  }
  const ends = [...section.ends].sort((a, b) => a.game - b.game).map(end => end.node);
  return [...new Set(ends.filter(node => !passedThrough.has(node)))].map(node => node.id);
}

export async function buildChapters(
  games: ParsedGame[],
  color: RepertoireColor,
  checkpoint: Checkpoint = async () => {},
): Promise<BuiltRepertoire> {
  let grouping = groupByAuthor(games);
  if (!grouping) {
    const openings = new Map<ParsedGame, string[]>();
    for (const game of games) {
      openings.set(game, openingOf(PGNService.toMoveTree(game)));
      if (openings.size % GAMES_PER_CHECKPOINT === 0) {
        await checkpoint(openings.size, games.length, 'Naming chapters');
      }
    }
    grouping = groupByOpening(games, game => openings.get(game)!);
  }
  const theory = grouping.chapters.flatMap(({ name, games: members }) =>
    READING_ONLY.test(name) ? [] : members.filter(game => !isModel(name, game)));
  const drills = drillRule(isCourse(theory.length > 0 ? theory : games), color);
  const readOnly: Drills = () => false;
  const order = new Map(games.map((game, i) => [game, i]));

  const drafts: Draft[] = [];
  const positions = new Map<string, MoveNode>();
  const waiting: { draft: Draft; game: ParsedGame }[] = [];
  let done = 0;
  const total = games.reduce((sum, game) => sum + countMoves(game.moves), 0);

  const merge = async (draft: Draft, game: ParsedGame, startFen: string | undefined, path: string[]) => {
    const key = startFen ? normalizeFen(startFen) : START;
    let section = draft.sections.get(key);
    if (!section) {
      section = { tree: new MoveTree(startFen), ends: [] };
      draft.sections.set(key, section);
    }
    const { tree, ends } = section;
    tree.goToStart();
    path.forEach(san => tree.addMove(san));
    const steps = PGNService.mergeGameSteps(game, tree, {
      anchor: tree.getCurrentNode(),
      drills: isModel(draft.name, game) || READING_ONLY.test(draft.name) ? readOnly : drills,
      onNode: node => {
        const position = normalizeFen(node.fen);
        if (!positions.has(position)) positions.set(position, node);
      },
    });
    let step = steps.next();
    while (!step.done) {
      if (++done % MOVES_PER_CHECKPOINT === 0) await checkpoint(done, total, 'Reading moves');
      step = steps.next();
    }
    ends.push(...step.value.map(node => ({ game: order.get(game)!, node })));
  };

  // Model games go last, out of the way of the chapters being studied
  const chaptersInOrder = [...grouping.chapters].sort(
    (a, b) => Number(MODEL_GAMES.test(a.name)) - Number(MODEL_GAMES.test(b.name))
  );
  for (const { name, games: members } of chaptersInOrder) {
    const draft: Draft = { name, sections: new Map() };
    drafts.push(draft);
    for (const game of members) {
      if (startsMidline(game)) waiting.push({ draft, game });
      else await merge(draft, game, undefined, []);
    }
  }

  // A game starting mid-opening continues a line from elsewhere: give it that line's moves.
  // One such game can be what another continues from, so repeat while any still join.
  let pending = waiting;
  for (let joined = true; joined;) {
    joined = false;
    const left: typeof pending = [];
    for (const item of pending) {
      const from = positions.get(normalizeFen(item.game.headers.FEN));
      if (!from) {
        left.push(item);
        continue;
      }
      const path: string[] = [];
      for (let node: MoveNode | null = from; node; node = node.parent) path.unshift(node.san);
      await merge(item.draft, item.game, undefined, path);
      joined = true;
    }
    pending = left;
  }
  for (const { draft, game } of pending) await merge(draft, game, game.headers.FEN, []);
  await checkpoint(done, total, 'Reading moves');

  const chapters: BuiltChapter[] = [];
  for (const { name, sections } of drafts) {
    const ordered = [...sections].sort(([a], [b]) => Number(b === START) - Number(a === START));
    ordered.forEach(([, section], i) => {
      const { tree } = section;
      if (tree.getRootMoves().length === 0 && !tree.getRootComment()) return;
      const title = describeChapter(name, openingOf(tree));
      chapters.push({
        name: i === 0 ? title : `${title} (position ${i + 1})`,
        moveTree: tree.toJSON(),
        lines: drillLines(section),
      });
    });
  }

  return { chapters, source: grouping.source };
}
