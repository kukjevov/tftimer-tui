import assert from "node:assert/strict";
import { ApiError } from "../src/api";
import { S } from "../src/strings";
import { P } from "./support/fixtures";
import { K, key, makeApp, text } from "./support/term";

{ // frame height and tab bar
  const { app } = makeApp(); await app.home.enter();
  assert.equal(app.frame().length, 40);
  assert.ok(text(app).split("\n")[0]!.includes("1 New session")); }
{ const { app, term, exits } = makeApp(); await app.home.enter();
  await app.onKey(K.ctrlC); assert.equal(term.stops, 1); assert.deepEqual(exits, [0]); }
{ // Ctrl+C quits even while loading
  const { app, term, exits } = makeApp(); await app.home.enter();
  let release!: () => void; const p = app.withLoading("Working…", () => new Promise<void>((r) => (release = r)));
  await app.onKey(K.ctrlC); assert.equal(term.stops, 1); assert.deepEqual(exits, [0]);
  release(); await p; }
{ // loading guard: keys ignored while loading
  const { app } = makeApp(); await app.home.enter();
  let release!: () => void; const p = app.withLoading("Working…", () => new Promise<void>((r) => (release = r)));
  assert.equal(app.loading, true); assert.ok(text(app).includes("⏳ Working…"));
  await app.onKey(key("2")); assert.equal(app.home.tab, 0);
  release(); await p; assert.equal(app.loading, false); }
{ // withLoading error → status message, no throw
  const { app } = makeApp();
  assert.equal(await app.withLoading("x", async () => { throw new ApiError("network", "n"); }), undefined);
  assert.equal(app.status, S.noConnection); assert.equal(app.loading, false); }
{ // onKey error: screen handler throws → status, app alive
  const { app } = makeApp(); await app.home.enter();
  app.home.onKey = () => { throw new Error("boom"); };
  await app.onKey(key("x")); assert.equal(app.status, S.loadFailed); }
{ // coalesced render
  const { app, term } = makeApp(); let n = 0; const r = term.render.bind(term); term.render = (l) => { n++; r(l); };
  app.requestRender(); app.requestRender(); await new Promise((r) => setImmediate(r)); assert.equal(n, 1); }
{ // help is truncated, never dropped
  const { app, term } = makeApp(); term.cols = 30; await app.home.enter();
  assert.ok(app.frame()[39]!.length > 0 && text(app).split("\n")[39]!.includes("j/k")); }
{ // status keeps its full text at 100 cols; help is the part truncated (but not dropped)
  const { app } = makeApp(); await app.home.enter();
  const long = S.qrNeedsIds(["Newbie", "Zed", "Another"]); app.status = long;
  const bar = text(app).split("\n")[39]!;
  assert.ok(bar.includes(long), bar); assert.ok(bar.includes("j/k")); }

// win chance refresh
{ const { app, api } = makeApp(); await app.home.enter();
  const lu: [typeof P.roman, typeof P.buko, typeof P.peter, typeof P.laco] = [P.roman, P.buko, P.peter, P.laco];
  await app.refreshWinChance(lu, 274);
  assert.deepEqual(app.winChance, { red: 43, blue: 57 });
  assert.deepEqual(api.calls.at(-1), { call: "POST /elo/predict", body: { team1: [2, 5], team2: [7, 8], sessionId: 274 } });
  api.failWith = () => new ApiError("network", "n"); await app.refreshWinChance(lu, 274);
  assert.equal(app.winChance, null);
  api.failWith = () => null;
  await app.refreshWinChance([P.roman, P.buko, P.peter, { name: "New" }], 274); assert.equal(app.winChance, null); }
{ // stale win chance is cleared at the start of a refresh
  const { app } = makeApp(); await app.home.enter();
  const lu: [typeof P.roman, typeof P.buko, typeof P.peter, typeof P.laco] = [P.roman, P.buko, P.peter, P.laco];
  await app.refreshWinChance(lu, 274); assert.ok(app.winChance !== null);
  const p = app.refreshWinChance(lu, 274); assert.equal(app.winChance, null); await p; assert.ok(app.winChance !== null); }
console.log("app ok");
