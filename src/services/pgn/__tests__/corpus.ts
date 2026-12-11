import * as fs from 'fs';
import * as path from 'path';

export const corpusRoot = path.resolve(__dirname, '../../../../Phone PGNs');

export const pgnFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pgnFiles(full);
    return entry.name.endsWith('.pgn') ? [full] : [];
  });

export const readPgn = (file: string): string => {
  const text = fs.readFileSync(file, 'utf8');
  return text.includes('�') ? new TextDecoder('windows-1252').decode(fs.readFileSync(file)) : text;
};
