/** Live-session helpers. Port of tftimer-mobile lib/domain/{live_detection,elo_delta}.dart and team_outlook.dart. */
import { elapsedMs } from "./time";

/** Backend: `duration_s` null ⇔ `duration === "Ongoing"`. */
export function isOngoing(s: { duration: string }): boolean {
  return s.duration === "Ongoing";
}

/** An ongoing session older than this is considered abandoned (mobile `staleAfter`). */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/** Ongoing and started at most 6 h ago. */
export function isLive(s: { duration: string; startedAt: string }, now: Date): boolean {
  // negated `>` so an unparsable start time (NaN) is not treated as stale
  return isOngoing(s) && !(elapsedMs(s.startedAt, now) > STALE_AFTER_MS);
}

/** Player id → Elo change over the session (first `ratingBefore` → last `rating`, match ids ascending). */
export function sessionEloDeltas(
  ratings: ReadonlyMap<number, readonly { player: { id: number }; rating: number; ratingBefore: number }[]>,
): Map<number, number> {
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  for (const matchId of [...ratings.keys()].sort((a, b) => a - b)) {
    for (const r of ratings.get(matchId)!) {
      if (!first.has(r.player.id)) first.set(r.player.id, r.ratingBefore);
      last.set(r.player.id, r.rating);
    }
  }
  const out = new Map<number, number>();
  for (const [id, before] of first) out.set(id, last.get(id)! - before);
  return out;
}

/** `+1.2` / `−1.2` (U+2212) / `0.0`; rounds half away from zero like Dart. */
export function formatEloDelta(delta: number): string {
  const r = Math.sign(delta) * Math.round(Math.abs(delta) * 10);
  if (r === 0) return "0.0";
  return `${r > 0 ? "+" : "\u2212"}${(Math.abs(r) / 10).toFixed(1)}`;
}
