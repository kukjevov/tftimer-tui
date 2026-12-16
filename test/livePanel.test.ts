import assert from "node:assert/strict";
import { ApiError } from "../src/api";
import { S } from "../src/strings";
import { stripAnsi } from "../src/term";
import { LivePanel } from "../src/ui/screens/livePanel";
import { FakeApi } from "./support/fakeApi";
import { ongoingSession, P } from "./support/fixtures";
import { K, key, makeApp } from "./support/term";

const M = "\u2212";
const setup = async (over: { api?: FakeApi } = {}, sess = ongoingSession()) => {
  const api = over.api ?? new FakeApi(); api.sessionsData = [sess, ...api.sessionsData];
  const s = makeApp({ api }); const p = new LivePanel(s.app); await p.detect(); await p.chanceReady; return { ...s, p }; };
const txt = (p: LivePanel, h = 37) => p.render(100, h).map(stripAnsi);
const typeIn = async (p: LivePanel, s: string) => { for (const ch of s) await p.onKey(key(ch)); };
const score = async (p: LivePanel, a: string, b: string) => { await p.onKey(key("r")); await typeIn(p, a); await p.onKey(K.tab); await typeIn(p, b); await p.onKey(K.enter); };
const T1 = [{ name: "Roman", position: "defence" as const }, { name: "Buko", position: "attack" as const }];
const T2 = [{ name: "Laco", position: "attack" as const }, { name: "Peter", position: "defence" as const }];

{ const { app, api } = makeApp(); const panel = new LivePanel(app); await panel.detect(); // default fixtures: newest session ended
  assert.equal(panel.active, false); assert.deepEqual(api.calls.map((c) => c.call), ["GET /sessions?limit=1"]); }
{ const { p, api } = await setup(); const t = txt(p).join("\n");
  assert.equal(p.active, true);
  assert.deepEqual(api.calls.map((c) => c.call).slice(0, 3), ["GET /sessions?limit=1", "GET /sessions/275", "GET /sessions/275/ratings"]);
  assert.deepEqual(api.calls.find((c) => c.call === "POST /elo/predict")!.body, { team1: [2, 5], team2: [8, 7], sessionId: 275 });
  for (const s of [S.liveSession(275), `${S.sessionTime}: 00:41:23`, "Team Red 43 % : 57 % Team Blue", S.noMatchesYet, S.fixInWebApp]) assert.ok(t.includes(s), s);
  assert.ok(p.timer !== null); }
{ const api = new FakeApi(); const r = (m: number, pl: { id: number; name: string }, a: number, b: number) => ({ matchId: m, player: pl, rating: a, ratingBefore: b });
  api.ratingsData.set(275, new Map([[902, [r(902, P.roman, 1012.0, 1010.5), r(902, P.laco, 990.0, 991.0)]],
    [901, [r(901, P.roman, 1010.5, 1008.8), r(901, P.laco, 991.0, 990.6), r(901, P.buko, 1000, 1000)]]]));
  const { p } = await setup({ api }); const ls = txt(p);
  assert.ok(ls.find((l) => l.trim().startsWith("D Roman"))!.includes("+3.2"));
  assert.ok(ls.find((l) => l.trim().startsWith("A Laco"))!.includes(`${M}0.6`));
  assert.ok(ls.find((l) => l.trim().startsWith("A Buko"))!.includes("0.0"));
  assert.equal(ls.find((l) => l.trim().startsWith("D Peter"))!.trim(), "D Peter"); }
{ const api = new FakeApi(); api.failWith = (c) => (c.endsWith("/ratings") ? new ApiError("network", "n") : null);
  const { p, app } = await setup({ api }); assert.equal(p.active, true); assert.equal(p.state!.deltas.size, 0); assert.equal(app.status, ""); }
{ const api = new FakeApi(); const { p } = await setup({ api }); // server matches, newest first, with pairs
  await api.createMatch(275, { team1: T1, team2: T2, score1: 10, score2: 8, winner: 1 });
  await api.createMatch(275, { team1: T1, team2: T2, score1: 5, score2: 5, winner: null });
  await p.onKey(key("u")); const t = txt(p).join("\n");
  assert.ok(t.indexOf(S.match(2)) < t.indexOf(S.match(1))); assert.ok(t.includes("Roman / Buko  10 : 8  Laco / Peter")); }
{ const { p, api, app } = await setup(); await score(p, "10", "8");
  const posts = api.calls.filter((c) => c.call === "POST /sessions/275/matches");
  assert.deepEqual(posts.map((c) => { const b = c.body as any; return [b.score1, b.score2, b.winner]; }), [[10, 8, 1]]);
  const after = api.calls.slice(api.calls.indexOf(posts[0]!)).map((c) => c.call);
  assert.ok(after.includes("GET /sessions/275") && after.includes("GET /sessions/275/ratings"));
  assert.equal(app.status, S.matchSaved(1)); assert.equal(p.state!.detail.matches.length, 1); assert.equal(p.mode, "view"); }
{ const api = new FakeApi(); api.hasKey = false; const { p, app } = await setup({ api });
  assert.equal(p.active, true); // anonymous read works
  await p.onKey(key("r")); assert.equal(app.status, S.keyNeeded); assert.equal(p.mode, "view");
  await p.onKey(key("e")); assert.equal(app.status, S.keyNeeded); assert.equal(p.mode, "view"); }
{ const { p, api, app } = await setup(); const n = api.calls.length;
  await score(p, "7", ""); assert.equal(app.status, S.enterScores); assert.equal(p.mode, "score"); assert.equal(api.calls.length, n);
  await p.onKey(K.esc); await p.onKey(key("r")); await typeIn(p, "123"); assert.equal(p.fields[0], "12");
  await p.onKey(K.backspace); assert.equal(p.fields[0], "1"); await p.onKey(K.esc); assert.equal(p.mode, "view"); }
{ const { p, api, app } = await setup(); // retryable failure keeps fields; retry checks the session first
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  await score(p, "10", "8"); assert.equal(app.status, S.saveFailed); assert.deepEqual(p.fields, ["10", "8"]);
  api.failWith = () => null; api.calls.length = 0; await p.onKey(K.enter);
  assert.deepEqual(api.calls.map((c) => c.call).slice(0, 2), ["GET /sessions/275", "POST /sessions/275/matches"]); assert.equal(app.status, S.matchSaved(1)); }
{ const { p, api, app } = await setup(); // Review Focus: u between a committed-but-timed-out save and the retry → no duplicate
  api.commitThenFail = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  api.failWith = (c) => (c === "GET /sessions/275" ? new ApiError("network", "n") : null); // the post-failure check fails too
  await score(p, "10", "8"); assert.equal(app.status, S.saveFailed); api.commitThenFail = () => null; api.failWith = () => null;
  await p.onKey(K.esc); await p.onKey(key("u")); await score(p, "10", "8");
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions/275/matches").length, 1);
  assert.equal((await api.session(275)).matches.length, 1); assert.equal(app.status, S.matchSaved(1)); }
{ const { p, api, app } = await setup();
  await p.onKey(key("e")); assert.ok(txt(p).join("\n").includes(S.endSessionQ)); await p.onKey(key("n"));
  assert.ok(!api.calls.some((c) => c.call === "PATCH /sessions/275"));
  await p.onKey(key("e")); await p.onKey(key("paste", { seq: "y" })); assert.equal(p.mode, "view");
  assert.ok(!api.calls.some((c) => c.call === "PATCH /sessions/275"));
  await p.onKey(key("e")); await p.onKey(key("y"));
  assert.equal(p.active, false); assert.equal(p.timer, null); assert.equal(app.winChance, null); assert.equal(app.status, S.sessionEnded("10m00s")); }
{ const { p, api, app } = await setup(); // Review Focus: ended elsewhere, then u
  Object.assign(api.sessionsData[0]!, { duration: "10m00s", durationS: 600 });
  await p.onKey(key("u")); assert.equal(p.active, false); assert.equal(app.status, S.liveEnded); }
{ const tp = (x: { id: number; name: string }) => ({ ...x, position: null }); // Review Focus: not 2 + 2
  const sess = ongoingSession({ team1: [tp(P.roman)], team2: [tp(P.laco), tp(P.peter)], lineup: { team1: [tp(P.roman)], team2: [tp(P.laco), tp(P.peter)] } });
  const { p, app } = await setup({}, sess); const t = txt(p).join("\n");
  assert.ok(t.includes("Roman") && t.includes("Laco") && t.includes("Peter")); assert.equal(p.state!.lineup, null);
  await p.onKey(key("r")); assert.equal(app.status, S.liveNeedsTwoPerTeam); assert.equal(p.mode, "view"); }
{ const { p, app } = await setup(); // small pane: fields stay visible, older matches collapse
  for (let i = 0; i < 12; i++) await app.deps.api.createMatch(275, { team1: T1, team2: T2, score1: 10, score2: i, winner: 1 });
  await p.onKey(key("u")); await p.onKey(key("r")); const t = txt(p, 22).join("\n");
  assert.ok(t.includes(`${S.teamRed}: `) && t.includes(`${S.teamBlue}: `) && t.includes(S.match(12)) && t.includes("earlier")); }
{ const { p } = await setup({}, ongoingSession({ startedAt: "garbage" })); const t = txt(p).join("\n");
  assert.ok(!t.includes("NaN")); assert.ok(t.includes(`${S.sessionTime}: ${S.unknownValue}`)); }
assert.equal(S.earlier(3), "… 3 earlier");
console.log("livePanel ok");
