import { swapSides, switchRoles } from "../../domain/lineup";
import { parseScore, winnerFor } from "../../domain/score";
import { elapsedMs, formatClock } from "../../domain/time";
import type { Lineup, Slot } from "../../domain/types";
import { roleOf } from "../../domain/types";
import { S } from "../../strings";
import { ansi, type Key } from "../../term";
import type { App, Screen } from "../app";
import { teamColor } from "../theme";

export type LiveMode = "view" | "score" | "confirmEnd";

export class LiveScreen implements Screen {
  mode: LiveMode = "view";
  fields: [string, string] = ["", ""];
  field: 0 | 1 = 0;
  timer: NodeJS.Timeout | null = null;
  /** Last request of the win chance (tests await it). */
  chanceReady: Promise<void> = Promise.resolve();

  constructor(private readonly app: App) {}

  enter(): void {
    this.mode = "view";
    this.fields = ["", ""];
    this.field = 0;
    this.stopTimer();
    this.timer = setInterval(() => this.app.requestRender(), 1000);
    this.timer.unref();
    this.app.winChance = null;
    this.refreshChance();
  }

  leave(): void {
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private refreshChance(): void {
    const live = this.app.live;
    if (!live) return;
    this.chanceReady = this.app.refreshWinChance(live.lineup, live.sessionId);
  }

  private clock(startedAt: string): string {
    const ms = elapsedMs(startedAt, this.app.deps.now());
    return Number.isFinite(ms) ? formatClock(ms) : S.unknownValue;
  }

  render(_w: number, h: number): string[] {
    const live = this.app.live;
    if (!live) return [""];
    const l = live.lineup;
    const player = (slot: Slot, side: "red" | "blue"): string =>
      "    " + teamColor(side) + `${roleOf(slot)} ${l[slot].name}` + ansi.reset;
    const c = this.app.winChance;
    const out = [
      "",
      "  " + ansi.bold + S.liveSession(live.sessionId) + ansi.reset,
      "  " + `${S.sessionTime}: ${this.clock(live.startedAt)}`,
      "",
      "  " + teamColor("red") + ansi.bold + S.teamRed + ansi.reset,
      player(0, "red"),
      player(1, "red"),
      "  " + teamColor("blue") + ansi.bold + S.teamBlue + ansi.reset,
      player(2, "blue"),
      player(3, "blue"),
      "",
      "  " + S.winChance + ": " + (c ? `${S.percent(c.red)} · ${S.percent(c.blue)}` : S.unknownValue),
      "",
    ];
    const tail: string[] = [];
    if (this.mode === "score") {
      const fld = (i: 0 | 1, label: string, side: "red" | "blue"): string =>
        "  " + (this.field === i ? "▸ " : "  ") + teamColor(side) + label + ansi.reset + ": " + this.fields[i] + (this.field === i ? "▏" : "");
      tail.push("", fld(0, S.teamRed, "red"), fld(1, S.teamBlue, "blue"));
    } else if (this.mode === "confirmEnd") {
      tail.push("", "  " + ansi.bold + S.endSessionQ + ansi.reset);
    }
    // the input / confirm block always stays visible; only the newest matches that fit are listed
    const avail = Math.max(1, h - out.length - 2 - tail.length);
    if (live.matches.length === 0) out.push("  " + ansi.gray + S.noMatchesYet + ansi.reset);
    else {
      const newest = [...live.matches].reverse();
      const hidden = newest.length > avail ? newest.length - (avail - 1) : 0;
      for (const m of hidden ? newest.slice(0, avail - 1) : newest) {
        const w = m.winner === 1 ? S.redWins : m.winner === 2 ? S.blueWins : S.draw;
        out.push(`  ${S.match(m.number)}  ${m.score1} : ${m.score2}  ${w}`);
      }
      if (hidden) out.push("  " + ansi.gray + `… ${hidden} earlier` + ansi.reset);
    }
    out.push("", "  " + ansi.gray + S.fixInWebApp + ansi.reset, ...tail);
    return out;
  }

  help(): string {
    return this.mode === "score" ? S.helpScore : this.mode === "confirmEnd" ? S.helpConfirm : S.helpLive;
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl || k.meta) return;
    if (this.mode === "score") return this.onScoreKey(k);
    if (this.mode === "confirmEnd") return this.onConfirmKey(k);
    return this.onViewKey(k);
  }

  private async onViewKey(k: Key): Promise<void> {
    const { app } = this;
    const live = app.live;
    if (!live) return;
    switch (k.name) {
      case "m":
        this.fields = ["", ""];
        this.field = 0;
        this.mode = "score";
        break;
      case "w":
      case "x": {
        const next = (k.name === "w" ? switchRoles : swapSides)(live.lineup);
        const saved = await app.withLoading(S.saving, () => app.deps.session.setLineup(live.sessionId, next));
        if (!saved) return;
        live.lineup = saved;
        app.draft.slots = [...saved];
        app.status = S.lineupSaved;
        this.refreshChance();
        break;
      }
      case "e":
        this.mode = "confirmEnd";
        break;
      case "q":
        this.stopTimer();
        app.quit();
        break;
    }
  }

  private async onScoreKey(k: Key): Promise<void> {
    if (/^[0-9]$/.test(k.name)) {
      if (this.fields[this.field].length < 2) this.fields[this.field] += k.name;
    } else if (k.name === "tab") {
      this.field = this.field === 0 ? 1 : 0;
    } else if (k.name === "backspace") {
      this.fields[this.field] = this.fields[this.field].slice(0, -1);
    } else if (k.name === "escape") {
      this.mode = "view";
    } else if (k.name === "return") {
      await this.save();
    }
  }

  private async save(): Promise<void> {
    const { app } = this;
    const live = app.live;
    if (!live) return;
    const s1 = parseScore(this.fields[0]);
    const s2 = parseScore(this.fields[1]);
    if (s1 === null || s2 === null) {
      app.status = S.enterScores;
      return;
    }
    const lineup: Lineup = live.lineup;
    const r = await app.withLoading(S.saving, () =>
      app.deps.session.recordMatch(live.sessionId, lineup, s1, s2, live.knownMatchIds, live.retryPending),
    );
    if (!r) return; // withLoading already set the error status; keep fields
    if (r.ok) {
      const number = live.matches.length + 1;
      live.matches.push({ number, score1: s1, score2: s2, winner: winnerFor(s1, s2) });
      live.knownMatchIds.add(r.matchId);
      live.retryPending = false;
      app.status = S.matchSaved(number);
      this.mode = "view";
      this.fields = ["", ""];
      this.field = 0;
    } else {
      app.status = r.message;
      live.retryPending = r.retryable;
    }
  }

  private async onConfirmKey(k: Key): Promise<void> {
    const { app } = this;
    const live = app.live;
    if (k.name !== "y" || !live) {
      this.mode = "view";
      return;
    }
    const ended = await app.withLoading(S.endingSession, () => app.deps.session.end(live.sessionId));
    if (!ended) {
      this.mode = "view";
      return;
    }
    app.live = null;
    await app.navigate("home");
    app.status = S.sessionEnded(ended.duration);
  }
}
