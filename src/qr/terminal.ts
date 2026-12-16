import type { QrMatrix } from "../domain/types";

export const QR_QUIET = 4;

const LIGHT_ON_DARK = "\x1b[38;5;231m\x1b[48;5;16m";
const RESET = "\x1b[0m";

/** Columns and terminal rows needed to draw the matrix with a quiet zone. */
export function qrTerminalSize(m: QrMatrix, quiet = QR_QUIET): { cols: number; rows: number } {
  const size = m.length + 2 * quiet;
  return { cols: size, rows: Math.ceil(size / 2) };
}

/**
 * Half-block rendering. Light modules are drawn as foreground so the code scans
 * on both dark and light terminal themes. Cells outside the matrix count as light.
 */
export function renderQrLines(m: QrMatrix, quiet = QR_QUIET): string[] {
  const size = m.length + 2 * quiet;
  const dark = (r: number, c: number): boolean => {
    const row = r - quiet;
    const col = c - quiet;
    return row >= 0 && col >= 0 && row < m.length && col < m.length && m[row][col];
  };
  const lines: string[] = [];
  for (let r = 0; r < size; r += 2) {
    let cells = "";
    for (let c = 0; c < size; c++) {
      const topLight = !dark(r, c);
      const bottomLight = r + 1 >= size ? true : !dark(r + 1, c);
      if (topLight && bottomLight) cells += "█";
      else if (topLight) cells += "▀";
      else if (bottomLight) cells += "▄";
      else cells += " ";
    }
    lines.push(LIGHT_ON_DARK + cells + RESET);
  }
  return lines;
}
