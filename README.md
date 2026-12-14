# Fearless Board

A series-aware draft desk for League of Legends coaching staff. It replaces the Fearless Draft spreadsheet: it tracks every pick and ban across a best-of-3 or best-of-5, locks the champions that Fearless has burned, shows what the opponent still has left in each role, and suggests bans and picks with the numbers behind each suggestion. One click turns the whole thing into a prep sheet you can print or paste.

**Live demo:** https://bhavishyajain545.github.io/fearless-board/

![Game 2 of a series: ten champions burned, the opponent's pools updated](docs/game2.png)

Entry for [Cloud9 x JetBrains: Sky's The Limit 2026](https://cloud9.devpost.com/), Category 2 (League of Legends: Macro Scouting & Draft Management System), following the "Modular Draft Organizer supporting Fearless Draft rules" blueprint.

## What it does

| A coach asks | Where the answer is |
| --- | --- |
| Which champions are gone, and who burned them? | The grid greys them out with the game number (`G1`, `G2`); the Fearless tracker lists them per game. |
| What does the opponent still have in each role? | **Pools**: each role's most-played champions with games and win-loss; burned ones are struck through. The tracker counts "comfort picks still open" for both teams. |
| What pick and ban tendencies repeat for this opponent? | **Bans**: what they ban (and how often in the first phase), what other teams ban against them, their first picks when they draft first. |
| How does their draft change in games 3, 4 and 5? | **Series shift**: champions they reach for more often late in a series than in games 1 and 2. And, live, the predictions use only what is still available. |
| We have First Selection: side or draft position? | **First Selection planner** (before each game's draft): blue side, red side, draft first and draft second, each with both teams' records, a lean only when the records clearly separate the options, and the first picks each order leaves open. |
| What should we ban or pick right now? | **Suggestions**: a ranked list for the current step, each with its reasons and sample sizes. When it is the opponent's turn, the same panel shows what they are likely to do. |
| Only the current patches? | **Patch filter**: limits both teams and the league numbers to recent patch ranges; every panel says which patches it used. |
| What do I hand to the players? | **Prep sheet**: ban plan for the next game, their pools, bans, series shift, macro context, the series so far and your notes. Print it, save it as PDF, or copy it as Markdown. |

Built for use during a draft:

- one click (or `/`, type, `Enter`) locks a champion into the current step; `Ctrl+Z` undoes it;
- the board always says whose turn it is and which step of the 20 it is;
- it follows the 2026 First Selection rule: each game records your side and who drafts first, and either can be swapped;
- the series is saved in the browser as you go, and can be saved to a file and loaded on another machine;
- Hard Fearless (the current professional rule), Soft Fearless and no Fearless are supported, for best-of-1, 3 and 5;
- editing an earlier game after later ones were drafted raises a warning that names the conflict;
- a champion the data does not know yet (a new release) can be added from the search box.

## The data

The statistics come from the official GRID esports data provided to hackathon participants: 1,697 professional games (728 series) from 15 January 2025 to 12 October 2026, across LCK, LEC, LTA North and South, and LCS, including every Cloud9 game.

That data is licensed for the hackathon only and must not be redistributed. This repository therefore contains **no match data**. The pipeline runs on your own local clone of the data repository and produces `public/data/stats.json`, which holds counts only (for example "team X picked champion Y in role Z: 6 games, 5 wins"), grouped by team, event and patch range. Every group covers at least 5 games, so no game, series or draft can be rebuilt from it. `tests/stats.test.ts` checks the committed file for that. The test suite itself uses invented teams and champions.

Checked against the data while building:

- **Fearless is Hard Fearless.** In all 556 series with more than one game, no champion was picked twice by anyone.
- **Blue no longer means first pick.** The blue side drafted first in all 1,253 games of 2025 but in only 204 of the 444 games of 2026, so the draft order is set per game.
- **Roles are not in the feed.** The order of the player list is role order in some events and not in others, so roles are inferred (see [METHODOLOGY.md](METHODOLOGY.md)). After inference, 99.9% of player-games sit in the player's usual role.

## What the suggestions are, and are not

Every suggestion is a fixed, documented formula over the counts shown next to it. There is no language model in the app and nothing is sent anywhere: it is a static site.

An "experimental draft lean" (a win estimate from champion records) is in the app behind the **Lean** button, switched off by default, because it did not pass its own test: on the 340 most recent games, held out from the statistics, it called 56.2% of winners; always answering "blue side" called 56.5%. The app says so next to the number. Details in [METHODOLOGY.md](METHODOLOGY.md).

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev          # http://localhost:5173
npm test             # 82 unit tests (engine, statistics, planner, prep sheet)
npm run build
npm run e2e          # 19 Playwright tests against the built app
```

To rebuild the statistics (optional; a built copy is committed) you need Python 3.14+, or older Python with `pip install zstandard`:

```
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
STL_DATA_DIR=../stl-hackathon-2026-grid-starter npm run data:extract   # -> data-local/ (git-ignored)
npm run data:stats                                                     # -> public/data/stats.json
npm run data:backtest                                                  # prints the draft-lean test
python -m unittest discover pipeline                                   # role-inference tests
```

Keep the data repository outside this folder. `.gitignore` blocks `data-local/` and the data file types in case they end up here anyway.

## Layout

```
pipeline/extract.py      reads the GRID feeds: drafts, results, first objectives
pipeline/roles.py        infers who played which role
scripts/build-stats.ts   per-game records -> counts (public/data/stats.json)
scripts/backtest*.ts     time-ordered test of the draft-lean estimate
src/engine/draft.ts      draft order per game (First Selection), Fearless rules, series bookkeeping
src/engine/aggregate.ts  the counting, patch ranges of at least 5 games
src/engine/stats.ts      data scopes, patch filter, merging, depth charts
src/engine/recommend.ts  ban and pick suggestions, opponent predictions
src/engine/side.ts       the First Selection planner
src/engine/prep.ts       the prep sheet
src/ui/                  React components
tests/                   Vitest unit tests
e2e/                     Playwright tests
demo/                    script that records the demo video
.junie/guidelines.md     project guidelines Junie wrote and reads first
docs/junie/              every spec given to Junie and the record of each run
```

Stack: React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, Motion, Sonner, Lucide icons, Vitest, Playwright.

## JetBrains tools

**Junie** (JetBrains AI coding agent, CLI 26.12.1) built the First Selection draft order, the First Selection planner and the patch filter, wrote `.junie/guidelines.md`, and fixed what review found in its own earlier runs: every commit titled "Junie: ...", committed as Junie left it. Four runs used the JetBrains AI free tier; the fifth used the hackathon's AI Ultimate licence with Claude Sonnet 5.5. The specs and run records are in [`docs/junie/`](docs/junie/). No JetBrains IDE or JetBrains Air was used. The first version of the app was built with Claude Code before the JetBrains phase. [AI_SHOWCASE.md](AI_SHOWCASE.md) tells both phases exactly.

## Documents

- [METHODOLOGY.md](METHODOLOGY.md): the approach, the formulas and the limits
- [AI_SHOWCASE.md](AI_SHOWCASE.md): the AI-assisted workflow

## Legal

MIT licence for the code (see [LICENSE](LICENSE)). The statistics are aggregated from official GRID esports data provided for the Sky's The Limit 2026 hackathon and remain subject to that data's licence.

Fearless Board isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. League of Legends is a trademark of Riot Games, Inc. The app uses no game artwork: champions are shown as initials on a coloured tile.
