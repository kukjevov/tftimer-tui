import { isComplete, missingIds } from "../../domain/lineup";
import type { QrMatrix, Slots } from "../../domain/types";
import { qrFileBase, saveQr } from "../../qr/files";
import { qrMatrix } from "../../qr/matrix";
import { qrTerminalSize, renderQrLines } from "../../qr/terminal";
import { S } from "../../strings";
import { ansi, visibleWidth } from "../../term";
import type { App } from "../app";
import { qrCaptionLines, qrNames, qrPayload, type CaptionLine, type QrKind } from "../qrContent";
import { teamColor } from "../theme";

/** Hard-wraps `s` into lines of at most `width` characters (paths have no spaces to break at). */
function wrap(s: string, width: number): string[] {
  const w = Math.max(1, width);
  const out: string[] = [];
  for (let i = 0; i < s.length; i += w) out.push(s.slice(i, i + w));
  return out.length ? out : [""];
}

/** Rows around the tab body: tab bar + blank line + status bar. */
const FRAME_ROWS = 3;

/** One QR tab: validates, builds the QR, writes PNG + SVG once on `open`, renders without side effects. */
export class QrPanel {
  shown = false;
  payload = "";
  files: { png: string; svg: string } | null = null;
  private matrix: QrMatrix | null = null;
  private title: CaptionLine | null = null;
  private caption: CaptionLine[] = [];

  constructor(
    private readonly app: App,
    readonly kind: QrKind,
  ) {}

  open(slots: Slots): boolean {
    const { app, kind } = this;
    app.status = "";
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
    const [title, ...rest] = qrCaptionLines(kind, slots);
    this.title = title ?? null;
    this.caption = rest;
    this.files = null;
    this.shown = true;
    const base = qrFileBase(kind === "session" ? "session" : "team", qrNames(kind, slots), app.deps.now());
    try {
      this.files = saveQr(app.deps.config.qrDir, base, this.matrix, this.caption.map((l) => l.text), this.title ? [this.title.text] : []);
    } catch (e) {
      this.files = null;
      app.status = S.qrSaveFailed(e instanceof Error ? e.message : String(e));
    }
    return true;
  }

  close(): void {
    this.shown = false;
  }

  private centered(l: CaptionLine, w: number): string {
    const style = (l.bold ? ansi.bold : "") + (l.side ? teamColor(l.side) : "");
    return " ".repeat(Math.max(0, Math.floor((w - visibleWidth(l.text)) / 2))) + style + l.text + (style ? ansi.reset : "");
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
    const titleRows = this.title ? 1 : 0;
    if (cols > w || rows + titleRows > avail) {
      const msg = wrap(S.qrTooSmall(cols, rows + titleRows + tail.length + FRAME_ROWS), inner).slice(0, avail);
      return [...msg.map((ln) => " " + ln), ...tail];
    }
    let left = avail - rows - titleRows;
    const head = this.title ? [this.centered(this.title, w)] : [];
    const caption: string[] = [];
    if (this.caption.length <= left) {
      for (const l of this.caption) caption.push(this.centered(l, w));
      left -= caption.length;
    }
    const hintText = this.kind === "session" ? S.qrHintSession : S.qrHintTeam;
    if (caption.length > 0 && left >= 1 && visibleWidth(hintText) <= w)
      caption.push(" ".repeat(Math.floor((w - visibleWidth(hintText)) / 2)) + ansi.gray + hintText + ansi.reset);
    const pad = " ".repeat(Math.floor((w - cols) / 2));
    return [...head, ...renderQrLines(m).map((ln) => pad + ln), ...caption, ...tail];
  }
}
