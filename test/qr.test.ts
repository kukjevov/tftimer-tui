import assert from "node:assert/strict";
import qrcode from "qrcode-generator";
import { qrMatrix, utf8Latin1 } from "../src/qr/matrix";
import { QR_QUIET, qrTerminalSize, renderQrLines } from "../src/qr/terminal";

const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

type Encoder = (s: string) => number[];
function matrixWith(text: string, encoder: Encoder): boolean[][] {
  const original = qrcode.stringToBytes;
  qrcode.stringToBytes = encoder;
  try {
    const qr = qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
  } finally {
    qrcode.stringToBytes = original;
  }
}

{
  assert.equal(utf8Latin1("Ľ"), "\u00c4\u00bd");
  assert.equal(utf8Latin1("Roman"), "Roman");
}

{
  const team = 'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}';
  const m = qrMatrix(team);
  assert.equal(m.length, 37);
  assert.ok(m.every((row) => row.length === 37)); // version 5 at M for 79 bytes
  assert.deepEqual(m[0].slice(0, 8), [true, true, true, true, true, true, true, false]); // finder pattern + separator
  assert.equal(qrMatrix("tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=7:Peter").length, 37);
  assert.equal(qrMatrix("Ľubo").length, 21);
}

{
  // UTF-8 bytes: must equal the symbol built from explicit UTF-8 bytes,
  // and must differ from the default low-byte encoding.
  const text = "Ľubomír Šimončík";
  const utf8Bytes: Encoder = (s) => Array.from(Buffer.from(s, "utf8"));
  const lowByte: Encoder = (s) => Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);
  assert.deepEqual(qrMatrix(text), matrixWith(text, utf8Bytes));
  assert.notDeepEqual(qrMatrix(text), matrixWith(text, lowByte));
}

{
  assert.deepEqual(renderQrLines([[true, false], [false, true]], 0).map(stripAnsi), ["▄▀"]);
  assert.deepEqual(renderQrLines([[true, false], [false, true]], 1).map(stripAnsi), ["█▀██", "██▄█"]);
}

{
  const m = qrMatrix('tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}');
  assert.equal(QR_QUIET, 4);
  assert.deepEqual(qrTerminalSize(m), { cols: 45, rows: 23 });
  const lines = renderQrLines(m);
  assert.equal(lines.length, 23);
  assert.ok(lines.every((l) => [...stripAnsi(l)].length === 45 && l.startsWith("\x1b[38;5;231m\x1b[48;5;16m")));
}

console.log("qr ok");
