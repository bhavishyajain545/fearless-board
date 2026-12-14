import type { Context } from "./recommend";
import { isFree } from "./recommend";
import { planningContext } from "./prep";
import { mainRole, shrunk } from "./stats";
import type { GW, Role } from "./types";

/** What WE would take with First Selection. */
export type Choice = "blue" | "red" | "first" | "second";
export interface Target { champ: string; role: Role | null; games: number; note: string }
export interface SelectionOption {
  choice: Choice;
  /** our [games, wins] with that side or draft position, in the current data scope */
  ourRecord: GW;
  /** the opponent's [games, wins] with what is left to them (red / blue / second / first) */
  theirRecord: GW;
  /** shrunk(ourRecord, 10) - shrunk(theirRecord, 10) */
  edge: number;
}
export interface SelectionPlan {
  /** 1-based number of the game being planned */
  game: number;
  /** always 4, in the order blue, red, first, second */
  options: SelectionOption[];
  best: Choice | null;
  reason: string;
  ourFirstPicks: Target[];
  theirFirstPicks: Target[];
  contested: { champ: string; presence: number; open: boolean }[];
}

/** A pair of options is compared in whole basis points so a test at the threshold does not depend on float rounding. */
const LEAN_MARGIN_BP = 800;

const OUR_PHRASE: Record<Choice, string> = { blue: "on blue side", red: "on red side", first: "when drafting first", second: "when drafting second" };
const THEIR_PHRASE: Record<Choice, string> = { blue: "on red side", red: "on blue side", first: "when drafting second", second: "when drafting first" };
const LABEL: Record<Choice, string> = { blue: "Blue side", red: "Red side", first: "Draft first", second: "Draft second" };

function recordText(record: GW): string {
  return `${record[1]}-${record[0] - record[1]} (${record[0]} games)`;
}

function option(choice: Choice, ourRecord: GW, theirRecord: GW): SelectionOption {
  return { choice, ourRecord, theirRecord, edge: shrunk(ourRecord, 10) - shrunk(theirRecord, 10) };
}

const marginOf = (a: SelectionOption, b: SelectionOption) => Math.round(Math.abs(a.edge - b.edge) * 10000);

export function selectionPlan(ctx: Context): SelectionPlan {
  const planCtx = planningContext(ctx);
  const us = ctx.us.bucket;
  const them = ctx.them.bucket;
  const presence = (champ: string) => {
    const cell = ctx.league.champs[champ];
    return cell && ctx.league.games ? (cell.g + cell.bans) / ctx.league.games : 0;
  };
  const contested = Object.keys(ctx.league.champs)
    .map((champ) => ({ champ, presence: presence(champ), open: isFree(planCtx, champ, "us") }))
    .sort((a, b) => b.presence - a.presence || a.champ.localeCompare(b.champ))
    .slice(0, 8);

  const ourFirstPicks: Target[] = Object.entries(us.picks)
    .filter(([champ]) => isFree(planCtx, champ, "us"))
    .map(([champ, cell]) => ({
      champ,
      role: mainRole(cell.role),
      games: cell.g,
      note: `${cell.w}-${cell.g - cell.w} for you`,
      leaguePresence: presence(champ),
    }))
    .sort((a, b) => b.games - a.games || b.leaguePresence - a.leaguePresence || a.champ.localeCompare(b.champ))
    .slice(0, 3)
    .map(({ champ, role, games, note }) => ({ champ, role, games, note }));

  const firstPickGames = them.first[0];
  const theirFirstPicks: Target[] = Object.entries(them.picks)
    .filter(([champ, cell]) => isFree(planCtx, champ, "them") && (cell.fp > 0 || cell.g >= 3))
    .map(([champ, cell]) => ({
      champ,
      role: mainRole(cell.role),
      games: cell.g,
      note: cell.fp > 0
        ? `first-picked ${cell.fp} of ${firstPickGames} games with first pick`
        : `${cell.g} games, never first-picked`,
      firstPicks: cell.fp,
    }))
    .sort((a, b) => b.firstPicks - a.firstPicks || b.games - a.games || a.champ.localeCompare(b.champ))
    .slice(0, 3)
    .map(({ champ, role, games, note }) => ({ champ, role, games, note }));

  const blue = option("blue", us.blue, them.red);
  const red = option("red", us.red, them.blue);
  const first = option("first", us.first, them.second);
  const second = option("second", us.second, them.first);

  const sideMargin = marginOf(blue, red);
  const orderMargin = marginOf(first, second);
  let best: SelectionOption | null = null;
  const sideQualifies = sideMargin >= LEAN_MARGIN_BP;
  const orderQualifies = orderMargin >= LEAN_MARGIN_BP;
  if (sideQualifies && (!orderQualifies || sideMargin >= orderMargin)) best = blue.edge > red.edge ? blue : red;
  else if (orderQualifies) best = first.edge > second.edge ? first : second;

  const reason = best
    ? `${LABEL[best.choice]}: you are ${recordText(best.ourRecord)} ${OUR_PHRASE[best.choice]}, they are ${recordText(best.theirRecord)} ${THEIR_PHRASE[best.choice]}.`
    : "The records do not separate the options, so the choice should rest on the first-pick targets.";

  return {
    game: planCtx.series.current + 1,
    options: [blue, red, first, second],
    best: best ? best.choice : null,
    reason,
    ourFirstPicks,
    theirFirstPicks,
    contested,
  };
}
