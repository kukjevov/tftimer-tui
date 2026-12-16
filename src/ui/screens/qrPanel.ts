import { isComplete, missingIds } from "../../domain/lineup";
import type { QrMatrix, Slots } from "../../domain/types";
import { qrFileBase, saveQr } from "../../qr/files";
import { qrMatrix } from "../../qr/matrix";
import { qrTerminalSize, renderQrLines } from "../../qr/terminal";
import { S } from "../../strings";
import { ansi, visibleWidth } from "../../term";
import type { App } from "../app";
import { qrCaption, qrCaptionLines, qrNames, qrPayload, type CaptionLine, type QrKind } from "../qrContent";
import { teamColor } from "../theme";

/** Hard-wraps `s` into lines of at most `width` characters (paths have no spaces to break at). */
function wrap(s: string, width: number): string[] {
  const w = Math.max(1, width);
  const out: string[] = [];
  for (let i = 0; i < s.length; i += w) out.push(s.slice(i, i + w));
  return out.length ? out : [""];
}

/** One QR tab: validates, builds the QR, writes PNG + SVG once on `open`, renders without side effects. */
export class QrPanel {
  shown = false;
  payload = "";
  files: { png: string; svg: string } | null = null;
  private matrix: QrMatrix | null = null;
  private caption: CaptionLine[] = [];

  constructor(
    private readonly app: App,
    readonly kind: QrKind,
  ) {}

  open(slots: Slots): boolean {
    const { app, kind } = this;
    const needed = kind === "red" ? [slots[0], slots[1]] : kind === "blue" ? [slots[2], slots[3]] : slots;
    if (kind === "session" ? !isComplete(slots) : needed.some((p) => p === null)) {
      app.status = S.pickerPartial;
      return false;
    }
    const missing = missingIds(needed);
    if (missing.length) {
      app.status = S.qrNeedsIds(missing);
      return false;
    }
    const payload = qrPayload(kind, slots);
    if (!payload) {
      app.status = S.pickerPartial;
      return false;
    }
    this.payload = payload;
    this.matrix = qrMatrix(payload);
    this.caption = qrCaptionLines(kind, slots);
    this.files = null;
    this.shown = true;
    const base = qrFileBase(kind === "session" ? "session" : "team", qrNames(kind, slots), app.deps.now());
    try {
      this.files = saveQr(app.deps.config.qrDir, base, this.matrix, qrCaption(kind, slots));
    } catch (e) {
      this.files = null;
      app.status = S.qrSaveFailed(e instanceof Error ? e.message : String(e));
    }
    return true;
  }

  close(): void {
    this.shown = false;
  }

  render(w: number, h: number): string[] {
    const m = this.matrix;
    if (!this.shown || !m) return [];
    const { cols, rows } = qrTerminalSize(m);
    const inner = w - 2;
    // the saved paths always win: reserve their (wrapped) lines first, everything else gets what is left
    const tail: string[] = [];
    if (this.files) {
      tail.push(" " + S.qrSaved);
      for (const p of [this.files.png, this.files.svg]) for (const ln of wrap(p, inner)) tail.push(" " + ln);
    }
    const avail = Math.max(0, h - tail.length);
    if (cols > w || rows > avail) {
      const msg = wrap(S.qrTooSmall(cols, rows + 2 + tail.length), inner).slice(0, avail);
      return [...msg.map((ln) => " " + ln), ...tail];
    }
    const center = (s: string) => " ".repeat(Math.max(0, Math.floor((w - visibleWidth(s)) / 2)));
    let left = avail - rows;
    const caption: string[] = [];
    if (this.caption.length <= left) {
      for (const l of this.caption) {
        const style = (l.bold ? ansi.bold : "") + (l.side ? teamColor(l.side) : "");
        caption.push(center(l.text) + style + l.text + (style ? ansi.reset : ""));
      }
      left -= caption.length;
    }
    const title = this.kind === "session" ? S.qrTitleSession : S.qrTitleTeam(this.kind === "red" ? S.teamRed : S.teamBlue);
    const titleLines = wrap(title, inner);
    const head = titleLines.length <= left ? titleLines.map((ln) => " " + ansi.bold + ln + ansi.reset) : [];
    const pad = " ".repeat(Math.floor((w - cols) / 2));
    return [...head, ...renderQrLines(m).map((ln) => pad + ln), ...caption, ...tail];
  }
}
