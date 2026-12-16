import assert from "node:assert/strict";
import type { Slots } from "../src/domain/types";
import { S } from "../src/strings";
import type { Intent } from "../src/ui/app";
import { TeamsScreen } from "../src/ui/screens/teams";
import { FakeApi } from "./support/fakeApi";
import { lastSession, P } from "./support/fixtures";
import { K, key, makeApp, text } from "./support/term";

const at = async (slots: Slots, intent: Intent = "start", over = {}) => {
  const s = makeApp(over); s.app.draft.slots = slots; s.app.draft.intent = intent; s.app.draft.lastSession = lastSession;
  await s.app.navigate("teams"); await (s.app.screens.teams as TeamsScreen).chanceReady; return s; };
const L: Slots = [P.roman, P.buko, P.laco, P.peter];
{ const { app, api } = await at(L); const t = text(app);
  assert.ok(t.includes(S.teamRed) && t.includes(S.teamBlue) && t.includes("43 %") && t.includes("57 %"));
  assert.deepEqual(api.calls.find((c) => c.call === "POST /elo/predict")!.body, { team1: [2, 5], team2: [8, 7], sessionId: 274 }); }
{ const { app } = await at(L);
  await app.onKey(key("a")); assert.equal(app.status, S.swapWith("Roman"));
  await app.onKey(key("d")); assert.deepEqual(app.draft.slots, [P.laco, P.buko, P.roman, P.peter]); assert.equal(app.status, S.positionsUpdated);
  await app.onKey(key("s")); await app.onKey(key("s")); assert.equal(app.status, ""); }
{ const { app } = await at(L); await app.onKey(key("x"));
  assert.deepEqual(app.draft.slots, [P.peter, P.laco, P.buko, P.roman]); assert.equal(app.status, S.lineupShuffled); }
{ const api = new FakeApi(); const table: Record<string, number> = { "6,4|2,5": 0.7, "6,2|4,5": 0.46, "6,5|2,4": 0.6 };
  api.predictFn = (a, b) => table[`${a}|${b}`] ?? 0.5;
  const { app } = await at([P.tomas, P.valer, P.roman, P.buko], "start", { api });
  await app.onKey(key("b")); assert.deepEqual(app.draft.slots, [P.tomas, P.roman, P.valer, P.buko]);
  assert.equal(app.status, S.closestSplit(46, 54)); }
{ const zoe = { name: "Zoe" }; const { app, api } = await at([P.roman, zoe, P.laco, P.peter]);
  assert.ok(text(app).includes(S.unknownValue)); assert.ok(!api.calls.some((c) => c.call === "POST /elo/predict"));
  await app.onKey(key("b")); assert.equal(app.status, S.balanceNeedsIds);
  await app.onKey(key("r")); assert.equal(app.status, S.qrNeedsIds(["Zoe"])); assert.equal(app.view, "teams");
  await app.onKey(key("o")); assert.equal(app.status, S.qrNeedsIds(["Zoe"]));
  await app.onKey(key("u")); assert.equal(app.view, "qr"); assert.equal(app.qrKind, "blue"); }
{ const api = new FakeApi(); api.hasKey = false; const { app } = await at(L, "start", { api });
  await app.onKey(K.enter); assert.equal(app.status, S.keyNeeded); assert.ok(!api.calls.some((c) => c.call === "POST /sessions")); }
{ const { app } = await at(L); await app.onKey(K.enter);
  assert.equal(app.view, "live"); assert.equal(app.live!.sessionId, 300); assert.deepEqual(app.live!.lineup, L); }
{ // F7: double enter sends one POST /sessions
  const { app, api } = await at(L); const release = api.hold("POST /sessions");
  const first = app.onKey(K.enter); const second = app.onKey(K.enter);
  release(); await first; await second;
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions").length, 1); assert.equal(app.view, "live"); }
{ // F8: new players cleared after start
  const { app } = await at(L); app.draft.newPlayers = [{ name: "Zoe" }]; app.draft.roster = [];
  await app.onKey(K.enter); assert.deepEqual(app.draft.newPlayers, []); assert.equal(app.draft.roster, null); }
{ const { app } = await at(L, "session-qr"); await app.onKey(K.enter); assert.equal(app.view, "qr"); assert.equal(app.qrKind, "session"); }
{ const { app } = await at(L, "team-qr"); assert.ok(text(app).includes("⏎ " + S.redQr)); await app.onKey(K.enter); assert.equal(app.qrKind, "red"); }
{ const { app } = await at(L); await app.onKey(key("c")); assert.equal(app.view, "picker"); }
{ const { app } = await at(L); await app.onKey(K.esc); assert.equal(app.view, "picker"); }
console.log("teams ok");
