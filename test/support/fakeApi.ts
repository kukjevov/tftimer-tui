import {
  ApiError,
  type ApiClient,
  type CreatedMatch,
  type CreatedSession,
  type EndedSession,
  type MatchView,
  type NewMatch,
  type SessionDetail,
  type SessionRatings,
  type SessionView,
} from "../../src/api";
import type { PlayerListItem, TeamEntry, TeamPlayer } from "../../src/domain/types";
import { lastSession, players } from "./fixtures";

export interface RecordedCall {
  call: string;
  body?: unknown;
}

const pad = (n: number): string => String(n).padStart(2, "0");
const serverTime = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/**
 * In-memory ApiClient. Call names: "GET /players", "GET /sessions?limit=N", "GET /sessions/<id>", "GET /sessions/<id>/ratings",
 * "POST /elo/predict", "POST /sessions", "POST /sessions/<id>/matches", "PUT /sessions/<id>/lineup",
 * "PATCH /sessions/<id>".
 */
export class FakeApi implements ApiClient {
  hasKey = true;
  calls: RecordedCall[] = [];
  playersData: PlayerListItem[] = players.map((p) => ({ ...p }));
  sessionsData: SessionView[] = [lastSession];
  ratingsData: Map<number, SessionRatings> = new Map();
  predictFn: (t1: number[], t2: number[], sessionId?: number) => number = () => 0.42773;
  failWith: (call: string) => ApiError | null = () => null;
  commitThenFail: (call: string) => ApiError | null = () => null;
  now: () => Date = () => new Date(2026, 11, 16, 9, 0, 0);

  private nextSessionId = 300;
  private nextMatchId = 900;
  private nextPlayerId = 100;
  private readonly matches = new Map<number, MatchView[]>();
  private readonly holds = new Map<string, Promise<void>>();

  hold(call: string): () => void {
    let release!: () => void;
    this.holds.set(
      call,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    return release;
  }

  private async enter(call: string, body?: unknown): Promise<void> {
    this.calls.push(body === undefined ? { call } : { call, body });
    const err = this.failWith(call);
    if (err) throw err;
    const held = this.holds.get(call);
    if (held) {
      this.holds.delete(call);
      await held;
    }
  }

  private afterWrite(call: string): void {
    const err = this.commitThenFail(call);
    if (err) throw err;
  }

  private find(id: number): SessionView {
    const s = this.sessionsData.find((x) => x.id === id);
    if (!s) throw new ApiError("notFound", `Session #${id} not found.`, 404);
    return s;
  }

  private member(e: TeamEntry): TeamPlayer {
    let p = this.playersData.find((x) => x.name.trim().toLowerCase() === e.name.trim().toLowerCase());
    if (!p) {
      p = { id: this.nextPlayerId++, name: e.name, lastPlayed: null };
      this.playersData.push(p);
    }
    return { id: p.id, name: p.name, position: e.position };
  }

  async players(): Promise<PlayerListItem[]> {
    await this.enter("GET /players");
    return this.playersData.map((p) => ({ ...p }));
  }

  async sessions(limit: number): Promise<SessionView[]> {
    await this.enter(`GET /sessions?limit=${limit}`);
    return this.sessionsData.slice(0, limit);
  }

  async session(id: number): Promise<SessionDetail> {
    await this.enter(`GET /sessions/${id}`);
    const session = this.find(id);
    return { session, matches: [...(this.matches.get(id) ?? [])], matchCount: session.matchCount };
  }

  async sessionRatings(id: number): Promise<SessionRatings> {
    await this.enter(`GET /sessions/${id}/ratings`);
    return this.ratingsData.get(id) ?? new Map();
  }

  async predict(team1: number[], team2: number[], sessionId?: number): Promise<number> {
    await this.enter("POST /elo/predict", { team1, team2, sessionId });
    return this.predictFn(team1, team2, sessionId);
  }

  async createSession(team1: TeamEntry[], team2: TeamEntry[]): Promise<CreatedSession> {
    await this.enter("POST /sessions", { team1, team2 });
    const t1 = team1.map((e) => this.member(e));
    const t2 = team2.map((e) => this.member(e));
    const id = this.nextSessionId++;
    const startedAt = serverTime(this.now());
    this.sessionsData.unshift({
      id,
      startedAt,
      duration: "Ongoing",
      durationS: null,
      team1: t1,
      team2: t2,
      lineup: { team1: t1, team2: t2 },
      matchCount: 0,
    });
    this.afterWrite("POST /sessions");
    return { id, startedAt, team1: team1.map((e) => e.name), team2: team2.map((e) => e.name) };
  }

  async setLineup(sessionId: number, team1: TeamEntry[], team2: TeamEntry[]): Promise<SessionView> {
    const call = `PUT /sessions/${sessionId}/lineup`;
    await this.enter(call, { team1, team2 });
    const s = this.find(sessionId);
    const t1 = team1.map((e) => this.member(e));
    const t2 = team2.map((e) => this.member(e));
    Object.assign(s, { team1: t1, team2: t2, lineup: { team1: t1, team2: t2 } });
    this.afterWrite(call);
    return s;
  }

  async createMatch(sessionId: number, m: NewMatch): Promise<CreatedMatch> {
    const call = `POST /sessions/${sessionId}/matches`;
    await this.enter(call, m);
    const s = this.find(sessionId);
    const id = this.nextMatchId++;
    const list = this.matches.get(sessionId) ?? [];
    list.push({
      id,
      sessionId,
      team1: m.team1.map((e) => this.member(e)),
      team2: m.team2.map((e) => this.member(e)),
      score: { team1: m.score1, team2: m.score2 },
      winner: m.winner,
    });
    this.matches.set(sessionId, list);
    s.matchCount += 1;
    this.afterWrite(call);
    return { id, sessionId };
  }

  async endSession(sessionId: number): Promise<EndedSession> {
    const call = `PATCH /sessions/${sessionId}`;
    await this.enter(call);
    const s = this.find(sessionId);
    s.duration = "10m00s";
    s.durationS = 600;
    this.afterWrite(call);
    return { id: sessionId, durationS: 600, duration: "10m00s" };
  }
}
