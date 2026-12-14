import type { Context } from "./recommend";
import { isFree } from "./recommend";
import { planningContext } from "./prep";
import { mainRole, shrunk } from "./stats";
import type { GW, Role, Side } from "./types";

export interface FirstPick { champ: string; role: Role | null; games: number; note: string }
export interface SideOption {
  side: Side;
  ourRecord: GW;
  theirRecord: GW;
  firstPicks: FirstPick[];
}
export interface SidePlan {
  game: number;
  contested: { champ: string; presence: number; open: boolean }[];
  options: [SideOption, SideOption];
  lean: Side | null;
  leanReason: string;
}

function recordText(record: GW): string {
  return `${record[1]}-${record[0] - record[1]} (${record[0]} games)`;
}

export function sidePlan(ctx: Context): SidePlan {
  const planCtx = planningContext(ctx);
  const presence = (champ: string) => {
    const cell = ctx.league.champs[champ];
    return cell && ctx.league.games ? (cell.g + cell.bans) / ctx.league.games : 0;
  };
  const contested = Object.keys(ctx.league.champs)
    .map((champ) => ({ champ, presence: presence(champ), open: isFree(planCtx, champ, "us") }))
    .sort((a, b) => b.presence - a.presence || a.champ.localeCompare(b.champ))
    .slice(0, 8);

  const blueFirstPicks = Object.entries(ctx.us.bucket.picks)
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

  const firstPickGames = ctx.them.bucket.first[0];
  const redFirstPicks = Object.entries(ctx.them.bucket.picks)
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

  const ourBlue = ctx.us.bucket.blue;
  const ourRed = ctx.us.bucket.red;
  const theirBlue = ctx.them.bucket.blue;
  const theirRed = ctx.them.bucket.red;
  const edgeBlue = shrunk(ourBlue, 10) - shrunk(theirRed, 10);
  const edgeRed = shrunk(ourRed, 10) - shrunk(theirBlue, 10);
  let lean: Side | null = null;
  let leanReason: string;
  if (Math.abs(edgeBlue - edgeRed) >= 0.08) {
    lean = edgeBlue > edgeRed ? "blue" : "red";
    const ours = lean === "blue" ? ourBlue : ourRed;
    const theirs = lean === "blue" ? theirRed : theirBlue;
    const theirsSide = lean === "blue" ? "red" : "blue";
    leanReason = `The ${lean}-side edge is larger: your record on ${lean} is ${recordText(ours)}, while their record on ${theirsSide} is ${recordText(theirs)}.`;
  } else {
    leanReason = `The records do not separate the sides: you are ${recordText(ourBlue)} on blue and ${recordText(ourRed)} on red, while they are ${recordText(theirRed)} on red and ${recordText(theirBlue)} on blue, so the choice should rest on the first-pick targets.`;
  }

  return {
    game: planCtx.series.current + 1,
    contested,
    options: [
      { side: "blue", ourRecord: ourBlue, theirRecord: theirRed, firstPicks: blueFirstPicks },
      { side: "red", ourRecord: ourRed, theirRecord: theirBlue, firstPicks: redFirstPicks },
    ],
    lean,
    leanReason,
  };
}