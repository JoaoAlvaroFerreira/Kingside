import * as fs from 'fs';
import * as path from 'path';

export const corpusRoot = path.resolve(__dirname, '../../../../Phone PGNs');

const pgnFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pgnFiles(full);
    return entry.name.endsWith('.pgn') ? [full] : [];
  });

/** CORPUS_PART=2/6 takes every sixth file from the second, so six runs side by side cover all. */
export const corpusFiles = (): string[] => {
  const [part, parts] = (process.env.CORPUS_PART ?? '1/1').split('/').map(Number);
  return pgnFiles(corpusRoot).filter((_, i) => i % parts === part - 1);
};

export const readPgn = (file: string): string => {
  const text = fs.readFileSync(file, 'utf8');
  return text.includes('�') ? new TextDecoder('windows-1252').decode(fs.readFileSync(file)) : text;
};
