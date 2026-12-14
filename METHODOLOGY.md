# Methodology

## The problem

In Fearless Draft a champion picked in one game is gone for the rest of the series. By game 4 of a best-of-5, thirty champions are out, both teams are past their first choices, and the coach has about thirty seconds per decision. The usual tool is a spreadsheet with one tab of opponent picks and another someone updates by hand between games.

The two questions the category asks are the two that spreadsheet answers badly:

1. What pick and ban tendencies repeat most often for this opponent?
2. How does the opponent's draft change in a Fearless game 3, 4 or 5?

Fearless Board answers the second one live. Every panel is computed from the series state, so the moment a champion is burned it drops out of the opponent's pools, the predictions and the suggestions, and what is left moves up.

## From feeds to counts

1. **Extract** (`pipeline/extract.py`). For each series file, take the last full state of each feed session for the draft actions, sides, winners and rosters, and scan the events once for who took first blood, first tower, first dragon, first Rift Herald, first Baron and each void grub. Sessions marked invalid, rolled-back games and unfinished games are skipped. Substitutes listed without a champion are dropped. Result: 1,697 games from 745 series files.
2. **Infer roles** (`pipeline/roles.py`). The feed has no role field and the player list is in role order only in some events (in LCK Split 3 2025, 59% of player slots are out of their usual position). So: seed a champion-to-role table from the events where list order is stable, then repeatedly assign each team's five players to the five roles by the best fit of (champion's roles) x (player's own history) and rebuild both tables. Four rounds. Afterwards 99.9% of player-games are in the player's usual role; the one player left with mixed roles has 27 games in one and 10 in another. A unit test recovers every role from shuffled synthetic rosters.
3. **Count** (`src/engine/aggregate.ts`). Per team and per event, games are grouped into patch ranges; league-wide games are grouped the same way. Published team and league ranges always cover at least 5 games, never split a patch, and a short final range is merged into the preceding range. A range stores counts for wins, sides, picks (by role, game number, pick phase, first pick of the team that drafts first), bans (by phase and side), bans faced, each player's champions, and macro firsts. Champion-pair and champion-matchup records cover the full data set and are dropped below 4 games. Blocks are additive, so any set of qualifying ranges can be merged in the browser.

Only step 3's output is published. It contains counts, not games.

## Data scope

A coach chooses how far back to look: **Recent form** (the team's latest events, newest first, until at least 30 games are covered), **This season**, or **All data**. The optional minimum-patch filter includes only ranges starting on that patch or later; recent form counts only games in the selected ranges. Every card states its sample size and the events and patch bounds it comes from.

## First Selection: side and draft position are separate

Until 2025 the blue side always banned and picked first. In the data, that holds for all 1,253 games of 2025 and for only 204 of the 444 games of 2026 (45.9%). Since 2026 one team ("First Selection", in a Fearless series the loser of the previous game) chooses either its side or its draft position, and the other team gets the remaining choice.

So each game stores both: our side and the side that drafts first. The 20-step order follows the team that drafts first, and the statistics count first picks and first- and second-pick records by draft position, not by side.

The **First Selection planner** is shown before a game's draft starts. It compares the four choices with the records behind them:

| Choice | Our record | Their record, with what is left to them |
| --- | --- | --- |
| Blue side | on blue | on red |
| Red side | on red | on blue |
| Draft first | drafting first | drafting second |
| Draft second | drafting second | drafting first |

Each option's edge is our shrunk win rate minus theirs (k = 10). The planner leans toward a choice only when it beats its alternative (blue vs red, or first vs second) by at least 8 percentage points of edge, and it then names the records behind the lean. Otherwise it says the records do not separate the options. It also lists what we could take with the first pick and what they usually take when they draft first, using only champions that Fearless has left open.

## Predicting the opponent

For each role the opponent has not filled yet, take their own games in that role on champions that are still available, add a light league-wide prior (3 games' worth, spread by how often each champion is played in that role), and normalise. Because the restriction to available champions is applied first, this is where Fearless shows up: burn a team's two favourite mids and the third moves to the top, and if nothing of theirs is left the league prior fills in and the panel says there is no history.

Which roles are "not filled" is decided by assigning the picks made so far to roles in the most plausible way over all orders, so a flex pick does not hide an open role.

## Ban suggestions

For each champion the opponent could still pick:

```
score = 100 x (0.40 x likelihood + 0.20 x pool pressure + 0.15 x their results + 0.25 x league strength)
        - 30 x (share of our own games on it)
```

- **likelihood**: the prediction above, for their most likely role for the champion
- **pool pressure**: the champion's share of that player's remaining games, so banning the third-best pick of a player whose top two are burned scores high
- **their results**: their win rate on it, pulled toward 50% for small samples and scaled down below 5 games
- **league strength**: half presence (picked or banned), half win rate
- **the penalty**: banning what we play ourselves costs us a pick; the card says so

Once the opponent has started picking, champions that fit none of their open roles are dropped.

## Pick suggestions

Only champions that fit a role we still need:

```
score = 100 x (0.30 x our comfort + 0.25 x league strength + 0.15 x denial)
        + 50 x (average pair edge with our picks + average match-up edge against theirs)
```

Each reason is printed with its counts: how often our player has played it and won, the league record, the record with each ally and against each enemy already picked (shown only from 6 games), whether it also takes something from the opponent, whether it is a flex pick early in the draft, and a warning when it is our most-played option in the role and the series has games left.

Win rates are always shrunk: `(wins + k/2) / (games + k)`, with k = 10 for teams and pairs and 20 or 30 for league-wide records. A 2-0 record is not treated as 100%.

The weights are judgement, not fitted. They are in one file (`src/engine/recommend.ts`) and are meant to be argued with.

## What did not work: predicting the winner from the draft

The category suggests a live win-rate. We built one from champion win rates, pair records and match-up records, summed in log-odds, and tested it in time order so nothing leaks from the future: statistics from the oldest 60% of games, a scale factor chosen on the next 20%, accuracy measured on the newest 20% (340 games from 16 February 2026).

| | accuracy | Brier score |
| --- | --- | --- |
| Draft estimate | 56.2% | 0.2477 |
| Always "blue side" | 56.5% | 0.2481 |

No skill. The best scale factor was 0.05: the fit itself says to almost ignore the champions. Adding the two teams' season records reaches about 60%, but that is team strength, not the draft. So the number is off by default, labelled experimental, and shows this result next to it. A percentage on the draft screen that a coach might believe would be worse than no percentage. `npm run data:backtest` reproduces the table.

## Limits

- Sample sizes are small for a single team in a single split; that is why they are printed everywhere and why rates are shrunk.
- Roles are inferred, not given. The check above says the inference is consistent, not that it is right in every game.
- Patch filtering is range-based rather than patch-exact. The five-game minimum and whole-patch grouping prevent published team and league buckets from exposing fewer than five games.
- Pair and match-up records are league-wide over the whole data set and are weak evidence; they carry little weight and are shown as counts.
- The macro card is context (first objectives, grubs, game length), not a macro scouting tool.
- The data ends on 12 October 2026.

## Testing

- 82 unit tests: draft order for both drafting orders, Hard and Soft Fearless, undo, conflicts after editing, series length, saved-file compatibility, the counting (including that merged blocks equal a single pass, that no per-game record is in the output, and that every team and league range in the committed `stats.json` covers at least 5 games), patch ranges and the patch filter, scopes, role assignment, each kind of suggestion, the First Selection planner and its threshold, the prep sheet.
- 3 Python tests for role inference.
- 19 Playwright tests on the built app with the real statistics: two full drafts with every burned champion checked in the grid and absent from every suggestion, swapping who drafts first, the First Selection planner, the patch filter, keyboard flow, filters, side swap, reload, best-of-3 ending, Soft and off modes, the conflict warning, prep sheet download, save and load with bad files refused, changing opponent and scope, adding a champion, the lean label, and a phone-sized screen.
