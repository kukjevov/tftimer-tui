import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { configDir } from "./config";

export interface FavoritesStore {
  ids(): Set<number>;
  /** Flips the favorite state of `id` and returns the new state (true = favorite). */
  toggle(id: number): boolean;
}

/** File-backed store: JSON array of player ids. A missing or corrupt file counts as empty. */
export function fileFavorites(path = join(configDir(), "favorites.json")): FavoritesStore {
  const read = (): Set<number> => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
      return new Set(Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === "number") : []);
    } catch {
      return new Set();
    }
  };

  return {
    ids: read,
    toggle(id) {
      const set = read();
      const on = !set.has(id);
      if (on) set.add(id);
      else set.delete(id);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify([...set]));
      return on;
    },
  };
}
