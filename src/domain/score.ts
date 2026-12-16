/** Port of tftimer-mobile/lib/domain/score.dart (winnerFor, parseScore). */

/** Winning team (1 or 2), or null for a draw. */
export function winnerFor(a: number, b: number): 1 | 2 | null {
  if (a > b) return 1;
  if (b > a) return 2;
  return null;
}

/** A score field: 1–2 digits only, otherwise null. */
export function parseScore(text: string): number | null {
  return /^\d{1,2}$/.test(text) ? Number(text) : null;
}
