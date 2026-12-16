import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { ApiError } from "../src/api";
import type { Slots } from "../src/domain/types";
import { S } from "../src/strings";
import { ansi, stripAnsi, visibleWidth } from "../src/term";
import { teamColor } from "../src/ui/theme";
import { FakeApi } from "./support/fakeApi";
import { ongoingSession, P } from "./support/fixtures";
import { K, key, makeApp, text, typeText } from "./support/term";

const L: Slots = [P.roman, P.buko, P.laco, P.peter];
const open = async (api = new FakeApi()) => { const s = makeApp({ api }); await s.app.home.enter(); await s.app.home.live.chanceReady; return s; };

{ const { app, api } = await open(); const t = text(app);
  assert.deepEqual(api.calls.map((c) => c.call), ["GET /players", "GET /sessions?limit=1"]);
  for (const s of ["1 New session", "2 Session QR", "3 Team Red QR", "4 Team Blue QR", "Buko", S.player]) assert.ok(t.includes(s), s);
  assert.equal(app.home.tab, 0); }
{ const { app } = await open(); const h = app.home;
  await app.onKey(key("3")); assert.equal(h.tab, 2); await app.onKey(key("h")); assert.equal(h.tab, 1);
  await app.onKey(key("h")); await app.onKey(key("h")); assert.equal(h.tab, 0);
  for (let i = 0; i < 5; i++) await app.onKey(key("l")); assert.equal(h.tab, 3);
  await app.onKey(K.tab); assert.equal(h.tab, 0); }
{ const { app } = await open(); // shared selection across tabs
  await app.onKey(key("a")); await app.onKey(key("2")); assert.deepEqual(app.draft.slots[0], P.buko);
  assert.ok(text(app).includes("RD Buko")); }
{ const { app, exits } = await open(); // Review Focus: keys in search go to the query
  await app.onKey(key("/")); await typeText(app, "1h4q"); await app.onKey(K.tab);
  assert.equal(app.home.table.query, "1h4q"); assert.equal(app.home.tab, 0); assert.deepEqual(exits, []);
  assert.ok(text(app).includes(S.helpTableSearch)); }
{ const api = new FakeApi(); api.hasKey = false; const { app } = await open(api);
  assert.ok(text(app).includes(S.readOnly)); app.draft.slots = [...L] as Slots;
  await app.onKey(K.enter); assert.equal(app.status, S.keyNeeded); assert.ok(!api.calls.some((c) => c.call === "POST /sessions")); }
{ const { app, api } = await open(); app.draft.slots = [P.roman, P.buko, P.laco, null];
  await app.onKey(K.enter); assert.equal(app.status, S.pickerPartial);
  app.draft.slots = [...L] as Slots; await app.onKey(K.enter); await app.home.live.chanceReady;
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions").length, 1);
  assert.equal(app.home.live.state!.detail.session.id, 300);
  const t = text(app); assert.ok(t.includes("1 Live session") && t.includes(S.liveSession(300))); }
{ const { app, api } = await open(); app.draft.slots = [...L] as Slots; // double ⏎ while starting → one POST
  const release = api.hold("POST /sessions"); const first = app.onKey(K.enter); await app.onKey(K.enter);
  release(); await first; assert.equal(api.calls.filter((c) => c.call === "POST /sessions").length, 1); }
{ const { app, api } = await open(); app.draft.slots = [...L] as Slots; await app.onKey(K.enter); // double ⏎ while saving → one POST
  await app.onKey(key("r")); await typeText(app, "10"); await app.onKey(K.tab); await typeText(app, "8");
  const release = api.hold("POST /sessions/300/matches"); const first = app.onKey(K.enter); await app.onKey(K.enter);
  release(); await first; assert.equal(api.calls.filter((c) => c.call === "POST /sessions/300/matches").length, 1); }
{ const api = new FakeApi(); api.hasKey = false; api.sessionsData.unshift(ongoingSession()); const { app } = await open(api);
  assert.equal(app.home.live.active, true); assert.ok(text(app).includes(S.liveSession(275)));
  await app.onKey(key("r")); assert.equal(app.status, S.keyNeeded); }
{ const { app } = await open(); app.draft.slots = [...L] as Slots; const dir = app.deps.config.qrDir;
  await app.onKey(key("2")); await app.onKey(K.enter); assert.equal(app.home.qr.session.shown, true);
  assert.ok(text(app).includes("TFTIMER SESSION")); assert.ok(text(app).includes(S.helpQrTab.split(" · ")[0]!));
  await app.onKey(key("1")); await app.onKey(key("2")); assert.equal(app.home.qr.session.shown, true);
  assert.equal(readdirSync(dir).length, 2);
  await app.onKey(K.esc); assert.equal(app.home.qr.session.shown, false); assert.deepEqual(app.draft.slots, L); }
{ const { app } = await open(); app.draft.slots = [P.roman, P.buko, null, null];
  await app.onKey(key("3")); await app.onKey(K.enter); assert.equal(app.home.qr.red.shown, true);
  await app.onKey(key("4")); await app.onKey(K.enter); assert.equal(app.home.qr.blue.shown, false); assert.equal(app.status, S.pickerPartial);
  await app.onKey(key("2")); await app.onKey(K.enter); assert.equal(app.home.qr.session.shown, false); }
{ const api = new FakeApi(); api.failWith = (c) => (c.startsWith("GET /sessions") ? new ApiError("network", "n") : null);
  const { app } = await open(api); // Review Focus: detection fails at start
  assert.equal(app.status, S.noConnection); assert.equal(app.home.live.active, false); assert.equal(app.draft.roster?.length, 8);
  api.failWith = () => null; api.sessionsData.unshift(ongoingSession()); await app.onKey(key("u"));
  assert.equal(app.home.live.active, true); }
{ const { app } = await open(); app.draft.slots = [...L] as Slots; await app.onKey(K.enter);
  await app.onKey(key("e")); await app.onKey(key("y"));
  assert.equal(app.home.live.active, false); assert.equal(app.status, S.sessionEnded("10m00s")); assert.ok(text(app).includes("1 New session")); }
{ const { app, exits, term } = await open(); await app.onKey(key("q")); assert.deepEqual(exits, [0]); assert.equal(term.stops, 1); }
// final-review fixes
{ const { app } = await open(); app.draft.slots = [P.roman, P.buko, P.laco, null]; await app.onKey(key("4")); // I1 stale status
  await app.onKey(K.enter); assert.equal(app.status, S.pickerPartial);
  app.draft.slots = [...L] as Slots; await app.onKey(K.enter); assert.equal(app.home.qr.blue.shown, true); assert.equal(app.status, "");
  app.status = "stale"; await app.onKey(key("1")); assert.equal(app.status, ""); }
{ const api = new FakeApi(); api.failWith = (c) => (c === "GET /players" ? new ApiError("network", "n") : null); // I2
  const { app } = await open(api); assert.equal(app.status, S.noConnection); assert.equal(app.draft.roster, null);
  assert.ok(text(app).includes(S.playersFailed)); assert.ok(!text(app).includes(S.loadingPlayers)); }
{ const s = await open(); s.term.cols = 60; s.term.rows = 20; s.app.draft.slots = [...L] as Slots; await s.app.onKey(K.enter); // I3 + M1/M2
  await s.app.onKey(key("r")); await typeText(s.app, "10"); const t = text(s.app);
  assert.ok(t.includes("Team Blue:") && t.includes("Team Red:"), t);
  await s.app.onKey(K.esc); await s.app.onKey(key("e")); assert.ok(text(s.app).includes(S.endSessionQ));
  await s.app.onKey(key("n")); const tb = s.app.frame()[0]!; assert.ok(tb.includes("4 Blue QR"), tb); }
{ const s = await open(); const lastLine = stripAnsi(s.app.frame().at(-1)!); // M1 help fits at 100 cols
  assert.ok(lastLine.includes("q quit"), lastLine); }
{ const api = new FakeApi(); api.hasKey = false; const s = await open(api); s.term.cols = 60; // M3
  for (const l of s.app.frame()) assert.ok(visibleWidth(l) <= 60); assert.ok(text(s.app).includes(S.readOnly)); }
{ const s = await open(); await s.app.onKey(key("3")); assert.ok(s.app.frame()[0]!.includes(teamColor("red") + ansi.reverse) || s.app.frame()[0]!.includes(ansi.reverse + ansi.bold + teamColor("red"))); } // M4
console.log("homeTabs ok");
