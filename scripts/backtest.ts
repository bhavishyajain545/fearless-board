import { readFileSync } from "node:fs";
import type { RawGame } from "../src/engine/types";
import { backtest } from "./backtest-lib";

const games: RawGame[] = JSON.parse(readFileSync("data-local/games.json", "utf8"));
const { model, grid } = backtest(games);
console.log("scale factor vs Brier score on the tuning games:");
for (const row of grid) console.log(`  ${row.scale.toFixed(2)}  ${row.brier.toFixed(4)}`);
console.log(model);
