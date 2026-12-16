# AGENTS.md

- Always read `CONTEXT.md` first. It describes the project, the module map, the commands and the decisions.
- When asked to make a change, update `CONTEXT.md`: add the change to its `## Changelog` and record any new facts (API behaviour, file locations, decisions).
- Never write to `https://tftimer.win` from tests or development (no POST/PUT/PATCH/DELETE). Use an injected fake `fetch` / `FakeApi` in tests, or the mobile mock server `~/git/tftimer-mobile/tool/mock_server` on `http://localhost:8787`.
- No secrets in code, fixtures, docs or logs. API keys come from env vars or the user's config file, are never printed, and never appear in error messages. Use `tft_…` placeholders in docs.
- All user-visible copy lives in `src/strings.ts` (`S`). Follow the mobile app's wording.
- Owner decisions, do not change without asking: no match edit or delete; New session and Session QR need 4 players, the Team QR tabs need only their pair; Live quits without a warning; QR payload formats match the mobile codecs byte for byte.
- TDD: write the failing test first. Before each commit run `npm run typecheck` (no errors) and `npm test` (all PASS). TypeScript is strict (`noUnusedLocals`, `noUnusedParameters`).
- Do not use python.
- Ask before any destructive operation (`rm`, `git reset --hard`, branch deletion, rewriting history).
- Work on a feature branch (currently `feat/home-tabs`). Never commit to `master`/`main`. Never push or merge without the user's consent.
- Commit only the files you changed (`git add -- <paths>`), never `git add -A`.
