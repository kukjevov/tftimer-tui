import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Lineup } from "../src/domain/types";
import { S } from "../src/strings";
import { qrPayload, type QrKind } from "../src/ui/qrContent";
import { QrScreen } from "../src/ui/screens/qr";
import { P } from "./support/fixtures";
import { K, key, makeApp, text } from "./support/term";

const L: Lineup = [P.roman, P.buko, P.laco, { id: 3, name: "Peter" }];
const show = async (kind: QrKind, over = {}) => {
  const s = makeApp(over); s.app.draft.slots = [...L]; s.app.qrKind = kind; await s.app.navigate("qr"); return s;
};
const flat = (s: string) => s.replace(/\s+/g, "");
{ const { app } = await show("red"); const q = app.screens.qr as QrScreen;
  const dir = app.deps.config.qrDir;
  assert.deepEqual(q.files, {
    png: join(dir, "tftimer-team-roman-buko-20261216-090000.png"),
    svg: join(dir, "tftimer-team-roman-buko-20261216-090000.svg"),
  });
  assert.ok(existsSync(q.files!.png) && existsSync(q.files!.svg));
  const t = text(app);
  assert.ok(t.includes(S.qrSaved) && t.includes("▀") && t.includes(S.qrTitleTeam(S.teamRed)));
  assert.ok(flat(t).includes(flat(q.files!.png)) && flat(t).includes(flat(q.files!.svg)));
  await app.onKey(key("o")); assert.equal(q.payload, qrPayload("session", L));
  assert.ok(q.files!.png.endsWith("tftimer-session-roman-buko-laco-peter-20261216-090000.png"));
  await app.onKey(key("u")); assert.equal(q.payload, qrPayload("blue", L));
  await app.onKey(K.esc); assert.equal(app.view, "teams"); }
{ // long paths wrap instead of clipping (F2)
  const { app, term } = await show("red"); term.cols = 60;
  assert.ok(flat(text(app)).includes(flat((app.screens.qr as QrScreen).files!.png))); }
{ // long qr_dir at 80 cols: full paths always visible, QR barely fits or message is cut (F-long)
  const long = join(mkdtempSync(join(tmpdir(), "tft-")), ".local/share/tftimer-tui/qr/with/a/deeper/directory/tree");
  for (const rowsN of [24, 28, 30, 32, 34, 36, 40, 60]) {
    const { app, term } = await show("session"); term.cols = 80; term.rows = rowsN;
    app.deps.config.qrDir = long; await app.navigate("qr");
    const q = app.screens.qr as QrScreen; const fr = app.frame().join("\n");
    assert.ok(flat(fr).includes(flat(q.files!.png)) && flat(fr).includes(flat(q.files!.svg)), "paths @" + rowsN);
  } }
{ // qr too small: message instead of the QR, files still listed
  const { app, term } = await show("session"); term.cols = 60; term.rows = 12;
  const t = text(app);
  assert.ok(flat(t).includes(flat("Enlarge the terminal to 45×"))); assert.ok(!t.includes("▀"));
  const q = app.screens.qr as QrScreen;
  assert.ok(flat(t).includes(flat(q.files!.png)) && flat(t).includes(flat(q.files!.svg))); }
{ // unwritable qr_dir: QR still shown, error in status
  const blocker = join(mkdtempSync(join(tmpdir(), "tft-")), "file"); writeFileSync(blocker, "x");
  const s = makeApp(); s.app.deps.config.qrDir = join(blocker, "qr"); s.app.draft.slots = [...L]; s.app.qrKind = "red";
  await s.app.navigate("qr");
  assert.ok(s.app.status.startsWith("Couldn’t save QR files:")); assert.ok(text(s.app).includes("▀"));
  assert.equal((s.app.screens.qr as QrScreen).files, null); }
{ // quit
  const { app, exits } = await show("red"); await app.onKey(key("q")); assert.deepEqual(exits, [0]); }
{ // id guard lives in app.openQr: missing ids keep the QR view
  const { app } = await show("red"); app.draft.slots = [P.roman, { name: "New" }, P.laco, P.peter] as never;
  await app.onKey(key("o")); assert.equal(app.view, "qr"); assert.ok(app.status.length > 0); }
console.log("qrView ok");
