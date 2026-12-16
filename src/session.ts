/** Port of SessionsRepository.start / recordMatch (tftimer-mobile/lib/data/sessions_repository.dart). */
import { ApiError, userMessage, type ApiClient, type EndedSession, type MatchView, type SessionView } from "./api";
import { teamEntries } from "./domain/lineup";
import { winnerFor } from "./domain/score";
import { parseServerTime } from "./domain/time";
import type { Lineup, PlayerRef, TeamPlayer } from "./domain/types";
import { S } from "./strings";

export type SaveOutcome = { ok: true; matchId: number } | { ok: false; message: string; retryable: boolean };

const START_LOOKBACK_MS = 5 * 60 * 1000;

const norm = (name: string): string => name.trim().toLowerCase();
const names = (list: readonly { name: string }[]): Set<string> => new Set(list.map((p) => norm(p.name)));
const sameSet = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x));

const isRetryable = (e: unknown): boolean => e instanceof ApiError && e.retryable;

/** Fills players without an id from the server players of `s` (same name, trimmed, case-insensitive). */
function withIds(l: Lineup, s: SessionView): Lineup {
  const known: TeamPlayer[] = [...s.lineup.team1, ...s.lineup.team2, ...s.team1, ...s.team2];
  return l.map((p): PlayerRef => {
    if (p.id !== undefined) return p;
    const m = known.find((x) => norm(x.name) === norm(p.name));
    return m ? { id: m.id, name: p.name } : p;
  }) as Lineup;
}

export class SessionService {
  /** A createSession call failed retryably and may have been committed. */
  private startMaybeCommitted = false;

  constructor(
    private readonly api: ApiClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async start(lineup: Lineup): Promise<{ id: number; startedAt: string; lineup: Lineup }> {
    if (this.startMaybeCommitted) {
      const existing = await this.recentOwnSession(lineup);
      if (existing) return this.finishStart(existing.id, existing.startedAt, lineup);
    }
    const { team1, team2 } = teamEntries(lineup);
    let created;
    try {
      created = await this.api.createSession(team1, team2);
    } catch (e) {
      if (!isRetryable(e)) throw e;
      // The POST may have been committed before the failure: look first.
      this.startMaybeCommitted = true;
      const existing = await this.recentOwnSession(lineup);
      if (!existing) throw e;
      return this.finishStart(existing.id, existing.startedAt, lineup);
    }
    return this.finishStart(created.id, created.startedAt, lineup);
  }

  /** Newest ongoing session with the same teams, started in the last minutes. */
  private async recentOwnSession(lineup: Lineup): Promise<SessionView | null> {
    try {
      const now = this.now().getTime();
      const t1 = names([lineup[0], lineup[1]]);
      const t2 = names([lineup[2], lineup[3]]);
      const items = [...(await this.api.sessions(20))].sort((a, b) => b.id - a.id);
      for (const s of items) {
        if (s.duration !== "Ongoing") continue;
        const age = now - parseServerTime(s.startedAt).getTime();
        if (!(Math.abs(age) <= START_LOOKBACK_MS)) continue;
        if (sameSet(names(s.team1), t1) && sameSet(names(s.team2), t2)) return s;
      }
    } catch {
      // Could not check; the caller reports the original failure.
    }
    return null;
  }

  private async finishStart(
    id: number,
    startedAt: string,
    lineup: Lineup,
  ): Promise<{ id: number; startedAt: string; lineup: Lineup }> {
    this.startMaybeCommitted = false;
    let stored = lineup;
    try {
      stored = withIds(lineup, (await this.api.session(id)).session);
    } catch {
      // The session exists; missing ids are re-mapped later.
    }
    return { id, startedAt, lineup: stored };
  }

  async setLineup(sessionId: number, lineup: Lineup): Promise<Lineup> {
    const { team1, team2 } = teamEntries(lineup);
    return withIds(lineup, await this.api.setLineup(sessionId, team1, team2));
  }

  async end(sessionId: number): Promise<EndedSession> {
    return this.api.endSession(sessionId);
  }

  private isNewMatch(m: MatchView, known: ReadonlySet<number>, lineup: Lineup, s1: number, s2: number): boolean {
    return (
      !known.has(m.id) &&
      m.score?.team1 === s1 &&
      m.score?.team2 === s2 &&
      sameSet(names(m.team1), names([lineup[0], lineup[1]])) &&
      sameSet(names(m.team2), names([lineup[2], lineup[3]]))
    );
  }

  private async findNewMatch(
    sessionId: number,
    lineup: Lineup,
    s1: number,
    s2: number,
    known: ReadonlySet<number>,
  ): Promise<MatchView | undefined> {
    const d = await this.api.session(sessionId);
    return d.matches.find((m) => this.isNewMatch(m, known, lineup, s1, s2));
  }

  /**
   * With `checkFirst` the session is inspected before any POST (use after an earlier retryable failure).
   * F5: a retryable failure yields `S.saveFailed`; anything else yields `userMessage(e)`.
   */
  async recordMatch(
    sessionId: number,
    lineup: Lineup,
    score1: number,
    score2: number,
    known: ReadonlySet<number>,
    checkFirst = false,
  ): Promise<SaveOutcome> {
    const failed = (e: unknown): SaveOutcome =>
      isRetryable(e)
        ? { ok: false, message: S.saveFailed, retryable: true }
        : { ok: false, message: userMessage(e), retryable: false };

    if (checkFirst) {
      try {
        const found = await this.findNewMatch(sessionId, lineup, score1, score2, known);
        if (found) return { ok: true, matchId: found.id };
      } catch (e) {
        return failed(e);
      }
    }
    try {
      const { team1, team2 } = teamEntries(lineup);
      const r = await this.api.createMatch(sessionId, { team1, team2, score1, score2, winner: winnerFor(score1, score2) });
      return { ok: true, matchId: r.id };
    } catch (e) {
      if (!isRetryable(e)) return failed(e);
      // The write may have been committed before the failure: look first.
      try {
        const found = await this.findNewMatch(sessionId, lineup, score1, score2, known);
        if (found) return { ok: true, matchId: found.id };
      } catch {
        // fall through
      }
      return failed(e);
    }
  }
}
