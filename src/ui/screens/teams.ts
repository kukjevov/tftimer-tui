import { balanceLineup, type WinChance } from "../../domain/balance";
import { shuffleLineup, swapSlots } from "../../domain/lineup";
import type { Lineup, Role, Side, Slot } from "../../domain/types";
import { roleOf } from "../../domain/types";
import { S } from "../../strings";
import { ansi, type Key } from "../../term";
import type { App, Screen } from "../app";
import { teamColor } from "../theme";

const SLOT_KEYS: Record<string, Slot> = { a: 0, s: 1, d: 2, f: 3 };

export class TeamsScreen implements Screen {
  /** Slot picked for a swap, or null. */
  pick: Slot | null = null;
  /** Last request of the win chance (tests await it). */
  chanceReady: Promise<void> = Promise.resolve();

  constructor(private readonly app: App) {}

  /** Win chance of the current lineup; null = unknown. */
  get chance(): WinChance | null {
    return this.app.winChance;
  }

  private get lineup(): Lineup {
    return this.app.draft.slots as Lineup;
  }

  enter(): void {
    this.pick = null;
    this.app.winChance = null;
    this.refresh();
  }

  private refresh(): void {
    this.chanceReady = this.app.refreshWinChance(this.lineup);
  }

  private block(label: string, side: Side, players: Lineup[number][], roles: Role[]): string[] {
    const c = teamColor(side);
    return [
      "  " + c + ansi.bold + label + ansi.reset,
      ...players.map((p, i) => "    " + c + `${roles[i]} ${p.name}` + ansi.reset),
    ];
  }

  render(_w: number, _h: number): string[] {
    const l = this.lineup;
    const slots = (a: Slot, b: Slot): Role[] => [roleOf(a), roleOf(b)];
    const mark = (lines: string[], first: Slot): string[] =>
      lines.map((ln, i) => (i > 0 && this.pick === first + i - 1 ? ln.replace("    ", "  ▸ ") : ln));
    const c = this.chance;
    return [
      "",
      "  " + ansi.bold + S.setTeams + ansi.reset,
      "",
      ...mark(this.block(S.teamRed, "red", [l[0], l[1]], slots(0, 1)), 0),
      "",
      "  " + ansi.gray + S.vs + ansi.reset,
      "",
      ...mark(this.block(S.teamBlue, "blue", [l[2], l[3]], slots(2, 3)), 2),
      "",
      "  " + S.winChance + ": " + (c ? `${S.percent(c.red)} · ${S.percent(c.blue)}` : S.unknownValue),
    ];
  }

  help(): string {
    const label = { start: S.startSession, "team-qr": S.redQr, "session-qr": S.sessionQr }[this.app.draft.intent];
    return S.helpTeams(label);
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl || k.meta) return;
    const { app } = this;
    const slot = SLOT_KEYS[k.name];
    if (slot !== undefined) return this.onSlot(slot);
    switch (k.name) {
      case "x":
        app.draft.slots = shuffleLineup(this.lineup, app.deps.rng);
        this.pick = null;
        app.status = S.lineupShuffled;
        this.refresh();
        break;
      case "b":
        return this.balance();
      case "r":
        app.openQr("red");
        break;
      case "u":
        app.openQr("blue");
        break;
      case "o":
        app.openQr("session");
        break;
      case "return":
        return this.enterAction();
      case "c":
      case "escape":
        await app.navigate("picker");
        break;
      case "q":
        app.quit();
        break;
    }
  }

  private onSlot(slot: Slot): void {
    const { app } = this;
    if (this.pick === null) {
      this.pick = slot;
      app.status = S.swapWith(this.lineup[slot].name);
    } else if (this.pick === slot) {
      this.pick = null;
      app.status = "";
    } else {
      app.draft.slots = swapSlots(this.lineup, this.pick, slot);
      this.pick = null;
      app.status = S.positionsUpdated;
      this.refresh();
    }
  }

  private async balance(): Promise<void> {
    const { app } = this;
    if (this.lineup.some((p) => p.id === undefined)) {
      app.status = S.balanceNeedsIds;
      return;
    }
    const sid = app.draft.lastSession?.id;
    const r = await app.withLoading(S.balancing, () =>
      balanceLineup(this.lineup, (a, b) => app.deps.api.predict(a, b, sid)),
    );
    if (!r) return;
    app.draft.slots = r.lineup;
    this.pick = null;
    this.refresh();
    app.status = S.closestSplit(r.chance.red, r.chance.blue);
  }

  private async enterAction(): Promise<void> {
    const { app } = this;
    switch (app.draft.intent) {
      case "team-qr":
        return app.openQr("red");
      case "session-qr":
        return app.openQr("session");
      case "start": {
        if (!app.deps.api.hasKey) {
          app.status = S.keyNeeded;
          return;
        }
        const lineup = this.lineup;
        const r = await app.withLoading(S.starting, () => app.deps.session.start(lineup));
        if (!r) return;
        app.live = {
          sessionId: r.id,
          startedAt: r.startedAt,
          lineup: r.lineup,
          matches: [],
          knownMatchIds: new Set(),
          retryPending: false,
        };
        app.draft.slots = r.lineup;
        app.sessionStarted();
        await app.navigate("live");
      }
    }
  }
}
