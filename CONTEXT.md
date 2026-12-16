# tftimer-tui (Herdr plugin) — context handoff

Compact state of the project so a new agent can continue without reading the whole codebase.
If this file disagrees with the code, the code wins. Update this file when behaviour changes
(see `AGENTS.md`).

## What this is

A terminal UI for the TFTimer foosball app, packaged as a Herdr plugin `community.tftimer`.
Before a game the user picks 4 players, then either shows a **Team QR** / **Session QR** for the
TFTimer mobile app to scan, or **starts a session** in the TUI and records match results.

- **Location:** `/home/kukko/git/tftimer-tui`, branch `feat/v1`.
- **Language:** TypeScript (strict, ESM), bundled by esbuild into `dist/` for Node ≥ 18. **No runtime dependencies.**
- **UI:** hand-rolled ANSI TUI cloned from jiratui (`~/git/pi/pi-herdr-plugin-jiratui`): raw mode, alt screen,
  row-diff renderer, `App` class with a view enum, key router, loading guard, coalesced render.
- **Specs:** `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md` (authoritative),
  `docs/superpowers/plans/2026-12-16-tftimer-tui.md` (plan).

## Sibling projects

- `~/git/tftimer`: backend (Rust/Actix). Production `https://tftimer.win`. Bearer `tft_…` keys. All GETs are public,
  `POST /elo/predict` is public, every other write needs a key.
- `~/git/tftimer-mobile`: Flutter app. **Behaviour contract** for player selection and QR formats.
  - `lib/domain/team_code.dart`, `lib/domain/session_link.dart` (QR codecs)
  - `lib/features/lineup/lineup_draft.dart` (slot assign rules)
  - `lib/ui/strings.dart` (copy)
  - `tool/mock_server`: Dart mock of the API, port **8787**, keys from env `TFT_MOCK_USER_KEY`, `TFT_MOCK_ADMIN_KEY`, `TFT_MOCK_EVENT_KEY` (see its README).

## Module map (`src/`)

| File | Role |
|---|---|
| `strings.ts` | `S`: all user-visible copy |
| `config.ts` | config path resolution, flat-YAML parser, env overrides, `expandHome`, `configDir`, `defaultQrDir` |
| `favorites.ts` | `fileFavorites()` store (`<configDir>/favorites.json`) |
| `api.ts` | `TftimerApi` (fetch-injected, timeout, `ApiError`, `userMessage`) |
| `domain/types.ts` | shared types and slot helpers |
| `domain/teamCode.ts`, `domain/sessionLink.ts` | QR payload codecs (match the mobile app) |
| `domain/lineup.ts` | assign / swap / shuffle / roles / sides / `lineupFromSession` |
| `domain/roster.ts` | recent sort, search, add-new rules |
| `domain/balance.ts` | splits, seeding, win chance, balance |
| `domain/score.ts` | `winnerFor`, `parseScore` |
| `domain/time.ts` | server time parsing, clock formatting |
| `qr/matrix.ts` | `qrcode-generator` (bundled) → boolean matrix, UTF-8 bytes, EC level M |
| `qr/terminal.ts` | half-block rendering with quiet zone |
| `qr/png.ts` | grayscale PNG with `zlib` + crc32 |
| `qr/svg.ts` | printable SVG with caption |
| `qr/files.ts` | name slugs, `qrFileBase`, `saveQr` (mkdir -p) |
| `herdr.ts` | herdr CLI argument helpers |
| `action-open-ui.ts` | action entrypoint (`open-ui`): opens the `ui` pane, renames pane/tab `tftimer` |
| `term.ts` | `Terminal`, `Key`, ANSI helpers, `guardTerminal` (restores the terminal on every exit path) |
| `ui/theme.ts` | team colours (Red `#ff6474`, Blue `#62aaff`; 24-bit or 256-colour `204`/`75`) |
| `session.ts` | `SessionService` with the double-save guard |
| `ui/app.ts` | `App` core: view enum, key routing, loading guard, `Screen` contract, `openQr`, win-chance refresh |
| `ui/screens/home.ts` | Home |
| `ui/screens/picker.ts` | Picker |
| `ui/screens/teams.ts` | Teams |
| `ui/screens/qr.ts` | QR view |
| `ui/screens/live.ts` | Live |
| `tui.ts` | entrypoint: config → `TftimerApi` → `Terminal` → `guardTerminal` → `App.run()` |

Build: `scripts/build.mjs` bundles `src/tui.ts` → `dist/tui.js` and `src/action-open-ui.ts` → `dist/action-open-ui.js`
(`--platform=node --format=esm --target=node18`, with a `createRequire` banner).
Tests: `scripts/test.mjs` bundles and runs each `test/*.test.ts`.

## Screens and keys

Slot order everywhere: `[0 Red Defense, 1 Red Attack, 2 Blue Attack, 3 Blue Defense]`. team1 = Red, team2 = Blue.

Flow: **Home** (Start session · Team QR · Session QR · Quit) → **Picker** → **Teams** → **QR view** or **Live**.
Home's three entries all go to the Picker and only change the default action offered on Teams.

- **Global:** `ctrl+c` always quits (even while loading). Errors show in the status bar.
- **Home:** `j`/`k` (and `↓`/`↑`) move, `⏎` choose, `q` quit.
- **Picker:** `j`/`k` move; `a` `s` `d` `f` assign to RD / RA / BA / BD (same slot again clears it; a player already placed moves, swap rule as mobile `assign`); `/` search (typing goes to the query, `⏎`/`esc` leave search); `tab` Recent/Favorites; `*` favourite; `l` last lineup; `n` add search text as a new player; `⏎` continue (only with 4 players); `esc` back; `q` quit.
- **Teams:** `a`/`s`/`d`/`f` select a slot, a second slot swaps; `x` shuffle; `b` balance; `⏎` start session (or the default action); `r` Red QR; `u` Blue QR; `o` Session QR; `c` change players; `esc` back; `q` quit.
- **QR view:** `r` Red QR; `u` Blue QR; `o` Session QR; `esc` back; `q` quit.
- **Live:** `m` record result (score mode: `0-9`, `tab` next field, `⏎` save, `esc` cancel); `w` switch roles; `x` swap sides; `e` end session (asks `y`/`n`); `q` quit. No match edit/delete; no quit warning.

## API endpoints used

Base URL = `server` (trailing `/` stripped). Writes send `Authorization: Bearer <api_key>`; without a key a write fails
locally with a "key needed" message and no request is sent. The key is never logged.

| Call | Method + path | Body / notes |
|---|---|---|
| players | `GET /players` | rows → `{id, name, last_played}` |
| sessions | `GET /sessions?limit=N` | `N=1` for "Use last lineup" |
| session detail | `GET /sessions/{id}` | `{session, matches, match_count}` |
| predict | `POST /elo/predict` | `{team1:[ids], team2:[ids], session_id?}` → `team1_win_prob`; public |
| create session | `POST /sessions` | `{team1:[{name,position}], team2:[…]}`, `position` = `defence`/`attack`; unknown names are created by the server |
| set lineup | `PUT /sessions/{id}/lineup` | same team body as above |
| record match | `POST /sessions/{id}/matches` | `{team1, team2, score:{team1,team2}, winner?}` — `winner` omitted on draw |
| end session | `PATCH /sessions/{id}` | `{}`; server computes duration |

Not used: `/teams/balance`, scanning, events.

## QR formats and files

- **Team QR** payload: `tftimer-team:1:` + `{"p":[{"id":<D id>,"n":"<D name>","r":"D"},{"id":<A id>,"n":"<A name>","r":"A"}]}`.
  Exactly 2 entries, one D and one A, positive distinct ids. Red = slots 0/1, Blue = slots 2/3.
- **Session QR**: `tftimer://app/new-session?v=1&rd=<id>:<encodeURIComponent(name)>&ra=…&ba=…&bd=…`. Empty slots omitted.
  At least one filled slot with an existing id.
- QR needs players that exist on the server (`id` set). A player only added as new blocks the QR with
  `S.qrNeedsIds`.
- Encoding: error correction **M**, automatic version, byte mode with **UTF-8** bytes (`qrcode-generator` default keeps
  only the low byte per char, so `qr/matrix.ts` converts).
- Terminal: half blocks `▀▄█`, quiet zone 4 modules. If the pane is too small, the QR view shows the required size
  (`S.qrTooSmall`) and still shows the file paths.
- Files: `<qr_dir>/tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.png|.svg`. PNG = 8-bit grayscale, 8 px per module,
  4-module white quiet zone. SVG = printable with names/roles caption. `qr_dir` is created recursively.
  If writing fails, the QR is still shown with `S.qrSaveFailed`.

## Config

Config file: `$TFTIMER_TUI_CONFIG_FILE` → `$XDG_CONFIG_HOME/tftimer-tui/config.yaml` → `~/.config/tftimer-tui/config.yaml`.
Keys: `server` (default `https://tftimer.win`), `api_key`, `qr_dir` (default `$XDG_DATA_HOME/tftimer-tui/qr` →
`~/.local/share/tftimer-tui/qr`, `~` expanded). Env overrides: `TFTIMER_SERVER`, `TFTIMER_API_KEY`, `TFTIMER_QR_DIR`.
Favorites: `<configDir>/favorites.json` (JSON array of ids; missing or corrupt ⇒ empty). Sample: `config.example.yaml`.
The parser is a flat `key: value` subset (no YAML dependency).

## Error handling

- `api.ts` maps failures to `ApiError`; `userMessage(e)` gives the user text (`S.noConnection`, `S.timeout`,
  `S.serverError`, `S.notFound`, `S.keyRejected`, …). Non-API errors fall back to `S.loadFailed`.
- Double-save guard (`session.ts`): a retryable failure (timeout, network, 5xx) on `POST /sessions` or
  `POST …/matches` shows `S.saveFailed`. Before any retry the service checks `GET /sessions/{id}` / the newest
  session, so a retry never creates a duplicate session or match. Pressing `⏎` twice while saving sends one POST.
- `guardTerminal` restores the terminal on quit, Ctrl+C, SIGTERM, uncaught exception and unhandled rejection.
  Exceptions inside an async key handler are shown in the status bar; the app keeps running.

## Testing

- Unit and widget tests: `test/*.test.ts`, `node:assert/strict`, run by `npm test` (`scripts/test.mjs`). Single file:
  `npm test -- <name>` → `PASS <name>.test.ts`.
- Fakes in `test/support/`: `FakeApi` (records calls; implements the API client interface), `StubTerm` (captures frames
  instead of a real terminal), `key()`/`K` key builders, `makeApp()`, `memoryFavorites()`, fixtures `players`, `lastSession`.
- Codec parity: `test/teamCode.test.ts`, `test/sessionLink.test.ts` port the mobile app's vectors (diacritics, spaces,
  `:`, `&`, `+`, `"`, `'`, `(`, emoji).
- Tests never touch `https://tftimer.win`; the API tests use a fake `fetch`.
- E2E smoke (`npm run e2e`, NOT part of `npm test`): `scripts/e2e.mjs` bundles `test/e2e/mock.e2e.ts` and drives a real `App`
  + real `TftimerApi` against the mobile mock server (Home → Picker → Teams → Session QR → Live → record, switch roles,
  commit-then-timeout double-save guard → end). Env: `TFTIMER_E2E_SERVER` (hostname must be `localhost`/`127.0.0.1`, else
  exit 1 "e2e refuses non-local servers" before any request) and `TFTIMER_E2E_KEY` (mock user key; missing env → exit 2).
  It resets the mock via `POST /_mock/reset`. Start the mock first (`~/git/tftimer-mobile/tool/mock_server/README.md`):
  ```bash
  export TFT_MOCK_USER_KEY=tft_mock_$(openssl rand -hex 8) TFT_MOCK_ADMIN_KEY=tft_mock_$(openssl rand -hex 8) TFT_MOCK_EVENT_KEY=tft_mock_$(openssl rand -hex 8)
  (cd ~/git/tftimer-mobile && source ~/dev-tools/flutter-env.sh && dart run tool/mock_server/bin/mock_server.dart &)
  TFTIMER_E2E_SERVER=http://localhost:8787 TFTIMER_E2E_KEY=$TFT_MOCK_USER_KEY npm run e2e   # expect: e2e ok
  ```

## Commands

```bash
npm ci                 # devDependencies only
npm run typecheck      # tsc --noEmit
npm test               # all tests
npm test -- qr         # one test file
npm run build          # dist/tui.js, dist/action-open-ui.js
npm run dev            # node dist/tui.js
npm run e2e            # smoke vs mock server (needs TFTIMER_E2E_SERVER, TFTIMER_E2E_KEY)
```

Mock server for development: see `README.md` (Development section). Use `TFTIMER_SERVER=http://localhost:8787`.

## Decisions

- Stack: TypeScript/Node, hand-rolled ANSI TUI cloned from jiratui (no TUI framework, no runtime deps).
- Shortcut suggested: `prefix+shift+t` → `community.tftimer.open-ui` (the user adds it to `~/.config/herdr/config.toml`).
- Player selection follows the mobile app. Picker always needs 4 players. Teams: `⏎` is the Home-intent action (Start / Red QR / Session QR per entry).
- Session QR only hands over players. The TUI does not own or follow a session started from a QR. No quit warning in Live.
- No match edit or delete (same as mobile). "Wrong result? Fix it in the web app."
- No camera, no QR scanning, no stats/admin/events, no `/teams/balance`.
- QR: `qrcode-generator` 2.0.4 (devDependency, bundled), level M, UTF-8 bytes. PNG written by hand with `zlib`.
- Copy follows the mobile app (`Team Red`, `Team Blue`, `Choose two players per team.`, `D = Defense · A = Attack`).
- Colours: Red `#ff6474`, Blue `#62aaff`; 256-colour fallback `204` / `75` when `COLORTERM` lacks truecolor/24bit.
- Favorites are local (`favorites.json`); `qr_dir` comes only from env/config (the UI never changes it).
- The session start clears the draft's new players and refetches the roster.
- Live shows only matches recorded in this TUI run.
- Win chance: `POST /elo/predict` only, no local Elo fallback (unlike mobile). Unknown (new player or predict error) shows `–`.
  Teams sends the newest session's id as `session_id` (mobile "season stand-in"); Live sends the live session's id.
- Balance seeds D/A only from the previous slot roles (players' preferred positions are ignored); it refuses to run when a
  player has no server id, and any predict error aborts it.
- Session QR / team QR need server ids for every slot involved; players added as new block the QR with a message.
- "Use last lineup" maps the newest session's `lineup`: a team with exactly one defence + one attack uses those roles,
  otherwise team1 [0→RD, 1→RA] and team2 [0→BD, 1→BA].
- Swap sides = `[s3, s2, s1, s0]`; switch roles = `[s1, s0, s3, s2]`.
- `open-ui` always opens a new tab (jiratui style, no single-instance reuse) and renames pane and tab to `tftimer`.
- Picker `esc` clears a non-empty query first, then goes back to Home.
- Design and plan (history): `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md`,
  `docs/superpowers/plans/2026-12-16-tftimer-tui.md`.

## Known gaps (deferred minors from the v0.1.0 reviews)

None blocks use; pick them up when touching the area.

- Layout: panes under ~20 rows clip the Live score block; a pane shorter than the QR path tail still cuts paths;
  `qrTooSmall` height arithmetic is off by one; the SVG caption is not fitted to the image width.
- Copy outside `S`: Live `… N earlier`, API fallbacks `Invalid response from the server.` / `Request failed (HTTP n).`.
- Picker: the cursor-row highlight is reset by the inner badge `ansi.reset`; `n` on the Favorites tab adds a player that is
  not visible there (no id); no test for scrolling.
- Robustness: `loadConfig` can throw if the config path is unreadable/a directory; `favorites.toggle` can throw on an
  unwritable dir; a server response of the wrong JSON shape surfaces as `TypeError` (→ `S.loadFailed`) instead of
  `ApiError`; `encodeURIComponent` throws on a name with a lone UTF-16 surrogate (Dart writes U+FFFD); a QR payload over
  capacity blanks the QR view with only `Couldn't load.`; `herdr` missing in `open-ui` exits silently with status 0;
  bare `catch` blocks in `src/session.ts` also swallow non-API errors.
- Teams: an extra predict call runs after Balance (result is already known).
- Tests: `test/support/fakeApi.ts` returns shared fixture objects (mutations leak between tests); no mapping tests for
  `sessions()` / `session()` / `setLineup()`; the app status-bar test says 80 cols but runs at 100;
  `scripts/test.mjs` may print a stale PASS line after a bundle failure (exit code is still 1).
- Not verified on hardware: scanning the terminal QR / printed PNG with the phone app (UTF-8 names), and a real Herdr run.

## Changelog

### 2026-12-16 docs

- Recorded the v0.1.0 builder decisions and the deferred review minors (sections Decisions, Known gaps); removed the
  build scratch folder `.superpowers/sdd/2026-12-16-tftimer-tui/`. Local config created at `~/.config/tftimer-tui/config.yaml`
  (server `https://tftimer.win/`, no key).

### 2026-12-16 v0.1.0

- Initial version of the Herdr plugin `community.tftimer` (`herdr-plugin.toml`, action `open-ui`, pane `ui`, placement `tab`).
- Picker (search, Recent/Favorites, 4 slots, last lineup, add new player), Teams (swap, shuffle, balance, win chance),
  Team QR and Session QR (terminal half-block rendering, PNG + SVG saved to `qr_dir`), Live session (start, record results,
  switch roles, swap sides, end session).
- Config file + env overrides, favorites file, double-save guard, terminal restore on every exit path.
- Docs: `README.md`, `config.example.yaml` (placeholder key only), `AGENTS.md`, `CONTEXT.md`.
- E2E smoke against the mobile mock server (`npm run e2e`, `scripts/e2e.mjs`, `test/e2e/mock.e2e.ts`); refuses non-local hosts.
- Final-review fixes: bracketed paste is collected by `keyDecoder` (`src/term.ts`) into one `paste` key (`seq` = text); screens ignore it, Picker search appends it (control chars stripped), so pasted text never runs as commands. Picker uses `S.helpSearch`/`S.noPlayers`; `refreshWinChance` clears `winChance` first; ending a session shows `S.endingSession`; `guardTerminal` always calls `exit` (try/finally) and handles SIGHUP (129); `engines.node >=18`; README e2e wording fixed.
