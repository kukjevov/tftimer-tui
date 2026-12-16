# Home tabs redesign — design

Status: approved by the owner on 2026-12-17. Branch `feat/home-tabs`.

## Intent

Starting a session and generating a QR code share the same second step: choosing the four players.
Replace the Home menu → Picker → Teams → QR/Live flow with a single tabbed home view, so the user
picks players once and acts from any tab. The Live view becomes a read-mostly session dashboard that
also works for anonymous users and for sessions started elsewhere (mobile, web).

## Goals

- One screen, four tabs, one shared player selection (switching tabs never resets it).
- Writes (start session, record match, end session) only with an API key; everything else anonymous.
- Live tab shows any ongoing server session, including one started elsewhere, with manual refresh.
- QR views carry a human-readable caption (team / session players), mobile-card style.

## Non-goals

- No Teams screen features (swap, shuffle, balance), no Favorites, no Last lineup, no Add new player,
  no Live switch roles / swap sides. (Removed "for now"; domain code may stay if still used.)
- No session duration on end yet (see Deferred).
- No change of QR payloads (byte-for-byte as the mobile codecs). No match edit/delete.
- No auto-polling of the live session.

## Layout and keys

### Tab bar (top row)

`1 New session` (label `1 Live session` while a session is live) · `2 Session QR` · `3 Team Red QR` ·
`4 Team Blue QR`. Active tab highlighted; Red/Blue tab labels in team colours.

Global keys (outside search and dialogs): `1`–`4` select tab; `h` previous tab, `l` next tab (no
wrap); `tab` next tab, cycling; `q` quit. `ctrl+c` always quits. While search is active or a dialog
is open, printable keys (including digits, `h`, `l`, `q`) go to the input.

### Player table (tab 1 when nothing is live, tabs 2–4; one shared state)

Centered table, five columns, one row per player:

```
  RD  RA  Player          BA  BD
  ●       Alice
              Bob          ●
```

Column 1 = selected as Red Defense, 2 = Red Attack, 3 = name, 4 = Blue Attack, 5 = Blue Defense.
Marks in team colours; header uses the existing role abbreviations; cursor row highlighted; list
scrolls with the cursor.

- `j`/`k`, `↓`/`↑` move the cursor.
- `a` `s` `d` `f` assign the cursor player to RD / RA / BA / BD (existing `assign` rules: same slot
  again clears, an already-placed player moves/swaps as the mobile app).
- `/` starts search: typing edits the query and filters the list; `esc` clears the query and stays
  in search; `⏎` leaves search keeping the filter. Paste appends to the query (control chars stripped).
- `⏎` (outside search) confirms the tab action:
  - Tab 1: needs an API key (else `S.keyNeeded`, no request) and 4 players → start session → tab 1
    becomes Live.
  - Tab 2: Session QR, needs 4 players with server ids.
  - Tab 3: Team Red QR, needs RD + RA with ids. Tab 4: Team Blue QR, needs BA + BD with ids.
  - A missing player / id shows the existing messages in the status bar.
- QR display replaces the table inside that tab (per-tab state, kept when switching tabs). `esc`
  returns to the table with the selection kept. Files (PNG + SVG) are written once per `⏎`, never on
  tab switch or re-render.

### QR captions (terminal view and SVG; PNG stays QR-only)

- Team (as the mobile card): `TFTIMER TEAM`, then `<name> · Defense`, `<name> · Attack`.
- Session (new, same style): `TFTIMER SESSION`, then `Team Red`: `<name> · Defense`, `<name> · Attack`,
  then `Team Blue`: `<name> · Attack`, `<name> · Defense` (team lines in team colours in the terminal).
- Payloads unchanged. Saved file paths still shown under the QR.

### Live tab (tab 1 when the newest server session is not ended)

- Detection: on start and on `u`, read the newest session (`GET /sessions?limit=1`); if it is not
  ended, load it (`GET /sessions/{id}`) and show Live. Works anonymously.
- Shows: session number and clock; lineup (Red D/A, Blue A/D) with each player's session Elo change
  (`+1.2` / `−1.2` / `0.0`, U+2212 minus, from `GET /sessions/{id}/ratings`, computed as the mobile
  `sessionEloDeltas`: per player, last match `rating` − first match `rating_before`; hidden when no
  finished match); win chance `Team Red NN % : MM % Team Blue` (`POST /elo/predict` with session id,
  `–` when unknown); all matches of the session from the server, newest first (number, pairs, score).
- Keys: `r` record result (key needed); `e` end session with `y`/`n` confirm (key needed), afterwards
  tab 1 becomes New session; `u` refresh (session, matches, ratings, win chance; on New session it
  re-detects a session started elsewhere). Without a key, `r`/`e` show `S.keyNeeded`.
- Record dialog: two fields `Team Red` / `Team Blue`, digits only (0–99), `tab` switches field,
  backspace, `⏎` saves (existing double-save guard), `esc` cancels. Only the two numbers.
- Live quits without a warning (owner decision unchanged).

## Removed

Home menu screen, Teams screen, Picker as a separate screen, keys `m`, `w`, `x`, `b`, `c`, `n`, `l`
(last lineup), `*`, Recent/Favorites `tab`, QR `r`/`u`/`o`. Obsolete screen files and their tests
are deleted (recoverable from git); domain modules stay only while used.

## Changed owner decisions

- "The Picker continues only with 4 players" → tab 1 and tab 2 need 4 players; Team QR tabs need only
  their pair.
- Branch for this work: `feat/home-tabs` (AGENTS.md mentions `feat/v1`, which no longer exists).

## Deferred (note in CONTEXT.md)

- End session with an optional session duration (`PATCH /sessions/{id}` `{duration}`), and a duration
  field when starting/ending; the backend already accepts it.

## Approaches

1. **Single `HomeScreen` with tab state and sub-views (chosen)**: one screen owns tabs, shared
   draft and per-tab QR state; Live and QR rendering reused as components. Matches "one view".
2. Keep separate screens and draw a tab bar on each: less rewrite but tab switching must sync
   state across screens and the Picker/Teams flow leaks back in.
3. Generic tab framework in `App`: more abstraction than four tabs need.

## Left to the builder

File split inside `src/ui/`, exact copy in `S` (following mobile wording), how ratings are typed in
`api.ts`, scrolling details, test structure. Update README, CONTEXT.md, AGENTS.md and the e2e smoke.
