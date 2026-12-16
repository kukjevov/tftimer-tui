import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QrMatrix } from "../domain/types";
import { encodePng } from "./png";
import { renderSvg } from "./svg";

/** Port of _fold in tftimer-mobile/lib/domain/team_code.dart. */
const FOLD: Record<string, string> = {
  á: "a",
  ä: "a",
  č: "c",
  ď: "d",
  é: "e",
  ě: "e",
  í: "i",
  ĺ: "l",
  ľ: "l",
  ň: "n",
  ó: "o",
  ô: "o",
  ö: "o",
  ř: "r",
  ŕ: "r",
  š: "s",
  ť: "t",
  ú: "u",
  ů: "u",
  ü: "u",
  ý: "y",
  ž: "z",
};

/** Port of _slug in tftimer-mobile/lib/domain/team_code.dart. */
export function slug(name: string): string {
  const folded = name
    .toLowerCase()
    .split("")
    .map((c) => FOLD[c] ?? c)
    .join("");
  const s = folded.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s === "" ? "player" : s;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** `tftimer-<kind>-<slug…>-<yyyymmdd-HHMMSS>` in local time, without extension. */
export function qrFileBase(kind: "team" | "session", names: string[], at: Date): string {
  const stamp =
    `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}` +
    `-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return ["tftimer", kind, ...names.map(slug), stamp].join("-");
}

/** Creates `dir` recursively and writes `<base>.png` and `<base>.svg`. Throws on write failure. */
export function saveQr(dir: string, base: string, m: QrMatrix, caption: string[], head: string[] = []): { png: string; svg: string } {
  mkdirSync(dir, { recursive: true });
  const png = join(dir, `${base}.png`);
  const svg = join(dir, `${base}.svg`);
  writeFileSync(png, encodePng(m));
  writeFileSync(svg, renderSvg(m, caption, { head }));
  return { png, svg };
}
