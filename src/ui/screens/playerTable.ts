import { assign } from "../../domain/lineup";
import { filterPlayers } from "../../domain/roster";
import { sameAs, sideOf, type PlayerRef, type Slot } from "../../domain/types";
import { S } from "../../strings";
import { ansi, pad, truncate, visibleWidth, type Key } from "../../term";
import type { App } from "../app";
import { teamColor } from "../theme";

const SLOT_KEYS: Record<string, Slot> = { a: 0, s: 1, d: 2, f: 3 };
const CELL = 4;

/** Five-column player table (RD RA name BA BD) over the shared `app.draft` selection. */
export class PlayerTable {
  query = "";
  searching = false;
  /** Set by the home view when the initial player load failed. */
  playersFailed = false;
  cursor = 0;
  private offset = 0;

  constructor(private readonly app: App) {}

  rows(): PlayerRef[] {
    const roster = this.app.draft.roster;
    if (roster === null) return [];
    return filterPlayers(roster.map((p) => ({ id: p.id, name: p.name })), this.query);
  }

  private setQuery(q: string): void {
    this.query = q;
    this.cursor = 0;
    this.offset = 0;
  }

  private mark(p: PlayerRef, slot: Slot): string {
    const x = this.app.draft.slots[slot];
    return x && sameAs(x, p) ? teamColor(sideOf(slot)) + "●" + ansi.reset + "   " : " ".repeat(CELL);
  }

  render(w: number, h: number): string[] {
    const rows = this.rows();
    const longest = rows.reduce((m, p) => Math.max(m, visibleWidth(p.name)), 0);
    const minName = S.player.length;
    const nameW = Math.max(minName, Math.min(longest, Math.max(minName, w - 22)));
    const rowWidth = 2 + CELL * 2 + nameW + 2 + CELL * 2;
    const left = " ".repeat(Math.max(0, Math.floor((w - rowWidth) / 2)));
    const out: string[] = [];
    if (this.searching || this.query !== "")
      out.push(left + "  " + S.searchPlayers + ": " + this.query + (this.searching ? ansi.reverse + " " + ansi.reset : ""));
    const s = S.slotShort;
    out.push(
      left + "  " + ansi.bold + pad(s[0], CELL) + pad(s[1], CELL) + pad(S.player, nameW + 2) + pad(s[2], CELL) + pad(s[3], CELL) + ansi.reset,
    );
    const listH = Math.max(1, h - out.length);
    if (this.cursor >= rows.length) this.cursor = Math.max(0, rows.length - 1);
    if (this.cursor < this.offset) this.offset = this.cursor;
    if (this.cursor >= this.offset + listH) this.offset = this.cursor - listH + 1;
    rows.slice(this.offset, this.offset + listH).forEach((p, j) => {
      const isCur = this.offset + j === this.cursor;
      const row =
        (isCur ? "▸ " : "  ") + this.mark(p, 0) + this.mark(p, 1) + pad(truncate(p.name, nameW), nameW + 2) + this.mark(p, 2) + this.mark(p, 3);
      out.push(left + (isCur ? ansi.reverse + row.split(ansi.reset).join(ansi.reset + ansi.reverse) + ansi.reset : row));
    });
    if (this.app.draft.roster === null)
      out.push("  " + ansi.gray + (this.playersFailed ? S.playersFailed : S.loadingPlayers) + ansi.reset);
    else if (rows.length === 0) out.push("  " + ansi.gray + S.noPlayers + ansi.reset);
    return out.slice(0, h);
  }

  /** true when the key was consumed. In search mode every key is consumed. */
  onKey(k: Key): boolean {
    if (this.searching) {
      this.onSearchKey(k);
      return true;
    }
    if (k.ctrl || k.meta) return false;
    const rows = this.rows();
    switch (k.name) {
      case "j":
      case "down":
        this.cursor = Math.min(this.cursor + 1, Math.max(0, rows.length - 1));
        return true;
      case "k":
      case "up":
        this.cursor = Math.max(0, this.cursor - 1);
        return true;
      case "a":
      case "s":
      case "d":
      case "f": {
        const cur = rows[this.cursor];
        if (cur) this.app.draft.slots = assign(this.app.draft.slots, cur, SLOT_KEYS[k.name]!);
        return true;
      }
      case "/":
        this.searching = true;
        return true;
      case "escape":
        if (this.query === "") return false;
        this.setQuery("");
        return true;
    }
    return false;
  }

  private onSearchKey(k: Key): void {
    if (k.name === "paste") {
      const t = k.seq.replace(/[\x00-\x1f\x7f]/g, "");
      if (t !== "") this.setQuery(this.query + t);
    } else if (k.name === "return") {
      this.searching = false;
    } else if (k.name === "escape") {
      this.setQuery("");
    } else if (k.name === "backspace") {
      if (this.query !== "") this.setQuery(Array.from(this.query).slice(0, -1).join(""));
    } else if (!k.ctrl && !k.meta && k.seq !== "" && !/[\x00-\x1f\x7f]/.test(k.seq)) {
      this.setQuery(this.query + k.seq);
    }
  }
}
