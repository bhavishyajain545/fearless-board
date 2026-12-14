# Coding guidelines

## Project

Fearless Board is a static, series-aware League of Legends draft desk for coaching staff. It tracks picks and bans across a series, applies Fearless rules, summarizes opponent tendencies, and provides explainable draft suggestions and a shareable prep sheet. The app uses fixed formulas, not an LLM or remote service.

## Repository layout

- `src/engine/`: draft rules and series state (`draft.ts`), aggregation (`aggregate.ts`), statistics/views (`stats.ts`), suggestions (`recommend.ts`), prep sheets (`prep.ts`), and shared types.
- `src/ui/`: React interface components; `App.tsx`, `store.ts`, `main.tsx`, and `index.css` compose the app and styling.
- `pipeline/`: Python GRID-feed extraction, role inference, and role-inference tests.
- `scripts/`: TypeScript count-building and draft-lean backtest tools; `deploy-pages.sh` deploys the static site.
- `public/data/`: shipped counts-only statistics (`stats.json`). `docs/`: screenshots. `demo/`: video-recording scripts.
- `tests/`: Vitest unit tests and invented fixtures. `e2e/`: Playwright browser journeys and supporting inspection/performance scripts.
- `.github/workflows/ci.yml`: CI commands. Root configs: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, and `playwright.config.ts`.
- `dist/`, `node_modules/`, and `test-results/` are generated/dependency/test output, not source. `data-local/` is ignored local pipeline output; do not inspect, copy, or commit it.

## Install, check, test, build, run

Use Node.js 22 or newer. From the repository root:

```sh
npm ci                         # reproducible install used by CI (README also documents npm install)
npx tsc --noEmit               # standalone type-check; no dedicated typecheck script exists
npm test                       # Vitest: tests/**/*.test.ts
npm run build                  # tsc --noEmit && vite build
npx playwright install chromium # once, if the local Playwright browser is not installed
npm run e2e                    # Playwright: e2e/
npm run dev                    # local Vite development server
```

`npm run build` includes type-checking. Run it before `npm run e2e`: by default Playwright starts `npm run preview` on port 4173 and tests the built `dist/` app. With `BASE_URL` set, Playwright targets that URL and does not start the preview server. CI installs Chromium with `npx playwright install --with-deps chromium` before e2e.

## Data pipeline and licensing

- Licensed GRID match feeds are provided for the hackathon only. Keep the source clone outside this repository; never commit or publish licensed feeds, per-game extracts, drafts, or other reconstructable match data. `.gitignore` blocks the local data directory, source clone name, and raw-data extensions; do not rely on ignore rules as permission to add data.
- `pipeline/extract.py` reads the local clone (`STL_DATA_DIR` or its documented default), extracts valid games/objectives, infers roles, and writes ignored local intermediates. Role order is inferred because the feed does not consistently encode it (`pipeline/roles.py`).
- `scripts/build-stats.ts` aggregates those records into counts-only `public/data/stats.json`; the shipped aggregate contains no per-game draft or series records. `scripts/backtest*.ts` evaluates the experimental draft lean using local records.
- Rebuild steps documented in `README.md`: `npm run data:extract`, `npm run data:stats`, and `npm run data:backtest`; extraction needs Python 3.14+ or `zstandard` on older Python. Pipeline role tests: `python -m unittest discover pipeline` (CI uses Python 3.13 for these tests).
- Tests must continue using invented teams/champions and synthetic games, not licensed match data. Preserve `tests/stats.test.ts`'s check that aggregates cannot reconstruct game/series data.

## Code and test conventions

- TypeScript is strict: keep `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, and `noEmit` satisfied. Use explicit domain types and string unions from `src/engine/types.ts`; follow the existing named exports and camelCase functions/variables, PascalCase types/components, and uppercase constants.
- Keep draft/statistics/recommendation logic in framework-independent `src/engine/` functions. Prefer clear inputs and returned values over UI side effects; keep React rendering, hooks, event handling, and presentation in `src/ui/`.
- Suggestions return typed reasons (`text` plus `good`/`warn`/`info` tone). Make evidence legible: include numerator and denominator/sample size where relevant, and retain caveats for small samples (win rates are shrunk toward 50%). UI currently displays up to four reasons per suggestion and notes the small-sample adjustment; do not turn evidence into unsupported certainty.
- Vitest uses `describe`/`it`/`expect`, focused behavior and edge-case assertions, and reusable synthetic data from `tests/fixtures.ts`. Keep fixtures deterministic and fictional; test both expected outcomes and unavailable/invalid cases.
- Playwright tests in `e2e/` cover user-visible workflows against the built app. Prefer accessible labels/roles and stable `data-testid`/data attributes; assert visible behavior, state changes, and absence of browser errors rather than internal implementation.
- Python pipeline tests use `unittest` with seeded synthetic input. Add or update them when role inference or extraction behavior changes.

## Before declaring a change finished

- Run `npm test`, `npx tsc --noEmit`, and `npm run build` for functional TypeScript changes; run `npm run e2e` after the build for affected app flows.
- If `pipeline/` changes, run `python -m unittest discover pipeline`; verify the pipeline still emits only aggregate public statistics.
- Review the diff for scope, generated files, secrets, and licensed/raw match data. Never include local match records, even if an ignore rule is missing or bypassed.
- For UI changes, confirm the relevant screen still communicates whose turn it is, availability/reasons, and meaningful sample sizes; for statistical changes, check empty/small samples and preserve the documented limits in `METHODOLOGY.md`.