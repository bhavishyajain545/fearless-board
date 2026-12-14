Add a patch filter to the data scope, without making the published statistics finer than 5 games per bucket. Read `.junie/guidelines.md` first.

## Why, and the constraint that shapes the design

A coach preparing for a match wants an opponent's numbers from recent patches only. Each game's patch is already in the per-game extract (`RawGame.patch`, a string such as "15.9" or "16.17"), but `aggregate()` throws it away.

`public/data/stats.json` is published with the site, and it is derived from licensed data. The licence treats any derived data set that "still contains or allows reconstruction of" the data as the data itself. A bucket that covers one game reveals that game's draft (picks, roles, bans, side, result). So the published file must never contain a team bucket or a league bucket that covers fewer than 5 games, and a patch filter has to work on ranges of patches, not on single patches. Today the file already has 11 team-event buckets of 2 to 4 games; this change removes them as well.

## 1. Statistics shape (`src/engine/types.ts`, `src/engine/aggregate.ts`)

- New type `PatchRange<T> = { from: string; to: string; bucket: T }`, where `from` and `to` are the oldest and newest patch of the games in the range.
- `TeamEntry.events` becomes `Record<eventId, PatchRange<TeamBucket>[]>` and `Stats.league` becomes `Record<eventId, PatchRange<LeagueBucket>[]>`. Ranges are in ascending patch order and never overlap.
- Export `MIN_BUCKET_GAMES = 5` and `comparePatch(a: string, b: string): number` from `src/engine/aggregate.ts`. Patch order is numeric by part: "15.9" < "15.10" < "16.1". A game whose patch is missing or empty gets the patch "unknown", which sorts before every real patch.
- Grouping rule, the same for one team's games in one event and for all games of one event (league): sort the patches ascending; walk them from oldest to newest, adding all games of a patch to the open range, and close the range as soon as it covers at least `MIN_BUCKET_GAMES` games. Games of the same patch always stay in the same range. If the last range covers fewer than `MIN_BUCKET_GAMES` games, merge it into the range before it. If the whole group has fewer than `MIN_BUCKET_GAMES` games, it gets no range at all.
- Consequences: a team with fewer than 5 games in an event has no entry for that event (its games still count in the league ranges and in `pairs` / `versus`); a team left with no event at all is not in `teams`. `EventInfo.games` stays the number of games of the event.
- `EventInfo` gains `patches: string[]` (the patches seen in that event, ascending). `Stats` gains `patches: string[]` (all patches, ascending).
- `pairs` and `versus` stay as they are (whole data set, at least 4 games each).

## 2. Views (`src/engine/stats.ts`)

- `teamView(stats, teamId, scope, minPatch?)` and `leagueView(stats, scope, minPatch?)` take an optional minimum patch. With a minimum, only ranges whose `from` is that patch or later are merged (`comparePatch(range.from, minPatch) >= 0`), so no game older than the minimum is ever included. `undefined` or `null` means no filter.
- `eventsInScope(stats, scope, team?, minPatch?)` gains the same optional parameter. For the "recent" scope the 30-game target counts only games in ranges that pass the filter, and an event with no passing range is skipped.
- `TeamView` and `LeagueView` gain `patches: [string, string] | null`: the lowest `from` and the highest `to` of the ranges actually merged, or null when nothing was merged.
- `roleTable` keeps using every range of every event.
- Update every other reader of `team.events` and `stats.league`, for example the default-opponent code in `src/App.tsx` and `scripts/build-stats.ts` / `scripts/backtest-lib.ts`.

## 3. State and UI

- `SeriesState` gains `minPatch: string | null` (default null). `newSeries` in `src/engine/draft.ts`, `validateSeries` and the `patch` action in `src/store.ts` handle it. A saved series without the field, and the state already persisted in the browser, load as null; a value that is neither a string nor null is rejected like other invalid files.
- `src/ui/TopBar.tsx`: next to "Data scope" add a select with the visible label "Patch" and `aria-label="Minimum patch"`: the option "All patches" (value ""), then one option "<patch> and later" for every distinct range start (`from`) among both teams' ranges in the selected scope, newest first. If the stored `minPatch` is not among the options, show "All patches" and use null.
- `src/App.tsx` passes the effective minimum patch to `teamView` and `leagueView`.
- `src/ui/Intel.tsx`: when the filter is on, the line that lists the events also says which patches are included, for example "Patches 16.14 to 16.17" (from the view's `patches`).
- `src/engine/prep.ts`: the prep sheet's sample line says the same when the filter is on.

## 4. Data

Regenerate `public/data/stats.json` by running `npm run data:stats` (it reads `data-local/games.json`; do not open, print or edit that file yourself). Report the new file size.

## 5. Tests

Update the existing tests for the new shapes, and add tests for:
- `comparePatch`: "15.9" < "15.10" < "16.1", "unknown" first, equal patches compare as 0;
- grouping: every range covers at least 5 games; one patch is never split across ranges; a short tail is merged into the range before it; a team with 4 games in an event gets no entry; merging all ranges of a team gives the same totals as one unsplit bucket (games, wins, side records, picks, bans);
- `minPatch` filtering in `teamView` and `leagueView`, and the "recent" scope under a filter;
- a saved series without `minPatch` loads as null; an invalid value is rejected;
- a test that reads the committed `public/data/stats.json` and checks that every team range and every league range has `bucket.games >= 5`.

Add one Playwright test to `e2e/app.spec.ts`: choosing the newest option in the "Minimum patch" select lowers the opponent panel's sample size (the `n=` badge in `data-testid="intel"`) and the panel shows "Patches".

## Constraints

TypeScript strict mode must pass. Do not add dependencies. Do not change the suggestion formulas or the Fearless rules. Do not run `git commit` or `git push`. When finished, run `npm test`, `npm run build` and `npm run e2e`, and report the results honestly, including anything that fails and the new size of `public/data/stats.json`.
