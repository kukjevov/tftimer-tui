import { userMessage, type ApiClient, type SessionView } from "../api";
import type { Config } from "../config";
import { missingIds } from "../domain/lineup";
import { predictLineup, type WinChance } from "../domain/balance";
import { emptySlots, type Lineup, type PlayerListItem, type PlayerRef, type Slots } from "../domain/types";
import type { FavoritesStore } from "../favorites";
import type { SessionService } from "../session";
import { S } from "../strings";
import { ansi, styleHelp, truncate, visibleWidth, type Key, type TermLike } from "../term";
import { HomeTabs } from "./screens/homeTabs";
import { HomeScreen } from "./screens/home";
import { LiveScreen } from "./screens/live";
import { PickerScreen } from "./screens/picker";
import { QrScreen } from "./screens/qr";
import { TeamsScreen } from "./screens/teams";

export type View = "tabs" | "home" | "picker" | "teams" | "qr" | "live";
export type Intent = "start" | "team-qr" | "session-qr";
import type { QrKind } from "./qrContent";
export type { QrKind };

export interface Draft {
  intent: Intent;
  slots: Slots;
  newPlayers: PlayerRef[];
  /** null = not loaded yet (Picker loads it). */
  roster: PlayerListItem[] | null;
  /** Newest session, for "Use last lineup" and as predict session_id. */
  lastSession: SessionView | null;
}

export interface LiveMatch {
  number: number;
  score1: number;
  score2: number;
  winner: 1 | 2 | null;
}

export interface LiveState {
  sessionId: number;
  startedAt: string;
  lineup: Lineup;
  matches: LiveMatch[];
  knownMatchIds: Set<number>;
  retryPending: boolean;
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
  favorites: FavoritesStore;
  term: TermLike;
  now?: () => Date;
  rng?: () => number;
  exit?: (code: number) => void;
}

const STATUS_BG = 236;

export class App {
  readonly deps: Required<AppDeps>;
  view: View = "tabs";
  status = "";
  loading = false;
  draft: Draft = { intent: "start", slots: emptySlots(), newPlayers: [], roster: null, lastSession: null };
  qrKind: QrKind = "session";
  live: LiveState | null = null;
  /** Win chance of the current lineup; null = unknown (shown as "–"). Set by `refreshWinChance`. */
  winChance: WinChance | null = null;
  readonly screens: Record<View, Screen>;

  private renderQueued = false;
  private winChanceSeq = 0;

  constructor(deps: AppDeps) {
    this.deps = {
      now: () => new Date(),
      rng: Math.random,
      exit: (c) => process.exit(c),
      ...deps,
    };
    this.screens = {
      tabs: new HomeTabs(this),
      home: new HomeScreen(this),
      picker: new PickerScreen(this),
      teams: new TeamsScreen(this),
      qr: new QrScreen(this),
      live: new LiveScreen(this),
    };
  }

  get home(): HomeTabs {
    return this.screens.tabs as HomeTabs;
  }

  async run(): Promise<void> {
    const { term } = this.deps;
    term.start();
    term.onKey((k) => void this.onKey(k));
    term.onResized(() => this.render());
    await this.navigate("tabs");
    this.render();
  }

  frame(): string[] {
    const { rows, cols } = this.deps.term;
    const body = this.screens[this.view].render(cols, Math.max(0, rows - 1)).slice(0, Math.max(0, rows - 1));
    while (body.length < rows - 1) body.push("");
    return [...body, this.statusBar(cols)];
  }

  private statusBar(cols: number): string {
    const status = this.loading ? `⏳ ${this.status}` : this.status;
    const helpRaw = this.screens[this.view].help();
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

  async navigate(view: View): Promise<void> {
    this.screens[this.view].leave?.();
    this.view = view;
    this.status = "";
    try {
      await this.screens[view].enter?.();
    } catch (e) {
      this.setError(e);
    }
    this.requestRender();
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl && k.name === "c") return this.quit(); // F6: always, even while loading
    if (this.loading) return;
    try {
      await this.screens[this.view].onKey(k);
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
   * Shared QR entry point (Teams, QR view, Live use it instead of their own checks).
   * Team QRs (`red` = slots 0–1, `blue` = slots 2–3) need both slots filled; every
   * filled slot needed by the QR must have a server id. When ids are missing it stays
   * on the current view and sets the `S.qrNeedsIds` status listing the names; otherwise
   * it sets `qrKind` and navigates to the QR view.
   */
  openQr(kind: QrKind): void {
    const { slots } = this.draft;
    const needed = kind === "red" ? [slots[0], slots[1]] : kind === "blue" ? [slots[2], slots[3]] : slots;
    if (kind !== "session" && needed.some((p) => p === null)) {
      this.status = S.pickerPartial;
      this.requestRender();
      return;
    }
    const missing = missingIds(needed);
    if (missing.length) {
      this.status = S.qrNeedsIds(missing);
      this.requestRender();
      return;
    }
    this.qrKind = kind;
    void this.navigate("qr");
  }

  /**
   * Shared win-chance refresh: predicts `lineup` via the balance module (optional
   * `sessionId`, default = `draft.lastSession?.id`) and stores the result in
   * `winChance`; stores null (rendered "–") when an id is missing or the call fails.
   * Never throws; stale responses are dropped; re-renders when done.
   */
  async refreshWinChance(lineup: Lineup, sessionId?: number): Promise<void> {
    const seq = ++this.winChanceSeq;
    this.winChance = null;
    this.requestRender();
    const sid = sessionId ?? this.draft.lastSession?.id;
    const chance = await predictLineup(lineup, (t1, t2) => this.deps.api.predict(t1, t2, sid));
    if (seq !== this.winChanceSeq) return;
    this.winChance = chance;
    this.requestRender();
  }

  /** F8: call after a session was started: new players now exist on the server, so refetch the roster. */
  sessionStarted(): void {
    this.draft.newPlayers = [];
    this.draft.roster = null;
  }
}
