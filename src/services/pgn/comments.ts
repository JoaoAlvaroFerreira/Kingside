/** Putting comments together without losing or repeating any. */

const paragraphs = (text: string | undefined): string[] =>
  (text ?? '').split(/\r?\n\s*\n/).map(part => part.trim()).filter(Boolean);

/** Both comments, leaving out paragraphs of the second that the first already has. */
export function joinComments(first: string | undefined, second: string | undefined): string | undefined {
  return [...new Set([...paragraphs(first), ...paragraphs(second)])].join('\n\n') || undefined;
}

/**
 * Authors often write around a move: "{Here we can also play} 7... O-O {, but later}". Read
 * on its own, the first half needs the move put back to make sense.
 */
export function commentAround(
  before: string | undefined,
  san: string,
  after: string | undefined,
): string | undefined {
  const lead = before?.trim();
  const rest = after?.trim();
  if (!lead) return rest || undefined;
  const opening = /[.!?]$/.test(lead) ? lead : `${lead} ${san}`;
  if (!rest) return opening;
  return /^[,.;:!?)]/.test(rest) ? opening + rest : `${opening} ${rest}`;
}
