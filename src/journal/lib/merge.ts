/**
 * Two devices changed the same day. Never drop words: if one version already
 * contains the other keep the longer one, otherwise keep both.
 */
export function mergeTexts(theirs: string, mine: string): string {
  const a = theirs.trim();
  const b = mine.trim();
  if (b.includes(a)) return mine;
  if (a.includes(b)) return theirs;
  return `${theirs.trimEnd()}\n\n${mine.trimStart()}`;
}
