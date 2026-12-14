/**
 * Step 2 of the data pipeline: data-local/games.json (per-game, git-ignored)
 * -> public/data/stats.json (counts only, committed).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { aggregate } from "../src/engine/aggregate";
import type { RawGame } from "../src/engine/types";
import { backtest } from "./backtest-lib";

const input = "data-local/games.json";
if (!existsSync(input)) {
  console.error(`${input} not found. Run "npm run data:extract" first (needs a local clone of the hackathon data).`);
  process.exit(1);
}
const games: RawGame[] = JSON.parse(readFileSync(input, "utf8"));
const stats = aggregate(games, {
  source: "Aggregated from official GRID esports data provided for the Sky's The Limit 2026 hackathon. Counts only; no match data is included.",
});
stats.model = backtest(games).model;
mkdirSync("public/data", { recursive: true });
const text = JSON.stringify(stats);
writeFileSync("public/data/stats.json", text);
console.log(`${stats.games} games, ${stats.series} series, ${stats.teams.length} teams, ${stats.champions.length} champions, ${stats.events.length} events`);
console.log(`pairs ${Object.keys(stats.pairs).length}, match-ups ${Object.keys(stats.versus).length}, ${(text.length / 1e6).toFixed(2)} MB`);
console.log("model", stats.model);
