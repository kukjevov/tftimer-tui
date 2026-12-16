import type { PlayerListItem, TeamEntry, TeamPlayer } from "./domain/types";
import { S } from "./strings";

export interface SessionView {
  id: number;
  startedAt: string;
  duration: string;
  durationS: number | null;
  team1: TeamPlayer[];
  team2: TeamPlayer[];
  lineup: { team1: TeamPlayer[]; team2: TeamPlayer[] };
  matchCount: number;
}

export interface MatchView {
  id: number;
  sessionId: number;
  team1: TeamPlayer[];
  team2: TeamPlayer[];
  score: { team1: number | null; team2: number | null } | null;
  winner: number | null;
}

export interface SessionDetail {
  session: SessionView;
  matches: MatchView[];
  matchCount: number;
}

export interface CreatedSession {
  id: number;
  startedAt: string;
  team1: string[];
  team2: string[];
}

export interface CreatedMatch {
  id: number;
  sessionId: number;
}

export interface EndedSession {
  id: number;
  durationS: number;
  duration: string;
}

export interface NewMatch {
  team1: TeamEntry[];
  team2: TeamEntry[];
  score1: number;
  score2: number;
  winner: 1 | 2 | null;
}

export type ApiErrorKind =
  | "badRequest"
  | "unauthorized"
  | "forbidden"
  | "notFound"
  | "server"
  | "network"
  | "timeout"
  | "invalidResponse";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }

  get retryable(): boolean {
    return this.kind === "network" || this.kind === "timeout" || this.kind === "server";
  }
}

export interface FetchResponse {
  status: number;
  text(): Promise<string>;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal },
) => Promise<FetchResponse>;

export interface ApiOptions {
  server: string;
  apiKey?: string;
  fetch?: FetchLike;
  /** Default 10000. */
  timeoutMs?: number;
}

export interface MatchRating {
  matchId: number;
  player: { id: number; name: string };
  rating: number;
  ratingBefore: number;
}

/** match id → ratings of that match (`GET /sessions/{id}/ratings`). */
export type SessionRatings = Map<number, MatchRating[]>;

export interface ApiClient {
  readonly hasKey: boolean;
  players(): Promise<PlayerListItem[]>;
  sessions(limit: number): Promise<SessionView[]>;
  session(id: number): Promise<SessionDetail>;
  sessionRatings(sessionId: number): Promise<SessionRatings>;
  predict(team1: number[], team2: number[], sessionId?: number): Promise<number>;
  createSession(team1: TeamEntry[], team2: TeamEntry[]): Promise<CreatedSession>;
  setLineup(sessionId: number, team1: TeamEntry[], team2: TeamEntry[]): Promise<SessionView>;
  createMatch(sessionId: number, m: NewMatch): Promise<CreatedMatch>;
  endSession(sessionId: number): Promise<EndedSession>;
}

// ---- wire shapes (snake_case JSON) ----

interface WireTeamPlayer {
  id: number;
  name: string;
  position: "defence" | "attack" | null;
}

interface WirePlayer {
  id: number;
  name: string;
  position: null;
  last_played: string | null;
}

interface WireSession {
  id: number;
  started_at: string;
  duration: string;
  duration_s: number | null;
  team1: WireTeamPlayer[];
  team2: WireTeamPlayer[];
  lineup: { team1: WireTeamPlayer[]; team2: WireTeamPlayer[] };
  match_count: number;
}

interface WireMatch {
  id: number;
  session_id: number;
  team1: WireTeamPlayer[];
  team2: WireTeamPlayer[];
  score: { team1: number | null; team2: number | null } | null;
  winner: number | null;
}

const teamPlayer = (p: WireTeamPlayer): TeamPlayer => ({ id: p.id, name: p.name, position: p.position });

function toSession(s: WireSession): SessionView {
  return {
    id: s.id,
    startedAt: s.started_at,
    duration: s.duration,
    durationS: s.duration_s,
    team1: s.team1.map(teamPlayer),
    team2: s.team2.map(teamPlayer),
    lineup: { team1: s.lineup.team1.map(teamPlayer), team2: s.lineup.team2.map(teamPlayer) },
    matchCount: s.match_count,
  };
}

function toMatch(m: WireMatch): MatchView {
  return {
    id: m.id,
    sessionId: m.session_id,
    team1: m.team1.map(teamPlayer),
    team2: m.team2.map(teamPlayer),
    score: m.score,
    winner: m.winner,
  };
}

const entry = (e: TeamEntry): { name: string; position: string } => ({ name: e.name, position: e.position });

const DEFAULT_TIMEOUT_MS = 10000;

export class TftimerApi implements ApiClient {
  private readonly server: string;
  private readonly apiKey: string | undefined;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(opts: ApiOptions) {
    this.server = opts.server.replace(/\/+$/, "");
    this.apiKey = opts.apiKey || undefined;
    this.fetchImpl = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  get hasKey(): boolean {
    return this.apiKey !== undefined;
  }

  async players(): Promise<PlayerListItem[]> {
    const rows = await this.request<WirePlayer[]>("GET", "/players");
    return rows.map((p) => ({ id: p.id, name: p.name, lastPlayed: p.last_played }));
  }

  async sessions(limit: number): Promise<SessionView[]> {
    const rows = await this.request<WireSession[]>("GET", `/sessions?limit=${limit}`);
    return rows.map(toSession);
  }

  async session(id: number): Promise<SessionDetail> {
    const d = await this.request<{ session: WireSession; matches: WireMatch[]; match_count: number }>(
      "GET",
      `/sessions/${id}`,
    );
    return { session: toSession(d.session), matches: d.matches.map(toMatch), matchCount: d.match_count };
  }

  async sessionRatings(sessionId: number): Promise<SessionRatings> {
    const wire = await this.request<
      Record<string, { match_id: number; player: { id: number; name: string }; rating: number; rating_before: number }[]>
    >("GET", `/sessions/${sessionId}/ratings`);
    const out: SessionRatings = new Map();
    for (const [key, rows] of Object.entries(wire)) {
      if (!/^\d+$/.test(key)) throw new ApiError("invalidResponse", "Invalid response from the server.");
      out.set(
        Number(key),
        rows.map((r) => ({
          matchId: r.match_id,
          player: { id: r.player.id, name: r.player.name },
          rating: r.rating,
          ratingBefore: r.rating_before,
        })),
      );
    }
    return out;
  }

  async predict(team1: number[], team2: number[], sessionId?: number): Promise<number> {
    const body: Record<string, unknown> = { team1, team2 };
    if (sessionId !== undefined) body.session_id = sessionId;
    const r = await this.request<{ team1_win_prob: number }>("POST", "/elo/predict", body);
    return r.team1_win_prob;
  }

  async createSession(team1: TeamEntry[], team2: TeamEntry[]): Promise<CreatedSession> {
    const r = await this.write<{ id: number; started_at: string; team1: string[]; team2: string[] }>(
      "POST",
      "/sessions",
      { team1: team1.map(entry), team2: team2.map(entry) },
    );
    return { id: r.id, startedAt: r.started_at, team1: r.team1, team2: r.team2 };
  }

  async setLineup(sessionId: number, team1: TeamEntry[], team2: TeamEntry[]): Promise<SessionView> {
    const r = await this.write<WireSession>("PUT", `/sessions/${sessionId}/lineup`, {
      team1: team1.map(entry),
      team2: team2.map(entry),
    });
    return toSession(r);
  }

  async createMatch(sessionId: number, m: NewMatch): Promise<CreatedMatch> {
    const body: Record<string, unknown> = {
      team1: m.team1.map(entry),
      team2: m.team2.map(entry),
      score: { team1: m.score1, team2: m.score2 },
    };
    if (m.winner !== null) body.winner = m.winner;
    const r = await this.write<{ id: number; session_id: number }>("POST", `/sessions/${sessionId}/matches`, body);
    return { id: r.id, sessionId: r.session_id };
  }

  async endSession(sessionId: number): Promise<EndedSession> {
    const r = await this.write<{ id: number; duration_s: number; duration: string }>(
      "PATCH",
      `/sessions/${sessionId}`,
      {},
    );
    return { id: r.id, durationS: r.duration_s, duration: r.duration };
  }

  private write<T>(method: string, path: string, body: unknown): Promise<T> {
    if (this.apiKey === undefined) return Promise.reject(new ApiError("unauthorized", S.keyNeeded));
    return this.request<T>(method, path, body, this.apiKey);
  }

  private async request<T>(method: string, path: string, body?: unknown, bearer?: string): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (bearer !== undefined) headers.Authorization = `Bearer ${bearer}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let status: number;
    let text: string;
    try {
      const res = await this.fetchImpl(this.server + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      status = res.status;
      text = await res.text();
    } catch {
      if (controller.signal.aborted) throw new ApiError("timeout", S.timeout);
      throw new ApiError("network", S.noConnection);
    } finally {
      clearTimeout(timer);
    }

    if (status < 200 || status > 299) throw httpError(status, text);
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError("invalidResponse", "Invalid response from the server.", status);
    }
  }
}

function httpError(status: number, text: string): ApiError {
  let message = `Request failed (HTTP ${status}).`;
  try {
    const parsed = JSON.parse(text) as { error?: unknown };
    if (typeof parsed.error === "string" && parsed.error) message = parsed.error;
  } catch {
    // non-JSON error body: keep the generic message
  }
  if (status === 401) return new ApiError("unauthorized", message, status);
  if (status === 403) return new ApiError("forbidden", message, status);
  if (status === 404) return new ApiError("notFound", message, status);
  if (status >= 500) return new ApiError("server", message, status);
  return new ApiError("badRequest", message, status);
}

/** Human-readable, key-free message for any thrown value. */
export function userMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return S.loadFailed;
  switch (e.kind) {
    case "network":
      return S.noConnection;
    case "timeout":
      return S.timeout;
    case "server":
      return S.serverError(e.status ?? 500);
    case "notFound":
      return S.notFound;
    case "unauthorized":
      return e.message === S.keyNeeded ? S.keyNeeded : S.keyRejected;
    case "forbidden":
    case "badRequest":
    case "invalidResponse":
      return e.message;
  }
}
