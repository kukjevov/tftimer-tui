import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ApiError, TftimerApi, userMessage, type FetchLike } from "../src/api";
import { S } from "../src/strings";

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

const calls: Call[] = [];
const queue: { status: number; text: string }[] = [];

const fake: FetchLike = async (url, init) => {
  calls.push({ url, method: init.method, headers: init.headers, body: init.body });
  const next = queue.shift();
  if (!next) throw new Error("no response queued");
  return { status: next.status, text: async () => next.text };
};

function respond(status: number, json: unknown, raw = false): void {
  queue.push({ status, text: raw ? (json as string) : JSON.stringify(json) });
}

const last = (): Call => calls[calls.length - 1];

function sessionJson(id: number): unknown {
  return {
    id,
    started_at: "2026-12-16 09:00:00",
    duration: "0s",
    duration_s: null,
    team1: [{ id: 1, name: "Roman", position: "defence" }],
    team2: [{ id: 2, name: "Laco", position: "attack" }],
    lineup: { team1: [], team2: [] },
    match_count: 0,
  };
}

const key = "tft_test_" + randomBytes(6).toString("hex");
const api = new TftimerApi({ server: "http://localhost:8787/", apiKey: key, fetch: fake });

{
  // players: URL, no auth header, mapping
  respond(200, [
    { id: 2, name: "Roman", position: null, last_played: "2026-12-14 13:47:37" },
    { id: 1, name: "Adam", position: null, last_played: null },
  ]);
  assert.deepEqual(await api.players(), [
    { id: 2, name: "Roman", lastPlayed: "2026-12-14 13:47:37" },
    { id: 1, name: "Adam", lastPlayed: null },
  ]);
  assert.equal(last().url, "http://localhost:8787/players");
  assert.equal(last().headers.Authorization, undefined);
  assert.equal(last().headers.Accept, "application/json");
}

{
  // sessions(1) URL
  respond(200, []);
  await api.sessions(1);
  assert.equal(last().url, "http://localhost:8787/sessions?limit=1");
}

{
  // predict with and without session id, public
  respond(200, { team1_win_prob: 0.42773, team2_win_prob: 0.57227 });
  assert.equal(await api.predict([2, 5], [8, 7], 274), 0.42773);
  assert.equal(last().body, '{"team1":[2,5],"team2":[8,7],"session_id":274}');
  assert.equal(last().headers.Authorization, undefined);
  assert.equal(last().headers["Content-Type"], "application/json");
  respond(200, { team1_win_prob: 0.5, team2_win_prob: 0.5 });
  await api.predict([2, 5], [8, 7]);
  assert.equal(last().body, '{"team1":[2,5],"team2":[8,7]}');
}

const t1 = [
  { name: "Roman", position: "defence" as const },
  { name: "Buko", position: "attack" as const },
];
const t2 = [
  { name: "Laco", position: "attack" as const },
  { name: "Peter", position: "defence" as const },
];

{
  // createSession: auth + exact body
  respond(201, { id: 300, started_at: "2026-12-16 09:00:00", team1: ["Roman", "Buko"], team2: ["Laco", "Peter"] });
  assert.equal((await api.createSession([...t1], [...t2])).id, 300);
  assert.equal(last().method, "POST");
  assert.equal(last().headers.Authorization, `Bearer ${key}`);
  assert.equal(
    last().body,
    '{"team1":[{"name":"Roman","position":"defence"},{"name":"Buko","position":"attack"}],"team2":[{"name":"Laco","position":"attack"},{"name":"Peter","position":"defence"}]}',
  );
}

{
  // createMatch: winner omitted on draw, present otherwise
  respond(201, { id: 9, session_id: 300 });
  await api.createMatch(300, { team1: [...t1], team2: [...t2], score1: 5, score2: 5, winner: null });
  assert.equal(last().url, "http://localhost:8787/sessions/300/matches");
  assert.ok(last().body!.endsWith('"score":{"team1":5,"team2":5}}'));
  respond(201, { id: 10, session_id: 300 });
  await api.createMatch(300, { team1: [...t1], team2: [...t2], score1: 10, score2: 8, winner: 1 });
  assert.ok(last().body!.endsWith('"score":{"team1":10,"team2":8},"winner":1}'));
}

{
  // setLineup PUT, endSession PATCH {}
  respond(200, sessionJson(300));
  const updated = await api.setLineup(300, [...t1], [...t2]);
  assert.equal(updated.id, 300);
  assert.deepEqual([last().method, last().url], ["PUT", "http://localhost:8787/sessions/300/lineup"]);
  respond(200, { id: 300, duration_s: 600, duration: "10m00s" });
  assert.deepEqual(await api.endSession(300), { id: 300, durationS: 600, duration: "10m00s" });
  assert.deepEqual([last().method, last().body], ["PATCH", "{}"]);
}

{
  // session detail mapping (snake_case wire -> camelCase TS)
  respond(200, { session: sessionJson(7), matches: [], match_count: 0 });
  const d = await api.session(7);
  assert.equal(d.session.startedAt, "2026-12-16 09:00:00");
  assert.equal(d.session.matchCount, 0);
  assert.equal(d.matchCount, 0);
}

{
  // write without key: no fetch, unauthorized
  const n = calls.length;
  const anon = new TftimerApi({ server: "http://x", fetch: fake });
  assert.equal(anon.hasKey, false);
  assert.equal(api.hasKey, true);
  await assert.rejects(
    anon.endSession(1),
    (e: unknown) => e instanceof ApiError && e.kind === "unauthorized" && e.message === S.keyNeeded,
  );
  assert.equal(calls.length, n);
}

{
  // error mapping
  respond(404, { error: "Session #9 not found." });
  await assert.rejects(
    api.session(9),
    (e: unknown) =>
      e instanceof ApiError && e.kind === "notFound" && e.message === "Session #9 not found." && e.status === 404 && !e.retryable,
  );
  respond(500, {});
  await assert.rejects(api.players(), (e: unknown) => e instanceof ApiError && e.kind === "server" && e.retryable);
  respond(200, "not json", true);
  await assert.rejects(api.players(), (e: unknown) => e instanceof ApiError && e.kind === "invalidResponse");
}

{
  // network and timeout
  const down = new TftimerApi({
    server: "http://x",
    fetch: async () => {
      throw new TypeError("fetch failed");
    },
  });
  await assert.rejects(down.players(), (e: unknown) => e instanceof ApiError && e.kind === "network" && e.retryable);
  const hang = new TftimerApi({
    server: "http://x",
    timeoutMs: 20,
    fetch: (_u, i) =>
      new Promise((_, rej) => i.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))),
  });
  await assert.rejects(hang.players(), (e: unknown) => e instanceof ApiError && e.kind === "timeout" && e.retryable);
}

{
  // the key never leaks into errors
  respond(401, { error: "Invalid API key." });
  await assert.rejects(api.endSession(1), (e: unknown) => {
    if (!(e instanceof ApiError) || e.kind !== "unauthorized") return false;
    return !String(e).includes(key) && !JSON.stringify(e).includes(key) && !(e.stack ?? "").includes(key);
  });
}

{
  // userMessage
  assert.equal(userMessage(new ApiError("network", "x")), S.noConnection);
  assert.equal(userMessage(new ApiError("timeout", "x")), S.timeout);
  assert.equal(userMessage(new ApiError("server", "x", 502)), S.serverError(502));
  assert.equal(userMessage(new ApiError("notFound", "x", 404)), S.notFound);
  assert.equal(userMessage(new ApiError("unauthorized", "Invalid API key.", 401)), S.keyRejected);
  assert.equal(userMessage(new ApiError("unauthorized", S.keyNeeded)), S.keyNeeded);
  assert.equal(userMessage(new ApiError("badRequest", "Bad team", 400)), "Bad team");
  assert.equal(userMessage(new Error("boom")), S.loadFailed);
}

{
  // sessionRatings: public GET, string keys → numeric map
  respond(200, { "591": [{ match_id: 591, player: { id: 2, name: "Roman" }, rating: 1012.4, rating_before: 1010.1 }] });
  const r = await api.sessionRatings(274);
  assert.deepEqual([last().method, last().url], ["GET", "http://localhost:8787/sessions/274/ratings"]);
  assert.equal(last().headers.Authorization, undefined);
  assert.deepEqual([...r.entries()], [[591, [{ matchId: 591, player: { id: 2, name: "Roman" }, rating: 1012.4, ratingBefore: 1010.1 }]]]);
  respond(200, {});
  assert.equal((await api.sessionRatings(1)).size, 0);
  respond(200, { abc: [] });
  await assert.rejects(api.sessionRatings(1), (e: unknown) => e instanceof ApiError && e.kind === "invalidResponse");
}

console.log("api ok");
