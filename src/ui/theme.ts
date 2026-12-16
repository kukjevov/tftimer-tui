import type { Side } from "../domain/types";

const RGB: Record<Side, [number, number, number]> = { red: [255, 100, 116], blue: [98, 170, 255] }; // #ff6474 / #62aaff
const C256: Record<Side, number> = { red: 204, blue: 75 };

const truecolor = (env: NodeJS.ProcessEnv) => /truecolor|24bit/i.test(env.COLORTERM ?? "");

/** Foreground escape for a team colour. */
export function teamColor(side: Side, env: NodeJS.ProcessEnv = process.env): string {
  return truecolor(env) ? `\x1b[38;2;${RGB[side].join(";")}m` : `\x1b[38;5;${C256[side]}m`;
}

/** Background escape for a team colour. */
export function teamBg(side: Side, env: NodeJS.ProcessEnv = process.env): string {
  return truecolor(env) ? `\x1b[48;2;${RGB[side].join(";")}m` : `\x1b[48;5;${C256[side]}m`;
}
