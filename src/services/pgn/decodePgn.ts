// Windows-1252 differs from Latin-1 only in 0x80-0x9F; 0 marks the unused slots.
const CP1252_HIGH = [
  0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160,
  0x2039, 0x0152, 0, 0x017d, 0, 0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013,
  0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0, 0x017e, 0x0178,
];

/** True when text read as UTF-8 held bytes that were not UTF-8. */
export const isMisdecoded = (text: string): boolean => text.includes('\uFFFD');

export function decodeCp1252(base64: string): string {
  const bytes = atob(base64);
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += 8192) {
    const codes = Array.from(bytes.slice(start, start + 8192), ch => {
      const code = ch.charCodeAt(0);
      return code >= 0x80 && code <= 0x9f ? CP1252_HIGH[code - 0x80] || code : code;
    });
    chunks.push(String.fromCharCode(...codes));
  }
  return chunks.join('');
}
