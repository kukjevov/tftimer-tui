import { userMessage, type ApiClient } from "../api";
import type { Config } from "../config";
import { predictLineup, type WinChance } from "../domain/balance";
import { emptySlots, type Lineup, type PlayerListItem, type Slots } from "../domain/types";
import type { SessionService } from "../session";
import { ansi, styleHelp, truncate, visibleWidth, type Key, type TermLike } from "../term";
import { HomeTabs } from "./screens/homeTabs";

export interface Draft {
  slots: Slots;
  /** null = not loaded yet (HomeTabs loads it). */
  roster: PlayerListItem[] | null;
}

export interface Screen {
  render(w: number, h: number): string[];
  help(): string;
  onKey(k: Key): void | Promise<void>;
  enter?(): void | Promise<void>;
  leave?(): void;
}

export interface AppDeps {
  config: Config;
  api: ApiClient;
  session: SessionService;
  term: TermLike;
  now?: () => Date;
  exit?: (code: number) => void;
}

const STATUS_BG = 236;

export class App {
  readonly deps: Required<AppDeps>;
  status = "";
  loading = false;
  draft: Draft = { slots: emptySlots(), roster: null };
  /** Win chance of the current lineup; null = unknown (shown as "–"). Set by `refreshWinChance`. */
  winChance: WinChance | null = null;
  readonly home: HomeTabs;

  private renderQueued = false;
  private winChanceSeq = 0;

  constructor(deps: AppDeps) {
    this.deps = {
      now: () => new Date(),
      exit: (c) => process.exit(c),
      ...deps,
    };
    this.home = new HomeTabs(this);
  }

  async run(): Promise<void> {
    const { term } = this.deps;
    term.start();
    term.onKey((k) => void this.onKey(k));
    term.onResized(() => this.render());
    try {
      await this.home.enter();
    } catch (e) {
      this.setError(e);
    }
    this.render();
  }

  frame(): string[] {
    const { rows, cols } = this.deps.term;
    const body = this.home.render(cols, Math.max(0, rows - 1)).slice(0, Math.max(0, rows - 1));
    while (body.length < rows - 1) body.push("");
    return [...body, this.statusBar(cols)];
  }

  private statusBar(cols: number): string {
    const status = this.loading ? `⏳ ${this.status}` : this.status;
    const helpRaw = this.home.help();
    // status has priority; help keeps a small minimum (or its full width if shorter) and is truncated
    const minHelp = Math.min(visibleWidth(helpRaw), 12);
    const statusW = Math.max(0, Math.min(visibleWidth(status), cols - minHelp - 3));
    const left = " " + truncate(status, statusW);
    const helpW = Math.max(1, cols - visibleWidth(left) - 2);
    const help = styleHelp(truncate(helpRaw, helpW), STATUS_BG);
    const gap = Math.max(1, cols - visibleWidth(left) - visibleWidth(help) - 1);
    return ansi.bg(STATUS_BG) + left + ansi.bg(STATUS_BG) + " ".repeat(gap) + help + ansi.reset;
  }

  render(): void {
    this.deps.term.render(this.frame());
  }

  requestRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    setImmediate(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl && k.name === "c") return this.quit(); // F6: always, even while loading
    if (this.loading) return;
    try {
      await this.home.onKey(k);
    } catch (e) {
      this.setError(e);
    }
    this.requestRender();
  }

  async withLoading<T>(status: string, fn: () => Promise<T>): Promise<T | undefined> {
    this.loading = true;
    this.status = status;
    this.requestRender();
    try {
      const r = await fn();
      if (this.status === status) this.status = "";
      return r;
    } catch (e) {
      this.setError(e);
      return undefined;
    } finally {
      this.loading = false;
      this.requestRender();
    }
  }

  setError(e: unknown): void {
    this.status = userMessage(e);
    this.requestRender();
  }

  quit(): void {
    this.deps.term.stop();
    this.deps.exit(0);
  }

  /**
   * Shared win-chance refresh: predicts `lineup` via the balance module for
   * `sessionId` and stores the result in
   * `winChance`; stores null (rendered "–") when an id is missing or the call fails.
   * Never throws; stale responses are dropped; re-renders when done.
   */
  async refreshWinChance(lineup: Lineup, sessionId: number): Promise<void> {
    const seq = ++this.winChanceSeq;
    this.winChance = null;
    this.requestRender();
    const chance = await predictLineup(lineup, (t1, t2) => this.deps.api.predict(t1, t2, sessionId));
    if (seq !== this.winChanceSeq) return;
    this.winChance = chance;
    this.requestRender();
  }

}
