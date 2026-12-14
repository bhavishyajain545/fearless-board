Turn the side planner into a First Selection planner. Read `.junie/guidelines.md` first.

## Background

Since 2026, professional League of Legends uses First Selection: before a game, one team chooses EITHER its map side OR its draft position (draft first or draft second), and the other team then gets the remaining choice. In a Fearless series the loser of the previous game has First Selection for the next one. The app already stores both per game (`GameState.ourSide` and `GameState.firstPick`, the map side of the team that drafts first), and the statistics already have `blue`, `red`, `first`, `second` and `sideOrder` records per team.

The planner in `src/engine/side.ts` and `src/ui/SidePlanner.tsx` was written for the old rule, where blue always drafted first: it compares only blue and red, and its lists are labelled as if blue meant drafting first. It also has these known problems:
- in the 350 px right column its two cards are too narrow (a record such as "9-11" wraps onto two lines);
- its `shrink-0` squeezes the Suggestions and Tracker panels below it down to their headers at a 1600x900 window;
- the champion tooltips say "presence 0.68 per game"; it should be a percentage of games;
- the "Play blue" / "Play red" buttons set `aria-pressed`, but `.btn` has no pressed style, so the current choice is not visible;
- the lean rule compares floats with `>= 0.08`, so a test at the boundary passes or fails by rounding.

## 1. Engine (`src/engine/side.ts`)

Replace `sidePlan` with `selectionPlan(ctx: Context): SelectionPlan` (remove `sidePlan`, `SideOption` and `SidePlan`):

```ts
export type Choice = "blue" | "red" | "first" | "second"; // what WE would take
export interface Target { champ: string; role: Role | null; games: number; note: string }
export interface SelectionOption {
  choice: Choice;
  ourRecord: GW;   // our [games, wins] with that side or draft position, in the current data scope
  theirRecord: GW; // the opponent's [games, wins] with what is left to them (red / blue / second / first)
  edge: number;    // shrunk(ourRecord, 10) - shrunk(theirRecord, 10), with shrunk() from src/engine/stats.ts
}
export interface SelectionPlan {
  game: number;                       // 1-based number of the game being planned
  options: SelectionOption[];         // always 4, in the order blue, red, first, second
  best: Choice | null;
  reason: string;                     // one sentence
  ourFirstPicks: Target[];            // at most 3
  theirFirstPicks: Target[];          // at most 3
  contested: { champ: string; presence: number; open: boolean }[]; // 8
}
```

Rules:
- Plan for `planningContext(ctx)` from `src/engine/prep.ts`, and use it for every availability check, as today. `game` is that context's `series.current + 1`.
- Records: blue = ours `us.bucket.blue` vs theirs `them.bucket.red`; red = `us.bucket.red` vs `them.bucket.blue`; first = `us.bucket.first` vs `them.bucket.second`; second = `us.bucket.second` vs `them.bucket.first`.
- `best`: compare the two pairs (blue vs red, first vs second). A pair's margin is the absolute difference of its two edges, measured in whole basis points: `Math.round(Math.abs(a.edge - b.edge) * 10000)`. A pair qualifies when its margin is at least 800 (8 percentage points). If no pair qualifies, `best` is null and `reason` says the records do not separate the options, so the choice should rest on the first-pick targets. Otherwise take the qualifying pair with the larger margin (on a tie, the side pair), `best` is its option with the larger edge, and `reason` names the choice and states the two records behind it with their game counts, for example: "Draft first: you are 12-5 (17 games) when drafting first, they are 6-9 (15 games) when drafting second."
- `ourFirstPicks` and `theirFirstPicks`: keep today's rules for the two lists (ours: champions open for us that we picked in this scope, by our games, then league presence, then name; theirs: champions open for them with `fp > 0` or at least 3 games, by `fp`, then games, then name; same notes as today).
- `contested`: unchanged (presence = (picks + bans) / league games, 8 highest, ties by name).
- Pure function: no React, no I/O, no randomness.

## 2. Store (`src/store.ts`)

Add `chooseSelection(ourSide: Side, firstPick: Side)`, which sets both fields of the current game in one change (one undo step).

## 3. UI (`src/ui/SidePlanner.tsx`, `src/index.css`)

- Title: "First Selection for game N". Keep `data-testid="side-planner"`. It is still shown only while the current game has no pick or ban.
- One compact row per option, in a single column that fits the 350 px right column: the option label ("Blue side", "Red side", "Draft first", "Draft second"), "You W-L" and "Them W-L" each with its `Sample` badge (records never wrap: use `whitespace-nowrap`), and a button "Take" with `data-testid="take-<choice>"` and `aria-pressed` true when the current game already has that choice for us. The `best` row is marked with a small "lean" tag.
- "Take" on a side keeps our draft position: `chooseSelection(side, weDraftFirst ? side : other(side))`. "Take" on a draft position keeps our side: `chooseSelection(ourSide, choice === "first" ? ourSide : other(ourSide))`.
- Under the rows: the `reason` sentence, then two short lists: "If you draft first" (`ourFirstPicks`) and "If they draft first" (`theirFirstPicks`), then the contested champions as a row of icons, muted when not open for us, each with a `title` such as "Ahri: open for you; picked or banned in 68% of games".
- Remove `shrink-0` and make the panel compact enough that, at a 1600x900 window on a fresh series, the first suggestion (`[data-suggestion]`) is still inside the viewport without scrolling.
- `src/index.css`: give `.btn[aria-pressed="true"]` a visible pressed style, consistent with `.chip[aria-pressed="true"]`.

## 4. Tests

- Rewrite `tests/side.test.ts` for the new API: the four records; the `best` rule just below, exactly at and above the 800 basis point threshold (build the team buckets by hand), the null case and the tie rule; under hard Fearless a champion picked in game 1 is in neither list for game 2 and is `open: false` in `contested`; under soft Fearless the opponent's game 1 pick is still open for us; the contested order and presence values.
- `e2e/app.spec.ts`: replace the side planner test. On a fresh series the planner shows the four options; "Take" on red side makes `data-testid="our-side"` read "red side" and keeps `data-testid="first-pick"` as it was; "Take" on draft second makes `data-testid="first-pick"` read "them" and keeps the side; the first `[data-suggestion]` is in the viewport (`toBeInViewport()`); after one champion is locked the planner is gone.

## 5. Findings from the review of the previous change (fix these too)

- Regression in `eventsInScope` (`src/engine/stats.ts`): the patch-filter change removed the rule that, without a team (the league view), the "recent" scope means every event of the latest season. Since then `leagueView(stats, "recent")` covers only the newest events until 30 games (55 games from 2 events in the real data) instead of the latest season (444 games from 6 events), which changes every league number the suggestions use under the default scope. Restore it: without a team, "recent" returns the latest season's events, still dropping events that have no range passing the minimum patch. Add a unit test that `leagueView(stats, "recent")` equals `leagueView(stats, "season")`, with and without a minimum patch.
- `METHODOLOGY.md`, step 3 ("Count"), still lists "blue first pick" among the pick counts; since the First Selection change it is the first pick of the team that drafts first. Fix the wording.
- `src/engine/prep.ts` ends with an extra blank line; remove it.

## Constraints

TypeScript strict mode must pass. Do not add dependencies. Do not change the suggestion formulas or the Fearless rules. Do not touch `public/data/stats.json` or anything under `data-local/`. Do not run `git commit` or `git push`. When finished, run `npm test`, `npm run build` and `npm run e2e`, and report the results honestly, including anything that fails.
