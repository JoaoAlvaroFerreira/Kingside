/** Runs only where the sample PGNs exist; they are copyrighted and not committed. */
import * as fs from 'fs';
import * as path from 'path';
import { PGNService } from '../PGNService';
import { corpusFiles, readPgn, corpusRoot } from './corpus';

(fs.existsSync(corpusRoot) ? describe : describe.skip)('sample PGN corpus', () => {
  it('reads every file', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const report = corpusFiles().map(file => {
      const { games, skipped } = PGNService.parsePgn(readPgn(file));
      games.forEach(game => PGNService.toMoveTree(game));
      const cut = games.filter(g => g.truncated).length;
      return `${path.basename(file).slice(0, 60).padEnd(60)} games ${games.length} skipped ${skipped.length} cut ${cut}`;
    });
    process.stdout.write(`${report.join('\n')}\n`);
    expect(report.length).toBeGreaterThan(0);
  }, 900000);
});
