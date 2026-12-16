# TFTimer TUI

A terminal UI and [Herdr](https://herdr.dev) plugin (`community.tftimer`) for the
[TFTimer](https://tftimer.win) foosball app. One tabbed screen: you pick the players once, and the tabs use that selection.

1. **New session / Live session**: start a session with the 4 picked players, or, when a session is already running on the server, show it live (matches, Elo change per player, win chance) and record results.
2. **Session QR**: a QR code that people scan with the TFTimer mobile app.
3. **Team Red QR** and 4. **Team Blue QR**: a team QR for the mobile app.

QR codes are drawn in the terminal and saved as `.png` and printable `.svg` files; the paths are shown on screen.

The player table has five columns (Red Defense, Red Attack, name, Blue Attack, Blue Defense), search, and the same slot rules as the mobile app.

## Install

Requires Node.js ≥ 18 and Linux or macOS (WSL works). The bundle has no runtime dependencies.

```bash
npm ci
npm run build        # writes dist/tui.js and dist/action-open-ui.js
```

### As a Herdr plugin

The plugin manifest is `herdr-plugin.toml`. Its `[[build]]` steps run `npm ci` and `npm run build`, the
`open-ui` action opens the `ui` pane (`node dist/tui.js`) in a tab.

Suggested keybinding, to add to `~/.config/herdr/config.toml`:

```toml
[[keys.command]]
key = "prefix+shift+t"
type = "plugin_action"
command = "community.tftimer.open-ui"
description = "open TFTimer"
```

### Standalone

```bash
node dist/tui.js
```

## Configuration

Config file, first match wins:

1. `$TFTIMER_TUI_CONFIG_FILE`
2. `$XDG_CONFIG_HOME/tftimer-tui/config.yaml`
3. `~/.config/tftimer-tui/config.yaml`

Copy `config.example.yaml` to get started. It is a flat `key: value` file.

| Key | Env override | Default | Meaning |
|---|---|---|---|
| `server` | `TFTIMER_SERVER` | `https://tftimer.win` | API base URL |
| `api_key` | `TFTIMER_API_KEY` | none | `tft_…` key from the web app. Needed only to start a session, record results or end a session. Never logged or shown. |
| `qr_dir` | `TFTIMER_QR_DIR` | `$XDG_DATA_HOME/tftimer-tui/qr` → `~/.local/share/tftimer-tui/qr` | Where QR files are saved. `~` is expanded, and the directory is created if missing. |

Without an API key the QR tabs and the Live view work anonymously (the live session is public). A key is needed to start sessions, record results and end sessions; the UI tells you so.

## QR files

Each QR is saved as two files in `qr_dir`:

```
tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.png
tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.svg
```

The PNG is 8 px per module with a white quiet zone. The SVG is printable and carries the caption of the mobile QR card: `TFTIMER TEAM` with `<name> · Defense` / `<name> · Attack` (no team name), or `TFTIMER SESSION` with both teams. The PNG is the QR only. If the files cannot be written, the QR is still shown with the error.

QR payloads match the mobile app byte for byte:

- Team: `tftimer-team:1:{"p":[{"id":<D id>,"n":"<D name>","r":"D"},{"id":<A id>,"n":"<A name>","r":"A"}]}`
- Session: `tftimer://app/new-session?v=1&rd=<id>:<name>&ra=…&ba=…&bd=…` (empty slots are omitted)

The QR is error-correction level M and uses UTF-8 bytes. Player names with diacritics or emoji work.
The QR view asks you to enlarge the terminal if the code does not fit.

## Keys

`ctrl+c` always quits, even while loading.

**Layout:** tab bar `1 New session · 2 Session QR · 3 Team Red QR · 4 Team Blue QR` (tab 1 reads `Live session` while a session is live), then the player table or the tab content, and a footer with the selected players.

**Global (not while searching)**
- `1`-`4` choose a tab · `h`/`l` previous/next tab · `tab` next tab (the footer help lists only `1-4`) · `q` quit

**Player table** (tab 1 without a live session, and the QR tabs before a QR is shown)
- `j`/`↓`, `k`/`↑` move · `a` Red Defense · `s` Red Attack · `d` Blue Attack · `f` Blue Defense (same slot again clears it)
- `/` search · `esc` clears a filter · `⏎` runs the tab action · `u` (tab 1) refreshes / re-detects the live session
- Tab 1 `⏎` starts a session and needs 4 players and an API key. Session QR needs 4 players. Team QR tabs need only their pair of players.

**Search**
- Type to filter (digits, `h`, `l`, `q` go to the query, they never switch tabs or quit; `tab` is ignored) · `⏎` done · `esc` clears

**QR tab** (QR shown)
- `esc` back to the table · `1`-`4` / `h`/`l` / `tab` switch tab · `q` quit. The files are written once per `⏎`.

**Live** (tab 1 with a live session)
- `r` record result · `e` end session (asks `y`/`n`) · `u` refresh · `1`-`4` / `h`/`l` / `tab` switch tab · `q` quit
- There is no automatic polling; press `u` to refresh. A session that is not 2 + 2 is shown read-only.
- Matches cannot be edited or deleted here. Fix a wrong result in the web app.

**Record dialog**
- `0`-`9` scores · `tab` next field · `⏎` save · `esc` cancel

A session counts as live when it is the newest on the server, ongoing, and started at most 6 hours ago.

## Development

```bash
npm run typecheck    # tsc --noEmit
npm test             # all test/*.test.ts (esbuild bundle + node:assert)
npm test -- homeTabs # one file: PASS homeTabs.test.ts
npm run build        # bundle into dist/
npm run dev          # node dist/tui.js
```

Never point tests or development at `https://tftimer.win`. Use the fake fetch in tests, or the
mobile app's mock server (`~/git/tftimer-mobile/tool/mock_server`, port 8787). Keys come only from env
variables:

```bash
cd ~/git/tftimer-mobile
TFT_MOCK_USER_KEY=tft_mock_$(openssl rand -hex 8) \
TFT_MOCK_ADMIN_KEY=tft_mock_$(openssl rand -hex 8) \
TFT_MOCK_EVENT_KEY=tft_mock_$(openssl rand -hex 8) \
dart run tool/mock_server/bin/mock_server.dart

cd ~/git/tftimer-tui
TFTIMER_SERVER=http://localhost:8787 TFTIMER_API_KEY=<the TFT_MOCK_USER_KEY value> node dist/tui.js
```

`npm run e2e` runs an end-to-end smoke test (`scripts/e2e.mjs`) against the mock server: tabbed home, pick players, QR tabs, start a session, record a result, commit-then-timeout double-save guard, an anonymous second app that sees the live session, `u` refresh, end session. It needs `TFTIMER_E2E_SERVER` (a `localhost` URL) and `TFTIMER_E2E_KEY` (the mock user key) and is not part of `npm test`.

## Docs

- Design: `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md`
- Plan: `docs/superpowers/plans/2026-12-16-tftimer-tui.md`
- Home tabs design: `docs/superpowers/specs/2026-12-17-home-tabs-design.md`
- Project handoff and changelog: `CONTEXT.md`
