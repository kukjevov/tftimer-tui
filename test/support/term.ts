import { App, type AppDeps } from "../../src/ui/app";
import { SessionService } from "../../src/session";
import { stripAnsi, type Key, type TermLike } from "../../src/term";
import type { FavoritesStore } from "../../src/favorites";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeApi } from "./fakeApi";

export class StubTerm implements TermLike {
  rows = 40;
  cols = 100;
  stops = 0;
  last: string[] = [];
  start(): void {}
  stop(): void {
    this.stops++;
  }
  onKey(_fn: (k: Key) => void): void {}
  onResized(_fn: () => void): void {}
  render(lines: string[]): void {
    this.last = lines;
  }
}

export function key(name: string, opts: Partial<Key> = {}): Key {
  return { name, ctrl: false, meta: false, shift: false, seq: name.length === 1 ? name : "", ...opts };
}

export const K = {
  enter: key("return", { seq: "\r" }),
  esc: key("escape", { seq: "\x1b" }),
  tab: key("tab", { seq: "\t" }),
  up: key("up"),
  down: key("down"),
  backspace: key("backspace", { seq: "\x7f" }),
  ctrlC: key("c", { ctrl: true, seq: "\x03" }),
};

export async function typeText(app: { onKey(k: Key): Promise<void> }, s: string): Promise<void> {
  for (const ch of s) await app.onKey(key(ch.toLowerCase(), { seq: ch }));
}

export function text(app: { frame(): string[] }): string {
  return stripAnsi(app.frame().join("\n"));
}

export function memoryFavorites(): FavoritesStore {
  const set = new Set<number>();
  return {
    ids: () => new Set(set),
    toggle: (id) => (set.delete(id) ? false : (set.add(id), true)),
  };
}

export function makeApp(over: Partial<AppDeps> & { api?: FakeApi } = {}): {
  app: App;
  api: FakeApi;
  term: StubTerm;
  exits: number[];
} {
  const api = over.api ?? new FakeApi();
  const term = (over.term as StubTerm | undefined) ?? new StubTerm();
  const exits: number[] = [];
  const app = new App({
    config: { server: "http://mock", qrDir: mkdtempSync(join(tmpdir(), "tftimer-tui-")), configPath: "" },
    api,
    session: new SessionService(api, api.now),
    favorites: memoryFavorites(),
    term,
    now: () => new Date(2026, 11, 16, 9, 0, 0),
    rng: () => 0.9999,
    exit: (c) => void exits.push(c),
    ...over,
  });
  return { app, api, term, exits };
}
