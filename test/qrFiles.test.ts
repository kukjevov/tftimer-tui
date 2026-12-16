import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import type { QrMatrix } from "../src/domain/types";
import { crc32, encodePng } from "../src/qr/png";
import { renderSvg } from "../src/qr/svg";
import { qrFileBase, saveQr, slug } from "../src/qr/files";

/** Concatenate the IDAT chunk payloads of a PNG. */
function idatOf(png: Buffer): Buffer {
  const parts: Buffer[] = [];
  let off = 8;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.subarray(off + 4, off + 8).toString("latin1");
    if (type === "IDAT") parts.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  return Buffer.concat(parts);
}

{
  const m: QrMatrix = [
    [true, false],
    [false, true],
  ];
  assert.equal(crc32(Buffer.from("IEND")), 0xae426082);

  const png = encodePng(m, 2, 1);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 8);
  assert.equal(png.readUInt32BE(20), 8); // (2 + 2*1) * 2
  assert.deepEqual([png[24], png[25]], [8, 0]); // bit depth 8, colour type 0

  const raw = inflateSync(idatOf(png));
  assert.equal(raw.length, 8 * (1 + 8));
  const px = (x: number, y: number) => raw[y * 9 + 1 + x];
  assert.equal(px(0, 0), 255);
  assert.equal(px(2, 2), 0);
  assert.equal(px(4, 2), 255);
  assert.equal(px(4, 4), 0);
}

{
  const m: QrMatrix = [
    [true, false],
    [false, true],
  ];
  const svg = renderSvg(m, ['Roman <D> & "Co"'], { module: 4, quiet: 1 });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.equal((svg.match(/fill="#000"/g) ?? []).length, 2);
  assert.ok(svg.includes("Roman &lt;D&gt; &amp; &quot;Co&quot;"));
}

{
  assert.equal(slug("Ľubomír Šťastný"), "lubomir-stastny");
  assert.equal(slug("★"), "player");
  assert.equal(
    qrFileBase("team", ["Roman", "Buko"], new Date(2026, 11, 16, 9, 30, 5)),
    "tftimer-team-roman-buko-20261216-093005",
  );
  assert.equal(
    qrFileBase("team", ["Ľubomír Šťastný", "★"], new Date(2026, 11, 16, 9, 30, 5)),
    "tftimer-team-lubomir-stastny-player-20261216-093005",
  );
}

{
  const m: QrMatrix = [
    [true, false],
    [false, true],
  ];
  const dir = join(mkdtempSync(join(tmpdir(), "tft-qr-")), "a", "b"); // nested, does not exist yet
  const base = "tftimer-session-x-20261216-093005";
  const out = saveQr(dir, base, m, ["New session"]);
  assert.deepEqual(out, { png: join(dir, `${base}.png`), svg: join(dir, `${base}.svg`) });
  assert.ok(existsSync(out.png) && existsSync(out.svg));

  const fileAsDir = join(dir, `${base}.png`);
  assert.throws(() => saveQr(fileAsDir, "y", m, []));
}

console.log("qrFiles ok");
{ const m: QrMatrix = [[true, false], [false, true]]; // title above the QR, lines below
  const svg = renderSvg(m, ["below"], { module: 4, quiet: 1, head: ["TITLE"] });
  assert.ok(svg.indexOf("TITLE") < svg.indexOf('fill="#000"') && svg.indexOf('fill="#000"') < svg.indexOf("below"));
  assert.ok(Number(/height="(\d+)"/.exec(svg)![1]) > (2 + 2) * 4); }
