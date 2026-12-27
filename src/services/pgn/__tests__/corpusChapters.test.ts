/** Runs only where the sample PGNs exist; they are copyrighted and not committed. */
import * as fs from 'fs';
import * as path from 'path';
import { PGNService } from '../PGNService';
import { buildChapters } from '../buildChapters';
import { LineExtractor } from '@services/training/LineExtractor';
import { pgnFiles, readPgn, corpusRoot } from './corpus';

(fs.existsSync(corpusRoot) ? describe : describe.skip)('sample PGN corpus chapters', () => {
  it('builds every file', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const report: string[] = [];
    for (const file of pgnFiles(corpusRoot)) {
      const { games } = PGNService.parsePgn(readPgn(file));
      const started = Date.now();
      // The side is the user's choice at import; here, whichever finds more to drill
      const built = await Promise.all((['white', 'black'] as const).map(async color => {
        const { chapters } = await buildChapters(games, color);
        const counts = chapters.map((chapter, i) =>
          LineExtractor.fromChapter({ ...chapter, id: `${i}` } as any, 'r', color).length);
        return { color, chapters, counts, total: counts.reduce((a, b) => a + b, 0) };
      }));
      const { color, chapters, counts, total } = built[0].total >= built[1].total ? built[0] : built[1];
      const seconds = (Date.now() - started) / 2000;

      const size = JSON.stringify(chapters).length / 1e6;
      const detached = chapters.filter(c => / \(position \d+\)$/.test(c.name)).length;

      expect(chapters.length).toBeGreaterThan(0);
      report.push(
        `${path.basename(file).slice(0, 45).padEnd(45)} ch ${chapters.length} detached ${detached} `
        + `${color} lines ${total} max ${Math.max(...counts)} `
        + `${size.toFixed(1)}MB ${seconds.toFixed(1)}s`);
    }
    process.stdout.write(`${report.join('\n')}\n`);
  }, 900000);
});
