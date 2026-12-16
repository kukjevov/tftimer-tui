import qrcode from "qrcode-generator";
import type { QrMatrix } from "../domain/types";

/**
 * qrcode-generator's default byte encoder keeps only the low byte of each UTF-16 unit.
 * Re-encoding the UTF-8 bytes as latin1 chars makes every byte survive intact.
 */
export function utf8Latin1(s: string): string {
  return Buffer.from(s, "utf8").toString("latin1");
}

/** Error correction M, automatic version, byte mode. */
export function qrMatrix(text: string): QrMatrix {
  const qr = qrcode(0, "M");
  qr.addData(utf8Latin1(text), "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
