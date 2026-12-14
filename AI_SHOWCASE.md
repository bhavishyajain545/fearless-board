# AI-powered workflow story

Two AI coding agents built this repository, in two phases that can be told apart in the git history:

- **Phase 1: Claude Code** (Anthropic's command-line agent) built the app as first published on 14 December 2026: the data pipeline, the statistics, the draft engine, the suggestions, the interface, the tests and the demo video. Part 1 below.
- **Phase 2: JetBrains Junie** (the JetBrains AI coding agent, CLI version 26.12.1) made every commit whose title starts with "Junie:". It wrote the repository guidelines, made the draft follow the 2026 First Selection rule, built the First Selection planner and the patch filter, and fixed what review found in its own earlier runs. In this phase Claude Code wrote the specifications, re-ran every test suite and reviewed each change. It did not write or edit the features. Part 2 below.

Everything in Part 2 can be checked: each spec Junie received and the record of its run are in [`docs/junie/`](docs/junie/), and its changes are committed exactly as it left them.

## Part 1: what Claude Code did, and where it had to change course

The brief was one paragraph: a Fearless Draft organiser for coaches, real data where the licence allows, real tests, be honest about what works.

**It read the licence before the data.** The GRID data may not be redistributed, and a derived data set that "allows reconstruction" counts as the data. A static demo cannot load 356 MB of feeds anyway. The agent split the pipeline in two: a local step that reads the feeds into a git-ignored folder, and a counting step whose output is the only thing published. A unit test asserts that the published file holds no per-game record.

**It did not trust a field it had not checked.** The first version took a player's position in the roster list as the role. The first screenshot showed a jungler with a pool of Lucian, Ashe and Caitlyn. The agent measured it: in some events 59% of player slots were out of position. It replaced the assumption with an inference (seed from the events where order is stable, then alternate between champion roles and player roles) and verified it on players whose roles are not in doubt.

**A failing test found a real rule bug.** In Soft Fearless the app allowed a team to ban a champion its opponent could no longer pick. The test that caught it was written from the rule, not from the code.

**It reported a negative result instead of shipping a number.** The win-rate estimate was built, tested on held-out games in time order, and found to be no better than "blue side wins". The agent tried four more variants, found that only team strength helps, and put the feature behind a switch with the test result printed beside it.

**It looked at its own screens.** Playwright screenshots showed the champion grid stretching the page to 3,900 pixels, a selected tab unreadable on hover, and wording ("won 9 of 11 games together") that could be read as the coach's own team's record. All three were fixed.

**It also got one thing wrong that only showed up later:** it assumed the blue side always drafts first. Part 2 tells how that was found.

## Part 2: the JetBrains phase, with Junie

### Setup

- Junie CLI 26.12.1 (build 4289.5), installed with JetBrains' official installer and signed in with a JetBrains account. Every run was headless: `junie --task "<spec>" --output-format=json`, in this repository.
- Runs 1 to 4 used the JetBrains AI free tier (the Junie Lite model). The hackathon's All Products Pack and AI Ultimate codes arrived on the evening of 14 December and were redeemed that night; run 5 used AI Ultimate with Claude Sonnet 5.5 as Junie's model. The licence each run used is in its record (`jetbrainsAiLicence`).
- In run 1 Junie wrote [`.junie/guidelines.md`](.junie/guidelines.md) by reading the project. Every later spec starts with "Read `.junie/guidelines.md` first".
- Junie never handled the licensed match data. Specs that needed new statistics told it to run `npm run data:stats` (which reads the git-ignored extract and prints a one-line count) and not to open the extract. Junie's logs show no tool call that opened or searched it. Anonymous usage statistics were declined when Junie was signed in.
- No JetBrains IDE and no JetBrains Air were used, so there is no `.idea` or `.air` folder.

### How each run worked

1. Claude Code wrote a spec in Markdown: why the change is needed, the exact API, the rules, the tests to add and the constraints (TypeScript strict, no new dependencies, do not change the suggestion formulas, do not commit). It is committed as `docs/junie/NN-name.prompt.md`.
2. Junie implemented it and ran the unit tests, the build and the Playwright suite itself. Its own report, the model, the number of model calls and the files it changed are in `docs/junie/NN-name.result.json`.
3. Claude Code re-ran every suite, read the diff and committed Junie's change exactly as Junie left it. What the review found is written in the commit message.
4. Findings went into the next spec, so Junie fixed its own issues. Claude Code did not edit Junie's code.

### The runs

| Run | Task | Junie's model | Model calls | Time | Junie's own test report | Independent re-run | Commit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Write `.junie/guidelines.md` | Junie Lite (free tier) | 38 | 3 min | none needed (documentation) | read through | `2d28c10` |
| 2 | Side-choice planner | Junie Lite | 71 | 11 min | 50 unit, build, 3 Playwright | 50 unit, build, 17 Playwright | `aa43fad` |
| 3 | Draft order under the 2026 First Selection rule | Junie Lite | 135 | 20 min | 60 unit, build, 18 Playwright | 60 unit, build, 18 Playwright | `bd45d9b` |
| 4 | Patch filter on ranges of at least 5 games | Junie Lite | 177 | 30 min | 72 unit, build, 19 Playwright | 72 unit, build, 19 Playwright | `0532906` |
| 5 | First Selection planner, plus the fixes found in review | Claude Sonnet 5.5 (AI Ultimate) | 27, plus 57 small helper calls | 10 min | 82 unit, build, 19 Playwright | 82 unit, 3 pipeline, build, 19 Playwright | `2a14bd2` |

### What the review found, and where it was fixed

- **The rule itself was out of date (spec error, not Junie's).** Run 2 built the side planner as specified. Its first real numbers looked wrong: the opponent's likely first picks each showed "first-picked 1 of 25 blue games". Checking the extract showed why. In 2025 the blue side drafted first in all 1,253 games; in 2026 in only 204 of 444 (45.9%). Since 2026 one team chooses either its side or its draft position ("First Selection"). The blue-first assumption came from Phase 1. Junie made the draft order a per-game setting, recounted first picks and first- and second-pick records by draft position, and regenerated the statistics (run 3). It then rebuilt the planner around the four real options: blue side, red side, draft first and draft second (run 5).
- **A layout and polish list from run 2:** cards too narrow for the 350 px column, the planner squeezing the Suggestions panel at 1600x900, a tooltip that gave presence as "0.68 per game" instead of a share of games, a pressed button that did not look pressed, and a threshold test that passed by float rounding. All of these were fixed in run 5. The threshold is now compared in whole basis points, and a test sits exactly at it, where the float is 0.07999999999999996.
- **A regression in run 4:** its new scope code dropped a special case, so under "Recent form" the league-wide numbers came from the newest 55 games instead of the 2026 season (444 games). The suggestions use those numbers. All 72 unit tests and 19 Playwright tests passed with it; it was found by comparing views on the real data. Run 5 restored the rule and added a test. Junie's own note said it had not checked that the test fails on the old code; Claude Code did, and it does.
- **Wording:** `METHODOLOGY.md` still said "blue first pick" after run 3. Fixed in run 5.

### What Junie did well

- **Run 3** tested a red-first game by feeding the draft actions in reverse order, so the counting cannot depend on the order of its input.
- **Run 4** hit a failing Playwright test that had nothing to do with the patch filter ("clicking a suggestion"). Junie traced it to the Suggestions panel being squeezed down to its header and fixed the layout (the panels keep their height and the column scrolls) rather than the test.
- **Run 4** implemented the five-game ranges (see below) and added a test that reads the committed `public/data/stats.json`, so the guarantee is checked on the real file, not only on fixtures.
- **Run 5** wrote the threshold test at the exact boundary and reported what it had not verified instead of implying it had.

### One design decision made before Junie ran: the five-game rule

The first draft of the patch-filter spec split every team's numbers per event and per patch. Read against the data licence, that was wrong: a bucket covering one game reveals that game's draft, and the licence counts any derived data that "allows reconstruction" as the licensed data. The spec was rewritten before Junie saw it. Patches are grouped into ranges of at least 5 games, a patch is never split, and groups under 5 games are not published. This also removed 11 existing team buckets of 2 to 4 games. The filter includes a range only when the whole range is on or after the chosen patch, and the panel says which patches it ended up with.

### Numbers

- 5 Junie runs, 505 model calls as Junie recorded them, about 74 minutes of agent time.
- Runs 1 to 4 on the free tier; run 5 used about $0.85 of AI Ultimate credit.
- Tests grew from 43 unit and 16 Playwright tests at the end of Phase 1 to 82 unit and 19 Playwright tests. Every test added since then was written by Junie, and every count above was re-run outside Junie before each commit.
