import { addNewPlayer, filterPlayers, needsAddRow, newPlayerFromQuery, sortRecent } from "../../domain/roster";
import { assign, lineupFromSession, selectedCount, isComplete } from "../../domain/lineup";
import { sameAs, sideOf, type PlayerRef, type Slot } from "../../domain/types";
import { S } from "../../strings";
import { ansi, pad, truncate, type Key } from "../../term";
import { teamColor } from "../theme";
import type { App, Screen } from "../app";

const SLOT_KEYS: Record<string, Slot> = { a: 0, s: 1, d: 2, f: 3 };

/** Player picker: Recent/Favorites list, search, slot assignment (a s d f). */
export class PickerScreen implements Screen {
  tab: "recent" | "favorites" = "recent";
  query = "";
  searching = false;
  cursor = 0;
  private offset = 0;

  constructor(private readonly app: App) {}

  async enter(): Promise<void> {
    const { draft } = this.app;
    this.cursor = 0;
    this.offset = 0;
    this.searching = false;
    if (draft.roster !== null) return;
    const { api } = this.app.deps;
    const r = await this.app.withLoading(S.loadingPlayers, () =>
      Promise.all([api.players(), api.sessions(1).catch(() => null)]),
    );
    if (!r) return;
    draft.roster = sortRecent(r[0]);
    draft.lastSession = r[1]?.[0] ?? null;
  }

  private known(): PlayerRef[] {
    const { roster, newPlayers } = this.app.draft;
    return [...(roster ?? []).map((p) => ({ id: p.id, name: p.name })), ...newPlayers];
  }

  /** Visible list without the add row. */
  rows(): PlayerRef[] {
    let list = this.known();
    if (this.tab === "favorites") {
      const fav = this.app.deps.favorites.ids();
      list = list.filter((p) => p.id !== undefined && fav.has(p.id));
    }
    return filterPlayers(list, this.query);
  }

  private setQuery(q: string): void {
    this.query = q;
    this.cursor = 0;
    this.offset = 0;
  }

  private slotOf(p: PlayerRef): number {
    return this.app.draft.slots.findIndex((x) => x !== null && sameAs(x, p));
  }

  render(w: number, h: number): string[] {
    const { slots } = this.app.draft;
    const fav = this.app.deps.favorites.ids();
    const lines = [
      "  " + ansi.bold + S.selectPlayers + ansi.reset + "  " + ansi.gray + S.selected(selectedCount(slots)) + ansi.reset,
      "  " +
        [["recent", S.recent], ["favorites", S.favorites]]
          .map(([t, l]) => (t === this.tab ? ansi.reverse + ` ${l} ` + ansi.reset : ` ${l} `))
          .join(" "),
    ];
    if (this.searching || this.query !== "")
      lines.push(`  ${S.searchPlayers}: ${this.query}${this.searching ? ansi.reverse + " " + ansi.reset : ""}`);
    const showAdd = needsAddRow(this.known(), this.query);
    const rows = this.rows();
    const slotPanel = S.slotLabels.map((label, i) => {
      const p = slots[i];
      return "  " + teamColor(sideOf(i as Slot)) + pad(label, 12) + ansi.reset + (p ? p.name : "–");
    });
    const listH = Math.max(1, h - lines.length - slotPanel.length - 2 - (showAdd ? 1 : 0));
    if (this.cursor >= rows.length) this.cursor = Math.max(0, rows.length - 1);
    if (this.cursor < this.offset) this.offset = this.cursor;
    if (this.cursor >= this.offset + listH) this.offset = this.cursor - listH + 1;
    rows.slice(this.offset, this.offset + listH).forEach((p, j) => {
      const i = this.offset + j;
      const slot = this.slotOf(p);
      const badge = slot >= 0 ? teamColor(sideOf(slot as Slot)) + S.slotShort[slot] + ansi.reset : "  ";
      const star = p.id !== undefined && fav.has(p.id) ? "★" : " ";
      const tag = p.id === undefined ? " " + ansi.gray + S.newPlayer + ansi.reset : "";
      const row = `${i === this.cursor ? "▸" : " "} ${badge} ${star} ${truncate(p.name, Math.max(1, w - 16))}${tag}`;
      lines.push(i === this.cursor ? ansi.reverse + row + ansi.reset : " " + row);
    });
    if (rows.length === 0) lines.push("  " + ansi.gray + S.noPlayers + ansi.reset);
    if (showAdd) lines.push("  " + ansi.yellow + truncate(S.addAsNew(this.query.trim()), Math.max(1, w - 4)) + ansi.reset);
    lines.push("", ...slotPanel, "  " + ansi.gray + S.pickerHint + ansi.reset);
    return lines;
  }

  help(): string {
    return this.searching ? S.helpSearch : S.helpPicker;
  }

  async onKey(k: Key): Promise<void> {
    if (this.searching) return this.onSearchKey(k);
    if (k.ctrl || k.meta) return;
    const rows = this.rows();
    const cur = rows[this.cursor];
    switch (k.name) {
      case "j":
      case "down":
        this.cursor = Math.min(this.cursor + 1, Math.max(0, rows.length - 1));
        return;
      case "k":
      case "up":
        this.cursor = Math.max(0, this.cursor - 1);
        return;
      case "a":
      case "s":
      case "d":
      case "f":
        if (cur) this.app.draft.slots = assign(this.app.draft.slots, cur, SLOT_KEYS[k.name]);
        return;
      case "/":
        this.searching = true;
        return;
      case "tab":
        this.tab = this.tab === "recent" ? "favorites" : "recent";
        this.cursor = 0;
        this.offset = 0;
        return;
      case "*":
        if (cur?.id !== undefined) this.app.deps.favorites.toggle(cur.id);
        return;
      case "l": {
        const last = this.app.draft.lastSession;
        const lineup = last ? lineupFromSession(last.lineup) : null;
        if (lineup) this.app.draft.slots = [...lineup];
        else this.app.status = S.noLastLineup;
        return;
      }
      case "n": {
        const p = newPlayerFromQuery(this.known(), this.query);
        if (!p) return;
        this.app.draft.newPlayers = addNewPlayer(this.app.draft.newPlayers, p.name);
        const i = this.rows().findIndex((r) => r.id === undefined && sameAs(r, p));
        if (i >= 0) this.cursor = i;
        this.app.status = S.newPlayerNote;
        return;
      }
      case "return":
        if (isComplete(this.app.draft.slots)) await this.app.navigate("teams");
        else this.app.status = S.pickerPartial;
        return;
      case "escape":
        if (this.query !== "") this.setQuery("");
        else await this.app.navigate("home");
        return;
      case "q":
        this.app.quit();
        return;
    }
  }

  private onSearchKey(k: Key): void {
    if (k.name === "paste") {
      const t = k.seq.replace(/[\x00-\x1f\x7f]/g, "");
      if (t !== "") this.setQuery(this.query + t);
    } else if (k.name === "return" || k.name === "escape") {
      this.searching = false;
    } else if (k.name === "backspace") {
      if (this.query !== "") this.setQuery(Array.from(this.query).slice(0, -1).join(""));
    } else if (!k.ctrl && !k.meta && k.seq !== "" && !/[\x00-\x1f\x7f]/.test(k.seq)) {
      this.setQuery(this.query + k.seq);
    }
  }
}
