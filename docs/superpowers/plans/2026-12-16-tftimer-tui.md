# tftimer-tui Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Herdr plugin `community.tftimer` (also runnable as `node dist/tui.js`) that picks 4 foosball players like the TFTimer mobile app, then shows a Team QR or Session QR (in the terminal and saved as PNG + SVG) or starts a session and records match results.

**Architecture:** Pure domain modules (`src/domain/*`, `src/qr/*`) and a `fetch`-injected API client are written and tested first. A session service on top of them adds the double-save guard. A hand-rolled ANSI TUI cloned from jiratui comes next (`src/term.ts` row-diff renderer, `App` class with a view enum, key router, loading guard and coalesced render). Each screen is its own `Screen` class behind an `App` context, so the screens can be built in parallel. esbuild bundles everything into `dist/` with zero runtime dependencies.

**Tech Stack:** TypeScript 5 (strict, ESM), Node ≥ 18 (global `fetch`, `zlib`), esbuild 0.24, `qrcode-generator` 2.0.4 (devDependency, bundled), tests run as esbuild-bundled `node:assert/strict` scripts by `scripts/test.mjs` (pattern from `~/git/pi/herdr-plugin-player`).

**Spec:** `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md` (authoritative; read it with this plan).

## Execution waves

Tasks in the same wave touch disjoint files and can run in parallel. A wave starts only after the previous wave is merged.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 1 | scaffold, shared types, all copy (`S`) |
| 2 | 2, 3, 4, 5, 6, 7, 8, 9, 10 | pure modules, each with its own `src` + `test` files |
| 3 | 11 | session service + shared test fakes (`test/support/*`) |
| 4 | 12 | `App` core + Home + `src/tui.ts` + screen stubs |
| 5 | 13, 14, 15, 16 | Picker, Teams, QR view, Live (each replaces its own stub file) |
| 6 | 17 | manifest, README, CONTEXT.md, AGENTS.md |
| 7 | 18 | end-to-end smoke against the mobile mock server |

## Global Constraints

- Repo `~/git/tftimer-tui`, branch `feat/v1`. Never commit to `master`, never push or merge. Ask before destructive operations (`rm`, `git reset --hard`, deleting branches). Do not use python.
- **Never write to `https://tftimer.win`** from tests or during development (no POST/PUT/PATCH). Unit tests use an injected fake `fetch` or `FakeApi`. Only the e2e task talks to a real server, and only to `http://localhost:8787` (the mobile mock server).
- No secrets in code, fixtures, docs or logs. The API key is never printed, logged, or put in error messages or status text. Test keys are generated at runtime (`"tft_test_" + randomBytes(6).toString("hex")`) or come from env.
- Node ≥ 18. `package.json` has **no `dependencies`** section. `esbuild`, `typescript`, `@types/node` and `qrcode-generator@^2.0.4` are devDependencies. Bundle: `--platform=node --format=esm --target=node18` with banner `import{createRequire}from'module';const require=createRequire(import.meta.url);`.
- Strict TS (`strict`, `noUnusedLocals`, `noUnusedParameters`). ESM imports without extensions (moduleResolution `Bundler`).
- All user-visible copy lives in `src/strings.ts` (`S`, Task 1). The wording follows the mobile app (`tftimer-mobile/lib/ui/strings.dart`). Later tasks **do not edit `src/strings.ts`**: if a string is missing, use a local `const` in the screen file and report it.
- Slot order is everywhere `[0 Red Defense, 1 Red Attack, 2 Blue Attack, 3 Blue Defense]`. team1 = Red, team2 = Blue. Slots 0 and 3 are `defence` (server spelling) and slots 1 and 2 are `attack`.
- Team QR payload: `tftimer-team:1:` + `{"p":[{"id":<D id>,"n":"<D name>","r":"D"},{"id":<A id>,"n":"<A name>","r":"A"}]}`. Session QR: `tftimer://app/new-session?v=1&rd=<id>:<encodeURIComponent(name)>&ra=…&ba=…&bd=…` (empty slots omitted). Both must match the mobile codecs byte for byte.
- QR: error correction `M`, automatic version, byte mode with **UTF-8 bytes**. Quiet zone 4 modules in the terminal and in the files. PNG is 8-bit grayscale written with `zlib`, 8 px per module. File names: `<qr_dir>/tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.png|.svg`.
- Colours: Red `#ff6474`, Blue `#62aaff` as 24-bit ANSI when `COLORTERM` matches `/truecolor|24bit/i`, else 256-colour `204` / `75`.
- The terminal (raw mode, alt screen, cursor, autowrap, bracketed paste) must be restored on every exit path: quit, Ctrl+C, SIGTERM, uncaught exception, unhandled rejection.
- Config: `$TFTIMER_TUI_CONFIG_FILE` → `$XDG_CONFIG_HOME/tftimer-tui/config.yaml` → `~/.config/tftimer-tui/config.yaml`. Keys `server` (default `https://tftimer.win`), `api_key`, `qr_dir` (default `$XDG_DATA_HOME/tftimer-tui/qr` → `~/.local/share/tftimer-tui/qr`). Env overrides: `TFTIMER_SERVER`, `TFTIMER_API_KEY`, `TFTIMER_QR_DIR`. Favorites live in `<configDir>/favorites.json`.
- Tests: `test/<name>.test.ts`, `import assert from "node:assert/strict"`, top-level `{ … }` blocks, end with `console.log("<name> ok")`. Run one file with `npm test -- <name>` (expect `PASS <name>.test.ts`) and all with `npm test`. Before each commit run `npm run typecheck` (no errors) and `npm test` (all PASS).
- No match edit or delete anywhere. Picker continues only with 4 players. Quitting from Live shows no warning.

## Review Focus

1. **Player names with diacritics, spaces, `:`, `&`, `+`, `"`, `'`, `(`, emoji.** The QR payloads must be exactly what the mobile parser accepts, and the QR must carry UTF-8 bytes (qrcode-generator's default keeps only the low byte of each char). Tests: Task 4 (extra encode vectors) and Task 7 (`utf8Latin1`).
2. **QR too big for the pane** (long names push the QR to version 10+, or the Herdr pane is small). The QR view should say how large the terminal must be and still save and show the file paths. Test: Task 15 (`qr too small`).
3. **Crash, SIGTERM, or an exception inside an async key handler.** The terminal must be restored, the app must not die on a handler error, and the error should be shown in the status bar. Tests: Task 10 (`guardTerminal`) and Task 12 (`onKey error`).
4. **Network down, timeout, or 401 while saving.** The user gets a readable message. A retry never creates a duplicate session or match, and pressing `⏎` twice while saving sends one POST. Tests: Task 11 (double-save guard) and Task 16 (`double enter`).
5. **`qr_dir` missing, containing `~`, or not writable.** The directory is created recursively and `~` is expanded. When writing fails, the QR is still shown with "Couldn’t save QR files: …". Tests: Task 2 (`~` expansion), Task 8 (nested mkdir), Task 15 (unwritable dir).

---

## File Structure

```
package.json, package-lock.json, tsconfig.json, .gitignore            Task 1
scripts/test.mjs (glob test runner), scripts/build.mjs                 Task 1
scripts/e2e.mjs                                                        Task 18
src/strings.ts            S: all user-visible copy                     Task 1
src/domain/types.ts       shared types + slot helpers                  Task 1
src/config.ts             config resolution + flat YAML                Task 2
src/favorites.ts          favorites.json store                         Task 2
src/api.ts                TftimerApi (fetch), ApiError, userMessage    Task 3
src/domain/teamCode.ts    team QR codec                                Task 4
src/domain/sessionLink.ts session QR codec                             Task 4
src/domain/lineup.ts      assign/swap/shuffle/roles/sides/lineupFromSession  Task 5
src/domain/roster.ts      recent sort, search, add-new rules           Task 5
src/domain/balance.ts     splits, seeding, win chance, balance         Task 6
src/domain/score.ts       winnerFor, parseScore                        Task 6
src/domain/time.ts        server time, clock                           Task 6
src/qr/matrix.ts          qrcode-generator → boolean matrix            Task 7
src/qr/terminal.ts        half-block rendering                         Task 7
src/qr/png.ts             grayscale PNG + crc32                        Task 8
src/qr/svg.ts             printable SVG with caption                   Task 8
src/qr/files.ts           slug, file base name, saveQr                 Task 8
src/herdr.ts              herdr CLI arg helpers                        Task 9
src/action-open-ui.ts     action entrypoint                            Task 9
src/term.ts               Terminal, Key, ansi helpers, guardTerminal   Task 10
src/ui/theme.ts           team colours                                 Task 10
src/session.ts            SessionService + double-save guard           Task 11
src/ui/app.ts             App core, Screen contract                    Task 12
src/ui/screens/home.ts    HomeScreen                                   Task 12
src/ui/screens/picker.ts  PickerScreen   (stub 12, real 13)
src/ui/screens/teams.ts   TeamsScreen    (stub 12, real 14)
src/ui/screens/qr.ts      QrScreen       (stub 12, real 15)
src/ui/screens/live.ts    LiveScreen     (stub 12, real 16)
src/tui.ts                entry: config → App → run                    Task 12
test/support/fixtures.ts, test/support/fakeApi.ts                      Task 11
test/support/term.ts      stub terminal, key builders                  Task 12
test/e2e/mock.e2e.ts      e2e smoke (not matched by *.test.ts)         Task 18
herdr-plugin.toml, README.md, CONTEXT.md, AGENTS.md, config.example.yaml   Task 17
```

---

### Task 1: Scaffold, shared types and copy

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `scripts/test.mjs`, `scripts/build.mjs`, `src/domain/types.ts`, `src/strings.ts`
- Test: `test/types.test.ts`, `test/strings.test.ts`

**Interfaces:**
- Produces (`src/domain/types.ts`):
  ```ts
  export type Position = "defence" | "attack";
  export interface PlayerRef { id?: number; name: string }           // id undefined = new player
  export type Slot = 0 | 1 | 2 | 3;
  export const SLOTS: readonly Slot[];                                 // [0,1,2,3]
  export type Slots = [PlayerRef | null, PlayerRef | null, PlayerRef | null, PlayerRef | null];
  export type Lineup = [PlayerRef, PlayerRef, PlayerRef, PlayerRef];
  export type Side = "red" | "blue";
  export type Role = "D" | "A";
  export interface TeamEntry { name: string; position: Position }     // request body member
  export interface TeamPlayer { id: number; name: string; position: Position | null } // response member
  export interface PlayerListItem { id: number; name: string; lastPlayed: string | null }
  export type QrMatrix = boolean[][];                                  // [row][col], true = dark
  export function emptySlots(): Slots;
  export function sideOf(slot: Slot): Side;
  export function roleOf(slot: Slot): Role;
  export function positionOf(slot: Slot): Position;
  export function sameAs(a: PlayerRef, b: PlayerRef): boolean;         // ids when both set, else trimmed lower-case names
  export function normalizePlayerName(s: string): string;              // trim + collapse whitespace runs
  ```
- Produces (`src/strings.ts`): `export const S` with exactly these members (the copy is fixed here):
  ```ts
  appTitle: "TFTimer", homeStart: "Start session", homeTeamQr: "Team QR", homeSessionQr: "Session QR", quit: "Quit",
  server: (url: string) => `Server ${url}`,
  keyNeeded: "An API key is needed to start a session. Set api_key in the config or TFTIMER_API_KEY.",
  selectPlayers: "Select players", selected: (n: number) => `${n} selected`, useLastLineup: "Use last lineup",
  recent: "Recent", favorites: "Favorites", searchPlayers: "Search players",
  pickerHint: "D = Defense · A = Attack", pickerPartial: "Choose two players per team.",
  noPlayers: "No players found. Try another name or show all players.",
  addAsNew: (t: string) => `+ Add “${t}” as new player`, newPlayer: "New player",
  newPlayerNote: "New players are created on the server when a session starts.",
  noLastLineup: "No previous session found.", loadingPlayers: "Loading players…",
  slotLabels: ["Red Defense", "Red Attack", "Blue Attack", "Blue Defense"] as const,
  slotShort: ["RD", "RA", "BA", "BD"] as const,
  teamRed: "Team Red", teamBlue: "Team Blue", defense: "Defense", attack: "Attack", vs: "VS",
  setTeams: "Set teams", swapWith: (n: string) => `Swap ${n} with another player.`,
  positionsUpdated: "Positions updated.", lineupShuffled: "Lineup shuffled.",
  closestSplit: (a: number, b: number) => `Closest split · ${a} % vs ${b} %`,
  balanceNeedsIds: "Balance needs players that exist on the server.", balancing: "Balancing…",
  winChance: "Win chance", percent: (n: number) => `${n} %`, unknownValue: "–",
  startSession: "Start session", starting: "Starting session…", changePlayers: "Change players",
  redQr: "Red QR", blueQr: "Blue QR", sessionQr: "Session QR",
  qrNeedsIds: (names: string[]) => `QR needs players that exist on the server: ${names.join(", ")}.`,
  qrTitleTeam: (team: string) => `${team} · scan in TFTimer → Scan team`,
  qrTitleSession: "New session · scan in TFTimer → Scan QR code",
  cardLine: (name: string, role: string) => `${name} · ${role}`, newSession: "New session",
  qrSaved: "Saved for printing:", qrSaveFailed: (m: string) => `Couldn’t save QR files: ${m}`,
  qrTooSmall: (w: number, h: number) => `Enlarge the terminal to ${w}×${h} to show the QR code.`,
  liveSession: (id: number) => `Live session #${id}`, sessionTime: "Session time",
  match: (n: number) => `Match ${n}`, matchSaved: (n: number) => `Match ${n} saved`,
  noMatchesYet: "No matches recorded yet.", fixInWebApp: "Wrong result? Fix it in the web app.",
  recordResult: "Record result", enterScores: "Enter both scores from 0 to 99.", saving: "Saving…",
  redWins: "Team Red wins", blueWins: "Team Blue wins", draw: "Draw",
  switchRoles: "Switch roles", swapSides: "Swap sides", lineupSaved: "Lineup updated.",
  endSession: "End session", endSessionQ: "End session?", sessionEnded: (d: string) => `Session ended · ${d}`,
  noConnection: "No connection. Check the network and try again.",
  timeout: "The server did not answer in time.",
  serverError: (code: number) => `The server had a problem (HTTP ${code}). Try again.`,
  notFound: "Not found.", saveFailed: "Couldn’t save. Check the connection and try again.",
  loadFailed: "Couldn’t load.", keyRejected: "API key rejected. Check api_key / TFTIMER_API_KEY.",
  helpHome: "j/k move · ⏎ choose · q quit",
  helpPicker: "j/k move · a/s/d/f assign · / search · tab Recent/Favorites · * favorite · l last lineup · n add new · ⏎ continue · esc back · q quit",
  helpSearch: "type filter · ⏎ done · esc done",
  helpTeams: (enterLabel: string) => `a/s/d/f pick·swap · x shuffle · b balance · ⏎ ${enterLabel} · r Red QR · u Blue QR · o Session QR · c change players · esc back · q quit`,
  helpQr: "r Red QR · u Blue QR · o Session QR · esc back · q quit",
  helpLive: "m record result · w switch roles · x swap sides · e end session · q quit",
  helpScore: "0-9 score · tab next field · ⏎ save · esc cancel",
  helpConfirm: "y yes · n no",
  ```

- [ ] **Step 1: Create the toolchain files**

`package.json`: `"name": "herdr-plugin-tftimer"`, `"private": true`, `"type": "module"`, scripts `build: node scripts/build.mjs`, `typecheck: tsc --noEmit`, `test: node scripts/test.mjs`, `dev: node dist/tui.js`. Then run `npm install --save-dev esbuild@^0.24.0 typescript@^5.6.0 @types/node@^22.0.0 qrcode-generator@^2.0.4`. If npm refuses the esbuild install script, add `"allowScripts": {"esbuild@<version>": true}` the way `~/git/pi/pi-herdr-plugin-jiratui/package.json` does. `tsconfig.json`: copy jiratui's compilerOptions, but with `"noEmit": true`, `"rootDir": "."` and `"include": ["src/**/*.ts", "test/**/*.ts"]`. `.gitignore`: `node_modules/`, `dist/`, `*.log`. `scripts/test.mjs`: copy `~/git/pi/herdr-plugin-player/scripts/test.mjs` verbatim. `scripts/build.mjs`: copy the player's `scripts/build.mjs`, with entries `["src/tui.ts", "src/action-open-ui.ts"].filter(existsSync)` and no scripts sub-build.

- [ ] **Step 2: Write the failing tests**

```ts
// test/types.test.ts
import assert from "node:assert/strict";
import { SLOTS, emptySlots, sideOf, roleOf, positionOf, sameAs, normalizePlayerName } from "../src/domain/types";
assert.deepEqual(SLOTS.map(sideOf), ["red", "red", "blue", "blue"]);
assert.deepEqual(SLOTS.map(roleOf), ["D", "A", "A", "D"]);
assert.deepEqual(SLOTS.map(positionOf), ["defence", "attack", "attack", "defence"]);
assert.deepEqual(emptySlots(), [null, null, null, null]);
assert.equal(sameAs({ name: "Zoe " }, { name: "zoe" }), true);
assert.equal(sameAs({ id: 1, name: "A" }, { id: 2, name: "A" }), false);
assert.equal(sameAs({ id: 2, name: "Roman" }, { name: " roman" }), true); // one id missing → names
assert.equal(normalizePlayerName("  a \t b  "), "a b");
console.log("types ok");
```
```ts
// test/strings.test.ts
import assert from "node:assert/strict";
import { S } from "../src/strings";
assert.equal(S.selected(3), "3 selected");
assert.equal(S.addAsNew("Zoe"), "+ Add “Zoe” as new player");
assert.equal(S.closestSplit(46, 54), "Closest split · 46 % vs 54 %");
assert.equal(S.matchSaved(2), "Match 2 saved");
assert.deepEqual([...S.slotLabels], ["Red Defense", "Red Attack", "Blue Attack", "Blue Defense"]);
console.log("strings ok");
```

- [ ] **Step 3: Run the tests and check they fail**

Run: `npm test`
Expected: FAIL for both files (modules not found).

- [ ] **Step 4: Implement `src/domain/types.ts` and `src/strings.ts`** with the Interfaces above.

- [ ] **Step 5: Run the tests and check they pass**

Run: `npm test && npm run typecheck`
Expected: `PASS strings.test.ts`, `PASS types.test.ts`, and tsc exits 0.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json .gitignore scripts src test
git commit -m "chore: scaffold, shared types and copy"
```

---

### Task 2: Config and favorites

**Files:**
- Create: `src/config.ts`, `src/favorites.ts`
- Test: `test/config.test.ts`, `test/favorites.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/config.ts
  export interface Config { server: string; apiKey?: string; qrDir: string; configPath: string }
  export function resolveConfigPath(env?: NodeJS.ProcessEnv): string;
  export function configDir(env?: NodeJS.ProcessEnv): string;     // $XDG_CONFIG_HOME/tftimer-tui | $HOME/.config/tftimer-tui
  export function defaultQrDir(env?: NodeJS.ProcessEnv): string;  // $XDG_DATA_HOME/tftimer-tui/qr | $HOME/.local/share/tftimer-tui/qr
  export function expandHome(p: string, env?: NodeJS.ProcessEnv): string; // leading "~" or "~/" only
  export function parseFlatYaml(text: string): Record<string, string | number | boolean>;
  export function loadConfig(env?: NodeJS.ProcessEnv): Config;     // never throws; key optional
  // src/favorites.ts
  export interface FavoritesStore { ids(): Set<number>; toggle(id: number): boolean } // returns new state
  export function fileFavorites(path?: string): FavoritesStore;    // default join(configDir(), "favorites.json")
  ```
  `env` defaults to `process.env`. `$HOME` is read from `env.HOME ?? os.homedir()`.

- [ ] **Step 1: Write the failing tests**

`test/config.test.ts` builds env objects pointing at `mkdtempSync` dirs and never reads the real `~/.config`:
```ts
const d = mkdtempSync(join(tmpdir(), "tft-cfg-"));
const env = { HOME: "/h", XDG_CONFIG_HOME: d, XDG_DATA_HOME: "/data" };
assert.equal(resolveConfigPath(env), join(d, "tftimer-tui", "config.yaml"));
assert.equal(resolveConfigPath({ ...env, TFTIMER_TUI_CONFIG_FILE: "/x.yaml" }), "/x.yaml");
assert.equal(resolveConfigPath({ HOME: "/h" }), "/h/.config/tftimer-tui/config.yaml");
assert.equal(configDir({ HOME: "/h" }), "/h/.config/tftimer-tui");
assert.deepEqual(loadConfig(env), { server: "https://tftimer.win", apiKey: undefined, qrDir: "/data/tftimer-tui/qr", configPath: resolveConfigPath(env) });
assert.equal(loadConfig({ HOME: "/h" }).qrDir, "/h/.local/share/tftimer-tui/qr");
mkdirSync(join(d, "tftimer-tui"), { recursive: true });
writeFileSync(resolveConfigPath(env), "# c\nserver: 'http://localhost:8787/'\napi_key: abc123 # k\nqr_dir: ~/qr\n");
const c = loadConfig(env);
assert.equal(c.server, "http://localhost:8787");                       // trailing slash stripped
assert.equal(c.apiKey, "abc123");                                       // inline comment stripped
assert.equal(c.qrDir, "/h/qr");                                         // ~ expanded
const o = loadConfig({ ...env, TFTIMER_SERVER: "http://127.0.0.1:9", TFTIMER_API_KEY: "envkey", TFTIMER_QR_DIR: "/q" });
assert.deepEqual([o.server, o.apiKey, o.qrDir], ["http://127.0.0.1:9", "envkey", "/q"]);
assert.equal(expandHome("/abs/~/x", env), "/abs/~/x");
assert.equal(expandHome("~", env), "/h");
writeFileSync(resolveConfigPath(env), "api_key: ''\n");
assert.equal(loadConfig(env).apiKey, undefined);                        // empty = no key
```
`test/favorites.test.ts`:
```ts
const p = join(mkdtempSync(join(tmpdir(), "tft-fav-")), "nested", "favorites.json");
const f = fileFavorites(p);
assert.deepEqual([...f.ids()], []);
assert.equal(f.toggle(5), true);
assert.equal(f.toggle(2), true);
assert.deepEqual(JSON.parse(readFileSync(p, "utf8")), [5, 2]);
assert.equal(fileFavorites(p).toggle(5), false);
assert.deepEqual([...fileFavorites(p).ids()], [2]);
writeFileSync(p, "{oops");
assert.deepEqual([...fileFavorites(p).ids()], []);                   // corrupt file = empty
```

- [ ] **Step 2: Run the tests and check they fail**

Run: `npm test -- config && npm test -- favorites`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement both modules.** Copy `parseFlatYaml` from `~/git/pi/pi-herdr-plugin-jiratui/src/config.ts`. In `fileFavorites`, run `mkdirSync(dirname, {recursive:true})` before writing.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npm test -- config && npm test -- favorites && npm run typecheck`
Expected: `PASS config.test.ts`, `PASS favorites.test.ts`.

- [ ] **Step 5: Commit**: `git add src/config.ts src/favorites.ts test/config.test.ts test/favorites.test.ts && git commit -m "feat: config and favorites"`

---

### Task 3: API client

**Files:**
- Create: `src/api.ts`
- Test: `test/api.test.ts`

**Interfaces:**
- Consumes: `TeamEntry`, `TeamPlayer`, `PlayerListItem` from `src/domain/types.ts`; `S` from `src/strings.ts`.
- Produces (`src/api.ts`):
  ```ts
  export interface SessionView { id: number; startedAt: string; duration: string; durationS: number | null;
    team1: TeamPlayer[]; team2: TeamPlayer[]; lineup: { team1: TeamPlayer[]; team2: TeamPlayer[] }; matchCount: number }
  export interface MatchView { id: number; sessionId: number; team1: TeamPlayer[]; team2: TeamPlayer[];
    score: { team1: number | null; team2: number | null } | null; winner: number | null }
  export interface SessionDetail { session: SessionView; matches: MatchView[]; matchCount: number }
  export interface CreatedSession { id: number; startedAt: string; team1: string[]; team2: string[] }
  export interface CreatedMatch { id: number; sessionId: number }
  export interface EndedSession { id: number; durationS: number; duration: string }
  export interface NewMatch { team1: TeamEntry[]; team2: TeamEntry[]; score1: number; score2: number; winner: 1 | 2 | null }
  export type ApiErrorKind = "badRequest" | "unauthorized" | "forbidden" | "notFound" | "server" | "network" | "timeout" | "invalidResponse";
  export class ApiError extends Error { constructor(kind: ApiErrorKind, message: string, status?: number);
    readonly kind: ApiErrorKind; readonly status?: number; get retryable(): boolean } // network | timeout | server
  export interface FetchResponse { status: number; text(): Promise<string> }
  export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<FetchResponse>;
  export interface ApiOptions { server: string; apiKey?: string; fetch?: FetchLike; timeoutMs?: number } // timeout default 10000
  export interface ApiClient {
    readonly hasKey: boolean;
    players(): Promise<PlayerListItem[]>;                               // GET /players
    sessions(limit: number): Promise<SessionView[]>;                    // GET /sessions?limit=N (newest first)
    session(id: number): Promise<SessionDetail>;                        // GET /sessions/{id}
    predict(team1: number[], team2: number[], sessionId?: number): Promise<number>; // POST /elo/predict → team1_win_prob
    createSession(team1: TeamEntry[], team2: TeamEntry[]): Promise<CreatedSession>;            // POST /sessions (key)
    setLineup(sessionId: number, team1: TeamEntry[], team2: TeamEntry[]): Promise<SessionView>; // PUT /sessions/{id}/lineup (key)
    createMatch(sessionId: number, m: NewMatch): Promise<CreatedMatch>;                         // POST /sessions/{id}/matches (key)
    endSession(sessionId: number): Promise<EndedSession>;                                       // PATCH /sessions/{id} body {} (key)
  }
  export class TftimerApi implements ApiClient { constructor(opts: ApiOptions) }
  export function userMessage(e: unknown): string;
  ```
  JSON is snake_case on the wire (`started_at`, `duration_s`, `match_count`, `session_id`, `last_played`, `team1_win_prob`) and camelCase in TS. Every request sends `Accept: application/json`, and requests with a body also send `Content-Type: application/json`. Only writes send `Authorization: Bearer <key>`. A write without a key throws `ApiError("unauthorized", S.keyNeeded)` before calling fetch. Error bodies are `{"error": "<message>"}`.

- [ ] **Step 1: Write the failing test** `test/api.test.ts`. It uses a recording fake fetch: `calls: {url, method, headers, body}[]` and a `respond(status, json)` queue.

```ts
const key = "tft_test_" + randomBytes(6).toString("hex");
const api = new TftimerApi({ server: "http://localhost:8787/", apiKey: key, fetch: fake });
// players: URL, no auth header, mapping
respond(200, [{ id: 2, name: "Roman", position: null, last_played: "2026-12-14 13:47:37" }, { id: 1, name: "Adam", position: null, last_played: null }]);
assert.deepEqual(await api.players(), [{ id: 2, name: "Roman", lastPlayed: "2026-12-14 13:47:37" }, { id: 1, name: "Adam", lastPlayed: null }]);
assert.equal(last().url, "http://localhost:8787/players");
assert.equal(last().headers.Authorization, undefined);
// sessions(1) URL
respond(200, []); await api.sessions(1); assert.equal(last().url, "http://localhost:8787/sessions?limit=1");
// predict with and without session id, public
respond(200, { team1_win_prob: 0.42773, team2_win_prob: 0.57227 });
assert.equal(await api.predict([2, 5], [8, 7], 274), 0.42773);
assert.equal(last().body, '{"team1":[2,5],"team2":[8,7],"session_id":274}');
assert.equal(last().headers.Authorization, undefined);
respond(200, { team1_win_prob: 0.5, team2_win_prob: 0.5 }); await api.predict([2, 5], [8, 7]);
assert.equal(last().body, '{"team1":[2,5],"team2":[8,7]}');
// createSession: auth + exact body
const t1 = [{ name: "Roman", position: "defence" }, { name: "Buko", position: "attack" }] as const;
const t2 = [{ name: "Laco", position: "attack" }, { name: "Peter", position: "defence" }] as const;
respond(201, { id: 300, started_at: "2026-12-16 09:00:00", team1: ["Roman", "Buko"], team2: ["Laco", "Peter"] });
assert.equal((await api.createSession([...t1], [...t2])).id, 300);
assert.equal(last().method, "POST");
assert.equal(last().headers.Authorization, `Bearer ${key}`);
assert.equal(last().body, '{"team1":[{"name":"Roman","position":"defence"},{"name":"Buko","position":"attack"}],"team2":[{"name":"Laco","position":"attack"},{"name":"Peter","position":"defence"}]}');
// createMatch: winner omitted on draw, present otherwise
respond(201, { id: 9, session_id: 300, team1: [], team2: [] });
await api.createMatch(300, { team1: [...t1], team2: [...t2], score1: 5, score2: 5, winner: null });
assert.equal(last().url, "http://localhost:8787/sessions/300/matches");
assert.ok(last().body!.endsWith('"score":{"team1":5,"team2":5}}'));
respond(201, { id: 10, session_id: 300, team1: [], team2: [] });
await api.createMatch(300, { team1: [...t1], team2: [...t2], score1: 10, score2: 8, winner: 1 });
assert.ok(last().body!.endsWith('"score":{"team1":10,"team2":8},"winner":1}'));
// setLineup PUT, endSession PATCH {}
respond(200, sessionJson(300)); await api.setLineup(300, [...t1], [...t2]);
assert.deepEqual([last().method, last().url], ["PUT", "http://localhost:8787/sessions/300/lineup"]);
respond(200, { id: 300, duration_s: 600, duration: "10m00s" });
assert.deepEqual(await api.endSession(300), { id: 300, durationS: 600, duration: "10m00s" });
assert.deepEqual([last().method, last().body], ["PATCH", "{}"]);
// write without key: no fetch, unauthorized
const n = calls.length;
await assert.rejects(new TftimerApi({ server: "http://x", fetch: fake }).endSession(1), (e: any) => e.kind === "unauthorized" && e.message === S.keyNeeded);
assert.equal(calls.length, n);
// error mapping
respond(404, { error: "Session #9 not found." });
await assert.rejects(api.session(9), (e: any) => e.kind === "notFound" && e.message === "Session #9 not found." && e.status === 404 && !e.retryable);
respond(500, {}); await assert.rejects(api.players(), (e: any) => e.kind === "server" && e.retryable);
respond(200, "not json", true /* raw */); await assert.rejects(api.players(), (e: any) => e.kind === "invalidResponse");
// network and timeout
const down = new TftimerApi({ server: "http://x", fetch: async () => { throw new TypeError("fetch failed"); } });
await assert.rejects(down.players(), (e: any) => e.kind === "network" && e.retryable);
const hang = new TftimerApi({ server: "http://x", timeoutMs: 20, fetch: (_u, i) => new Promise((_, rej) => i.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))) });
await assert.rejects(hang.players(), (e: any) => e.kind === "timeout");
// the key never leaks into errors
respond(401, { error: "Invalid API key." });
await assert.rejects(api.endSession(1), (e: any) => e.kind === "unauthorized" && !String(e).includes(key) && !JSON.stringify(e).includes(key) && !(e.stack ?? "").includes(key));
// userMessage
assert.equal(userMessage(new ApiError("network", "x")), S.noConnection);
assert.equal(userMessage(new ApiError("timeout", "x")), S.timeout);
assert.equal(userMessage(new ApiError("server", "x", 502)), S.serverError(502));
assert.equal(userMessage(new ApiError("notFound", "x", 404)), S.notFound);
assert.equal(userMessage(new ApiError("unauthorized", "Invalid API key.", 401)), S.keyRejected);
assert.equal(userMessage(new ApiError("unauthorized", S.keyNeeded)), S.keyNeeded);
assert.equal(userMessage(new ApiError("badRequest", "Bad team", 400)), "Bad team");
assert.equal(userMessage(new Error("boom")), S.loadFailed);
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- api` → FAIL (module not found).
- [ ] **Step 3: Implement `src/api.ts`.** Use an `AbortController` plus `setTimeout(timeoutMs)` (Node 18 safe) and clear the timer in `finally`. Status mapping: 401 unauthorized, 403 forbidden, 404 notFound, ≥500 server, other non-2xx badRequest. `userMessage` for `unauthorized` returns `S.keyNeeded` when that was the message, else `S.keyRejected`.
- [ ] **Step 4: Run the test and check it passes**: `npm test -- api && npm run typecheck` → `PASS api.test.ts`.
- [ ] **Step 5: Commit**: `git add src/api.ts test/api.test.ts && git commit -m "feat: tftimer API client"`

---

### Task 4: Team code and session link codecs

**Files:**
- Create: `src/domain/teamCode.ts`, `src/domain/sessionLink.ts`
- Test: `test/teamCode.test.ts`, `test/sessionLink.test.ts`

**Interfaces:**
- Consumes: `PlayerRef`, `Lineup`, `Slots`, `Side` from `src/domain/types.ts`.
- Produces:
  ```ts
  // teamCode.ts — port of tftimer-mobile/lib/domain/team_code.dart
  export interface IdPlayer { id: number; name: string }
  export interface TeamCode { defense: IdPlayer; attack: IdPlayer }
  export function encodeTeamCode(c: TeamCode): string;          // "tftimer-team:1:" + JSON.stringify({p:[{id,n,r:"D"},{id,n,r:"A"}]})
  export function parseTeamCode(raw: string): TeamCode | null;
  export function teamCodeOf(l: Lineup, side: Side): TeamCode | null; // red: D=slot0 A=slot1; blue: D=slot3 A=slot2; null if an id is missing
  // sessionLink.ts — port of tftimer-mobile/lib/domain/session_link.dart
  export function encodeSessionLink(slots: (IdPlayer | null)[]): string; // keys rd,ra,ba,bd; encodeURIComponent(name) only
  export function parseSessionLink(raw: string): (IdPlayer | null)[] | null; // length 4
  export function sessionLinkOf(slots: Slots): string | null;   // null when no slot is filled or a filled slot has no id
  ```
  `encodeURIComponent` leaves exactly the same characters unescaped as Dart's `Uri.encodeComponent` (`A-Za-z0-9-_.!~*'()`). `JSON.stringify` matches Dart's `jsonEncode` for these strings. In `parseSessionLink`, use `new URL(raw.trim(), "tftimer://app")` and `URLSearchParams`. Compare scheme and host case-insensitively (WHATWG URL does not lowercase hosts of non-special schemes). Accept a bare `/new-session?…` path and split each value at the first `:`.

- [ ] **Step 1: Write the failing tests.** Port **every** test in `tftimer-mobile/test/domain/team_code_test.dart` that covers encode, parse, round trip and `teamCodeOf`, with the same vectors. Port **every** test in `tftimer-mobile/test/domain/session_link_test.dart` except the `resolveSessionLink` group. Fixed expectations to copy:

```ts
const roman = { id: 2, name: "Roman" }, buko = { id: 5, name: "Buko" };
assert.equal(encodeTeamCode({ defense: roman, attack: buko }),
  'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}');
assert.deepEqual(parseTeamCode('  tftimer-team:1:{"p":[{"id":5,"n":"Buko","r":"A"},{"id":2,"n":"Roman","r":"D"}]}\n'), { defense: roman, attack: buko });
for (const raw of ["tft_abc", "https://tftimer.win", 'tftimer-team:2:{"p":[]}', "tftimer-team:1:not json",
  'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"}]}',
  'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"D"}]}',
  'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":2,"n":"Roman","r":"A"}]}',
  'tftimer-team:1:{"p":[{"id":"2","n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
  'tftimer-team:1:{"p":[{"id":2,"n":" ","r":"D"},{"id":5,"n":"Buko","r":"A"}]}',
  'tftimer-team:1:{"p":[{"id":0,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}'])
  assert.equal(parseTeamCode(raw), null, raw);
const long = { defense: { id: 9, name: "Ľubomír Šťastný" }, attack: { id: 10, name: "x".repeat(50) } };
assert.deepEqual(parseTeamCode(encodeTeamCode(long)), long);
// extra (Review Focus 1)
assert.equal(encodeTeamCode({ defense: { id: 3, name: 'Ro"man ⚽' }, attack: buko }),
  'tftimer-team:1:{"p":[{"id":3,"n":"Ro\\"man ⚽","r":"D"},{"id":5,"n":"Buko","r":"A"}]}');
const peter = { id: 7, name: "Peter" }, noro = { id: 11, name: "Noro" };
assert.deepEqual(teamCodeOf([roman, buko, peter, noro], "blue"), { defense: noro, attack: peter });
assert.equal(teamCodeOf([{ name: "New" }, buko, roman, roman], "red"), null);
```
```ts
const full = "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=3:Peter";
assert.equal(encodeSessionLink([{ id: 2, name: "Roman" }, { id: 5, name: "Buko" }, { id: 8, name: "Laco" }, { id: 3, name: "Peter" }]), full);
assert.deepEqual(parseSessionLink(full)!.map((s) => s?.id), [2, 5, 8, 3]);
assert.equal(encodeSessionLink([{ id: 2, name: "Roman K" }, null, null, null]), "tftimer://app/new-session?v=1&rd=2:Roman%20K");
// round trip with spaces/colons, ba omitted; first-colon split; case-insensitive scheme/host + trim; bare path;
// rejects (v=2, no v, other host, other path, /other, https scheme, no slots, garbage);
// malformed values → null slots (x:, 0:, -1:, "2:", "2:%20", "2") — all verbatim from session_link_test.dart
// extra (Review Focus 1)
assert.equal(encodeSessionLink([{ id: 9, name: "Ľubomír" }, { id: 4, name: "a&b+c" }, { id: 6, name: "O'Neil (x)!" }, null]),
  "tftimer://app/new-session?v=1&rd=9:%C4%BDubom%C3%ADr&ra=4:a%26b%2Bc&ba=6:O'Neil%20(x)!");
assert.equal(parseSessionLink(encodeSessionLink([null, { id: 4, name: "a&b+c" }, null, null]))![1]!.name, "a&b+c");
assert.equal(sessionLinkOf([{ id: 2, name: "Roman" }, { name: "Zoe" }, null, null]), null);
assert.equal(sessionLinkOf([null, null, null, null]), null);
assert.equal(sessionLinkOf([{ id: 2, name: "Roman" }, null, null, { id: 3, name: "Peter" }]), "tftimer://app/new-session?v=1&rd=2:Roman&bd=3:Peter");
```

- [ ] **Step 2: Run the tests and check they fail**: `npm test -- teamCode && npm test -- sessionLink` → FAIL.
- [ ] **Step 3: Implement both modules** (straight ports of the Dart files named above).
- [ ] **Step 4: Run the tests and check they pass**: same command plus `npm run typecheck` → `PASS teamCode.test.ts`, `PASS sessionLink.test.ts`.
- [ ] **Step 5: Commit**: `git add src/domain/teamCode.ts src/domain/sessionLink.ts test/teamCode.test.ts test/sessionLink.test.ts && git commit -m "feat: team code and session link codecs"`

---

### Task 5: Lineup draft and roster rules

**Files:**
- Create: `src/domain/lineup.ts`, `src/domain/roster.ts`
- Test: `test/lineup.test.ts`, `test/roster.test.ts`

**Interfaces:**
- Consumes: everything in `src/domain/types.ts`.
- Produces:
  ```ts
  // lineup.ts
  export function assign(slots: Slots, p: PlayerRef, slot: Slot): Slots; // mobile LineupDraftController.assign
  export function isComplete(slots: Slots): slots is Lineup;
  export function selectedCount(slots: Slots): number;
  export function swapSlots<T extends Slots | Lineup>(s: T, a: Slot, b: Slot): T;
  export function shuffleLineup(l: Lineup, rng?: () => number): Lineup; // Fisher–Yates k = floor(rng()*(j+1)); identical result → reversed
  export function switchRoles(l: Lineup): Lineup;                       // [s1, s0, s3, s2]
  export function swapSides(l: Lineup): Lineup;                         // [s3, s2, s1, s0]
  export function teamEntries(l: Lineup): { team1: TeamEntry[]; team2: TeamEntry[] }; // team1=[s0 defence, s1 attack], team2=[s2 attack, s3 defence]
  export function lineupFromSession(lu: { team1: TeamPlayer[]; team2: TeamPlayer[] }): Lineup | null; // null unless 2+2
  export function missingIds(players: (PlayerRef | null)[]): string[];  // names of non-null players without id
  // roster.ts
  export function sortRecent(players: PlayerListItem[]): PlayerListItem[]; // lastPlayed desc, null last, ties by lower-case name
  export function filterPlayers<T extends PlayerRef>(players: T[], query: string): T[]; // normalized, case-insensitive contains
  export function needsAddRow(known: PlayerRef[], query: string): boolean;  // known = roster + new players
  export function newPlayerFromQuery(known: PlayerRef[], query: string): PlayerRef | null;
  export function addNewPlayer(newPlayers: PlayerRef[], name: string): PlayerRef[]; // trims/collapses; ignores empty and case-insensitive dupes
  ```
  `lineupFromSession`: a team with exactly one `defence` and one `attack` member uses those positions. Otherwise team1 is `[t0 → slot0, t1 → slot1]` and team2 is `[t0 → slot3 (Blue Defense), t1 → slot2]`, the same as mobile `seedLineup` "tie without previous uses server order".

- [ ] **Step 1: Write the failing tests.** Port the `assign`, `ready`, `shuffle`, `addNewPlayer` and `team entries` cases of `tftimer-mobile/test/features/lineup/lineup_draft_test.dart` and `test/domain/lineup_test.dart`. Port the filter/needsAddRow/newPlayerFromQuery cases of `test/data/roster_test.dart`.

```ts
const roman = { id: 2, name: "Roman" }, buko = { id: 5, name: "Buko" }, peter = { id: 7, name: "Peter" }, noro = { id: 11, name: "Noro" };
let s = assign(emptySlots(), roman, 0); s = assign(s, buko, 0);
assert.deepEqual(s, [buko, null, null, null]);                 // replaces occupant
s = assign(s, buko, 3); assert.deepEqual(s, [null, null, null, buko]); // moves
s = assign(s, peter, 0); s = assign(s, peter, 3); assert.deepEqual(s, [buko, null, null, peter]); // swap with occupant
s = assign(s, peter, 3); assert.equal(s[3], null);             // same slot toggles off
const three = assign(assign(assign(emptySlots(), roman, 0), buko, 1), peter, 2);
assert.equal(isComplete(three), false); assert.equal(selectedCount(three), 3);
assert.deepEqual(shuffleLineup([roman, buko, peter, noro], () => 0.9999), [noro, peter, buko, roman]); // identity → reversed
const sh = shuffleLineup([roman, buko, peter, noro], seeded(1));
assert.notDeepEqual(sh, [roman, buko, peter, noro]); assert.deepEqual(new Set(sh), new Set([roman, buko, peter, noro]));
assert.deepEqual(switchRoles([roman, buko, peter, noro]), [buko, roman, noro, peter]);
assert.deepEqual(swapSides([roman, buko, peter, noro]), [noro, peter, buko, roman]);
assert.deepEqual(swapSlots([roman, buko, peter, noro], 0, 2), [peter, buko, roman, noro]);
assert.deepEqual(teamEntries([roman, buko, peter, noro]), {
  team1: [{ name: "Roman", position: "defence" }, { name: "Buko", position: "attack" }],
  team2: [{ name: "Peter", position: "attack" }, { name: "Noro", position: "defence" }] });
const tp = (id: number, name: string, position: Position | null = null) => ({ id, name, position });
assert.deepEqual(lineupFromSession({ team1: [tp(2, "Roman"), tp(5, "Buko")], team2: [tp(7, "Peter"), tp(8, "Laco")] }),
  [roman, buko, { id: 8, name: "Laco" }, peter]);
assert.deepEqual(lineupFromSession({ team1: [tp(2, "Roman", "attack"), tp(5, "Buko", "defence")], team2: [tp(7, "Peter", "attack"), tp(11, "Noro", "defence")] }),
  [buko, roman, peter, noro]);
assert.equal(lineupFromSession({ team1: [tp(2, "Roman")], team2: [] }), null);
assert.deepEqual(missingIds([roman, { name: "Zoe" }, null, { name: "Ann" }]), ["Zoe", "Ann"]);
```
```ts
const items = [{ id: 1, name: "Adam", lastPlayed: null }, { id: 2, name: "Roman", lastPlayed: "2026-12-14 13:47:37" },
  { id: 5, name: "Buko", lastPlayed: "2026-12-14 13:47:37" }, { id: 6, name: "Tomas", lastPlayed: "2026-12-10 18:00:00" }];
assert.deepEqual(sortRecent(items).map((p) => p.name), ["Buko", "Roman", "Tomas", "Adam"]);
const r = [{ id: 2, name: "Roman" }, { id: 11, name: "Noro" }, { id: 5, name: "Buko" }];
assert.deepEqual(filterPlayers(r, "  RO ").map((p) => p.name), ["Roman", "Noro"]);
assert.equal(needsAddRow(r, "  roman "), false); assert.equal(needsAddRow(r, "Zoe"), true);
assert.equal(needsAddRow([...r, { name: "Zoe" }], "zoe"), false); assert.equal(needsAddRow(r, "   "), false);
assert.equal(needsAddRow(r, "x".repeat(51)), false); assert.equal(needsAddRow(r, "x".repeat(50)), true);
assert.equal(needsAddRow([...r, { name: "Zoe Ann" }], " zoe  ann "), false);
assert.equal(newPlayerFromQuery(r, "  Zoe   Ann ")?.name, "Zoe Ann"); assert.equal(newPlayerFromQuery(r, " roman "), null);
let np = addNewPlayer([], "  Zoe   Q "); np = addNewPlayer(np, "zoe q"); np = addNewPlayer(np, "   ");
assert.deepEqual(np, [{ name: "Zoe Q" }]);
```
(`seeded(n)` is a small LCG in the test file that returns numbers in `[0,1)`.)

- [ ] **Step 2: Run the tests and check they fail**: `npm test -- lineup && npm test -- roster` → FAIL.
- [ ] **Step 3: Implement both modules.**
- [ ] **Step 4: Run the tests and check they pass**: same command plus `npm run typecheck` → PASS for both.
- [ ] **Step 5: Commit**: `git add src/domain/lineup.ts src/domain/roster.ts test/lineup.test.ts test/roster.test.ts && git commit -m "feat: lineup and roster rules"`

---

### Task 6: Balance, score and time

**Files:**
- Create: `src/domain/balance.ts`, `src/domain/score.ts`, `src/domain/time.ts`
- Test: `test/balance.test.ts`, `test/scoreTime.test.ts`

**Interfaces:**
- Consumes: `PlayerRef`, `Lineup`, `roleOf`, `sameAs` from `src/domain/types.ts`.
- Produces:
  ```ts
  // balance.ts
  export type Predict = (team1: number[], team2: number[]) => Promise<number>; // team1 win probability 0..1
  export interface WinChance { red: number; blue: number }                     // integer percents, sum 100
  export function winChanceOf(p: number): WinChance;                           // red = Math.round(p*100)
  export function candidateSplits(l: Lineup): Lineup[];                        // [current, [s0,s2,s1,s3], [s0,s3,s1,s2]]
  export function seedRoles(team1: [PlayerRef, PlayerRef], team2: [PlayerRef, PlayerRef], previous: Lineup): Lineup;
  export function predictLineup(l: Lineup, predict: Predict): Promise<WinChance | null>; // null if an id is missing or predict throws
  export function balanceLineup(l: Lineup, predict: Predict): Promise<{ lineup: Lineup; chance: WinChance } | null>;
      // null (no predict call) when an id is missing; predict errors propagate; strict "<" keeps the earlier split on ties
  // score.ts
  export function winnerFor(a: number, b: number): 1 | 2 | null;
  export function parseScore(text: string): number | null;                    // /^\d{1,2}$/
  // time.ts
  export function parseServerTime(s: string): Date;                            // "YYYY-MM-DD HH:MM:SS" as local time
  export function formatClock(ms: number): string;                             // "hh:mm:ss", negative → "00:00:00"
  export function elapsedMs(startedAt: string, now: Date): number;
  ```
  `seedRoles` is the mobile `seedLineup` with an empty `preferred` map and `previous` = the current lineup. This keeps D/A from the slot positions, as the spec says. Per team: a player who was in a D slot defends and one who was in an A slot attacks. If both or neither had a role, the team keeps its order. Result `[red D, red A, blue A, blue D]` = `[r[0], r[1], b[1], b[0]]`.

- [ ] **Step 1: Write the failing tests** (vectors from `tftimer-mobile/test/domain/balance_test.dart`, `lineup_test.dart` seed cases, `score_test.dart` and `time_test.dart`):

```ts
const roman = { id: 2, name: "Roman" }, buko = { id: 5, name: "Buko" }, tomas = { id: 6, name: "Tomas" },
  peter = { id: 7, name: "Peter" }, noro = { id: 11, name: "Noro" }, valer = { id: 4, name: "Valer" };
assert.deepEqual(winChanceOf(0.42773), { red: 43, blue: 57 });
const s = candidateSplits([tomas, valer, roman, buko]);
assert.deepEqual(s, [[tomas, valer, roman, buko], [tomas, roman, valer, buko], [tomas, buko, valer, roman]]);
assert.deepEqual(seedRoles([roman, buko], [peter, noro], [buko, roman, peter, noro]), [buko, roman, peter, noro]);
const x = seedRoles([roman, buko], [peter, noro], [peter, noro, roman, { id: 9, name: "X" }]);
assert.deepEqual([x[0], x[1]], [buko, roman]);                         // previous role read across teams
// balance: fake predict keyed by ids
const table: Record<string, number> = { "6,4|2,5": 0.70, "6,2|4,5": 0.46, "6,5|2,4": 0.60 };
const calls: string[] = [];
const predict: Predict = async (a, b) => { const k = `${a}|${b}`; calls.push(k); return table[k]; };
const r = await balanceLineup([tomas, valer, roman, buko], predict);
assert.deepEqual(r, { lineup: [tomas, roman, valer, buko], chance: { red: 46, blue: 54 } });
assert.deepEqual(calls, ["6,4|2,5", "6,2|4,5", "6,5|2,4"]);
const tie = await balanceLineup([roman, buko, peter, noro], async () => 0.5);
assert.deepEqual(tie!.lineup, [roman, buko, peter, noro]);          // tie keeps current
let called = 0;
assert.equal(await balanceLineup([tomas, { name: "Zoe" }, roman, buko], async () => (called++, 0.5)), null);
assert.equal(await predictLineup([tomas, { name: "Zoe" }, roman, buko], async () => (called++, 0.5)), null);
assert.equal(called, 0);
assert.deepEqual(await predictLineup([roman, buko, peter, noro], async () => 0.42773), { red: 43, blue: 57 });
assert.equal(await predictLineup([roman, buko, peter, noro], async () => { throw new Error("x"); }), null);
```
```ts
assert.equal(winnerFor(10, 8), 1); assert.equal(winnerFor(8, 10), 2); assert.equal(winnerFor(9, 9), null);
assert.equal(parseScore("7"), 7); assert.equal(parseScore("99"), 99);
for (const t of ["", "100", "1a", "-1", "10-8"]) assert.equal(parseScore(t), null, t);
assert.equal(formatClock((23 * 60 + 18) * 1000), "00:23:18"); assert.equal(formatClock(-5000), "00:00:00");
assert.equal(parseServerTime("2026-12-14 08:18:37").getTime(), new Date(2026, 11, 14, 8, 18, 37).getTime());
assert.equal(formatClock(elapsedMs("2026-12-14 08:18:37", new Date(2026, 11, 14, 9, 0, 0))), "00:41:23");
```

- [ ] **Step 2: Run the tests and check they fail**: `npm test -- balance && npm test -- scoreTime` → FAIL.
- [ ] **Step 3: Implement the three modules.**
- [ ] **Step 4: Run the tests and check they pass**: same command plus `npm run typecheck` → PASS.
- [ ] **Step 5: Commit**: `git add src/domain/balance.ts src/domain/score.ts src/domain/time.ts test/balance.test.ts test/scoreTime.test.ts && git commit -m "feat: balance, score and time helpers"`

---

### Task 7: QR matrix and terminal half-block rendering

**Files:**
- Create: `src/qr/matrix.ts`, `src/qr/terminal.ts`
- Test: `test/qr.test.ts`

**Interfaces:**
- Consumes: `QrMatrix` from `src/domain/types.ts`; `qrcode-generator` (default import; `esModuleInterop` is on).
- Produces:
  ```ts
  // matrix.ts
  export function utf8Latin1(s: string): string;   // Buffer.from(s, "utf8").toString("latin1")
  export function qrMatrix(text: string): QrMatrix; // qrcode(0, "M"); addData(utf8Latin1(text), "Byte"); make(); isDark(r,c)
  // terminal.ts
  export const QR_QUIET = 4;
  export function qrTerminalSize(m: QrMatrix, quiet?: number): { cols: number; rows: number }; // cols=n+2q, rows=ceil((n+2q)/2)
  export function renderQrLines(m: QrMatrix, quiet?: number): string[];
  ```
  `renderQrLines` draws **light** modules as foreground so the QR scans on dark and light terminal themes. Each line is `"\x1b[38;5;231m\x1b[48;5;16m" + cells + "\x1b[0m"`. One line covers module rows `2i` (top) and `2i+1` (bottom). Anything outside the matrix counts as light. A cell is `"█"` when both halves are light, `"▀"` when only the top is light, `"▄"` when only the bottom is light, and `" "` when both are dark. (`qrcode-generator`'s default `stringToBytes` keeps only the low byte of each UTF-16 unit, so the UTF-8 → latin1 step is required.)

- [ ] **Step 1: Write the failing test**

```ts
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
assert.equal(utf8Latin1("Ľ"), "\u00c4\u00bd");
const team = 'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}';
const m = qrMatrix(team);
assert.equal(m.length, 37); assert.ok(m.every((row) => row.length === 37)); // version 5 at M for 79 bytes
assert.deepEqual(m[0].slice(0, 8), [true, true, true, true, true, true, true, false]); // finder pattern + separator
assert.equal(qrMatrix("tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=7:Peter").length, 37);
assert.equal(qrMatrix("Ľubo").length, 21);
assert.deepEqual(renderQrLines([[true, false], [false, true]], 0).map(stripAnsi), ["▄▀"]);
assert.deepEqual(renderQrLines([[true, false], [false, true]], 1).map(stripAnsi), ["█▀██", "██▄█"]);
assert.deepEqual(qrTerminalSize(m), { cols: 45, rows: 23 });
const lines = renderQrLines(m);
assert.equal(lines.length, 23); assert.ok(lines.every((l) => [...stripAnsi(l)].length === 45 && l.startsWith("\x1b[38;5;231m\x1b[48;5;16m")));
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- qr` → FAIL.
- [ ] **Step 3: Implement `matrix.ts` and `terminal.ts`.**
- [ ] **Step 4: Run the test and check it passes**: `npm test -- qr && npm run typecheck` → `PASS qr.test.ts`.
- [ ] **Step 5: Commit**: `git add src/qr/matrix.ts src/qr/terminal.ts test/qr.test.ts && git commit -m "feat: QR matrix and terminal rendering"`

---

### Task 8: PNG, SVG and QR files

**Files:**
- Create: `src/qr/png.ts`, `src/qr/svg.ts`, `src/qr/files.ts`
- Test: `test/qrFiles.test.ts`

**Interfaces:**
- Consumes: `QrMatrix` from `src/domain/types.ts` (tests build matrices by hand; they do not need Task 7).
- Produces:
  ```ts
  // png.ts
  export function crc32(buf: Uint8Array): number;
  export function encodePng(m: QrMatrix, scale?: number, quiet?: number): Buffer; // defaults 8, 4; 8-bit grayscale, filter 0, zlib.deflateSync
  // svg.ts
  export function renderSvg(m: QrMatrix, caption: string[], opts?: { module?: number; quiet?: number }): string; // defaults 8, 4
  // files.ts
  export function slug(name: string): string;      // port of team_code.dart _slug (diacritic fold table, [^a-z0-9]+ → "-", empty → "player")
  export function qrFileBase(kind: "team" | "session", names: string[], at: Date): string; // "tftimer-<kind>-<slug…>-<yyyymmdd-HHMMSS>" local time
  export function saveQr(dir: string, base: string, m: QrMatrix, caption: string[]): { png: string; svg: string }; // mkdir -p; throws on write error
  ```
  SVG layout: a white background `<rect>`, then one `<rect x y width height fill="#000">` per dark module, then one `<text>` per caption line under the QR (font-family sans-serif, **no `fill` attribute**, so the default black is used). Text is XML-escaped (`& < > " '`). `width` and `height` are set in px.

- [ ] **Step 1: Write the failing test**

```ts
const m: QrMatrix = [[true, false], [false, true]];
assert.equal(crc32(Buffer.from("IEND")), 0xae426082);
const png = encodePng(m, 2, 1);
assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
assert.equal(png.readUInt32BE(16), 8); assert.equal(png.readUInt32BE(20), 8);  // (2+2*1)*2
assert.deepEqual([png[24], png[25]], [8, 0]);                                   // bit depth 8, colour type 0
const raw = inflateSync(idatOf(png));                                           // idatOf: walk chunks in the test
assert.equal(raw.length, 8 * (1 + 8));
const px = (x: number, y: number) => raw[y * 9 + 1 + x];
assert.equal(px(0, 0), 255); assert.equal(px(2, 2), 0); assert.equal(px(4, 2), 255); assert.equal(px(4, 4), 0);
const svg = renderSvg(m, ["Roman <D> & \"Co\""], { module: 4, quiet: 1 });
assert.ok(svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\""));
assert.equal((svg.match(/fill="#000"/g) ?? []).length, 2);
assert.ok(svg.includes("Roman &lt;D&gt; &amp; &quot;Co&quot;"));
assert.equal(slug("Ľubomír Šťastný"), "lubomir-stastny"); assert.equal(slug("★"), "player");
assert.equal(qrFileBase("team", ["Roman", "Buko"], new Date(2026, 11, 16, 9, 30, 5)), "tftimer-team-roman-buko-20261216-093005");
assert.equal(qrFileBase("team", ["Ľubomír Šťastný", "★"], new Date(2026, 11, 16, 9, 30, 5)), "tftimer-team-lubomir-stastny-player-20261216-093005");
const dir = join(mkdtempSync(join(tmpdir(), "tft-qr-")), "a", "b");          // nested, does not exist yet
const out = saveQr(dir, "tftimer-session-x-20261216-093005", m, ["New session"]);
assert.deepEqual(out, { png: join(dir, "tftimer-session-x-20261216-093005.png"), svg: join(dir, "tftimer-session-x-20261216-093005.svg") });
assert.ok(existsSync(out.png) && existsSync(out.svg));
const fileAsDir = join(dir, "tftimer-session-x-20261216-093005.png");
assert.throws(() => saveQr(fileAsDir, "y", m, []));                            // unwritable dir throws
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- qrFiles` → FAIL.
- [ ] **Step 3: Implement the three modules.** Use a precomputed CRC table (do not use `zlib.crc32`, which needs Node ≥ 22).
- [ ] **Step 4: Run the test and check it passes**: `npm test -- qrFiles && npm run typecheck` → `PASS qrFiles.test.ts`.
- [ ] **Step 5: Commit**: `git add src/qr/png.ts src/qr/svg.ts src/qr/files.ts test/qrFiles.test.ts && git commit -m "feat: PNG and SVG QR files"`

---

### Task 9: Herdr helpers and open-ui action

**Files:**
- Create: `src/herdr.ts`, `src/action-open-ui.ts`
- Test: `test/herdr.test.ts`

**Interfaces:**
- Produces (`src/herdr.ts`, adapted from `~/git/pi/herdr-plugin-player/src/herdr.ts`, without the ipc parts):
  ```ts
  export function buildOpenArgs(pluginId: string, focus: boolean): string[];
  export function parseOpenedPane(stdout: string): { paneId?: string; tabId?: string };
  export function refocusCommand(herdr: string, tabId: string): string;
  ```
  `src/action-open-ui.ts` copies jiratui's `src/action-open-ui.ts` flow, using these helpers. It uses `HERDR_BIN_PATH ?? "herdr"` and `HERDR_PLUGIN_ID ?? "community.tftimer"`, renames the pane and tab to `tftimer`, refocuses detached, and exits with herdr's status. There is no link handler and no env forwarding.

- [ ] **Step 1: Write the failing test**

```ts
assert.deepEqual(buildOpenArgs("community.tftimer", true), ["plugin", "pane", "open", "--plugin", "community.tftimer", "--entrypoint", "ui", "--placement", "tab", "--focus"]);
assert.ok(!buildOpenArgs("p", false).includes("--focus"));
assert.deepEqual(parseOpenedPane(JSON.stringify({ result: { plugin_pane: { pane: { pane_id: "w:p2", tab_id: "w:t3" } } } })), { paneId: "w:p2", tabId: "w:t3" });
assert.deepEqual(parseOpenedPane("garbage"), {}); assert.deepEqual(parseOpenedPane(""), {});
assert.equal(refocusCommand("/bin/herdr", "w:t1"), "sleep 0.3; '/bin/herdr' tab focus 'w:t1'");
assert.equal(refocusCommand("h", "a'b"), `sleep 0.3; 'h' tab focus 'a'\\''b'`);
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- herdr` → FAIL.
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run the test and check it passes**: `npm test -- herdr && npm run typecheck && npm run build`. Expected `PASS herdr.test.ts`, and `dist/action-open-ui.js` exists.
- [ ] **Step 5: Commit**: `git add src/herdr.ts src/action-open-ui.ts test/herdr.test.ts && git commit -m "feat: herdr open-ui action"`

---

### Task 10: Terminal, theme and crash guard

**Files:**
- Create: `src/term.ts`, `src/ui/theme.ts`
- Test: `test/term.test.ts`

**Interfaces:**
- Produces (`src/term.ts`). Copy jiratui's `src/term.ts` (Terminal with row-diff `render`, `ansi`, `color`, `styleHelp`). Add `stripAnsi`, `visibleWidth`, `truncate` and `pad` from `~/git/pi/herdr-plugin-player/src/term.ts`. Rename `Key.sequence` → `Key.seq`.
  ```ts
  export interface Key { name: string; ctrl: boolean; meta: boolean; shift: boolean; seq: string }
  export interface TermLike { rows: number; cols: number; start(): void; stop(): void;
    onKey(fn: (k: Key) => void): void; onResized(fn: () => void): void; render(lines: string[]): void }
  export class Terminal implements TermLike { /* jiratui; stop() is idempotent (second call is a no-op) */ }
  export const ansi: {...}; export function color(s: string, code: string): string;
  export function styleHelp(text: string, bg?: number): string;
  export function stripAnsi(s: string): string; export function visibleWidth(s: string): number;
  export function truncate(s: string, width: number): string; export function pad(s: string, width: number): string;
  export interface GuardProc { on(ev: string, fn: (...a: any[]) => void): unknown; exit(code?: number): void }
  export function guardTerminal(stop: () => void, proc?: GuardProc, writeErr?: (s: string) => void): void;
  ```
  `guardTerminal` handles `exit` (stop), `SIGINT`/`SIGTERM` (stop, then `exit(130)`/`exit(143)`), and `uncaughtException`/`unhandledRejection` (stop, then `writeErr(String(err.stack ?? err) + "\n")`, then `exit(1)`). `stop` runs at most once.
- Produces (`src/ui/theme.ts`):
  ```ts
  export function teamColor(side: Side, env?: NodeJS.ProcessEnv): string;  // fg escape
  export function teamBg(side: Side, env?: NodeJS.ProcessEnv): string;     // bg escape (48;2 / 48;5)
  ```

- [ ] **Step 1: Write the failing test**

```ts
assert.equal(visibleWidth("▀▄█"), 3); assert.equal(visibleWidth("\x1b[31mab\x1b[0m"), 2);
assert.equal(stripAnsi(truncate("abcdef", 4)), "abc…"); assert.equal(visibleWidth(pad("ab", 5)), 5);
assert.ok(stripAnsi(styleHelp("⏎ save · esc cancel")) === "⏎ save · esc cancel");
assert.equal(teamColor("red", { COLORTERM: "truecolor" }), "\x1b[38;2;255;100;116m");
assert.equal(teamColor("blue", { COLORTERM: "24bit" }), "\x1b[38;2;98;170;255m");
assert.equal(teamColor("red", {}), "\x1b[38;5;204m"); assert.equal(teamColor("blue", {}), "\x1b[38;5;75m");
// guard: every path restores exactly once
for (const [ev, code] of [["SIGTERM", 143], ["SIGINT", 130], ["uncaughtException", 1], ["unhandledRejection", 1]] as const) {
  const proc = new EventEmitter() as EventEmitter & { exit: (c?: number) => void; code?: number };
  proc.exit = (c) => { proc.code = c; proc.emit("exit"); };
  let stops = 0; const err: string[] = [];
  guardTerminal(() => stops++, proc, (s) => err.push(s));
  proc.emit(ev, new Error("boom"));
  assert.equal(stops, 1, ev); assert.equal(proc.code, code, ev);
  if (code === 1) assert.ok(err.join("").includes("boom"));
}
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- term` → FAIL.
- [ ] **Step 3: Implement `src/term.ts` and `src/ui/theme.ts`.**
- [ ] **Step 4: Run the test and check it passes**: `npm test -- term && npm run typecheck` → `PASS term.test.ts`.
- [ ] **Step 5: Commit**: `git add src/term.ts src/ui/theme.ts test/term.test.ts && git commit -m "feat: terminal, theme and crash guard"`

---

### Task 11: Session service with double-save guard, and the shared test fakes

**Files:**
- Create: `src/session.ts`, `test/support/fixtures.ts`, `test/support/fakeApi.ts`
- Test: `test/session.test.ts`

**Interfaces:**
- Consumes: `ApiClient`, `ApiError`, `userMessage`, `SessionView`, `SessionDetail`, `EndedSession` (Task 3). `teamEntries` (Task 5). `winnerFor` and `parseServerTime` (Task 6). `Lineup` and `sameAs` (Task 1). `S`.
- Produces:
  ```ts
  // src/session.ts — port of SessionsRepository.start / recordMatch (tftimer-mobile/lib/data/sessions_repository.dart)
  export type SaveOutcome = { ok: true; matchId: number } | { ok: false; message: string; retryable: boolean };
  export class SessionService {
    constructor(api: ApiClient, now?: () => Date);
    start(lineup: Lineup): Promise<{ id: number; startedAt: string; lineup: Lineup }>; // ids of new players filled by name from GET /sessions/{id}
    recordMatch(sessionId: number, lineup: Lineup, score1: number, score2: number, known: ReadonlySet<number>, checkFirst?: boolean): Promise<SaveOutcome>;
    setLineup(sessionId: number, lineup: Lineup): Promise<Lineup>;   // PUT; ids re-mapped by name from the returned SessionView
    end(sessionId: number): Promise<EndedSession>;                   // PATCH {}
  }
  // test/support/fixtures.ts
  export const P: { roman: {id:2,name:"Roman"}; buko: {id:5,…"Buko"}; peter: {id:7,…}; laco: {id:8,…}; noro: {id:11,…}; tomas: {id:6,…}; valer: {id:4,…}; adam: {id:1,…} };
  export const players: PlayerListItem[];   // Adam null; Roman, Buko, Peter, Laco "2026-12-14 13:47:37"; Noro "2026-12-10 18:54:44"; Tomas, Valer "2026-12-01 10:00:00"
                                            // recent order: Buko, Laco, Peter, Roman, Noro, Tomas, Valer, Adam
  export const lastSession: SessionView;    // id 274, started "2026-12-14 13:47:37", ended (durationS 1260, duration "21m00s"), team1 Roman,Buko, team2 Peter,Laco, positions null, matchCount 3
  // test/support/fakeApi.ts
  export class FakeApi implements ApiClient {
    hasKey: boolean;                                   // default true
    calls: { call: string; body?: unknown }[];         // call = "GET /players" | "GET /sessions?limit=1" | "GET /sessions/300" | "POST /elo/predict" | "POST /sessions" | "POST /sessions/300/matches" | "PUT /sessions/300/lineup" | "PATCH /sessions/300"
    playersData: PlayerListItem[];                     // default fixtures.players
    sessionsData: SessionView[];                       // default [lastSession]; createSession unshifts an ongoing one
    predictFn: (t1: number[], t2: number[], sessionId?: number) => number; // default () => 0.42773
    failWith: (call: string) => ApiError | null;       // checked before the call; default () => null
    commitThenFail: (call: string) => ApiError | null; // performs the write, then throws (models commitThenTimeout)
    hold(call: string): () => void;                    // next matching call waits until the returned release() is called
    now: () => Date;                                   // for started_at; default () => new Date(2026, 11, 16, 9, 0, 0)
  }
  ```
  Recorded `body` per call: predict → `{ team1, team2, sessionId }`; createSession/setLineup → `{ team1, team2 }` (TeamEntry arrays); createMatch → the `NewMatch` object; reads and endSession → no body.
  FakeApi behaviour. `createSession` gives ids from 300 up and starts at `now()` formatted `"YYYY-MM-DD HH:MM:SS"`. It assigns ids ≥ 100 to names not in `playersData` (and adds them there). It stores an ongoing session (`duration: "Ongoing"`, `durationS: null`) with `lineup` = the members and their positions. `createMatch` gives match ids from 900 up and adds the match to the session detail. `session(id)` returns `{session, matches, matchCount}`. `setLineup` updates the lineup and returns the SessionView. `endSession` returns `{id, durationS: 600, duration: "10m00s"}`. An unknown session id throws `ApiError("notFound", "Session #<id> not found.", 404)`.

- [ ] **Step 1: Write the failing test** `test/session.test.ts`

```ts
const L: Lineup = [P.roman, P.buko, P.laco, P.peter];
{ // start sends slot positions, returns ids for new players
  const api = new FakeApi(); const svc = new SessionService(api, api.now);
  const r = await svc.start([P.roman, { name: "Zoe" }, P.laco, P.peter]);
  assert.equal(r.id, 300); assert.equal(r.lineup[1].name, "Zoe"); assert.ok(r.lineup[1].id! >= 100);
  assert.deepEqual(api.calls[0], { call: "POST /sessions", body: { team1: [{ name: "Roman", position: "defence" }, { name: "Zoe", position: "attack" }], team2: [{ name: "Laco", position: "attack" }, { name: "Peter", position: "defence" }] } });
}
{ // start: timeout after commit → finds own session, no second POST
  const api = new FakeApi(); api.commitThenFail = (c) => (c === "POST /sessions" ? new ApiError("timeout", "t") : null);
  const r = await new SessionService(api, api.now).start(L);
  assert.equal(r.id, 300); assert.equal(api.calls.filter((c) => c.call === "POST /sessions").length, 1);
}
{ // start: timeout without commit → rethrows timeout
  const api = new FakeApi(); api.failWith = (c) => (c === "POST /sessions" ? new ApiError("timeout", "t") : null);
  await assert.rejects(new SessionService(api, api.now).start(L), (e: any) => e.kind === "timeout");
}
{ // recordMatch winner derivation
  const api = new FakeApi(); const svc = new SessionService(api, api.now); const { id } = await svc.start(L);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: true, matchId: 900 });
  await svc.recordMatch(id, L, 9, 9, new Set([900]));
  const posts = api.calls.filter((c) => c.call === `POST /sessions/${id}/matches`).map((c) => c.body as any);
  assert.equal(posts[0].winner, 1); assert.equal(posts[1].winner, null); // FakeApi records NewMatch; TftimerApi omits null
}
{ // timeout after commit → found by GET, Saved, no duplicate
  const api = new FakeApi(); const svc = new SessionService(api, api.now); const { id } = await svc.start(L);
  api.commitThenFail = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  const o = await svc.recordMatch(id, L, 10, 8, new Set());
  assert.equal(o.ok, true); assert.equal((await api.session(id)).matches.length, 1);
}
{ // timeout without commit → retryable failure; retry with checkFirst looks before POSTing
  const api = new FakeApi(); const svc = new SessionService(api, api.now); const { id } = await svc.start(L);
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: false, message: S.saveFailed, retryable: true });
  api.failWith = () => null; api.calls.length = 0;
  assert.equal((await svc.recordMatch(id, L, 10, 8, new Set(), true)).ok, true);
  assert.deepEqual(api.calls.map((c) => c.call), [`GET /sessions/${id}`, `POST /sessions/${id}/matches`]);
}
{ // 400 → not retryable, server message
  const api = new FakeApi(); const svc = new SessionService(api, api.now); const { id } = await svc.start(L);
  api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("badRequest", "Bad score", 400) : null);
  assert.deepEqual(await svc.recordMatch(id, L, 10, 8, new Set()), { ok: false, message: "Bad score", retryable: false });
}
{ // setLineup + end
  const api = new FakeApi(); const svc = new SessionService(api, api.now); const { id } = await svc.start(L);
  assert.deepEqual(await svc.setLineup(id, [P.buko, P.roman, P.peter, P.laco]), [P.buko, P.roman, P.peter, P.laco]);
  assert.equal(api.calls.at(-1)!.call, `PUT /sessions/${id}/lineup`);
  assert.equal((await svc.end(id)).duration, "10m00s"); assert.equal(api.calls.at(-1)!.call, `PATCH /sessions/${id}`);
}
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- session` → FAIL.
- [ ] **Step 3: Implement `test/support/fixtures.ts`, `test/support/fakeApi.ts` and `src/session.ts`.** Own-session detection, same as mobile: `GET /sessions?limit=20`, newest id first, `duration === "Ongoing"`, `|now − started_at| ≤ 5 min`, and the same lower-cased name sets per team. A new match is one whose id is not in `known`, with the same scores and the same name sets per team. After a retryable `start` failure, set a `maybeCommitted` flag so the next `start` looks before posting.
- [ ] **Step 4: Run the test and check it passes**: `npm test -- session && npm run typecheck` → `PASS session.test.ts`.
- [ ] **Step 5: Commit**: `git add src/session.ts test/support test/session.test.ts && git commit -m "feat: session service with double-save guard"`

---

### Task 12: App core, Home screen and entrypoint

**Files:**
- Create: `src/ui/app.ts`, `src/ui/screens/home.ts`, `src/ui/screens/picker.ts` (stub), `src/ui/screens/teams.ts` (stub), `src/ui/screens/qr.ts` (stub), `src/ui/screens/live.ts` (stub), `src/tui.ts`, `test/support/term.ts`
- Test: `test/app.test.ts`

**Interfaces:**
- Consumes: `Config` (Task 2). `FavoritesStore` (Task 2). `ApiClient` and `userMessage` (Task 3). `SessionService` (Task 11). `TermLike`, `Key`, `Terminal`, `guardTerminal`, `styleHelp`, `pad` and `truncate` (Task 10). `Slots`, `Lineup`, `PlayerRef`, `PlayerListItem` and `emptySlots` (Task 1). `SessionView` (Task 3). `S`.
- Produces (`src/ui/app.ts`). Screen tasks 13–16 code against this:
  ```ts
  export type View = "home" | "picker" | "teams" | "qr" | "live";
  export type Intent = "start" | "team-qr" | "session-qr";
  export type QrKind = "red" | "blue" | "session";
  export interface Draft { intent: Intent; slots: Slots; newPlayers: PlayerRef[];
    roster: PlayerListItem[] | null;  // null = not loaded yet (Picker loads it)
    lastSession: SessionView | null }  // newest session, for "Use last lineup" and as predict session_id
  export interface LiveMatch { number: number; score1: number; score2: number; winner: 1 | 2 | null }
  export interface LiveState { sessionId: number; startedAt: string; lineup: Lineup; matches: LiveMatch[];
    knownMatchIds: Set<number>; retryPending: boolean }
  export interface Screen { render(w: number, h: number): string[]; help(): string;
    onKey(k: Key): void | Promise<void>; enter?(): void | Promise<void>; leave?(): void }
  export interface AppDeps { config: Config; api: ApiClient; session: SessionService; favorites: FavoritesStore;
    term: TermLike; now?: () => Date; rng?: () => number; exit?: (code: number) => void }
  export class App {
    constructor(deps: AppDeps);
    readonly deps: Required<AppDeps>;
    view: View; status: string; loading: boolean;
    draft: Draft; qrKind: QrKind; live: LiveState | null;
    readonly screens: Record<View, Screen>;          // new HomeScreen(this), new PickerScreen(this), …
    run(): Promise<void>;                            // term.start, onKey, onResized, navigate("home"), render
    frame(): string[];                               // term.rows lines: screen.render(cols, rows-1) padded/clipped + status bar (status left, styleHelp(screen.help()) right, "⏳ " when loading; help is truncated to fit, never dropped)
    render(): void; requestRender(): void;           // coalesced via setImmediate
    navigate(view: View): Promise<void>;             // leave() old, set view, status "", await enter(), requestRender
    onKey(k: Key): Promise<void>;                    // ctrl+c → quit; ignored while loading; routes to screen; errors → setError (never throws)
    withLoading<T>(status: string, fn: () => Promise<T>): Promise<T | undefined>; // sets loading=true synchronously (before any await); undefined on error (status = userMessage)
    setError(e: unknown): void;
    quit(): void;                                    // term.stop() then deps.exit(0)
  }
  ```
  Each screen file exports a class with constructor `(app: App)` that implements `Screen`, and imports `App` with `import type` only. Stub classes: `PickerScreen`, `TeamsScreen`, `QrScreen` and `LiveScreen` render `[<title from S>]` and `help()` returns their `S.help*`. Their `onKey` handles `esc` → `app.navigate("home")` and `q` → `app.quit()`.
- Produces (`test/support/term.ts`):
  ```ts
  export class StubTerm implements TermLike { rows = 40; cols = 100; stops = 0; last: string[] = []; /* start/onKey/onResized no-ops; stop → stops++; render → last = lines */ }
  export function key(name: string, opts?: Partial<Key>): Key;   // seq defaults to name for 1-char names
  export const K: { enter: Key; esc: Key; tab: Key; up: Key; down: Key; backspace: Key; ctrlC: Key }; // names "return","escape","tab","up","down","backspace", ctrl "c"
  export function typeText(app: { onKey(k: Key): Promise<void> }, s: string): Promise<void>; // one key per char, name = lower-case char, seq = char
  export function text(app: { frame(): string[] }): string;      // stripAnsi(frame().join("\n"))
  export function makeApp(over?: Partial<AppDeps> & { api?: FakeApi }): { app: App; api: FakeApi; term: StubTerm; exits: number[] };
      // config { server: "http://mock", qrDir: <mkdtemp>, configPath: "" }, favorites in-memory (Set-backed FavoritesStore),
      // session new SessionService(api, api.now), now fixed new Date(2026,11,16,9,0,0), rng () => 0.9999, exit pushes to exits
  ```
- Home: entries `[S.homeStart, S.homeTeamQr, S.homeSessionQr, S.quit]`, `j`/`down` and `k`/`up` move, `⏎` picks. The first three set `draft.intent` to `"start" | "team-qr" | "session-qr"` and navigate to `"picker"`. The slots are kept, so going back to Home keeps the lineup. `S.quit` and `q` quit. Home shows `S.appTitle`, `S.server(config.server)`, and `S.keyNeeded` when `!api.hasKey`.
- `src/tui.ts`: `loadConfig()` → `new TftimerApi({server, apiKey})` → `new Terminal()` → `guardTerminal(() => term.stop())` → `new App({...}).run()`. Favorites come from `fileFavorites()`.

- [ ] **Step 1: Write the failing test** `test/app.test.ts`

```ts
{ const { app } = makeApp(); await app.navigate("home");
  const t = text(app);
  assert.ok(t.includes(S.homeStart) && t.includes(S.homeTeamQr) && t.includes(S.homeSessionQr) && t.includes("Server http://mock"));
  assert.ok(!t.includes(S.keyNeeded)); assert.equal(app.frame().length, 40); }
{ const api = new FakeApi(); api.hasKey = false; const { app } = makeApp({ api }); await app.navigate("home");
  assert.ok(text(app).includes(S.keyNeeded)); }
{ const { app } = makeApp(); await app.navigate("home");
  await app.onKey(key("j")); await app.onKey(K.enter);
  assert.equal(app.draft.intent, "team-qr"); assert.equal(app.view, "picker"); }
{ const { app, term, exits } = makeApp(); await app.navigate("home");
  await app.onKey(K.ctrlC); assert.equal(term.stops, 1); assert.deepEqual(exits, [0]); }
{ // loading guard: keys ignored while loading
  const { app } = makeApp(); await app.navigate("home");
  let release!: () => void; const p = app.withLoading("Working…", () => new Promise<void>((r) => (release = r)));
  await app.onKey(K.down); await app.onKey(K.enter); assert.equal(app.view, "home");
  release(); await p; assert.equal(app.loading, false); }
{ // withLoading error → status message, no throw
  const { app } = makeApp();
  assert.equal(await app.withLoading("x", async () => { throw new ApiError("network", "n"); }), undefined);
  assert.equal(app.status, S.noConnection); }
{ // onKey error: screen handler throws → status, app alive
  const { app } = makeApp(); await app.navigate("home");
  app.screens.home.onKey = () => { throw new Error("boom"); };
  await app.onKey(key("x")); assert.equal(app.status, S.loadFailed); }
{ // coalesced render
  const { app, term } = makeApp(); let n = 0; const r = term.render.bind(term); term.render = (l) => { n++; r(l); };
  app.requestRender(); app.requestRender(); await new Promise((r) => setImmediate(r)); assert.equal(n, 1); }
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- app` → FAIL.
- [ ] **Step 3: Implement `src/ui/app.ts`, the Home screen, the four stubs, `test/support/term.ts` and `src/tui.ts`** with the Interfaces above. Structure follows jiratui `App` (`run`, `requestRender`, `quit`, `statusBar`) with the statusBar background 236.
- [ ] **Step 4: Run the test and check it passes**: `npm test && npm run typecheck && npm run build`. Expected: all PASS, and `dist/tui.js` exists.
- [ ] **Step 5: Manual smoke (no writes):** `TFTIMER_SERVER=http://127.0.0.1:9 node dist/tui.js`. Home renders, `q` exits, and the shell prompt is intact (cursor visible, echo on). Repeat and press Ctrl+C.
- [ ] **Step 6: Commit**: `git add src/ui src/tui.ts test/support/term.ts test/app.test.ts && git commit -m "feat: app core, home screen and entrypoint"`

---

### Task 13: Picker screen

**Files:**
- Modify: `src/ui/screens/picker.ts` (replace the stub)
- Test: `test/picker.test.ts`

**Interfaces:**
- Consumes: `App`, `Draft`, `Screen` (Task 12). `assign`, `isComplete`, `selectedCount` and `lineupFromSession` (Task 5). `sortRecent`, `filterPlayers`, `needsAddRow`, `newPlayerFromQuery` and `addNewPlayer` (Task 5). `teamColor` (Task 10). `S`. `FakeApi`, fixtures, `makeApp`, `K`, `key`, `typeText`, `text` (test support).
- Produces: `export class PickerScreen implements Screen`, with public test-visible state `tab: "recent" | "favorites"`, `query: string`, `searching: boolean`, `cursor: number`, and `rows(): PlayerRef[]` (the visible list without the add row).

Behaviour:
- `enter()`: when `draft.roster === null`, it runs `withLoading(S.loadingPlayers, …)` with `players()` and `sessions(1)` in parallel. A failure of `sessions(1)` only leaves `lastSession` null. It stores `sortRecent(players)` and the newest session.
- Rows: roster entries (as `{id,name}`), then `draft.newPlayers`, then `filterPlayers(query)`. The Favorites tab shows only `favorites.ids()`. When `needsAddRow(roster ∪ newPlayers, query)` holds, the line `S.addAsNew(query)` is shown below the rows.
- Each row shows `★` for favourites, `S.newPlayer` for players without an id, and the slot badge `S.slotShort[i]` in the team colour when the player is placed. The top shows `S.selectPlayers` and `S.selected(n)`. The tabs show `S.recent`/`S.favorites`, with `S.searchPlayers: <query>` and a cursor when searching. The slot panel lists the 4 `S.slotLabels` with names, and `S.pickerHint` is shown.
- Keys in normal mode follow the spec: `j/↓ k/↑`, `a s d f` → slots 0 1 2 3, `/` search, `tab`, `*` (only for players with an id), `l` (`lineupFromSession(lastSession.lineup)` or status `S.noLastLineup`), `n` (`newPlayerFromQuery` → `addNewPlayer` and move the cursor to it; the status shows `S.newPlayerNote`). `⏎`: with 4 players → `navigate("teams")`, else status `S.pickerPartial`. `esc`: clears the query when it is not empty, else `navigate("home")`. `q` quits.
- Search mode: printable keys append `k.seq` (any non-control character, including non-ASCII), `backspace` deletes, and `⏎`/`esc` leave search mode keeping the filter. The cursor resets to 0 when the query changes.

- [ ] **Step 1: Write the failing test** `test/picker.test.ts`

```ts
const open = async () => { const s = makeApp(); await s.app.navigate("picker"); return s; };
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  assert.deepEqual(p.rows().map((r) => r.name), ["Buko", "Laco", "Peter", "Roman", "Noro", "Tomas", "Valer", "Adam"]);
  assert.ok(text(app).includes(S.recent) && text(app).includes(S.selected(0))); }
{ const { app } = await open();
  await app.onKey(key("a"));                     // Buko → Red Defense
  await app.onKey(K.down); await app.onKey(key("s")); // Laco → Red Attack
  await app.onKey(K.up); await app.onKey(key("d"));   // Buko moves to Blue Attack
  assert.deepEqual(app.draft.slots, [null, P.laco, P.buko, null]);
  await app.onKey(key("d")); assert.equal(app.draft.slots[2], null); // toggle off
  assert.ok(text(app).includes(S.selected(1))); }
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("/")); await typeText(app, "Roq");  // q and o are text, not commands
  assert.equal(p.query, "Roq"); assert.equal(app.view, "picker");
  await app.onKey(K.backspace); assert.deepEqual(p.rows().map((r) => r.name), ["Roman", "Noro"]);
  await app.onKey(K.enter); assert.equal(p.searching, false); assert.equal(p.query, "Ro");
  await app.onKey(key("a")); assert.deepEqual(app.draft.slots[0], P.roman);
  await app.onKey(K.esc); assert.equal(p.query, ""); await app.onKey(K.esc); assert.equal(app.view, "home"); }
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("/")); await app.onKey(key("", { seq: "Ľ" })); assert.equal(p.query, "Ľ"); }
{ const { app } = await open(); const p = app.screens.picker as PickerScreen;
  await app.onKey(key("*")); await app.onKey(K.tab);  // favourite Buko, switch tab
  assert.equal(p.tab, "favorites"); assert.deepEqual(p.rows().map((r) => r.name), ["Buko"]);
  assert.deepEqual([...app.deps.favorites.ids()], [5]); }
{ const { app } = await open();
  await app.onKey(key("l")); assert.deepEqual(app.draft.slots, [P.roman, P.buko, P.laco, P.peter]);
  await app.onKey(K.enter); assert.equal(app.view, "teams"); }
{ const api = new FakeApi(); api.sessionsData = []; const { app } = makeApp({ api }); await app.navigate("picker");
  await app.onKey(key("l")); assert.equal(app.status, S.noLastLineup); }
{ const { app } = await open();
  await app.onKey(key("/")); await typeText(app, "zoe"); assert.ok(text(app).includes(S.addAsNew("zoe")));
  await app.onKey(K.enter); await app.onKey(key("n"));
  assert.deepEqual(app.draft.newPlayers, [{ name: "zoe" }]);
  await app.onKey(key("f")); assert.deepEqual(app.draft.slots[3], { name: "zoe" }); }
{ const { app } = await open();
  await app.onKey(key("a")); await app.onKey(K.down); await app.onKey(key("s")); await app.onKey(K.down); await app.onKey(key("d"));
  await app.onKey(K.enter); assert.equal(app.view, "picker"); assert.equal(app.status, S.pickerPartial); }
```

- [ ] **Step 2: Run the test and check it fails**: `npm test -- picker` → FAIL.
- [ ] **Step 3: Implement `PickerScreen`.** The list scrolls so the cursor stays visible within `h` (jiratui `listOffset` pattern).
- [ ] **Step 4: Run the tests and check they pass**: `npm test && npm run typecheck` → all PASS.
- [ ] **Step 5: Commit**: `git add src/ui/screens/picker.ts test/picker.test.ts && git commit -m "feat: picker screen"`

---

### Task 14: Teams screen

**Files:**
- Modify: `src/ui/screens/teams.ts` (replace the stub)
- Test: `test/teams.test.ts`

**Interfaces:**
- Consumes: `App` and `QrKind` (Task 12). `swapSlots`, `shuffleLineup` and `missingIds` (Task 5). `predictLineup`, `balanceLineup` and `WinChance` (Task 6). `teamCodeOf` and `sessionLinkOf` (Task 4). `teamColor` (Task 10). `S`. Test support.
- Produces: `export class TeamsScreen implements Screen` with test-visible `pick: Slot | null` and `chance: WinChance | null` (null = unknown) and `chanceReady: Promise<void>` (the last win-chance request, so tests can await it).

Behaviour:
- `draft.slots` is complete here (Picker guarantees it), so cast it to `Lineup`.
- Render: `S.setTeams`, then a `S.teamRed` block (`D <name>`, `A <name>`) and a `S.teamBlue` block in team colours, with `S.vs` between. Then `S.winChance` with `S.percent(red)` · `S.percent(blue)`, or `S.unknownValue` when `chance === null`. Help: `S.helpTeams(<enter label>)`, where the label is `S.startSession`, `S.redQr` or `S.sessionQr` for intent `start`, `team-qr` or `session-qr`.
- Win chance is recomputed on `enter()` and after each lineup change: `predictLineup(l, (a, b) => api.predict(a, b, draft.lastSession?.id))`. A sequence number drops stale answers, and the screen calls `requestRender` when the answer arrives.
- `a s d f` pick a slot. With no pick: `pick = slot` and status `S.swapWith(name)`. With a pick on another slot: swap and status `S.positionsUpdated`. With a pick on the same slot: clear the pick and the status.
- `x`: `shuffleLineup(l, deps.rng)` and status `S.lineupShuffled`. `b`: when an id is missing, status `S.balanceNeedsIds`. Else `withLoading(S.balancing, balanceLineup)` → slots, then status `S.closestSplit(red, blue)`.
- `r` / `u`: when `teamCodeOf(l, side)` is null → status `S.qrNeedsIds(missingIds(<that team>))`. Else `qrKind = "red" | "blue"` and `navigate("qr")`. `o`: when `sessionLinkOf(slots)` is null → status `S.qrNeedsIds(missingIds(slots))`. Else `qrKind = "session"` and navigate.
- `⏎` runs the intent's action. `start`: when `!api.hasKey` → status `S.keyNeeded` with no request. Else `withLoading(S.starting, () => session.start(l))` → `app.live = {sessionId, startedAt, lineup, matches: [], knownMatchIds: new Set(), retryPending: false}`, `draft.slots = lineup` (now with ids), then `navigate("live")`. `team-qr` → same as `r`. `session-qr` → same as `o`.
- `c` / `esc` → `navigate("picker")`. `q` quits.

- [ ] **Step 1: Write the failing test** `test/teams.test.ts`

```ts
const at = async (slots: Slots, intent: Intent = "start", over = {}) => {
  const s = makeApp(over); s.app.draft.slots = slots; s.app.draft.intent = intent; s.app.draft.lastSession = lastSession;
  await s.app.navigate("teams"); await (s.app.screens.teams as TeamsScreen).chanceReady; return s; };
const L: Slots = [P.roman, P.buko, P.laco, P.peter];
{ const { app, api } = await at(L); const t = text(app);
  assert.ok(t.includes(S.teamRed) && t.includes(S.teamBlue) && t.includes("43 %") && t.includes("57 %"));
  assert.deepEqual(api.calls.find((c) => c.call === "POST /elo/predict")!.body, { team1: [2, 5], team2: [8, 7], sessionId: 274 }); }
{ const { app } = await at(L);
  await app.onKey(key("a")); assert.equal(app.status, S.swapWith("Roman"));
  await app.onKey(key("d")); assert.deepEqual(app.draft.slots, [P.laco, P.buko, P.roman, P.peter]); assert.equal(app.status, S.positionsUpdated);
  await app.onKey(key("s")); await app.onKey(key("s")); assert.equal(app.status, ""); }
{ const { app } = await at(L); await app.onKey(key("x"));
  assert.deepEqual(app.draft.slots, [P.peter, P.laco, P.buko, P.roman]); assert.equal(app.status, S.lineupShuffled); }
{ const api = new FakeApi(); const table: Record<string, number> = { "6,4|2,5": 0.7, "6,2|4,5": 0.46, "6,5|2,4": 0.6 };
  api.predictFn = (a, b) => table[`${a}|${b}`] ?? 0.5;
  const { app } = await at([P.tomas, P.valer, P.roman, P.buko], "start", { api });
  await app.onKey(key("b")); assert.deepEqual(app.draft.slots, [P.tomas, P.roman, P.valer, P.buko]);
  assert.equal(app.status, S.closestSplit(46, 54)); }
{ const zoe = { name: "Zoe" }; const { app, api } = await at([P.roman, zoe, P.laco, P.peter]);
  assert.ok(text(app).includes(S.unknownValue)); assert.ok(!api.calls.some((c) => c.call === "POST /elo/predict"));
  await app.onKey(key("b")); assert.equal(app.status, S.balanceNeedsIds);
  await app.onKey(key("r")); assert.equal(app.status, S.qrNeedsIds(["Zoe"])); assert.equal(app.view, "teams");
  await app.onKey(key("o")); assert.equal(app.status, S.qrNeedsIds(["Zoe"]));
  await app.onKey(key("u")); assert.equal(app.view, "qr"); assert.equal(app.qrKind, "blue"); }
{ const api = new FakeApi(); api.hasKey = false; const { app } = await at(L, "start", { api });
  await app.onKey(K.enter); assert.equal(app.status, S.keyNeeded); assert.ok(!api.calls.some((c) => c.call === "POST /sessions")); }
{ const { app } = await at(L); await app.onKey(K.enter);
  assert.equal(app.view, "live"); assert.equal(app.live!.sessionId, 300); assert.deepEqual(app.live!.lineup, L); }
{ const { app } = await at(L, "session-qr"); await app.onKey(K.enter); assert.equal(app.view, "qr"); assert.equal(app.qrKind, "session"); }
{ const { app } = await at(L, "team-qr"); assert.ok(text(app).includes("⏎ " + S.redQr)); }
```
(FakeApi records `predict` bodies as `{ team1, team2, sessionId }`.)

- [ ] **Step 2: Run the test and check it fails**: `npm test -- teams` → FAIL.
- [ ] **Step 3: Implement `TeamsScreen`.**
- [ ] **Step 4: Run the tests and check they pass**: `npm test && npm run typecheck` → all PASS.
- [ ] **Step 5: Commit**: `git add src/ui/screens/teams.ts test/teams.test.ts && git commit -m "feat: teams screen"`

---

### Task 15: QR view

**Files:**
- Modify: `src/ui/screens/qr.ts` (replace the stub)
- Test: `test/qrView.test.ts`

**Interfaces:**
- Consumes: `App` and `QrKind` (Task 12). `encodeTeamCode`, `teamCodeOf` and `sessionLinkOf` (Task 4). `qrMatrix`, `renderQrLines`, `qrTerminalSize` and `QR_QUIET` (Task 7). `qrFileBase`, `saveQr` and `slug` (Task 8). `S`. Test support.
- Produces:
  ```ts
  export function qrPayload(kind: QrKind, l: Lineup): string | null;   // red/blue → encodeTeamCode(teamCodeOf), session → sessionLinkOf
  export function qrCaption(kind: QrKind, l: Lineup): string[];
      // red: [S.teamRed, S.cardLine(D, S.defense), S.cardLine(A, S.attack)]; blue likewise with slots 3/2;
      // session: [S.newSession, `${S.slotLabels[i]}: ${name}` ×4]
  export class QrScreen implements Screen { payload: string; files: { png: string; svg: string } | null }
  ```
  `enter()` builds the payload, the matrix, and the file base (`kind` "team" with names [D, A], or "session" with all 4 names in slot order, at `deps.now()`). It then calls `saveQr(config.qrDir, base, m, caption)`. On a throw, `files = null` and status `S.qrSaveFailed(err.message)`. Render: a title (`S.qrTitleTeam(S.teamRed|S.teamBlue)` or `S.qrTitleSession`), then the QR lines horizontally centred. When the QR does not fit in `w × (h − 4)`, the QR lines are replaced by `S.qrTooSmall(cols, rows + 5)` (4 text lines + the status bar). Then `S.qrSaved`, the png path and the svg path. Keys: `r`, `u` and `o` switch kind (with the same id checks as Teams) and re-enter. `esc` → `navigate("teams")`. `q` quits.

- [ ] **Step 1: Write the failing test** `test/qrView.test.ts`

```ts
const L: Lineup = [P.roman, P.buko, P.laco, { id: 3, name: "Peter" }];
assert.equal(qrPayload("red", L), 'tftimer-team:1:{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}');
assert.equal(qrPayload("blue", L), 'tftimer-team:1:{"p":[{"id":3,"n":"Peter","r":"D"},{"id":8,"n":"Laco","r":"A"}]}');
assert.equal(qrPayload("session", L), "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=3:Peter");
assert.deepEqual(qrCaption("red", L), ["Team Red", "Roman · Defense", "Buko · Attack"]);
const show = async (kind: QrKind, over = {}) => { const s = makeApp(over); s.app.draft.slots = [...L]; s.app.qrKind = kind; await s.app.navigate("qr"); return s; };
{ const { app } = await show("red"); const q = app.screens.qr as QrScreen;
  const dir = app.deps.config.qrDir;
  assert.deepEqual(q.files, { png: join(dir, "tftimer-team-roman-buko-20261216-090000.png"), svg: join(dir, "tftimer-team-roman-buko-20261216-090000.svg") });
  assert.ok(existsSync(q.files!.png) && existsSync(q.files!.svg));
  const t = text(app); assert.ok(t.includes(S.qrSaved) && t.includes(q.files!.png) && t.includes(q.files!.svg) && t.includes("▀"));
  await app.onKey(key("o")); assert.equal(q.payload, qrPayload("session", L));
  assert.ok(q.files!.png.endsWith("tftimer-session-roman-buko-laco-peter-20261216-090000.png"));
  await app.onKey(K.esc); assert.equal(app.view, "teams"); }
{ // qr too small (Review Focus 2): message instead of the QR, files still listed
  const { app, term } = await show("session"); term.cols = 30; term.rows = 12;
  const t = text(app); assert.ok(t.includes("Enlarge the terminal to 45×28")); assert.ok(!t.includes("▀"));
  assert.ok(t.includes((app.screens.qr as QrScreen).files!.png)); }
{ // unwritable qr_dir (Review Focus 5): QR still shown, error in status
  const blocker = join(mkdtempSync(join(tmpdir(), "tft-")), "file"); writeFileSync(blocker, "x");
  const s = makeApp(); s.app.deps.config.qrDir = join(blocker, "qr"); s.app.draft.slots = [...L]; s.app.qrKind = "red";
  await s.app.navigate("qr");
  assert.ok(s.app.status.startsWith("Couldn’t save QR files:")); assert.ok(text(s.app).includes("▀"));
  assert.equal((s.app.screens.qr as QrScreen).files, null); }
```
(The session matrix for this payload is version 5 (37 modules), so `qrTerminalSize` = 45×23, and the message asks for 45×(23+5) = 45×28.)

- [ ] **Step 2: Run the test and check it fails**: `npm test -- qrView` → FAIL.
- [ ] **Step 3: Implement `qrPayload`, `qrCaption` and `QrScreen`.**
- [ ] **Step 4: Run the tests and check they pass**: `npm test && npm run typecheck` → all PASS.
- [ ] **Step 5: Commit**: `git add src/ui/screens/qr.ts test/qrView.test.ts && git commit -m "feat: QR view with PNG/SVG export"`

---

### Task 16: Live screen

**Files:**
- Modify: `src/ui/screens/live.ts` (replace the stub)
- Test: `test/live.test.ts`

**Interfaces:**
- Consumes: `App`, `LiveState` and `LiveMatch` (Task 12). `SessionService` and `SaveOutcome` (Task 11). `switchRoles` and `swapSides` (Task 5). `predictLineup`, `winnerFor`, `parseScore`, `formatClock` and `elapsedMs` (Task 6). `teamColor` (Task 10). `S`. Test support.
- Produces: `export class LiveScreen implements Screen` with test-visible `mode: "view" | "score" | "confirmEnd"`, `fields: [string, string]`, `field: 0 | 1`, `timer: NodeJS.Timeout | null`, `chanceReady: Promise<void>`.

Behaviour:
- `enter()` starts `setInterval(() => app.requestRender(), 1000).unref()` and computes the win chance with `api.predict(a, b, live.sessionId)`. `leave()` clears the interval and sets `timer = null`.
- Render: `S.liveSession(id)`, then `S.sessionTime` `formatClock(elapsedMs(startedAt, deps.now()))`, then the lineup (Red D/A, Blue A/D in team colours), then win chance or `S.unknownValue`. Matches: `S.match(n)  <s1> : <s2>  <S.redWins|S.blueWins|S.draw>`, newest first, or `S.noMatchesYet`. Then `S.fixInWebApp` always. In score mode: two fields labelled `S.teamRed` and `S.teamBlue`. In confirm mode: `S.endSessionQ`. Help is `S.helpLive`, `S.helpScore` or `S.helpConfirm` by mode.
- View mode keys: `m` → score mode with fields `["", ""]`. `w` / `x` → `withLoading(S.saving, () => session.setLineup(id, switchRoles|swapSides(lineup)))` → `live.lineup`, `draft.slots`, status `S.lineupSaved`, then recompute the chance. `e` → confirm mode. `q` quits with no prompt.
- Score mode keys: digits append to the active field (max 2 chars), `tab` toggles the field, `backspace` deletes, and `esc` goes back to view. `⏎`: when `parseScore` fails for either field → status `S.enterScores` and stay in score mode. Else `withLoading(S.saving, () => session.recordMatch(id, lineup, s1, s2, knownMatchIds, retryPending))`. On `ok`: push `LiveMatch{number: matches.length+1, …, winner: winnerFor}`, add `matchId` to the known ids, `retryPending = false`, status `S.matchSaved(n)`, back to view. On failure: status = message, `retryPending = retryable`, and stay in score mode with the fields kept. There is no confirmation before saving.
- Confirm mode keys: `y` → `withLoading(…, () => session.end(id))` → `app.live = null`, then `navigate("home")`, then status `S.sessionEnded(duration)`. Any other key → back to view.

- [ ] **Step 1: Write the failing test** `test/live.test.ts`

```ts
const L: Lineup = [P.roman, P.buko, P.laco, P.peter];
const live = async (over = {}) => { const s = makeApp(over);
  const r = await s.app.deps.session.start(L);
  s.app.live = { sessionId: r.id, startedAt: "2026-12-16 08:18:37", lineup: r.lineup, matches: [], knownMatchIds: new Set(), retryPending: false };
  s.app.draft.slots = [...r.lineup]; await s.app.navigate("live"); await (s.app.screens.live as LiveScreen).chanceReady; return s; };
const score = async (app: App, a: string, b: string) => { await app.onKey(key("m")); await typeText(app, a); await app.onKey(K.tab); await typeText(app, b); await app.onKey(K.enter); };
{ const { app } = await live(); const t = text(app);
  assert.ok(t.includes(S.liveSession(300)) && t.includes("00:41:23") && t.includes("43 %") && t.includes(S.fixInWebApp) && t.includes(S.noMatchesYet)); }
{ const { app, api } = await live();
  await score(app, "10", "8"); assert.equal(app.status, S.matchSaved(1));
  await score(app, "5", "5"); assert.equal(app.status, S.matchSaved(2));
  const posts = api.calls.filter((c) => c.call === "POST /sessions/300/matches").map((c) => c.body as any);
  assert.deepEqual(posts.map((b) => [b.score1, b.score2, b.winner]), [[10, 8, 1], [5, 5, null]]);
  const t = text(app); assert.ok(t.includes(S.match(2)) && t.includes(S.draw) && t.includes(S.redWins)); }
{ const { app, api } = await live(); const n = api.calls.length;
  await score(app, "7", ""); assert.equal(app.status, S.enterScores);
  assert.equal((app.screens.live as LiveScreen).mode, "score"); assert.equal(api.calls.length, n); }
{ // double enter while saving → one POST (Review Focus 4)
  const { app, api } = await live(); const release = api.hold("POST /sessions/300/matches");
  await app.onKey(key("m")); await typeText(app, "10"); await app.onKey(K.tab); await typeText(app, "8");
  const first = app.onKey(K.enter); await app.onKey(K.enter); release(); await first;
  assert.equal(api.calls.filter((c) => c.call === "POST /sessions/300/matches").length, 1); }
{ // retryable failure keeps fields; retry checks the session first
  const { app, api } = await live(); api.failWith = (c) => (c.endsWith("/matches") ? new ApiError("timeout", "t") : null);
  await score(app, "10", "8"); assert.equal(app.status, S.saveFailed);
  assert.deepEqual((app.screens.live as LiveScreen).fields, ["10", "8"]);
  api.failWith = () => null; api.calls.length = 0; await app.onKey(K.enter);
  assert.deepEqual(api.calls.map((c) => c.call).slice(0, 2), ["GET /sessions/300", "POST /sessions/300/matches"]);
  assert.equal(app.status, S.matchSaved(1)); }
{ const { app, api } = await live();
  await app.onKey(key("w")); assert.deepEqual(app.live!.lineup.map((p) => p.name), ["Buko", "Roman", "Peter", "Laco"]);
  assert.ok(api.calls.some((c) => c.call === "PUT /sessions/300/lineup"));
  await app.onKey(key("x")); assert.deepEqual(app.live!.lineup.map((p) => p.name), ["Laco", "Peter", "Roman", "Buko"]); }
{ const { app, api } = await live();
  await app.onKey(key("e")); assert.ok(text(app).includes(S.endSessionQ)); await app.onKey(key("n"));
  assert.ok(!api.calls.some((c) => c.call === "PATCH /sessions/300"));
  await app.onKey(key("e")); await app.onKey(key("y"));
  assert.equal(app.view, "home"); assert.equal(app.live, null); assert.equal(app.status, S.sessionEnded("10m00s"));
  assert.equal((app.screens.live as LiveScreen).timer, null); }
```
(FakeApi `now` = 2026-12-16 09:00:00, so elapsed from 08:18:37 = 00:41:23.)

- [ ] **Step 2: Run the test and check it fails**: `npm test -- live` → FAIL.
- [ ] **Step 3: Implement `LiveScreen`.**
- [ ] **Step 4: Run the tests and check they pass**: `npm test && npm run typecheck` → all PASS.
- [ ] **Step 5: Commit**: `git add src/ui/screens/live.ts test/live.test.ts && git commit -m "feat: live session screen"`

---

### Task 17: Plugin manifest and docs

**Files:**
- Create: `herdr-plugin.toml`, `README.md`, `CONTEXT.md`, `AGENTS.md`, `config.example.yaml`

**Interfaces:**
- Consumes: entrypoints `dist/tui.js` and `dist/action-open-ui.js` (Tasks 9 and 12), and the config keys (Task 2).
- Produces: `herdr-plugin.toml`, modelled on jiratui's:
  ```toml
  id = "community.tftimer"
  name = "TFTimer TUI"
  version = "0.1.0"
  min_herdr_version = "0.7.0"
  description = "Pick 4 foosball players, show Team / Session QR codes for the TFTimer app, start a session and record results."
  platforms = ["linux", "macos"]
  [[build]] command = ["npm", "ci"]
  [[build]] command = ["npm", "run", "build"]
  [[panes]] id = "ui", title = "tftimer", placement = "tab", command = ["node", "dist/tui.js"]
  [[actions]] id = "open-ui", title = "Open TFTimer", contexts = ["workspace"], command = ["node", "dist/action-open-ui.js"]
  [[keys.command]] key = "prefix+shift+t", type = "plugin_action", command = "community.tftimer.open-ui", description = "open TFTimer"
  ```
  (Write each table in normal multi-line TOML form.)
- `README.md`: what it does, install (`herdr` build steps / `npm ci && npm run build`), the keybinding snippet for `~/.config/herdr/config.toml`, standalone `node dist/tui.js`, config file + env table, the QR file location, the keys per screen (from `S.help*`), and the dev/test commands, including the mock server (Task 18).
- `config.example.yaml`: `server: 'https://tftimer.win'`, `api_key: ''` (with the comment "tft_… key from the web app; needed only to start sessions"), and `qr_dir` commented out. No real key.
- `AGENTS.md`: always read `CONTEXT.md` first. Record every change in CONTEXT.md's Changelog. Never write to `https://tftimer.win` from tests or development (use a fake fetch or the mobile mock server). No secrets in code, fixtures, docs or logs. No python. Ask before destructive operations (`rm`, `git reset --hard`, branch deletion). Work on a feature branch, and never push or merge without consent. All copy in `src/strings.ts`. TDD with `npm test` and `npm run typecheck` green before each commit. Owner decisions not to change without asking: no match edit/delete, Picker needs 4 players, no quit warning in Live, QR payload formats.
- `CONTEXT.md`: purpose, sibling repos, module map (the File Structure above), screens and keys, API endpoints used (with body shapes), QR formats and file naming, config resolution, testing approach (`FakeApi`, `StubTerm`, e2e), decisions (the list from this plan's result), and a `## Changelog` with a `2026-12-16 v0.1.0` entry.

- [ ] **Step 1: Write the five files.**
- [ ] **Step 2: Verify the build and the zero-runtime-deps rule**

Run: `npm ci && npm run build && node -e "const p=require('./package.json');if(p.dependencies&&Object.keys(p.dependencies).length)process.exit(1)" && ! grep -q "from\"qrcode-generator\"\|from \"qrcode-generator\"\|require(\"qrcode-generator\")" dist/tui.js && ls dist/tui.js dist/action-open-ui.js`
Expected: exit 0, both files listed (qrcode-generator is inlined in the bundle).

- [ ] **Step 3: Check that no secret-looking strings were committed**: `git grep -nE "tft_[A-Za-z0-9]{8,}" -- . ':!docs'` → no output.
- [ ] **Step 4: Commit**: `git add herdr-plugin.toml README.md CONTEXT.md AGENTS.md config.example.yaml && git commit -m "docs: herdr manifest, README, CONTEXT and AGENTS"`

---

### Task 18: End-to-end smoke against the mobile mock server

**Files:**
- Create: `test/e2e/mock.e2e.ts`, `scripts/e2e.mjs`
- Modify: `package.json` (script `"e2e": "node scripts/e2e.mjs"`), `CONTEXT.md` (how to run e2e + Changelog line)

**Interfaces:**
- Consumes: `App` (Task 12), real `TftimerApi` (Task 3), `SessionService` (Task 11), `StubTerm`, `key`, `K`, `typeText` and `text` (test support), screens (Tasks 13–16), `S`.
- Produces: `scripts/e2e.mjs` bundles `test/e2e/mock.e2e.ts` with the same esbuild options as `scripts/test.mjs` into `dist/test/mock.e2e.mjs` and runs it. `mock.e2e.ts` reads `TFTIMER_E2E_SERVER` and `TFTIMER_E2E_KEY` from env. It **exits 1 unless the server URL hostname is `localhost` or `127.0.0.1`** (no production writes).

- [ ] **Step 1: Start the mock server (separate terminal or background, in the mobile repo)**

```bash
cd ~/git/tftimer-mobile && source ~/dev-tools/flutter-env.sh && \
export TFT_MOCK_USER_KEY=tft_mock_$(openssl rand -hex 8) TFT_MOCK_ADMIN_KEY=tft_mock_$(openssl rand -hex 8) TFT_MOCK_EVENT_KEY=tft_mock_$(openssl rand -hex 8) && \
(dart run tool/mock_server/bin/mock_server.dart > /tmp/tft-mock.log 2>&1 &) && sleep 8 && curl -s localhost:8787/version
```
Expected: `{"version":"1.5.1-mock"}`. Keep `TFT_MOCK_USER_KEY` in the same shell for Step 4. If the server was already running, run `curl -s -X POST localhost:8787/_mock/reset` first.

- [ ] **Step 2: Write `test/e2e/mock.e2e.ts`.** It drives a real `App` with `StubTerm` (rows 60, cols 120), `qrDir` = mkdtemp, and `TftimerApi({server, apiKey, timeoutMs: 1000})`. Steps and assertions:

```ts
const url = new URL(process.env.TFTIMER_E2E_SERVER ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) { console.error("e2e refuses non-local servers"); process.exit(1); }
const post = (path: string, body: unknown) => fetch(new URL(path, url), { method: "POST", body: JSON.stringify(body) }); // only /_mock/* control endpoints
await post("/_mock/reset", {});
// Home → Start session → Picker
await app.navigate("home"); await app.onKey(K.enter); await settle();           // settle(): wait until !app.loading
assert.equal(app.view, "picker"); assert.ok(text(app).includes("Buko"));
await app.onKey(key("l")); assert.deepEqual(app.draft.slots.map((p) => p?.id), [2, 5, 8, 7]); // fixture session 274: Roman,Buko vs Peter,Laco
await app.onKey(K.enter); await settle(); await (app.screens.teams as any).chanceReady;
assert.ok(/\d+ %/.test(text(app)));                                              // live predict from the mock
// Session QR
await app.onKey(key("o")); assert.equal((app.screens.qr as any).payload, "tftimer://app/new-session?v=1&rd=2:Roman&ra=5:Buko&ba=8:Laco&bd=7:Peter");
assert.ok(existsSync((app.screens.qr as any).files.png));
await app.onKey(K.esc);
// Start session → Live → record 10:8
await app.onKey(K.enter); await settle(); assert.equal(app.view, "live");
const id = app.live!.sessionId;
await score(app, "10", "8"); await settle(); assert.equal(app.status, S.matchSaved(1));
let d = await api.session(id); assert.equal(d.matches.length, 1);
assert.deepEqual([d.matches[0].score?.team1, d.matches[0].score?.team2, d.matches[0].winner], [10, 8, 1]);
// switch roles → server lineup positions follow
await app.onKey(key("w")); await settle();
d = await api.session(id); assert.equal(d.session.lineup.team1.find((p) => p.name === "Buko")!.position, "defence");
// double-save guard: commit then hold the response 3 s, client timeout 1 s
await post("/_mock/fault", { mode: "commitThenTimeout", path: "/sessions/*/matches", times: 1, delay_ms: 3000 });
await score(app, "7", "10"); await settle(); assert.equal(app.status, S.matchSaved(2));
d = await api.session(id); assert.equal(d.matches.length, 2);                   // no duplicate
// end
await app.onKey(key("e")); await app.onKey(key("y")); await settle();
assert.equal(app.view, "home"); assert.ok(app.status.startsWith("Session ended"));
d = await api.session(id); assert.notEqual(d.session.duration, "Ongoing");
console.log("e2e ok");
```

- [ ] **Step 3: Write `scripts/e2e.mjs`** and add the `e2e` script to `package.json`.
- [ ] **Step 4: Run it**

Run: `cd ~/git/tftimer-tui && TFTIMER_E2E_SERVER=http://localhost:8787 TFTIMER_E2E_KEY=$TFT_MOCK_USER_KEY npm run e2e`
Expected: `e2e ok`, exit 0. Also check that `TFTIMER_E2E_SERVER=https://tftimer.win npm run e2e` exits 1 with "e2e refuses non-local servers" **before** making any request.

- [ ] **Step 5: Manual TUI pass against the mock** (optional, owner): `TFTIMER_SERVER=http://localhost:8787 TFTIMER_API_KEY=$TFT_MOCK_USER_KEY node dist/tui.js`. Walk Home → Picker → Teams → Team QR (scan it with the phone app pointed at the mock) → Start session → record → end → quit. The terminal must be intact afterwards.
- [ ] **Step 6: Stop the mock server.** Find the process with `pgrep -f mock_server.dart`. Ask the user before killing it if it was not started in Step 1.
- [ ] **Step 7: Commit**: `git add test/e2e scripts/e2e.mjs package.json CONTEXT.md && git commit -m "test: e2e smoke against the mobile mock server"`

---

## Self-review notes

- Spec coverage. Herdr plugin, pane, action, key and standalone run → Tasks 9, 12, 17. Picker (search, Recent, Favorites, 4 slots, move rule, last lineup, add new, counter, keys) → Tasks 5 and 13. Teams (swap, shuffle, balance, win chance, actions) → Tasks 6 and 14. Team and Session QR formats → Task 4. Terminal + PNG + SVG output and paths → Tasks 7, 8, 15. Start, record, switch/swap, end, no edit/delete, messages → Tasks 11 and 16. Config, env and key handling → Tasks 2, 3, 12. Double-save guard → Task 11. Terminal restore → Tasks 10 and 12. No production writes → Global Constraints, FakeApi, Task 18 guard.
- Type names used across tasks: `Slots`, `Lineup`, `PlayerRef`, `TeamEntry`, `TeamPlayer`, `PlayerListItem`, `QrMatrix` (Task 1). `ApiClient`, `ApiError`, `SessionView`, `NewMatch` (Task 3). `SessionService`, `SaveOutcome`, `FakeApi` (Task 11). `App`, `Draft`, `LiveState`, `LiveMatch`, `Screen`, `QrKind`, `Intent` (Task 12).
