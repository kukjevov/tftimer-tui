import assert from "node:assert/strict";
import { ApiError } from "../src/api";
import type { Lineup } from "../src/domain/types";
import { S } from "../src/strings";
import type { App } from "../src/ui/app";
import type { LiveScreen } from "../src/ui/screens/live";
import { P } from "./support/fixtures";
import { K, key, makeApp, text, typeText } from "./support/term";

const L: Lineup = [P.roman, P.buko, P.laco, P.peter];
const live = async (over = {}, startedAt = "2026-12-16 08:18:37") => {
  const s = makeApp(over);
  const r = await s.app.deps.session.start(L);
  s.app.live = { sessionId: r.id, startedAt, lineup: r.lineup, matches: [], knownMatchIds: new Set(), retryPending: false };
  s.app.draft.slots = [...r.lineup];
  await s.app.navigate("live");
  await (s.app.screens.live as LiveScreen).chanceReady;
  return s;
};
const score = async (app: App, a: string, b: string) => {
  await app.onKey(key("m")); await typeText(app, a); await app.onKey(K.tab); await typeText(app, b); await app.onKey(K.enter);
};

{ const { app } = await live(); const t = text(app);
  assert.ok(t.includes(S.liveSession(300)) && t.includes("00:41:23") && t.includes("43 %") && t.includes(S.fixInWebApp) && t.includes(S.noMatchesYet));
  assert.ok((app.screens.live as LiveScreen).timer !== null); }
{ const { app, api } = await live();
  await score(app, "10", "8"); assert.equal(app.status, S.matchSaved(1));
  await score(app, "5", "5"); assert.equal(app.status, S.matchSaved(2));
  const posts = api.calls.filter((c) => c.call === "POST /sessions/300/matches").map((c) => c.body as any);
  assert.deepEqual(posts.map((b) => [b.score1, b.score2, b.winner]), [[10, 8, 1], [5, 5, null]]);
  const t = text(app); assert.ok(t.includes(S.match(2)) && t.includes(S.draw) && t.includes(S.redWins));
  assert.ok(t.indexOf(S.match(2)) < t.indexOf(S.match(1))); }
{ const { app, api } = await live(); const n = api.calls.length;
  await score(app, "7", ""); assert.equal(app.status, S.enterScores);
  assert.equal((app.screens.live as LiveScreen).mode, "score"); assert.equal(api.calls.length, n); }
{ // max 2 chars, backspace, esc
  const { app } = await live(); const sc = app.screens.live as LiveScreen;
  await app.onKey(key("m")); await typeText(app, "123"); assert.equal(sc.fields[0], "12");
  await app.onKey(K.backspace); assert.equal(sc.fields[0], "1");
  await app.onKey(K.esc); assert.equal(sc.mode, "view"); assert.equal(app.view, "live"); }
{ // double enter while saving → one POST (Review Focus 4)
  const { app, api } = await live(); const release = api.hold("POST /sessions/300/matches");
  await app.onKey(key("m")); await typeText(app, "10"); await app.onKey(K.tab); await typeText(app, "8");
  const first = app.onKey(K.enter); await app.onKey(K.enter); release(); await first;
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions/300/matches").length, 1); }
{ // retryable failure keeps fields; retry checks the session first
  const { app, api } = await live(); api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  await score(app, "10", "8"); assert.equal(app.status, S.saveFailed);
  assert.deepEqual((app.screens.live as LiveScreen).fields, ["10", "8"]);
  api.failWith = () => null; api.calls.length = 0; await app.onKey(K.enter);
  assert.deepEqual(api.calls.map((c) => c.call).slice(0, 2), ["GET /sessions/300", "POST /sessions/300/matches"]);
  assert.equal(app.status, S.matchSaved(1)); }
{ const { app, api } = await live();
  await app.onKey(key("w")); assert.deepEqual(app.live!.lineup.map((p) => p.name), ["Buko", "Roman", "Peter", "Laco"]);
  assert.ok(api.calls.some((c) => c.call === "PUT /sessions/300/lineup"));
  await app.onKey(key("x")); assert.deepEqual(app.live!.lineup.map((p) => p.name), ["Laco", "Peter", "Roman", "Buko"]); }
{ const { app, api } = await live();
  await app.onKey(key("e")); assert.ok(text(app).includes(S.endSessionQ)); await app.onKey(key("n"));
  assert.ok(!api.calls.some((c) => c.call === "PATCH /sessions/300"));
  await app.onKey(key("e")); await app.onKey(key("y"));
  assert.equal(app.view, "home"); assert.equal(app.live, null); assert.equal(app.status, S.sessionEnded("10m00s"));
  assert.equal((app.screens.live as LiveScreen).timer, null); }
{ // invalid started_at shows the unknown value, not NaN
  const { app } = await live({}, "garbage"); const t = text(app);
  assert.ok(!t.includes("NaN")); assert.ok(t.includes(`${S.sessionTime}: ${S.unknownValue}`)); }
{ // quit clears the timer and shows no warning
  const { app, exits } = await live(); await app.onKey(key("q"));
  assert.deepEqual(exits, [0]); assert.equal((app.screens.live as LiveScreen).timer, null); }
{ // small pane (24 rows): score fields and End confirm stay visible with many matches
  const { app, term } = await live(); term.rows = 24;
  for (let i = 0; i < 12; i++) app.live!.matches.push({ number: i + 1, score1: 10, score2: i, winner: 1 });
  await app.onKey(key("m")); let t = text(app);
  assert.ok(t.includes(`${S.teamRed}: `) && t.includes(`${S.teamBlue}: `)); assert.ok(t.includes(S.match(12)) && t.includes("earlier"));
  assert.ok(!t.includes(S.match(1) + " "));
  await app.onKey(K.esc); await app.onKey(key("e")); t = text(app);
  assert.ok(t.includes(S.endSessionQ)); }
{ // pasted text never runs as commands
  const { app, api } = await live();
  await app.onKey(key("paste", { seq: "Joey" })); assert.equal(app.view, "live");
  assert.ok(!api.calls.some((c) => c.call === "PATCH /sessions/300"));
  await app.onKey(key("e")); await app.onKey(key("paste", { seq: "y" }));
  assert.ok(!api.calls.some((c) => c.call === "PATCH /sessions/300")); assert.equal((app.screens.live as LiveScreen).mode, "view"); }
{ // ending shows "Ending session…", not "Saving…"
  const { app, api } = await live(); let seen = "";
  const orig = api.endSession.bind(api);
  api.endSession = async (id: number) => { seen = app.status; return orig(id); };
  await app.onKey(key("e")); await app.onKey(key("y"));
  assert.equal(seen, S.endingSession); }
console.log("live ok");
