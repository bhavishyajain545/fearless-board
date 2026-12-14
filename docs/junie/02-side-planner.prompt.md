Add a "side choice" planner to this app. Read `.junie/guidelines.md` first.

Why: in a Fearless series the team that lost the previous game chooses its side for the next one. A coach has to decide blue or red knowing what Fearless has already burned. The planner shows the evidence for both options before a draft starts.

## 1. Engine: `src/engine/side.ts`

Export exactly this API (types `Side`, `Role`, `GW` come from `src/engine/types.ts`, `Context` from `src/engine/recommend.ts`):

```ts
export interface FirstPick { champ: string; role: Role | null; games: number; note: string }
export interface SideOption {
  side: Side;              // the side WE would play
  ourRecord: GW;           // our [games, wins] on that side in the current data scope
  theirRecord: GW;         // the opponent's [games, wins] on the OTHER side (the side they would then play)
  firstPicks: FirstPick[]; // at most 3, see below
}
export interface SidePlan {
  game: number;            // 1-based number of the game being planned
  contested: { champ: string; presence: number; open: boolean }[];
  options: [SideOption, SideOption];   // blue first, then red
  lean: Side | null;
  leanReason: string;
}
export function sidePlan(ctx: Context): SidePlan
```

Rules:
- Plan for the context returned by `planningContext(ctx)` from `src/engine/prep.ts` (the current game if nothing is drafted in it yet, otherwise the next game). `game` is that context's `series.current + 1`. Every availability check uses that planning context.
- A champion is open for a team when `isFree(planCtx, champ, team)` from `src/engine/recommend.ts` is true (that function already applies the Fearless mode).
- `contested`: the 8 champions with the highest league presence, where presence = (picks + bans) / `ctx.league.games` from `ctx.league.champs`; highest first, ties broken by name. `open` says whether WE could still pick it.
- Blue option `firstPicks` = what WE could take with blue's first pick: champions open for us that we have picked in this scope (`ctx.us.bucket.picks`), ranked by our games on the champion (ties: higher league presence, then name), top 3. `role` = the role we played it in most, `games` = our games on it, `note` = `"<wins>-<losses> for you"`.
- Red option `firstPicks` = what THEY are likely to take with blue's first pick if we go red: champions open for them, ranked by their blue-side first-pick count (`ctx.them.bucket.picks[c].fp`), then by their games on the champion, then by name; keep only champions with `fp > 0` or at least 3 games; top 3. `role` = the role they played it in most, `games` = their games on it, `note` = `"first-picked <fp> of <their blue games> blue games"` when `fp > 0`, otherwise `"<games> games, never first-picked"`.
- `lean`: use `shrunk()` from `src/engine/stats.ts` with k = 10. edgeBlue = shrunk(our blue record) - shrunk(their red record). edgeRed = shrunk(our red record) - shrunk(their blue record). If the edges differ by at least 0.08, lean to the side with the larger edge and make `leanReason` one sentence that states the records behind it with their counts. Otherwise `lean` is null and `leanReason` says the records do not separate the sides and the choice should rest on the first-pick targets.
- Pure function: no React, no I/O, no randomness.

## 2. Unit tests: `tests/side.test.ts`

Use the helpers in `tests/fixtures.ts`; see `tests/recommend.test.ts` for how a `Context` is built from `aggregate(sampleGames())`. Cover:
- records per side for both options;
- the contested list: order, length, presence values;
- under hard Fearless, a champion picked in game 1 appears in neither `firstPicks` list when game 2 is planned and is `open: false` in `contested`;
- under soft Fearless, a champion the opponent picked in game 1 is still open for us;
- the lean rule on both sides of the 0.08 threshold (build the team buckets by hand for that) and the null case.

## 3. UI: `src/ui/SidePlanner.tsx`

Render it in the right-hand column of `src/App.tsx`, above `<Suggestions />`, only while the current game has no pick or ban yet. Use the existing `Panel`, `ChampIcon`, `RoleTag` and `Sample` components from `src/ui/bits.tsx` and the existing CSS classes (`panel`, `chip`, `btn`, `label`); match the look of `src/ui/Tracker.tsx`. Show:
- title "Side choice for game N";
- the lean sentence;
- two cards (blue, red), each with our record on that side and theirs on the other side as W-L with the sample size, the first-pick list with its notes, and a button "Play blue" / "Play red" that calls `useApp().setSide(side)` and has `aria-pressed` true when it is the current side;
- the contested champions as a row of icons, muted when not open, each with a `title`.
Give the panel `data-testid="side-planner"` and the buttons `data-testid="take-blue"` and `data-testid="take-red"`.

## 4. End-to-end test

Add one test to `e2e/app.spec.ts`: the planner is visible on a fresh series; clicking "Play red" makes `data-testid="our-side"` read "red side"; after one champion is locked the planner is gone.

## Constraints

TypeScript strict mode must pass (`npm run build` runs `tsc --noEmit`). Do not change the behaviour of existing functions. Do not add dependencies. Do not touch `public/data/stats.json` or anything under `data-local/`. Do not run `git commit` or `git push`. When finished, run `npm test`, `npm run build` and `npx playwright test -g "side"`, and report the results honestly, including anything that fails.
