import type { QrMatrix } from "../domain/types";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Printable SVG: white background, one black rect per dark module, caption lines below the QR. */
export function renderSvg(
  m: QrMatrix,
  caption: string[],
  opts: { module?: number; quiet?: number; head?: string[] } = {},
): string {
  const module = opts.module ?? 8;
  const quiet = opts.quiet ?? 4;
  const head = opts.head ?? [];
  const qrPx = (m.length + quiet * 2) * module;
  const lineHeight = Math.round(module * 3);
  const headPx = head.length ? lineHeight * head.length + module * 2 : 0;
  const captionPx = caption.length ? lineHeight * caption.length + module * 2 : 0;
  const width = qrPx;
  const height = headPx + qrPx + captionPx;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#fff"/>`,
  ];
  const text = (line: string, y: number, bold: boolean): string =>
    `<text x="${width / 2}" y="${y}" font-family="sans-serif" font-size="${lineHeight}"${bold ? ' font-weight="bold"' : ""} text-anchor="middle">${escapeXml(line)}</text>`;
  head.forEach((line, i) => parts.push(text(line, module * 2 + lineHeight * (i + 1) - Math.round(lineHeight / 4), true)));
  for (let r = 0; r < m.length; r++) {
    for (let c = 0; c < m[r].length; c++) {
      if (!m[r][c]) continue;
      const x = (c + quiet) * module;
      const y = headPx + (r + quiet) * module;
      parts.push(`<rect x="${x}" y="${y}" width="${module}" height="${module}" fill="#000"/>`);
    }
  }
  caption.forEach((line, i) =>
    parts.push(text(line, headPx + qrPx + module * 2 + lineHeight * (i + 1) - Math.round(lineHeight / 4), false)),
  );
  parts.push("</svg>");
  return parts.join("\n");
}
