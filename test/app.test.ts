import assert from "node:assert/strict";
import { ApiError } from "../src/api";
import { S } from "../src/strings";
import { FakeApi } from "./support/fakeApi";
import { P } from "./support/fixtures";
import { K, key, makeApp, text } from "./support/term";

{ const { app } = makeApp(); await app.navigate("home");
  const t = text(app);
  assert.ok(t.includes(S.homeStart) && t.includes(S.homeTeamQr) && t.includes(S.homeSessionQr) && t.includes("Server http://mock"));
  assert.ok(!t.includes(S.keyNeeded)); assert.equal(app.frame().length, 40); }
{ const api = new FakeApi(); api.hasKey = false; const { app } = makeApp({ api }); await app.navigate("home");
  assert.ok(text(app).includes(S.keyNeeded)); }
{ const { app } = makeApp(); await app.navigate("home");
  await app.onKey(key("j")); await app.onKey(K.enter);
  assert.equal(app.draft.intent, "team-qr"); assert.equal(app.view, "picker"); }
{ // q and the Quit entry quit; going back keeps slots
  const { app, term, exits } = makeApp(); await app.navigate("home");
  await app.onKey(key("q")); assert.equal(term.stops, 1); assert.deepEqual(exits, [0]); }
{ const { app, exits } = makeApp(); await app.navigate("home");
  for (let i = 0; i < 3; i++) await app.onKey(K.down);
  await app.onKey(K.enter); assert.deepEqual(exits, [0]); }
{ const { app } = makeApp(); await app.navigate("home");
  app.draft.slots[0] = P.roman; await app.onKey(K.enter); await app.onKey(K.esc);
  assert.equal(app.view, "home"); assert.equal(app.draft.slots[0], P.roman); assert.equal(app.draft.intent, "start"); }
{ const { app, term, exits } = makeApp(); await app.navigate("home");
  await app.onKey(K.ctrlC); assert.equal(term.stops, 1); assert.deepEqual(exits, [0]); }
{ // F6: Ctrl+C quits even while loading
  const { app, term, exits } = makeApp(); await app.navigate("home");
  let release!: () => void; const p = app.withLoading("Working…", () => new Promise<void>((r) => (release = r)));
  await app.onKey(K.ctrlC); assert.equal(term.stops, 1); assert.deepEqual(exits, [0]);
  release(); await p; }
{ // loading guard: keys ignored while loading
  const { app } = makeApp(); await app.navigate("home");
  let release!: () => void; const p = app.withLoading("Working…", () => new Promise<void>((r) => (release = r)));
  assert.equal(app.loading, true); assert.ok(text(app).includes("⏳ Working…"));
  await app.onKey(K.down); await app.onKey(K.enter); assert.equal(app.view, "home");
  release(); await p; assert.equal(app.loading, false); }
{ // withLoading error → status message, no throw
  const { app } = makeApp();
  assert.equal(await app.withLoading("x", async () => { throw new ApiError("network", "n"); }), undefined);
  assert.equal(app.status, S.noConnection); assert.equal(app.loading, false); }
{ // onKey error: screen handler throws → status, app alive
  const { app } = makeApp(); await app.navigate("home");
  app.screens.home.onKey = () => { throw new Error("boom"); };
  await app.onKey(key("x")); assert.equal(app.status, S.loadFailed); }
{ // coalesced render
  const { app, term } = makeApp(); let n = 0; const r = term.render.bind(term); term.render = (l) => { n++; r(l); };
  app.requestRender(); app.requestRender(); await new Promise((r) => setImmediate(r)); assert.equal(n, 1); }
{ // help is truncated, never dropped
  const { app, term } = makeApp(); term.cols = 30; await app.navigate("home");
  assert.ok(app.frame()[39]!.length > 0 && text(app).split("\n")[39]!.includes("j/k")); }

// F4: openQr
{ const { app } = makeApp(); await app.navigate("home");
  app.draft.slots = [P.roman, P.buko, { name: "Newbie" }, null];
  app.openQr("red"); assert.equal(app.view, "qr"); assert.equal(app.qrKind, "red"); }
{ const { app } = makeApp(); await app.navigate("home");
  app.draft.slots = [P.roman, P.buko, { name: "Newbie" }, { name: "Zed" }];
  app.openQr("blue"); assert.equal(app.view, "home"); assert.equal(app.status, S.qrNeedsIds(["Newbie", "Zed"]));
  app.openQr("session"); assert.equal(app.status, S.qrNeedsIds(["Newbie", "Zed"])); assert.equal(app.view, "home"); }
{ const { app } = makeApp(); await app.navigate("home");
  app.draft.slots = [P.roman, null, null, null];
  app.openQr("session"); assert.equal(app.view, "qr"); assert.equal(app.qrKind, "session"); }

// F4: win chance refresh
{ const { app, api } = makeApp(); await app.navigate("home");
  const lu: [typeof P.roman, typeof P.buko, typeof P.peter, typeof P.laco] = [P.roman, P.buko, P.peter, P.laco];
  await app.refreshWinChance(lu, 274);
  assert.deepEqual(app.winChance, { red: 43, blue: 57 });
  assert.deepEqual(api.calls.at(-1), { call: "POST /elo/predict", body: { team1: [2, 5], team2: [7, 8], sessionId: 274 } });
  api.failWith = () => new ApiError("network", "n"); await app.refreshWinChance(lu);
  assert.equal(app.winChance, null);
  await app.refreshWinChance([P.roman, P.buko, P.peter, { name: "New" }]); assert.equal(app.winChance, null); }

// stale win chance is cleared at the start of a refresh
{ const { app } = makeApp(); await app.navigate("home");
  const lu: [typeof P.roman, typeof P.buko, typeof P.peter, typeof P.laco] = [P.roman, P.buko, P.peter, P.laco];
  await app.refreshWinChance(lu); assert.ok(app.winChance !== null);
  const p = app.refreshWinChance(lu); assert.equal(app.winChance, null); await p; assert.ok(app.winChance !== null); }

// F8
{ const { app } = makeApp();
  app.draft.newPlayers = [{ name: "New" }]; app.draft.roster = [{ id: 1, name: "A", lastPlayed: null }];
  app.sessionStarted(); assert.deepEqual(app.draft.newPlayers, []); assert.equal(app.draft.roster, null); }
console.log("app ok");
{ // status keeps its full text at 80 cols; help is the part truncated (but not dropped)
  const { app } = makeApp(); await app.navigate("home");
  const long = S.qrNeedsIds(["Newbie", "Zed", "Another"]); app.status = long;
  const bar = text(app).split("\n")[39]!;
  assert.ok(bar.includes(long), bar); assert.ok(bar.includes("j/k")); }
