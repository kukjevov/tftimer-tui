import { sessionLinkOf } from "../domain/sessionLink";
import { encodeTeamCode, teamCodeOf } from "../domain/teamCode";
import type { Lineup, Side, Slots } from "../domain/types";
import { S } from "../strings";

export type QrKind = "red" | "blue" | "session";

export interface CaptionLine {
  text: string;
  side?: Side;
  bold?: boolean;
}

/** Slots of a team as [defense, attack]. */
const TEAM_SLOTS: Record<Side, [number, number]> = { red: [0, 1], blue: [3, 2] };

const nameOf = (s: Slots, i: number): string => s[i]?.name ?? S.unknownValue;

export function qrPayload(kind: QrKind, s: Slots): string | null {
  if (kind === "session") return sessionLinkOf(s);
  const [d, a] = TEAM_SLOTS[kind];
  if (!s[d] || !s[a]) return null;
  const code = teamCodeOf(s as Lineup, kind);
  return code ? encodeTeamCode(code) : null;
}

/** Caption in the style of the mobile QR card. */
export function qrCaptionLines(kind: QrKind, s: Slots): CaptionLine[] {
  if (kind === "session") {
    return [
      { text: S.qrCardSession, bold: true },
      { text: S.teamRed, side: "red", bold: true },
      { text: S.cardLine(nameOf(s, 0), S.defense), side: "red" },
      { text: S.cardLine(nameOf(s, 1), S.attack), side: "red" },
      { text: S.teamBlue, side: "blue", bold: true },
      { text: S.cardLine(nameOf(s, 2), S.attack), side: "blue" },
      { text: S.cardLine(nameOf(s, 3), S.defense), side: "blue" },
    ];
  }
  const [d, a] = TEAM_SLOTS[kind];
  return [
    { text: S.qrCardTeam, bold: true },
    { text: S.cardLine(nameOf(s, d), S.defense), side: kind },
    { text: S.cardLine(nameOf(s, a), S.attack), side: kind },
  ];
}

export const qrCaption = (kind: QrKind, s: Slots): string[] => qrCaptionLines(kind, s).map((l) => l.text);

/** Names in file-name order: session [s0..s3], red [s0,s1], blue [s3,s2]. */
export function qrNames(kind: QrKind, s: Slots): string[] {
  const idx = kind === "session" ? [0, 1, 2, 3] : kind === "red" ? [0, 1] : [3, 2];
  return idx.map((i) => nameOf(s, i));
}
