import { deflateSync } from "node:zlib";
import type { QrMatrix } from "../domain/types";

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (PNG/zlib polynomial). Precomputed table: zlib.crc32 needs Node ≥ 22. */
export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "latin1"), data])), 0);
  return Buffer.concat([head, Buffer.from(data), crc]);
}

/** 8-bit grayscale PNG of the matrix: dark = black, light = white, quiet zone around it. */
export function encodePng(m: QrMatrix, scale = 8, quiet = 4): Buffer {
  const modules = m.length;
  const size = (modules + quiet * 2) * scale;
  const stride = size + 1; // filter byte per row
  const raw = Buffer.alloc(stride * size, 255);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
  }
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (!m[r][c]) continue;
      for (let dy = 0; dy < scale; dy++) {
        const rowStart = (r + quiet) * scale + dy;
        const offset = rowStart * stride + 1 + (c + quiet) * scale;
        raw.fill(0, offset, offset + scale);
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // colour type: grayscale
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array(0)),
  ]);
}
