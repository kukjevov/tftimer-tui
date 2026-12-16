import { sessionLinkOf } from "../../domain/sessionLink";
import { encodeTeamCode, teamCodeOf } from "../../domain/teamCode";
import type { Lineup, QrMatrix } from "../../domain/types";
import { qrMatrix } from "../../qr/matrix";
import { qrFileBase, saveQr } from "../../qr/files";
import { qrTerminalSize, renderQrLines } from "../../qr/terminal";
import { S } from "../../strings";
import { ansi, type Key } from "../../term";
import type { App, QrKind, Screen } from "../app";

export function qrPayload(kind: QrKind, l: Lineup): string | null {
  if (kind === "session") return sessionLinkOf(l);
  const code = teamCodeOf(l, kind);
  return code ? encodeTeamCode(code) : null;
}

export function qrCaption(kind: QrKind, l: Lineup): string[] {
  if (kind === "session") return [S.newSession, ...l.map((p, i) => `${S.slotLabels[i]}: ${p.name}`)];
  const [d, a] = kind === "red" ? [l[0], l[1]] : [l[3], l[2]];
  return [kind === "red" ? S.teamRed : S.teamBlue, S.cardLine(d.name, S.defense), S.cardLine(a.name, S.attack)];
}

/** Hard-wraps `s` into lines of at most `width` characters (paths have no spaces to break at). */
function wrap(s: string, width: number): string[] {
  const w = Math.max(1, width);
  const out: string[] = [];
  for (let i = 0; i < s.length; i += w) out.push(s.slice(i, i + w));
  return out.length ? out : [""];
}

export class QrScreen implements Screen {
  payload = "";
  files: { png: string; svg: string } | null = null;
  private matrix: QrMatrix | null = null;

  constructor(private readonly app: App) {}

  enter(): void {
    const { app } = this;
    const l = app.draft.slots as Lineup;
    const kind = app.qrKind;
    this.payload = qrPayload(kind, l) ?? "";
    this.files = null;
    this.matrix = null;
    if (!this.payload) return;
    this.matrix = qrMatrix(this.payload);
    const names = kind === "session" ? l.map((p) => p.name) : kind === "red" ? [l[0].name, l[1].name] : [l[3].name, l[2].name];
    const base = qrFileBase(kind === "session" ? "session" : "team", names, app.deps.now());
    try {
      this.files = saveQr(app.deps.config.qrDir, base, this.matrix, qrCaption(kind, l));
    } catch (e) {
      this.files = null;
      app.status = S.qrSaveFailed(e instanceof Error ? e.message : String(e));
    }
  }

  render(w: number, h: number): string[] {
    const m = this.matrix;
    if (!m) return [];
    const kind = this.app.qrKind;
    const { cols, rows } = qrTerminalSize(m);
    const inner = w - 2;
    // the saved paths always win: reserve their (wrapped) lines first, everything else gets what is left
    const tail: string[] = [];
    if (this.files) {
      tail.push(" " + S.qrSaved);
      for (const p of [this.files.png, this.files.svg]) for (const ln of wrap(p, inner)) tail.push(" " + ln);
    }
    const avail = Math.max(0, h - tail.length);
    const title = kind === "session" ? S.qrTitleSession : S.qrTitleTeam(kind === "red" ? S.teamRed : S.teamBlue);
    const titleLines = wrap(title, inner);
    const head: string[] = [];
    if (cols <= w && rows + titleLines.length <= avail) {
      for (const ln of titleLines) head.push(" " + ansi.bold + ln + ansi.reset);
      const pad = " ".repeat(Math.floor((w - cols) / 2));
      for (const ln of renderQrLines(m)) head.push(pad + ln);
    } else if (cols <= w && rows <= avail) {
      const pad = " ".repeat(Math.floor((w - cols) / 2));
      for (const ln of renderQrLines(m)) head.push(pad + ln);
    } else {
      for (const ln of wrap(S.qrTooSmall(cols, rows + 2 + tail.length), inner).slice(0, avail)) head.push(" " + ln);
    }
    const out = [...head, ...tail];
    return out;
  }

  help(): string {
    return S.helpQr;
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl || k.meta) return;
    switch (k.name) {
      case "r":
        return this.app.openQr("red");
      case "u":
        return this.app.openQr("blue");
      case "o":
        return this.app.openQr("session");
      case "escape":
        return this.app.navigate("teams");
      case "q":
        return this.app.quit();
    }
  }
}
