import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Lineup } from "../src/domain/types";
import { S } from "../src/strings";
import { qrMatrix } from "../src/qr/matrix";
import { qrTerminalSize } from "../src/qr/terminal";
import { ansi, stripAnsi } from "../src/term";
import { qrPayload } from "../src/ui/qrContent";
import { QrPanel } from "../src/ui/screens/qrPanel";
import { teamColor } from "../src/ui/theme";
import { P } from "./support/fixtures";
import { makeApp } from "./support/term";

const L: Lineup = [P.roman, P.buko, P.laco, P.peter];
const flat = (s: string) => s.replace(/\s+/g, "");
const txt = (p: QrPanel, w = 100, h = 37) => stripAnsi(p.render(w, h).join("\n"));

{ const { app } = makeApp(); const p = new QrPanel(app, "session"); const dir = app.deps.config.qrDir;
  assert.equal(p.open([P.roman, P.buko, P.laco, null]), false); assert.equal(app.status, S.pickerPartial); assert.equal(p.shown, false);
  assert.equal(p.open([P.roman, P.buko, { name: "Newbie" }, P.peter]), false); assert.equal(app.status, S.qrNeedsIds(["Newbie"]));
  assert.deepEqual(readdirSync(dir), []);
  app.status = ""; assert.equal(p.open(L), true); assert.equal(p.shown, true); assert.equal(p.payload, qrPayload("session", L));
  assert.deepEqual(p.files, { png: join(dir, "tftimer-session-roman-buko-laco-peter-20261216-090000.png"),
    svg: join(dir, "tftimer-session-roman-buko-laco-peter-20261216-090000.svg") });
  const t = txt(p);
  for (const s of ["TFTIMER SESSION", "Team Red", "Roman · Defense", "Buko · Attack", "Team Blue", "Laco · Attack", "Peter · Defense", S.qrSaved, "▀"])
    assert.ok(t.includes(s), s);
  assert.ok(p.render(100, 37).join("\n").includes(teamColor("blue") + "Laco · Attack"));
  assert.ok(flat(t).includes(flat(p.files!.png)) && flat(t).includes(flat(p.files!.svg)));
  app.deps.now = () => new Date(2026, 11, 16, 9, 5, 0); txt(p); txt(p, 80, 30); // re-render never writes
  assert.equal(readdirSync(dir).length, 2);
  p.close(); assert.equal(p.shown, false); assert.deepEqual(p.render(100, 37), []);
  assert.equal(p.open(L), true); assert.equal(readdirSync(dir).length, 4); }
{ const { app } = makeApp(); const red = new QrPanel(app, "red");
  assert.equal(red.open([P.roman, P.buko, null, null]), true); assert.equal(red.payload, qrPayload("red", L));
  assert.ok(red.files!.png.endsWith("tftimer-team-roman-buko-20261216-090000.png")); assert.ok(txt(red).includes("TFTIMER TEAM"));
  const blue = new QrPanel(app, "blue"); assert.equal(blue.open([P.roman, P.buko, P.laco, null]), false); assert.equal(app.status, S.pickerPartial); }
{ const { app } = makeApp(); const p = new QrPanel(app, "session"); p.open(L); // too small: message + paths, no QR
  const t = txt(p, 60, 12); assert.ok(flat(t).includes(flat("Enlarge the terminal to"))); assert.ok(!t.includes("▀"));
  assert.ok(flat(t).includes(flat(p.files!.png))); }
{ const { app } = makeApp(); const p = new QrPanel(app, "red"); p.open(L); // long paths wrap at 60 cols
  assert.ok(flat(txt(p, 60, 37)).includes(flat(p.files!.png))); }
{ const blocker = join(mkdtempSync(join(tmpdir(), "tft-")), "file"); writeFileSync(blocker, "x");
  const { app } = makeApp(); app.deps.config.qrDir = join(blocker, "qr"); const p = new QrPanel(app, "red");
  assert.equal(p.open(L), true); assert.ok(app.status.startsWith("Couldn’t save QR files:")); assert.equal(p.files, null);
  assert.ok(txt(p).includes("▀")); }
// final-review fixes: M6 mobile card order, M8
{ const { app } = makeApp(); const p = new QrPanel(app, "red"); p.open(L); const t = stripAnsi(p.render(100, 37).join("\n")).split("\n");
  const title = t.findIndex((l) => l.includes("TFTIMER TEAM")), qr = t.findIndex((l) => l.includes("▀")), name = t.findIndex((l) => l.includes("Roman · Defense"));
  assert.ok(title >= 0 && title < qr && qr < name, `${title} ${qr} ${name}`); assert.ok(!t.join("\n").includes("Team Red ·"));
  assert.ok(p.render(100, 37).join("\n").includes(ansi.bold + "TFTIMER TEAM"));
  const svg = readFileSync(p.files!.svg, "utf8"); assert.ok(svg.indexOf("TFTIMER TEAM") < svg.indexOf("Roman · Defense"));
  assert.ok(svg.indexOf("TFTIMER TEAM") < svg.indexOf('fill="#000"')); }
{ const { app } = makeApp(); const p = new QrPanel(app, "session"); p.open(L); const need = /to (\d+)×(\d+)/.exec(p.render(60, 12).join(" "))!; // M8
  assert.ok(Number(need[2]) >= qrTerminalSize(qrMatrix(p.payload)).rows + 3, need[0]); }
console.log("qrPanel ok");
