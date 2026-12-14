Support the 2026 "First Selection" rule: draft order must be independent of map side. Read `.junie/guidelines.md` first.

## Background

Until 2025 the blue-side team always banned and picked first. Since the 2026 season, professional League of Legends uses "First Selection": one team chooses EITHER its map side OR its draft position (first or second pick), and the other team gets the remaining choice. So a team can be on red side and still ban and pick first. The 20-step sequence itself is unchanged: the team that drafts first bans first and gets the first pick.

The app hard-codes "blue drafts first" in three places: the draft engine (`DRAFT_ORDER` in `src/engine/draft.ts`), the statistics (`fp` in `src/engine/aggregate.ts` only counts a blue-side first pick), and the wording in the UI. In the real data, the red-side team drafts first in more than half of the 2026 games, so all three are wrong for current matches.

## 1. Draft engine (`src/engine/types.ts`, `src/engine/draft.ts`)

- `GameState` gains `firstPick: Side`: the map side of the team that bans and picks first in that game. Default "blue".
- Replace the constant `DRAFT_ORDER` with `draftOrder(firstPick: Side): DraftStep[]` (cache the two arrays) and add `stepsOf(game: GameState): DraftStep[]`, which must treat a missing `firstPick` as "blue". The step at index i is always the i-th action of the draft; its `side` is the map side of the team acting. Labels stay per side: the n-th pick of the blue team is "Bn", of the red team "Rn"; bans are "B ban n" / "R ban n". For `firstPick: "red"` the sequence therefore starts "R ban 1", "B ban 1", ... and the first pick is "R1".
- Every function that reads the order for a game must use that game's order: `picksOf`, `bansOf`, `actorAt`, `poolOwnerAt`, `burnedBefore`, `unavailable`, `conflicts`, and the callers in `src/engine/recommend.ts`, `src/engine/prep.ts`, `src/engine/side.ts` and `src/ui/`. Remove the `DRAFT_ORDER` and `DRAFT_STEPS` exports so that nothing can use the blue-first order by accident. `STEPS` (20) stays.
- `newGame(ourSide = "blue", firstPick = "blue")` and `addGame(series, ourSide, firstPick = "blue")`.
- Add `firstPickTeam(game: GameState): "us" | "them"`.

## 2. Store and saved files (`src/store.ts`)

- New action `setFirstPick(side: Side)` for the current game (like `setSide`).
- `validateSeries`: a saved game without `firstPick` loads as "blue"; any value other than "blue" or "red" is rejected like other invalid files.
- State persisted in the browser before this change has no `firstPick`. It must still load and work: treat a missing value as "blue".

## 3. Statistics (`src/engine/types.ts`, `src/engine/aggregate.ts`, `src/engine/stats.ts`)

- The team that drafts first in a game is the team of its first draft action (lowest sequence number).
- `PickCell.fp` now counts "this team had the first pick of the draft and took this champion", whatever its side.
- `TeamBucket` gains `first: GW` and `second: GW` (the team's [games, wins] when drafting first / second) and `sideOrder: { blueFirst: GW; blueSecond: GW; redFirst: GW; redSecond: GW }`. A game without draft actions is counted in none of them. Update `emptyBucket` and `mergeBuckets`.
- Regenerate `public/data/stats.json` with `npm run data:stats` (it reads `data-local/games.json`; do not open, print or edit that file yourself).

## 4. UI

- `src/ui/GameTabs.tsx`: next to the side control add a first-pick control: the text "First pick:" followed by "you" or "them" in an element with `data-testid="first-pick"`, and a button with `data-testid="swap-first-pick"` that flips `firstPick` for the current game (with the same kind of confirm as the side swap when the draft has started).
- `src/ui/DraftBoard.tsx`: the columns stay blue left, red right. The header of the side that drafts first shows a small "1st pick" tag. Slots and the highlighted current slot follow the game's order. The second-ban-phase marker must use `step.phase`, not the step index.
- `src/ui/Intel.tsx`: under the record line add "First pick W-L · Second pick W-L" from `first` / `second`. In the Bans tab, rename "Their first pick on blue" to "Their first pick when drafting first" with the hint "of N such games", N = `first[0]`.
- `src/engine/prep.ts` and `src/ui/PrepSheet.tsx`: rename `blueGames` to `firstPickGames` (= `first[0]`); the heading becomes "Their first picks when drafting first"; the Markdown heading becomes `## Their first picks when drafting first (N games)`. The series log of each game also says who had first pick.
- `src/engine/side.ts`: the note for the opponent's first picks becomes "first-picked <fp> of <N> games with first pick", N = `first[0]`. Leave the rest of that module as it is.

## 5. Tests

Update the existing tests to the new API and add:
- `draftOrder("red")`: the sequence of sides, the labels, 5 bans and 5 picks per side; `draftOrder("blue")` equals the old order ("bb rb bb rb bb rb bp rp rp bp bp rp rb bb rb bb rp bp bp rp").
- `actorAt` for all four combinations of `ourSide` and `firstPick`; `picksOf` / `bansOf` return the right champions per side when red drafts first.
- Fearless (hard and soft), `conflicts` and `canTake` behave the same when red drafts first.
- aggregate: a game where the red team drafts first counts `fp` for the red team's first pick and nothing for blue; `first`, `second` and `sideOrder` add up to the team's games; merging buckets still equals one pass.
- store: a saved series without `firstPick` loads with "blue"; an invalid value is rejected.
- suggestions: with `ourSide: "red"` and `firstPick: "red"` the first suggestion is `{ actor: "us", type: "ban" }`.
- e2e (`e2e/app.spec.ts`): on a fresh series the step label says "Your ban"; after clicking `swap-first-pick` it says "Their ban" and `data-testid="first-pick"` reads "them"; a full draft with red drafting first puts the first pick in the red column (`data-testid="side-red"`); the setting survives a reload.

The fixture helper `game()` in `tests/fixtures.ts` builds drafts blue-first; give it an option to build a red-first draft.

## Constraints

TypeScript strict mode must pass. Do not add dependencies. Do not change the suggestion formulas or the Fearless rules. Do not run `git commit` or `git push`. When finished, run `npm test`, `npm run build` and `npm run e2e`, and report the results honestly, including anything that fails.
