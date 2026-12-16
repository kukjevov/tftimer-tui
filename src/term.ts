import readline from "node:readline";

export const ESC = "\x1b";
export const CSI = ESC + "[";

export const ansi = {
  reset: CSI + "0m",
  bold: CSI + "1m",
  dim: CSI + "2m",
  italic: CSI + "3m",
  underline: CSI + "4m",
  reverse: CSI + "7m",
  fg: (n: number) => CSI + "38;5;" + n + "m",
  bg: (n: number) => CSI + "48;5;" + n + "m",
  red: CSI + "31m",
  green: CSI + "32m",
  yellow: CSI + "33m",
  blue: CSI + "34m",
  magenta: CSI + "35m",
  cyan: CSI + "36m",
  teal: CSI + "38;5;122m", // pale white-teal
  gray: CSI + "90m",
};

export function color(s: string, code: string): string {
  return code + s + ansi.reset;
}

/** Help-text palette: high contrast on the dark status/overlay backgrounds. */
export const HELP_KEY = CSI + "1;38;5;229m"; // bold light yellow
export const HELP_DESC = CSI + "38;5;253m"; // near-white
export const HELP_SEP = CSI + "38;5;245m"; // mid gray

/**
 * Style a shortcut hint like `"⏎ open · esc back"`: in each ` · `-separated
 * segment the first word is the key (bold, bright) and the rest its description.
 * `bg` (256-color index) is re-applied after every reset so the background
 * survives; leading/trailing whitespace is preserved.
 */
export function styleHelp(text: string, bg?: number): string {
  const b = bg === undefined ? "" : ansi.bg(bg);
  const sep = b + HELP_SEP + " · " + ansi.reset;
  return (
    text
      .split(" · ")
      .map((seg) => {
        const m = /^(\s*)(\S+)([\s\S]*)$/.exec(seg);
        if (!m) return b + seg + ansi.reset;
        return b + m[1] + HELP_KEY + m[2] + ansi.reset + b + HELP_DESC + m[3] + ansi.reset;
      })
      .join(sep) + b
  );
}

export interface Key {
  name: string; // e.g. "up", "down", "return", "escape", "a", "space", "backspace"
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  seq: string;
}

export interface TermLike {
  rows: number;
  cols: number;
  start(): void;
  stop(): void;
  onKey(fn: (k: Key) => void): void;
  onResized(fn: () => void): void;
  render(lines: string[]): void;
}

/**
 * Turn readline keypress events into `Key`s. Bracketed paste (`paste-start` … `paste-end`)
 * is collected into ONE key `{name:"paste", seq:<text>}` so pasted text never runs as commands.
 */
export function keyDecoder(emit: (k: Key) => void): (str: string | undefined, key: any) => void {
  let pasting: string[] | null = null;
  return (str, key) => {
    if (key?.name === "paste-start") {
      pasting = [];
      return;
    }
    if (key?.name === "paste-end") {
      if (pasting !== null) emit({ name: "paste", ctrl: false, meta: false, shift: false, seq: pasting.join("") });
      pasting = null;
      return;
    }
    if (pasting !== null) {
      pasting.push(str ?? key?.sequence ?? "");
      return;
    }
    const name: string = key?.name ?? (str === " " ? "space" : str ?? "");
    emit({
      name,
      ctrl: !!key?.ctrl,
      // readline flags a lone ESC as meta (Alt); it is the plain esc key, and screens ignore meta keys.
      meta: name === "escape" ? false : !!key?.meta,
      shift: !!key?.shift,
      seq: key?.sequence ?? str ?? "",
    });
  };
}

/** Raw-mode fullscreen terminal with keypress events and a render buffer. */
export class Terminal implements TermLike {
  private stopped = true;
  rows = process.stdout.rows || 24;
  cols = process.stdout.columns || 80;
  private keyHandler: ((k: Key) => void) | null = null;
  private resizeHandler: (() => void) | null = null;
  private onResize = () => {
    this.rows = process.stdout.rows || 24;
    this.cols = process.stdout.columns || 80;
    this.resizeHandler?.();
  };

  start(): void {
    this.stopped = false;
    this.prev = [];
    this.prevRows = 0;
    this.prevCols = 0;
    readline.emitKeypressEvents(process.stdin);
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    process.stdout.write(CSI + "?1049h"); // alt screen
    process.stdout.write(CSI + "?25l"); // hide cursor
    process.stdout.write(CSI + "?7l" + CSI + "2J"); // no autowrap (prevents scroll on overlong lines); clear
    process.stdout.write(CSI + "?2004h"); // bracketed paste
    process.stdin.resume();
    process.stdin.on("keypress", this.handleKeypress);
    process.stdout.on("resize", this.onResize);
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    process.stdin.off("keypress", this.handleKeypress);
    process.stdout.off("resize", this.onResize);
    process.stdout.write(CSI + "?2004l"); // bracketed paste off
    process.stdout.write(CSI + "?7h"); // restore autowrap
    process.stdout.write(CSI + "?25h"); // show cursor
    process.stdout.write(CSI + "?1049l"); // leave alt screen
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
  }

  onKey(fn: (k: Key) => void): void {
    this.keyHandler = fn;
  }

  onResized(fn: () => void): void {
    this.resizeHandler = fn;
  }

  private handleKeypress = keyDecoder((k) => this.keyHandler?.(k));

  /** Previously rendered frame, for row-diff rendering. */
  private prev: string[] = [];
  private prevRows = 0;
  private prevCols = 0;

  /**
   * Draw an array of lines as the full screen (padded/truncated to size).
   * Only rows that changed since the previous frame are rewritten.
   */
  render(lines: string[]): void {
    const full = this.rows !== this.prevRows || this.cols !== this.prevCols;
    // Full redraw: clear the whole screen FIRST (clearing after drawing would wipe
    // the last row — the status/shortcut bar — since the cursor sits on it).
    const out: string[] = full ? [CSI + "2J"] : [];
    for (let i = 0; i < this.rows; i++) {
      const line = lines[i] ?? "";
      if (!full && this.prev[i] === line) continue;
      out.push(CSI + (i + 1) + ";1H" + line + ansi.reset + CSI + "K"); // move; draw; clear EOL
      this.prev[i] = line;
    }
    if (full) {
      this.prev = lines.slice(0, this.rows).map((l) => l ?? "");
      this.prevRows = this.rows;
      this.prevCols = this.cols;
    }
    if (out.length) process.stdout.write(out.join(""));
  }
}

const ANSI_RE = /\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

export function stripAnsi(s: string): string {
  return s.replace(ANSI_RE, "");
}

/** Visible width (ANSI stripped; wide CJK/emoji counted as 2). */
export function visibleWidth(s: string): number {
  let w = 0;
  for (const ch of stripAnsi(s)) {
    const cp = ch.codePointAt(0)!;
    if (cp < 32 || (cp >= 0x7f && cp < 0xa0) || (cp >= 0x300 && cp <= 0x36f) || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) continue;
    w += (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe6f) || (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff) ? 2 : 1;
  }
  return w;
}

/** Truncate to `width` visible columns (ANSI-aware), adding `…` when cut. */
export function truncate(s: string, width: number): string {
  if (width <= 0) return "";
  if (visibleWidth(s) <= width) return s;
  let out = "";
  let w = 0;
  let i = 0;
  while (i < s.length) {
    ANSI_RE.lastIndex = i;
    const m = ANSI_RE.exec(s);
    if (m && m.index === i) {
      out += m[0];
      i += m[0].length;
      continue;
    }
    const ch = String.fromCodePoint(s.codePointAt(i)!);
    const cw = visibleWidth(ch);
    if (w + cw > width - 1) break;
    out += ch;
    w += cw;
    i += ch.length;
  }
  return out + "…" + ansi.reset;
}

/** Pad with spaces on the right to `width` visible columns. */
export function pad(s: string, width: number): string {
  return s + " ".repeat(Math.max(0, width - visibleWidth(s)));
}

export interface GuardProc {
  on(ev: string, fn: (...a: any[]) => void): unknown;
  exit(code?: number): void;
}

/** Restore the terminal on every exit path (quit, signals, crashes). `stop` runs at most once. */
export function guardTerminal(
  stop: () => void,
  proc: GuardProc = process,
  writeErr: (s: string) => void = (s) => void process.stderr.write(s),
): void {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    stop();
  };
  const exitWith = (code: number) => () => {
    try {
      once();
    } finally {
      proc.exit(code);
    }
  };
  proc.on("exit", once);
  proc.on("SIGINT", exitWith(130));
  proc.on("SIGTERM", exitWith(143));
  proc.on("SIGHUP", exitWith(129));
  const crash = (err: any) => {
    try {
      once();
      writeErr(String(err?.stack ?? err) + "\n");
    } finally {
      proc.exit(1);
    }
  };
  proc.on("uncaughtException", crash);
  proc.on("unhandledRejection", crash);
}
