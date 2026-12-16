# tftimer-tui — design

Date: 2026-12-16 · Status: approved by owner, builder check done

## Intent / why

The owner sits at a desk running Herdr (terminal multiplexer). Before a table-football (foosball) game he
wants to get 4 players ready fast **from the terminal**, then either:

1. show a **QR code** that people at the table scan with the TFTimer mobile app
   (a *team* card or a *new-session link*). The phone then starts the session. The TUI does not own
   or follow that session. A QR only hands over the lineup.
2. **start the session in the TUI** and record match results there.

QR codes are drawn in the terminal **and** saved as image files so they can be downloaded and printed.
The UI shows the file path.

## Context (sibling projects)

- `~/git/tftimer`: backend (Rust/Actix, prod `https://tftimer.win`). REST, `Authorization: Bearer tft_…`.
  All GETs are public, `POST /elo/predict` is public, every other write needs a key.
- `~/git/tftimer-mobile`: Flutter app. This is the **behaviour contract** for player selection and the QR formats.
  It has a mock server at `tool/mock_server` (Dart, port 8787, env `TFT_MOCK_USER_KEY|ADMIN_KEY|EVENT_KEY`).
- `~/git/pi/pi-herdr-plugin-jiratui`: Herdr plugin template (TS → esbuild bundle, hand-rolled ANSI TUI,
  `herdr-plugin.toml` + action `open-ui` + suggested `[[keys.command]]`).

## Goals

- A Herdr plugin `community.tftimer` with a pane `ui` (placement `tab`) and an action `open-ui`. The suggested binding is
  `prefix+shift+t` (the owner adds it to `~/.config/herdr/config.toml`). It also runs standalone: `node dist/tui.js`.
- **Player selection like the mobile app:** search by name, Recent tab (order of `last_played` from `GET /players`,
  newest first) and Favorites tab (local file), 4 slots
  `Red Defense, Red Attack, Blue Attack, Blue Defense` (team1 = Red, team2 = Blue). The UI assigns a player to a slot,
  and assigning a player who already sits in another slot moves them (a player is never in two slots). There are also
  "Use last lineup" (from the newest session in `GET /sessions?limit=1`), "+ Add "X" as new player" (the name is only
  sent when a session starts, because the server creates unknown names), and the counter "N selected".
- **Set teams:** swap any two slots, Shuffle, Balance (try the 3 possible splits with `POST /elo/predict` and pick the
  one closest to 50 %, keeping D/A from the slot positions), and show the win chance for Red vs Blue
  (`POST /elo/predict` with ids; "–" when it is unknown, for example for new players).
- **Team QR:** for Red or Blue (needs both players of that team, existing ids). Payload exactly as in the mobile app:
  `tftimer-team:1:` + `{"p":[{"id":2,"n":"Roman","r":"D"},{"id":5,"n":"Buko","r":"A"}]}`
  (exactly 2 entries, one D one A, positive distinct ids; see `tftimer-mobile/lib/domain/team_code.dart`).
- **Session QR:** `tftimer://app/new-session?v=1&rd=<id>:<urlenc name>&ra=…&ba=…&bd=…`
  (any subset of filled slots with existing ids, at least 1; see `tftimer-mobile/lib/domain/session_link.dart`).
  The encoding must match the app's parser byte for byte, so it is checked by tests ported from the app's tests.
- **QR output:** rendered in the terminal with Unicode half blocks (`▀▄█`), with a quiet zone, scannable from the screen.
  It is also saved to `<qr_dir>/tftimer-<kind>-<names>-<yyyymmdd-HHMMSS>.png` (scaled modules, white quiet zone)
  plus a printable `.svg` with the same QR and the player names/roles as a caption. Both paths are shown under
  the QR.
- **Start session in TUI:** `POST /sessions` `{team1:[{name,position}],team2:[…]}` with positions
  `defence`/`attack` from the slots. Then the **Live** view shows the session id, elapsed time (client-side from
  `started_at`), the lineup with win chance, and the list of matches recorded in this TUI run.
  - **Record match:** two scores 0–99, winner derived (higher wins, equal = draw → `winner` omitted). Saved
    immediately with **no confirmation** via `POST /sessions/{id}/matches` `{team1,team2,score:{team1,team2},winner}`.
    The message is "Match N saved".
  - **Switch roles / swap sides:** change the lineup → `PUT /sessions/{id}/lineup`.
  - **End session:** `PATCH /sessions/{id}` `{}` (the server computes the duration). Ask "End session?" before doing it.
  - **No match edit/delete** (same as the mobile app's owner decision). The message is "Wrong result? Fix it in the web app."
- **Config:** `$TFTIMER_TUI_CONFIG_FILE` → `$XDG_CONFIG_HOME/tftimer-tui/config.yaml` → `~/.config/tftimer-tui/config.yaml`.
  The keys are `server` (default `https://tftimer.win`), `api_key` and `qr_dir` (default `$XDG_DATA_HOME/tftimer-tui/qr` →
  `~/.local/share/tftimer-tui/qr`). Env vars override: `TFTIMER_SERVER`, `TFTIMER_API_KEY`, `TFTIMER_QR_DIR`.
  The key is only needed for starting/recording. Without it the QR features still work and the UI tells the user
  that a key is needed to start a session. The key is never logged or printed.

## Decided after builder check (owner)

- **Picker always needs 4 players** (as in the mobile app): `⏎`/Continue is enabled only when all 4 slots are filled. Team QR and Session QR therefore always have a full lineup (still validated: ids must exist, so a player that is only added as new and not yet created blocks QR with a message).
- **Quitting from Live does nothing special:** no warning and no resume. A session left open is finished in the web/mobile app.

## Non-goals

- Owning or following a session started from a QR. Match edit/delete. Stats screens. Admin features. Events.
  Scanning QR codes. Camera. Teams-balance endpoint (`/teams/balance`).

## Anti-goals (failure even if it "works")

- QR payloads that the mobile app rejects. Any write to `https://tftimer.win` from tests or development.
- A broken terminal after exit or crash (raw mode and alt screen must always be restored).
- Secrets in the repo, fixtures or logs.

## Constraints

- Zero **runtime** dependencies after bundling (esbuild). Small dev-time libs bundled into `dist` are OK.
- Node ≥ 18 (global `fetch`, `zlib` for PNG). Linux in WSL.
- Development and tests run against the mobile repo's mock server or a mocked `fetch`, never production writes.
- Conventions copied from jiratui: strict TS, `src/term.ts` render diff, `App` class with view enum, key router,
  loading guard, coalesced render, tests = esbuild-bundled `dist/test/*.test.mjs` run by a glob loop.

## Approaches considered

1. **TypeScript/Node, hand-rolled ANSI TUI cloned from jiratui** (picked). It matches the owner's existing Herdr plugins,
   has no runtime deps, and the herdr action/pane plumbing is proven. Cost: more TUI code by hand.
2. TS + a TUI framework (Ink/blessed). Less layout code, but adds runtime deps and React-in-terminal weight, and it does
   not fit the sibling plugins.
3. Dart CLI reusing the mobile app's domain code (team_code, session_link). The codecs are guaranteed to match, but there
   is no TUI ecosystem for it, it differs from the Herdr plugins, and Dart is heavy to install for a plugin.
   We get codec parity instead by porting the app's unit-test vectors.

## Decided by owner

- New sibling repo `~/git/tftimer-tui`, a Herdr plugin opened on a shortcut, inspired by jiratui.
- Player selection similar to the mobile app. Team QR + session QR. Start a session and record matches in the TUI.
- A session QR only hands over players. There is no session ownership or sync.
- QR is rendered in the terminal **and** saved to a file whose path is shown (for download/print).

## Picker keys and slot logic (owner)

- `j` / `↓` move down and `k` / `↑` move up in the player list.
- Assign the highlighted player: `a` Red Defense, `s` Red Attack, `d` Blue Attack, `f` Blue Defense.
- Swap rule, the same as mobile `LineupDraftController.assign(p, slot)` (`tftimer-mobile/lib/features/lineup/lineup_draft.dart`):
  - If `p` is already in slot `prev` ≠ `slot`, the current occupant of `slot` moves to `prev` (swap; `prev` becomes empty if `slot` was empty).
  - If `prev == slot`, the slot is cleared (toggle off).
  - If `p` is not placed yet, `p` replaces whoever is in `slot`.
  - Port the mobile unit tests for `assign`.
- Search mode: `/` focuses the search field. Typed letters go to the query (so a/s/d/f/j/k are not commands while typing). `⏎` or `esc` leaves search mode and keeps the filter. `esc` with an empty query in normal mode goes back.
- Other picker keys (builder's call): `tab` toggles Recent/Favorites, `*` toggles favourite, `l` loads the last lineup, `n` adds the search text as a new player, `⏎` continues (only with 4 players), `esc` goes back, `q` quits.
- Teams screen (builder's call): `a/s/d/f` select a slot, and selecting a second slot swaps the two (like tapping two jerseys on mobile). `x` shuffles, `b` balances, then action keys: `⏎` start session, `r` Red QR, `u` Blue QR, `o` Session QR, `c` change players.

## Builder's calls (marked as mine, owner may override)

- Stack (approach 1). Shortcut `prefix+shift+t`. Plugin id `community.tftimer`.
- QR encoder: the npm `qrcode-generator` (MIT, no deps) bundled, error-correction level M.
  PNG written by hand with `zlib` (8-bit grayscale). SVG with the names caption for printing.
- Screens: **Home** (Start session · Team QR · Session QR · quit) → **Picker** → **Teams** (swap/shuffle/balance,
  win chance; actions: Start session / Red QR / Blue QR / Session QR) → **QR view** or **Live**.
  Home's three entries all go to Picker and only change the default action offered on Teams.
- Favorites are stored in `~/.config/tftimer-tui/favorites.json`. `qr_dir` comes only from env/config (the UI never changes it).
- Copy follows the mobile app's wording where it exists (Team Red / Team Blue, "Choose two players per team.",
  "D = Defense · A = Attack").
- Double-save guard as in the mobile app: on a timeout of `POST …/matches` or `POST /sessions`, check
  `GET /sessions/{id}` / the newest session before retrying.

## Left to the builder

Exact layout and colours (Red `#ff6474`, Blue `#62aaff` as 24-bit ANSI with a 256-colour fallback), module scale of the
PNG, help bar wording, and the internal module split.
