/** Live tab: dashboard of the newest ongoing server session (detect, load, refresh, record, end). */
import type { MatchView, SessionDetail } from "../../api";
import { formatEloDelta, isLive, sessionEloDeltas } from "../../domain/liveSession";
import { lineupFromSession } from "../../domain/lineup";
import { parseScore } from "../../domain/score";
import { elapsedMs, formatClock } from "../../domain/time";
import type { Lineup, TeamPlayer } from "../../domain/types";
import { roleOf } from "../../domain/types";
import { S } from "../../strings";
import { ansi, pad, truncate, visibleWidth, type Key } from "../../term";
import type { App } from "../app";
import { teamColor } from "../theme";

export type LiveMode = "view" | "score" | "confirmEnd";

export interface LiveSession {
  detail: SessionDetail;
  /** `lineupFromSession(detail.session.lineup)`; null unless 2 + 2. */
  lineup: Lineup | null;
  /** Player id → session Elo change; empty when ratings failed / no match. */
  deltas: Map<number, number>;
  knownMatchIds: Set<number>;
  retryPending: boolean;
}

const names = (team: TeamPlayer[]): string => team.map((p) => p.name).join(" / ");

export class LivePanel {
  mode: LiveMode = "view";
  fields: [string, string] = ["", ""];
  field: 0 | 1 = 0;
  timer: NodeJS.Timeout | null = null;
  state: LiveSession | null = null;
  /** Last request of the win chance (tests await it). */
  chanceReady: Promise<void> = Promise.resolve();

  constructor(private readonly app: App) {}

  get active(): boolean {
    return this.state !== null;
  }

  get capturing(): boolean {
    return this.mode !== "view";
  }

  async detect(): Promise<void> {
    const [newest] = await this.app.deps.api.sessions(1);
    if (newest && isLive(newest, this.app.deps.now())) await this.load(newest.id);
    else this.clear();
  }

  async load(id: number): Promise<void> {
    const { app } = this;
    const detail = await app.deps.api.session(id);
    if (!isLive(detail.session, app.deps.now())) {
      this.clear();
      app.status = S.liveEnded;
      return;
    }
    let deltas = new Map<number, number>();
    try {
      deltas = sessionEloDeltas(await app.deps.api.sessionRatings(id));
    } catch {
      /* ratings are optional */
    }
    const prev = this.state && this.state.detail.session.id === id ? this.state : null;
    const keep = prev !== null && prev.retryPending;
    const lineup = lineupFromSession(detail.session.lineup);
    this.state = {
      detail,
      lineup,
      deltas,
      knownMatchIds: keep ? prev.knownMatchIds : new Set(detail.matches.map((m) => m.id)),
      retryPending: keep,
    };
    if (!this.timer) {
      this.timer = setInterval(() => {
        if (app.home.tab === 0) app.requestRender(); // the clock is only visible on tab 1
      }, 1000);
      this.timer.unref();
    }
    if (lineup) this.chanceReady = app.refreshWinChance(lineup, id);
    else {
      app.winChance = null;
      this.chanceReady = Promise.resolve();
    }
  }

  clear(): void {
    this.state = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.mode = "view";
    this.fields = ["", ""];
    this.field = 0;
    this.app.winChance = null;
  }

  private clock(startedAt: string): string {
    const ms = elapsedMs(startedAt, this.app.deps.now());
    return Number.isFinite(ms) ? formatClock(ms) : S.unknownValue;
  }

  private delta(id: number | undefined): string {
    const d = id === undefined ? undefined : this.state!.deltas.get(id);
    if (d === undefined) return "";
    const f = formatEloDelta(d);
    const color = f.startsWith("+") ? ansi.green : f.startsWith("\u2212") ? ansi.red : ansi.gray;
    return "  " + color + f + ansi.reset;
  }

  render(w: number, h: number): string[] {
    const st = this.state;
    if (!st) return [""];
    const { session, matches } = st.detail;
    const l = st.lineup;
    const nameW = Math.max(
      0,
      ...(l ? l.map((p) => visibleWidth(p.name)) : [...session.lineup.team1, ...session.lineup.team2].map((p) => visibleWidth(p.name))),
    );
    const player = (p: { id?: number; name: string }, role: string, side: "red" | "blue"): string =>
      "    " + teamColor(side) + (role ? `${role} ` : "") + pad(p.name, nameW) + ansi.reset + this.delta(p.id);
    const heading = (label: string, side: "red" | "blue"): string => "  " + teamColor(side) + ansi.bold + label + ansi.reset;
    const team = (side: "red" | "blue", slots: [0 | 1 | 2 | 3, 0 | 1 | 2 | 3], members: TeamPlayer[]): string[] =>
      l ? slots.map((s) => player(l[s], roleOf(s), side)) : members.map((p) => player(p, "", side));
    const c = this.app.winChance;
    const num = (n: number | undefined): string => (c && n !== undefined ? S.percent(n) : S.unknownValue);
    const out = [
      "  " + ansi.bold + S.liveSession(session.id) + ansi.reset,
      "  " + `${S.sessionTime}: ${this.clock(session.startedAt)}`,
      "",
      heading(S.teamRed, "red"),
      ...team("red", [0, 1], session.lineup.team1),
      heading(S.teamBlue, "blue"),
      ...team("blue", [2, 3], session.lineup.team2),
      "",
      "  " +
        S.winChance +
        ": " +
        teamColor("red") +
        S.teamRed +
        ansi.reset +
        ` ${num(c?.red)} : ${num(c?.blue)} ` +
        teamColor("blue") +
        S.teamBlue +
        ansi.reset,
    ];
    const tail: string[] = [];
    if (this.mode === "score") {
      const fld = (i: 0 | 1, label: string, side: "red" | "blue"): string =>
        "  " + (this.field === i ? "▸ " : "  ") + teamColor(side) + label + ansi.reset + ": " + this.fields[i] + (this.field === i ? "▏" : "");
      tail.push("", fld(0, S.teamRed, "red"), fld(1, S.teamBlue, "blue"));
    } else if (this.mode === "confirmEnd") {
      tail.push("", "  " + ansi.bold + S.endSessionQ + ansi.reset);
    }
    // the input / confirm block always stays visible; the matches and the web-app hint get what is left
    const rest = h - out.length - tail.length;
    const footer = rest >= 5 ? ["", "  " + ansi.gray + S.fixInWebApp + ansi.reset] : [];
    const avail = rest - 1 - footer.length;
    const list: string[] = [];
    if (avail >= 1) {
      list.push("");
      if (matches.length === 0) list.push("  " + ansi.gray + S.noMatchesYet + ansi.reset);
      else {
        const asc = [...matches].sort((x, y) => x.id - y.id);
        const numW = Math.max(...asc.map((_, i) => visibleWidth(S.match(i + 1))));
        const t1W = Math.max(...asc.map((m) => visibleWidth(names(m.team1))));
        const sc = (n: number | null | undefined): string => (n === null || n === undefined ? S.unknownValue : String(n));
        const s1W = Math.max(...asc.map((m) => visibleWidth(sc(m.score?.team1))));
        const s2W = Math.max(...asc.map((m) => visibleWidth(sc(m.score?.team2))));
        const line = (m: MatchView): string =>
          "  " +
          pad(S.match(asc.indexOf(m) + 1), numW) +
          "  " +
          teamColor("red") + pad(names(m.team1), t1W) + ansi.reset +
          `  ${sc(m.score?.team1).padStart(s1W)} : ${pad(sc(m.score?.team2), s2W)}  ` +
          teamColor("blue") + names(m.team2) + ansi.reset;
        const newest = [...asc].reverse();
        const room = avail; // the blank separator above the list is already counted
        const hidden = newest.length > room ? newest.length - (room - 1) : 0;
        const shown = hidden ? newest.slice(0, Math.max(0, room - 1)) : newest;
        for (const m of shown) list.push(line(m));
        if (hidden) list.push("  " + ansi.gray + S.earlier(hidden) + ansi.reset);
      }
    }
    return [...out, ...list, ...footer, ...tail].map((ln) => truncate(ln, w));
  }

  help(): string {
    return this.mode === "score" ? S.helpScore : this.mode === "confirmEnd" ? S.helpConfirm : S.helpLiveTab;
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl || k.meta || !this.state) return;
    if (this.mode === "score") return this.onScoreKey(k);
    if (this.mode === "confirmEnd") return this.onConfirmKey(k);
    return this.onViewKey(k);
  }

  private async onViewKey(k: Key): Promise<void> {
    const { app } = this;
    const st = this.state!;
    switch (k.name) {
      case "r":
        app.status = "";
        if (!app.deps.api.hasKey) app.status = S.keyNeeded;
        else if (!st.lineup) app.status = S.liveNeedsTwoPerTeam;
        else {
          this.fields = ["", ""];
          this.field = 0;
          this.mode = "score";
        }
        break;
      case "e":
        app.status = "";
        if (!app.deps.api.hasKey) app.status = S.keyNeeded;
        else this.mode = "confirmEnd";
        break;
      case "u":
        await app.withLoading(S.refreshing, () => this.load(st.detail.session.id));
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
    const st = this.state!;
    const lineup = st.lineup;
    if (!lineup) return;
    const s1 = parseScore(this.fields[0]);
    const s2 = parseScore(this.fields[1]);
    if (s1 === null || s2 === null) {
      app.status = S.enterScores;
      return;
    }
    const id = st.detail.session.id;
    let n = st.detail.matches.length + 1;
    const r = await app.withLoading(S.saving, async () => {
      const res = await app.deps.session.recordMatch(id, lineup, s1, s2, st.knownMatchIds, st.retryPending);
      if (res.ok) {
        st.knownMatchIds.add(res.matchId);
        st.retryPending = false;
        this.mode = "view";
        this.fields = ["", ""];
        this.field = 0;
        try {
          await this.load(id);
          const pos = this.state?.detail.matches.filter((m) => m.id <= res.matchId).length;
          if (pos && this.state?.knownMatchIds.has(res.matchId)) n = pos;
        } catch {
          /* the match is saved; a failed reload is ignored */
        }
      }
      return res;
    });
    if (!r) return; // withLoading already set the error status; keep fields
    if (r.ok) app.status = this.state ? S.matchSaved(n) : `${S.matchSaved(n)} · ${S.liveEnded}`;
    else {
      app.status = r.message;
      st.retryPending = r.retryable;
    }
  }

  private async onConfirmKey(k: Key): Promise<void> {
    const { app } = this;
    const st = this.state!;
    if (k.name !== "y") {
      this.mode = "view";
      return;
    }
    const ended = await app.withLoading(S.endingSession, () => app.deps.session.end(st.detail.session.id));
    if (!ended) {
      this.mode = "view";
      return;
    }
    this.clear();
    app.status = S.sessionEnded(ended.duration);
  }
}
