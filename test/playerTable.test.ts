import assert from "node:assert/strict";
import { sortRecent } from "../src/domain/roster";
import { S } from "../src/strings";
import { ansi, stripAnsi } from "../src/term";
import { PlayerTable } from "../src/ui/screens/playerTable";
import { P, players } from "./support/fixtures";
import { K, key, makeApp } from "./support/term";

const setup = () => { const s = makeApp(); s.app.draft.roster = sortRecent(players.map((p) => ({ ...p })));
  return { ...s, t: new PlayerTable(s.app) }; };
const lines = (t: PlayerTable, w = 100, h = 30) => t.render(w, h).map(stripAnsi);
const type = (t: PlayerTable, s: string) => { for (const ch of s) assert.equal(t.onKey(key(ch.toLowerCase(), { seq: ch })), true); };

{ const { t } = setup();
  assert.deepEqual(t.rows().map((r) => r.name), ["Buko", "Laco", "Peter", "Roman", "Noro", "Tomas", "Valer", "Adam"]);
  const header = lines(t).find((l) => l.includes(S.player))!;
  const idx = ["RD", "RA", S.player, "BA", "BD"].map((h) => header.indexOf(h));
  assert.deepEqual([...idx].sort((a, b) => a - b), idx); assert.ok(idx[0]! > 20, "table is centered"); }
{ const { app, t } = setup();
  t.onKey(key("a")); t.onKey(K.down); t.onKey(key("s")); t.onKey(K.up); t.onKey(key("d"));
  assert.deepEqual(app.draft.slots, [null, P.laco, P.buko, null]);
  const ls = lines(t); const header = ls.find((l) => l.includes(S.player))!;
  assert.equal(ls.find((l) => l.includes("Buko"))!.indexOf("●"), header.indexOf("BA"));
  assert.equal(ls.find((l) => l.includes("Laco"))!.indexOf("●"), header.indexOf("RA"));
  t.onKey(key("d")); assert.equal(app.draft.slots[2], null); }
{ const { t } = setup(); // cursor row highlighted
  assert.ok(t.render(100, 30).some((l) => l.includes(ansi.reverse) && stripAnsi(l).includes("▸ ") && stripAnsi(l).includes("Buko"))); }
{ const { t } = setup(); // search: digits/h/l/q are text (Review Focus)
  assert.equal(t.onKey(key("/")), true); type(t, "Ro1hq"); assert.equal(t.query, "Ro1hq");
  assert.equal(t.onKey(K.esc), true); assert.equal(t.query, ""); assert.equal(t.searching, true);
  type(t, "ro"); assert.equal(t.onKey(K.enter), true); assert.equal(t.searching, false); assert.equal(t.query, "ro");
  assert.deepEqual(t.rows().map((r) => r.name), ["Roman", "Noro"]);
  assert.ok(lines(t).some((l) => l.includes(`${S.searchPlayers}: ro`)));
  assert.equal(t.onKey(K.esc), true); assert.equal(t.query, ""); assert.equal(t.onKey(K.esc), false); }
{ const { app, t } = setup(); // paste
  assert.equal(t.onKey(key("paste", { seq: "qaaa" })), false); assert.deepEqual(app.draft.slots, [null, null, null, null]);
  t.onKey(key("/")); t.onKey(key("paste", { seq: "Ro\r\nm" })); assert.equal(t.query, "Rom"); }
{ const { t } = setup(); // not consumed outside search
  for (const n of ["1", "4", "h", "l", "q", "tab", "return", "u"]) assert.equal(t.onKey(key(n)), false, n); }
{ const { app, t } = setup(); // scrolling keeps the cursor visible
  app.draft.roster = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, name: `Player ${String(i).padStart(2, "0")}`, lastPlayed: null }));
  for (let i = 0; i < 20; i++) t.onKey(key("j"));
  const ls = lines(t, 100, 10); assert.ok(ls.length <= 10); assert.ok(ls.some((l) => l.includes("Player 20")));
  assert.ok(!ls.some((l) => l.includes("Player 00"))); }
{ const { app, t } = setup(); app.draft.roster = null; assert.ok(lines(t).some((l) => l.includes(S.loadingPlayers))); }
{ const { t } = setup(); t.onKey(key("/")); type(t, "zzzz"); assert.ok(lines(t).some((l) => l.includes(S.noPlayers))); }
{ const { t } = setup(); t.onKey(key("/")); // M5: search line lines up with the table
  const ls = lines(t); const s = ls.find((l) => l.includes(S.searchPlayers))!; const header = ls.find((l) => l.includes(S.player))!;
  assert.equal(s.indexOf(S.searchPlayers), header.indexOf("RD")); }
{ const { app, t } = setup(); app.draft.roster = null; t.playersFailed = true; // I2
  const l = lines(t).join("\n"); assert.ok(l.includes(S.playersFailed) && !l.includes(S.loadingPlayers)); }
console.log("playerTable ok");
