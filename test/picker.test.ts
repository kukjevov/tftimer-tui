import assert from "node:assert/strict";
import { ApiError } from "../src/api";
import { S } from "../src/strings";
import { PickerScreen } from "../src/ui/screens/picker";
import { FakeApi } from "./support/fakeApi";
import { P } from "./support/fixtures";
import { K, key, makeApp, text, typeText } from "./support/term";

const open = async () => { const s = makeApp(); await s.app.navigate("picker"); return s; };
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  assert.deepEqual(p.rows().map((r) => r.name), ["Buko", "Laco", "Peter", "Roman", "Noro", "Tomas", "Valer", "Adam"]);
  assert.ok(text(app).includes(S.recent) && text(app).includes(S.selected(0))); }
{ const { app } = await open();
  await app.onKey(key("a"));                     // Buko → Red Defense
  await app.onKey(K.down); await app.onKey(key("s")); // Laco → Red Attack
  await app.onKey(K.up); await app.onKey(key("d"));   // Buko moves to Blue Attack
  assert.deepEqual(app.draft.slots, [null, P.laco, P.buko, null]);
  await app.onKey(key("d")); assert.equal(app.draft.slots[2], null); // toggle off
  assert.ok(text(app).includes(S.selected(1))); }
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("/")); await typeText(app, "Roq");  // q and o are text, not commands
  assert.equal(p.query, "Roq"); assert.equal(app.view, "picker");
  await app.onKey(K.backspace); assert.deepEqual(p.rows().map((r) => r.name), ["Roman", "Noro"]);
  await app.onKey(K.enter); assert.equal(p.searching, false); assert.equal(p.query, "Ro");
  await app.onKey(key("a")); assert.deepEqual(app.draft.slots[0], P.roman);
  await app.onKey(K.esc); assert.equal(p.query, ""); await app.onKey(K.esc); assert.equal(app.view, "home"); }
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("/")); await app.onKey(key("", { seq: "Ľ" })); assert.equal(p.query, "Ľ"); }
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("*")); await app.onKey(K.tab);  // favourite Buko, switch tab
  assert.equal(p.tab, "favorites"); assert.deepEqual(p.rows().map((r) => r.name), ["Buko"]);
  assert.deepEqual([...app.deps.favorites.ids()], [5]); }
{ const { app } = await open();
  await app.onKey(key("l")); assert.deepEqual(app.draft.slots, [P.roman, P.buko, P.laco, P.peter]);
  await app.onKey(K.enter); assert.equal(app.view, "teams"); }
{ const api = new FakeApi(); api.sessionsData = []; const { app } = makeApp({ api }); await app.navigate("picker");
  await app.onKey(key("l")); assert.equal(app.status, S.noLastLineup); }
{ const { app } = await open();
  await app.onKey(key("/")); await typeText(app, "zoe"); assert.ok(text(app).includes(S.addAsNew("zoe")));
  await app.onKey(K.enter); await app.onKey(key("n"));
  assert.deepEqual(app.draft.newPlayers, [{ name: "zoe" }]);
  await app.onKey(key("f")); assert.deepEqual(app.draft.slots[3], { name: "zoe" }); }
{ const { app } = await open();
  await app.onKey(key("a")); await app.onKey(K.down); await app.onKey(key("s")); await app.onKey(K.down); await app.onKey(key("d"));
  await app.onKey(K.enter); assert.equal(app.view, "picker"); assert.equal(app.status, S.pickerPartial); }
{ // sessions(1) failure only leaves lastSession null
  const api = new FakeApi(); api.failWith = (c) => (c.startsWith("GET /sessions") ? new ApiError("network", "x") : null);
  const { app } = makeApp({ api }); await app.navigate("picker");
  assert.equal(app.draft.lastSession, null); assert.equal(app.draft.roster?.length, 8); }
{ // paste: ignored in normal mode, appended (control chars stripped) in search mode
  const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("paste", { seq: "qaaa" })); assert.equal(app.view, "picker"); assert.deepEqual(app.draft.slots, [null, null, null, null]);
  await app.onKey(key("/")); await app.onKey(key("paste", { seq: "Ro\r\nm" })); assert.equal(p.query, "Rom"); assert.equal(p.searching, true);
  await app.onKey(key("paste", { seq: "an" })); assert.equal(p.query, "Roman"); }
{ const { app } = await open(); await app.onKey(key("/")); await typeText(app, "zzzz");
  assert.ok(text(app).includes(S.noPlayers)); assert.ok(text(app).includes(S.helpSearch)); }
console.log("picker ok");
