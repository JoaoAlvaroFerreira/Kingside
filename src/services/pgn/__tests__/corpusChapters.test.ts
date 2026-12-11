/** Runs only where the sample PGNs exist; they are copyrighted and not committed. */
import * as fs from 'fs';
import * as path from 'path';
import { PGNService } from '../PGNService';
import { groupByAuthor, groupByOpening, describeChapter, countLines } from '../chapterGrouping';
import { openingOf } from '@services/openings/openingNames';
import { MoveTree } from '@utils/MoveTree';
import { pgnFiles, readPgn, corpusRoot } from './corpus';

(fs.existsSync(corpusRoot) ? describe : describe.skip)('sample PGN corpus chapters', () => {
  it('chapters every file', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const report: string[] = [];
    for (const file of pgnFiles(corpusRoot)) {
      const { games } = PGNService.parsePgn(readPgn(file));
      const grouping = groupByAuthor(games)
        ?? groupByOpening(games, game => openingOf(PGNService.toMoveTree(game)));

      expect(grouping.chapters.flatMap(chapter => chapter.games)).toHaveLength(games.length);

      const lines = grouping.chapters.map(chapter => chapter.games.reduce((n, g) => n + countLines(g.moves), 0));
      report.push(`${path.basename(file).slice(0, 50)} | ${grouping.source} | ${grouping.chapters.length} chapters | largest ${Math.max(...lines)}`);

      // Naming replays a chapter's moves, so only sample it
      const bare = grouping.chapters.filter(chapter => /^chapter/i.test(chapter.name)).slice(2, 4);
      for (const chapter of bare) {
        const tree = new MoveTree(chapter.games[0].headers.FEN);
        chapter.games
          .filter(g => g.headers.FEN === chapter.games[0].headers.FEN)
          .forEach(g => PGNService.mergeGameIntoTree(g, tree));
        report.push(`      ${describeChapter(chapter.name, openingOf(tree))}`);
      }
      if (grouping.source !== 'header') {
        report.push(...grouping.chapters.slice(0, 5).map(chapter => `      ${chapter.name} (${chapter.games.length})`));
      }
    }
    process.stdout.write(`${report.join('\n')}\n`);
  }, 900000);
});
