# tftimer-tui (Herdr plugin) — context handoff

Compact state of the project so a new agent can continue without reading the whole codebase.
If this file disagrees with the code, the code wins. Update this file when behaviour changes
(see `AGENTS.md`).

## What this is

A terminal UI for the TFTimer foosball app, packaged as a Herdr plugin `community.tftimer`.
One tabbed home view: the user picks players once, then tab 1 **starts a session** (or shows the live server session and records results), tabs 2–4 show a **Session QR** / **Team Red QR** / **Team Blue QR** for the TFTimer mobile app to scan.

- **Location:** `/home/kukko/git/tftimer-tui`, branch `feat/home-tabs`.
- **Language:** TypeScript (strict, ESM), bundled by esbuild into `dist/` for Node ≥ 18. **No runtime dependencies.**
- **UI:** hand-rolled ANSI TUI cloned from jiratui (`~/git/pi/pi-herdr-plugin-jiratui`): raw mode, alt screen,
  row-diff renderer, `App` class with a view enum, key router, loading guard, coalesced render.
- **Specs:** `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md` (authoritative),
  `docs/superpowers/plans/2026-12-16-tftimer-tui.md` (plan), `docs/superpowers/specs/2026-12-17-home-tabs-design.md` (home tabs, approved 2026-12-17) and its plan `docs/superpowers/plans/2026-12-17-home-tabs.md`.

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
| `favorites.ts` | `fileFavorites()` store (`<configDir>/favorites.json`); unwired since home tabs (kept, not used by the UI) |
| `api.ts` | `TftimerApi` (fetch-injected, timeout, `ApiError`, `userMessage`) |
| `domain/types.ts` | shared types and slot helpers |
| `domain/teamCode.ts`, `domain/sessionLink.ts` | QR payload codecs (match the mobile app) |
| `domain/lineup.ts` | assign / swap / shuffle / roles / sides / `lineupFromSession` |
| `domain/roster.ts` | recent sort, search, add-new rules |
| `domain/balance.ts` | splits, seeding, win chance, balance |
| `domain/score.ts` | `winnerFor`, `parseScore` |
| `domain/time.ts` | server time parsing, clock formatting |
| `domain/liveSession.ts` | `isOngoing`, `isLive(s, now)` (ongoing and ≤ 6 h old; unparsable start = live), `sessionEloDeltas`, `formatEloDelta` |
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
| `ui/app.ts` | `App` core: owns the single `HomeTabs` screen (`app.home`), shared `draft` (slots + roster), key routing, loading guard (`withLoading`), `Screen` contract, win-chance refresh (`refreshWinChance`) |
| `ui/qrContent.ts` | QR payloads, mobile-card captions, file-name parts |
| `ui/screens/homeTabs.ts` | `HomeTabs`: tab bar, footer, global keys, composes the three components below |
| `ui/screens/playerTable.ts` | `PlayerTable`: five-column table, search, slot keys over `app.draft` |
| `ui/screens/qrPanel.ts` | `QrPanel`: one per QR tab, validates, builds the QR, writes PNG + SVG once per `⏎` |
| `ui/screens/livePanel.ts` | `LivePanel`: detect / load / refresh the live session, record, end |
| `tui.ts` | entrypoint: config → `TftimerApi` → `Terminal` → `guardTerminal` → `App.run()` |

Build: `scripts/build.mjs` bundles `src/tui.ts` → `dist/tui.js` and `src/action-open-ui.ts` → `dist/action-open-ui.js`
(`--platform=node --format=esm --target=node18`, with a `createRequire` banner).
Tests: `scripts/test.mjs` bundles and runs each `test/*.test.ts`.

## Screens and keys

Slot order everywhere: `[0 Red Defense, 1 Red Attack, 2 Blue Attack, 3 Blue Defense]`. team1 = Red, team2 = Blue.

Tabs: **1 New session** (reads **Live session** while a session is live) · **2 Session QR** · **3 Team Red QR** · **4 Team Blue QR**. All tabs share `app.draft` (selection and roster). On start-up `HomeTabs.enter` loads the roster, then detects the live session.

- **Global (not while searching):** `ctrl+c` always quits (even while loading); `1`–`4` choose a tab; `h`/`l` previous/next; `tab` next; `q` quit. Errors show in the status bar; the status is cleared when a tab is selected or an action starts.
- **Player table:** `j`/`k` (and `↓`/`↑`) move; `a` `s` `d` `f` assign to RD / RA / BA / BD (same slot again clears it; swap rule as mobile `assign`); `/` search; `esc` clears a non-empty filter; `⏎` runs the tab action; tab 1 only: `u` refresh / re-detect.
- **Search:** typing (including digits, `h`, `l`, `q`) goes to the query (`tab` is ignored), `⏎` done, `esc` clears; paste is appended.
- **Tab 1 `⏎`:** without a key `S.keyNeeded`; without 4 players `S.pickerPartial`; otherwise `POST /sessions` and the Live view opens.
- **QR tabs `⏎`:** builds the QR for the current selection and writes the files; `esc` returns to the table.
- **Live:** `r` record result (score mode: `0-9`, `tab` next field, `⏎` save, `esc` cancel); `e` end session (asks `y`/`n`); `u` refresh. No match edit/delete; no quit warning. Tab switching works in Live except while the record dialog or end prompt is open.

## API endpoints used

Base URL = `server` (trailing `/` stripped). Writes send `Authorization: Bearer <api_key>`; without a key a write fails
locally with a "key needed" message and no request is sent. The key is never logged.

| Call | Method + path | Body / notes |
|---|---|---|
| players | `GET /players` | rows → `{id, name, last_played}` |
| sessions | `GET /sessions?limit=N` | `N=1` (newest, `id DESC`) for live detection |
| session detail | `GET /sessions/{id}` | `{session, matches, match_count}` |
| predict | `POST /elo/predict` | `{team1:[ids], team2:[ids], session_id?}` → `team1_win_prob`; public |
| create session | `POST /sessions` | `{team1:[{name,position}], team2:[…]}`, `position` = `defence`/`attack`; unknown names are created by the server |
| set lineup | `PUT /sessions/{id}/lineup` | same team body as above; no longer used by the UI |
| session ratings | `GET /sessions/{id}/ratings` | public; `{"<matchId>": [{match_id, player{id,name}, rating, rating_before}]}`; Elo change per player in Live |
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
- Terminal: half blocks `▀▄█`, quiet zone 4 modules. If the pane is too small, the QR tab shows the required size
  (`S.qrTooSmall`) and still shows the file paths.
- Files: `<qr_dir>/tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.png|.svg`. PNG = 8-bit grayscale, 8 px per module,
  4-module white quiet zone. SVG = printable with the mobile-card caption (team: `TFTIMER TEAM`, `<name> · Defense/Attack`, no team name; session: `TFTIMER SESSION` + both teams); PNG = QR only. `qr_dir` is created recursively.
  If writing fails, the QR is still shown with `S.qrSaveFailed`.

## Config

Config file: `$TFTIMER_TUI_CONFIG_FILE` → `$XDG_CONFIG_HOME/tftimer-tui/config.yaml` → `~/.config/tftimer-tui/config.yaml`.
Keys: `server` (default `https://tftimer.win`), `api_key`, `qr_dir` (default `$XDG_DATA_HOME/tftimer-tui/qr` →
`~/.local/share/tftimer-tui/qr`, `~` expanded). Env overrides: `TFTIMER_SERVER`, `TFTIMER_API_KEY`, `TFTIMER_QR_DIR`.
Sample: `config.example.yaml`.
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
  instead of a real terminal), `key()`/`K` key builders, `makeApp()`, fixtures `players`, `lastSession`.
- Codec parity: `test/teamCode.test.ts`, `test/sessionLink.test.ts` port the mobile app's vectors (diacritics, spaces,
  `:`, `&`, `+`, `"`, `'`, `(`, emoji).
- Tests never touch `https://tftimer.win`; the API tests use a fake `fetch`.
- E2E smoke (`npm run e2e`, NOT part of `npm test`): `scripts/e2e.mjs` bundles `test/e2e/mock.e2e.ts` and drives a real `App`
  + real `TftimerApi` against the mobile mock server (tabbed home → pick players → QR tabs → start session → Live → record, commit-then-timeout
  double-save guard → anonymous second app sees the live session → `u` refresh → end → anonymous app notices the end). Env: `TFTIMER_E2E_SERVER` (hostname must be `localhost`/`127.0.0.1`, else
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

## Decisions (history of v0.1.0 in the 2026-12-16 spec)

- Stack: TypeScript/Node, hand-rolled ANSI TUI cloned from jiratui (no TUI framework, no runtime deps).
- Shortcut suggested: `prefix+shift+t` → `community.tftimer.open-ui` (the user adds it to `~/.config/herdr/config.toml`).
- One tabbed view replaces Home / Picker / Teams. Player selection follows the mobile app. New session and Session QR need 4 players; the Team QR tabs need only their pair.
- Session QR only hands over players. The TUI does not follow a session started from a QR. No quit warning in Live.
- No match edit or delete (same as mobile). "Wrong result? Fix it in the web app."
- No camera, no QR scanning, no stats/admin/events, no `/teams/balance`.
- QR: `qrcode-generator` 2.0.4 (devDependency, bundled), level M, UTF-8 bytes. PNG written by hand with `zlib`.
- Copy follows the mobile app (`Team Red`, `Team Blue`, `Choose two players per team.`, `D = Defense · A = Attack`).
- Colours: Red `#ff6474`, Blue `#62aaff`; 256-colour fallback `204` / `75` when `COLORTERM` lacks truecolor/24bit.
- `qr_dir` comes only from env/config (the UI never changes it). Favorites are no longer used by the UI.
- Live = the newest session (`GET /sessions?limit=1`, id DESC) with `duration === "Ongoing"` AND started at most 6 h ago (owner decision 2026-12-17, mobile `staleAfter`). An unparsable start time counts as live.
- Live is server-driven: all server matches, Elo change per player (`GET /sessions/{id}/ratings`), win chance with the session id. Manual `u` refresh, no polling; `u` on a session that ended returns to New session with `S.liveEnded`. Works anonymously (reads are public).
- Writes (start, record, end) need a key; without one `S.keyNeeded` (worded for all writes) and no request.
- A refresh during a pending save retry keeps the known match ids, so the retry cannot duplicate a match.
- Ratings and predict errors are silent: deltas hidden, win chance `–`. A detection error at start-up shows the error and leaves a usable New session table.
- A session that is not 2 + 2 (1v1, 2v1) is shown read-only: names listed, `r` shows `S.liveNeedsTwoPerTeam`.
- Win chance: `POST /elo/predict` only, no local Elo fallback; unknown shows `–`. Live sends the live session's id.
- QR captions follow the mobile card: team = `TFTIMER TEAM` + `<name> · Defense/Attack` (no team name), session = `TFTIMER SESSION`. The QR shown is the one built at `⏎`; files are written once per `⏎`.
- `esc` outside search clears a non-empty filter.
- `favorites.ts` is kept but unwired; the old Home / Picker / Teams / QR / Live screens were deleted. Removed with them: favorites, recent tab, last lineup, add new player, shuffle, balance, switch roles, swap sides.
- `open-ui` always opens a new tab (jiratui style, no single-instance reuse) and renames pane and tab to `tftimer`.
- Design and plan (history): `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md`,
  `docs/superpowers/plans/2026-12-16-tftimer-tui.md`.

## Known gaps (deferred minors from the v0.1.0 reviews)

None blocks use; pick them up when touching the area.

- Layout: a pane shorter than the QR path tail still cuts paths; the SVG caption is not fitted to the image width. The Live record dialog / end prompt always stay visible (matches and the web-app hint shrink first).
- Dead domain code kept for now (builder call 2026-12-17, pending owner review; the removed features may return): since the home tabs, the lineup helpers (`selectedCount`, `swapSlots`, `shuffleLineup`, `switchRoles`, `swapSides`), the roster helpers (`needsAddRow`, `newPlayerFromQuery`, `addNewPlayer`), the balance helpers (`winChanceOf`, `candidateSplits`, `seedRoles`, `balanceLineup`) and `SessionService.setLineup` are only used by their tests.
- Copy outside `S`: API fallbacks `Invalid response from the server.` / `Request failed (HTTP n).`.
- Robustness: `loadConfig` can throw if the config path is unreadable/a directory; a server response of the wrong JSON shape surfaces as `TypeError` (→ `S.loadFailed`) instead of
  `ApiError`; `encodeURIComponent` throws on a name with a lone UTF-16 surrogate (Dart writes U+FFFD); a QR payload over
  capacity blanks the QR view with only `Couldn't load.`; `herdr` missing in `open-ui` exits silently with status 0;
  bare `catch` blocks in `src/session.ts` also swallow non-API errors.
- Tests: `test/support/fakeApi.ts` returns shared fixture objects (mutations leak between tests); no mapping tests for
  `sessions()` / `session()` / `setLineup()`; the app status-bar test says 80 cols but runs at 100;
  `scripts/test.mjs` may print a stale PASS line after a bundle failure (exit code is still 1).
- Not verified on hardware: scanning the terminal QR / printed PNG with the phone app (UTF-8 names), and a real Herdr run.

## Deferred

- End session with an optional session duration (`PATCH /sessions/{id}` `{duration}`) and a duration field when starting/ending; the backend already accepts it.

## Changelog

### 2026-12-17 esc fix

- `esc` did nothing in a real terminal (since v0.1.0): Node readline reports a lone ESC as `{name:"escape", meta:true}`
  and the screens ignore meta keys. `keyDecoder` (`src/term.ts`) now clears `meta` for `escape` (Alt+letter keeps it).
  Unit tests build keys with `K`/`key()` and bypass the decoder, so check real key paths with a pty run
  (`script -q -c "node dist/tui.js" /dev/null` with piped input).

### 2026-12-17 home tabs

- Tabbed home view (`HomeTabs`: New/Live session · Session QR · Team Red QR · Team Blue QR) replaces Home / Picker / Teams.
- Shared five-column player table with search over one selection (`PlayerTable`).
- Per-tab QR (`QrPanel`) with mobile-card captions (terminal and SVG): bold `TFTIMER TEAM` / `TFTIMER SESSION` title above the QR, name lines below, plus a gray scan hint in the terminal; PNG stays QR-only.
- Final-review fixes: status cleared on tab select / action; failed player load shows `S.playersFailed` and keeps its error; Live dialog always visible in short panes; compact tab labels < 64 cols; shorter help and `S.readOnly` footer; active Red/Blue tab keeps its colour; aligned Live columns; `qrTooSmall` includes the 3 frame rows; `Match n saved · This session has ended.`; Live clock only re-renders on tab 1.
- Live tab (`LivePanel`) detects any ongoing server session (newest, ≤ 6 h old), anonymous read, Elo change per player, server matches, `u` refresh; record and end need a key.
- Removed the old screens (`home`, `picker`, `teams`, `qr`, `live`), their tests and keys (favorites, recent, last lineup, add new player, shuffle, balance, switch roles, swap sides); `favorites.ts` kept but unwired.
- New API call `GET /sessions/{id}/ratings`; `domain/liveSession.ts`, `ui/qrContent.ts`.
- E2E smoke rewritten for the tabbed flow (ran against the local mock server on 2026-12-17: `e2e ok`).
- AGENTS.md owner decisions updated; branch `feat/home-tabs`.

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
