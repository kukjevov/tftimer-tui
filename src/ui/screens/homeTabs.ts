/** Tabbed home view: New/Live session · Session QR · Team Red QR · Team Blue QR over one shared selection. */
import { isComplete } from "../../domain/lineup";
import { sortRecent } from "../../domain/roster";
import { sideOf, type Slot } from "../../domain/types";
import { S } from "../../strings";
import { ansi, truncate, visibleWidth, type Key } from "../../term";
import type { App, Screen } from "../app";
import type { QrKind } from "../qrContent";
import { teamColor } from "../theme";
import { LivePanel } from "./livePanel";
import { PlayerTable } from "./playerTable";
import { QrPanel } from "./qrPanel";

export type TabIndex = 0 | 1 | 2 | 3;

const QR_TABS: Record<1 | 2 | 3, QrKind> = { 1: "session", 2: "red", 3: "blue" };

export class HomeTabs implements Screen {
  tab: TabIndex = 0;
  readonly table: PlayerTable;
  readonly live: LivePanel;
  readonly qr: Record<QrKind, QrPanel>;

  constructor(private readonly app: App) {
    this.table = new PlayerTable(app);
    this.live = new LivePanel(app);
    this.qr = { session: new QrPanel(app, "session"), red: new QrPanel(app, "red"), blue: new QrPanel(app, "blue") };
  }

  async enter(): Promise<void> {
    const { app } = this;
    const r = await app.withLoading(S.loadingPlayers, () => app.deps.api.players());
    if (r) app.draft.roster = sortRecent(r);
    this.table.playersFailed = !r;
    const err = r ? "" : app.status;
    await app.withLoading(S.loadingSession, () => this.live.detect());
    if (err && app.status === "") app.status = err; // keep the players error unless detection failed too
  }

  private get panel(): QrPanel | null {
    return this.tab === 0 ? null : this.qr[QR_TABS[this.tab]];
  }

  private get tableVisible(): boolean {
    return this.tab === 0 ? !this.live.active : !this.panel!.shown;
  }

  private tabBar(w: number): string {
    const build = (compact: boolean): string[] => [
      ` 1 ${this.live.active ? (compact ? S.tabLiveShort : S.tabLiveSession) : compact ? S.tabNewShort : S.newSession} `,
      ` 2 ${S.sessionQr} `,
      ` 3 ${compact ? S.tabRedQrShort : S.tabRedQr} `,
      ` 4 ${compact ? S.tabBlueQrShort : S.tabBlueQr} `,
    ];
    const width = (ls: string[]): number => ls.reduce((n, l) => n + visibleWidth(l), 0) + 3;
    let labels = build(false);
    if (width(labels) > w) labels = build(true);
    const styled = labels.map((l, i) => {
      const colour = i === 2 ? teamColor("red") : i === 3 ? teamColor("blue") : "";
      if (i === this.tab) return colour + ansi.reverse + ansi.bold + l + ansi.reset;
      return colour ? colour + l + ansi.reset : l;
    });
    let line = styled.join(" ");
    const used = labels.reduce((n, l) => n + visibleWidth(l), 0) + 3;
    const server = S.server(this.app.deps.config.server);
    if (used + visibleWidth(server) + 2 <= w) line += " ".repeat(w - used - visibleWidth(server) - 1) + ansi.gray + server + ansi.reset;
    return truncate(line, w);
  }

  private footer(): string[] {
    const { slots } = this.app.draft;
    const summary = ([0, 1, 2, 3] as Slot[])
      .map((i) => teamColor(sideOf(i)) + S.slotShort[i] + " " + (slots[i]?.name ?? S.unknownValue) + ansi.reset)
      .join("   ");
    const out = ["", "  " + summary, "  " + ansi.gray + S.pickerHint + ansi.reset];
    if (this.tab === 0 && !this.app.deps.api.hasKey) out.push("  " + ansi.yellow + S.readOnly + ansi.reset);
    return out;
  }

  render(w: number, h: number): string[] {
    const bodyH = Math.max(0, h - 2);
    let body: string[];
    if (this.tab === 0 && this.live.active) body = this.live.render(w, bodyH);
    else if (this.panel?.shown) body = this.panel.render(w, bodyH);
    else {
      const footer = this.footer().map((l) => truncate(l, w));
      body = [...this.table.render(w, Math.max(1, bodyH - footer.length)), ...footer];
    }
    return [this.tabBar(w), "", ...body].slice(0, h);
  }

  help(): string {
    if (this.tab === 0 && this.live.active) return this.live.help();
    if (this.tableVisible && this.table.searching) return S.helpTableSearch;
    if (this.panel?.shown) return S.helpQrTab;
    const label = [S.startSession, S.sessionQr, S.tabRedQr, S.tabBlueQr][this.tab]!;
    return S.helpTable(label, this.tab === 0);
  }

  private select(t: number): void {
    if (t < 0 || t > 3) return;
    this.tab = t as TabIndex;
    this.app.status = "";
  }

  async onKey(k: Key): Promise<void> {
    if (k.ctrl || k.meta) return;
    if (this.tab === 0 && this.live.active && this.live.capturing) return this.live.onKey(k);
    if (this.tableVisible && this.table.searching) {
      this.table.onKey(k);
      return;
    }
    if (/^[1-4]$/.test(k.name)) return this.select(Number(k.name) - 1);
    switch (k.name) {
      case "h":
        return this.select(this.tab - 1);
      case "l":
        return this.select(this.tab + 1);
      case "tab":
        return this.select((this.tab + 1) % 4);
      case "q":
        return this.app.quit();
    }
    if (this.tab === 0 && this.live.active) return this.live.onKey(k);
    const panel = this.panel;
    if (panel?.shown) {
      if (k.name === "escape") panel.close();
      return;
    }
    if (k.name === "return") return this.action();
    if (k.name === "u" && this.tab === 0) {
      await this.app.withLoading(S.refreshing, async () => {
        const { app } = this;
        if (app.draft.roster === null) {
          app.draft.roster = sortRecent(await app.deps.api.players());
          this.table.playersFailed = false;
        }
        await this.live.detect();
      });
      return;
    }
    this.table.onKey(k);
  }

  private async action(): Promise<void> {
    const { app } = this;
    const { slots } = app.draft;
    app.status = "";
    if (this.tab === 0) {
      if (!app.deps.api.hasKey) {
        app.status = S.keyNeeded;
        return;
      }
      if (!isComplete(slots)) {
        app.status = S.pickerPartial;
        return;
      }
      await app.withLoading(S.starting, async () => {
        const r = await app.deps.session.start(slots);
        await this.live.load(r.id);
      });
      return;
    }
    this.panel!.open(slots);
  }
}
