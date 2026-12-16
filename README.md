# TFTimer TUI

A terminal UI and [Herdr](https://herdr.dev) plugin (`community.tftimer`) for the
[TFTimer](https://tftimer.win) foosball app. Before a game you pick 4 players, then either:

- show a **Team QR** (Red or Blue) or a **Session QR** that people scan with the TFTimer mobile app, or
- **start a session** in the TUI and record match results there.

QR codes are drawn in the terminal and saved as `.png` and printable `.svg` files; the paths are shown on screen.

Player selection works like the mobile app: search, Recent and Favorites tabs, 4 slots
(Red Defense, Red Attack, Blue Attack, Blue Defense), "Use last lineup" and "+ Add as new player".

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
| `api_key` | `TFTIMER_API_KEY` | none | `tft_…` key from the web app. Needed only to start a session or record results. Never logged or shown. |
| `qr_dir` | `TFTIMER_QR_DIR` | `$XDG_DATA_HOME/tftimer-tui/qr` → `~/.local/share/tftimer-tui/qr` | Where QR files are saved. `~` is expanded, and the directory is created if missing. |

Favorites are stored in `<config dir>/favorites.json` (a JSON array of player ids).

Without an API key the QR features still work. The UI tells you that a key is needed to start a session.

## QR files

Each QR is saved as two files in `qr_dir`:

```
tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.png
tftimer-<team|session>-<name slugs>-<yyyymmdd-HHMMSS>.svg
```

The PNG is 8 px per module with a white quiet zone. The SVG is printable and has the player names and
roles as a caption. If the files cannot be written, the QR is still shown with the error.

QR payloads match the mobile app byte for byte:

- Team: `tftimer-team:1:{"p":[{"id":<D id>,"n":"<D name>","r":"D"},{"id":<A id>,"n":"<A name>","r":"A"}]}`
- Session: `tftimer://app/new-session?v=1&rd=<id>:<name>&ra=…&ba=…&bd=…` (empty slots are omitted)

The QR is error-correction level M and uses UTF-8 bytes. Player names with diacritics or emoji work.
The QR view asks you to enlarge the terminal if the code does not fit.

## Keys

Global: `ctrl+c` always quits, even while loading.

**Home**
- `j`/`↓`, `k`/`↑` move · `⏎` choose · `q` quit

**Picker** (player selection)
- `j`/`↓`, `k`/`↑` move · `a` Red Defense · `s` Red Attack · `d` Blue Attack · `f` Blue Defense (press again to clear)
- `/` search (type to filter, `⏎`/`esc` done) · `tab` Recent/Favorites · `*` favorite · `l` last lineup · `n` add new player
- `⏎` continue (only with all 4 slots filled) · `esc` back · `q` quit

**Teams**
- `a`/`s`/`d`/`f` pick a slot, then another slot to swap · `x` shuffle · `b` balance
- `⏎` start session · `r` Red QR · `u` Blue QR · `o` Session QR · `c` change players · `esc` back · `q` quit

**QR view**
- `r` Red QR · `u` Blue QR · `o` Session QR · `esc` back · `q` quit

**Live** (session in progress)
- `m` record result, then `0`-`9` scores, `tab` next field, `⏎` save, `esc` cancel
- `w` switch roles · `x` swap sides · `e` end session (asks `y`/`n`) · `q` quit
- Matches cannot be edited or deleted here. Fix a wrong result in the web app.

## Development

```bash
npm run typecheck    # tsc --noEmit
npm test             # all test/*.test.ts (esbuild bundle + node:assert)
npm test -- picker   # one file: PASS picker.test.ts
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

`npm run e2e` runs an end-to-end smoke test (`scripts/e2e.mjs`) against the mock server. It needs `TFTIMER_E2E_SERVER` (a `localhost` URL) and `TFTIMER_E2E_KEY` (the mock user key) and is not part of `npm test`.

## Docs

- Design: `docs/superpowers/specs/2026-12-16-tftimer-tui-design.md`
- Plan: `docs/superpowers/plans/2026-12-16-tftimer-tui.md`
- Project handoff and changelog: `CONTEXT.md`
