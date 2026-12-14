import { aggregate } from "../src/engine/aggregate";
import { draftLean } from "../src/engine/recommend";
import { leagueView } from "../src/engine/stats";
import type { ModelInfo, RawGame } from "../src/engine/types";

function sides(game: RawGame) {
  const blue = game.teams.find((t) => t.side === "blue")!;
  const red = game.teams.find((t) => t.side === "red")!;
  const champs = (t: typeof blue) => t.players.map((p) => p.champ).filter((c): c is string => !!c);
  return { blue: champs(blue), red: champs(red), blueWon: blue.won };
}

function evaluate(games: RawGame[], train: RawGame[], scale: number) {
  const stats = aggregate(train);
  const league = leagueView(stats, "all");
  let correct = 0, brier = 0, baseCorrect = 0, baseBrier = 0;
  const blueRate = league.blueWins / league.games;
  for (const game of games) {
    const { blue, red, blueWon } = sides(game);
    const p = draftLean(stats, league, blue, red, scale).blue;
    const y = blueWon ? 1 : 0;
    if ((p >= 0.5) === blueWon) correct++;
    brier += (p - y) ** 2;
    if ((blueRate >= 0.5) === blueWon) baseCorrect++;
    baseBrier += (blueRate - y) ** 2;
  }
  const n = games.length;
  return { accuracy: correct / n, brier: brier / n, baselineAccuracy: baseCorrect / n, baselineBrier: baseBrier / n };
}

/**
 * Honest test of the draft-lean estimate, in time order so nothing leaks from the future:
 *   oldest 60% of games  -> statistics
 *   next 20%             -> choose the scale factor
 *   newest 20%           -> report accuracy (statistics from the first 80%)
 */
export function backtest(all: RawGame[]): { model: ModelInfo; grid: { scale: number; brier: number }[] } {
  const games = [...all].sort((a, b) => a.date.localeCompare(b.date) || a.series.localeCompare(b.series) || a.game - b.game);
  const a = Math.floor(games.length * 0.6);
  const b = Math.floor(games.length * 0.8);
  const fit = games.slice(0, a), tune = games.slice(a, b), test = games.slice(b);
  const grid = [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.7, 1].map((scale) => ({ scale, brier: evaluate(tune, fit, scale).brier }));
  const best = grid.reduce((x, y) => (y.brier < x.brier ? y : x));
  const result = evaluate(test, games.slice(0, b), best.scale);
  const round = (x: number) => Math.round(x * 10000) / 10000;
  return {
    grid,
    model: {
      scale: best.scale,
      trainGames: b,
      testGames: test.length,
      split: test[0]?.date ?? "",
      accuracy: round(result.accuracy),
      brier: round(result.brier),
      baselineAccuracy: round(result.baselineAccuracy),
      baselineBrier: round(result.baselineBrier),
    },
  };
}
