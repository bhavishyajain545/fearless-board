import { sidePlan } from "../engine/side";
import { useApp } from "../store";
import { ChampIcon, Panel, RoleTag, Sample } from "./bits";
import { useCtx } from "./useCtx";

function recordLabel(record: [number, number]) {
  return `${record[1]}-${record[0] - record[1]}`;
}

export function SidePlanner() {
  const ctx = useCtx();
  const setSide = useApp((s) => s.setSide);
  const plan = sidePlan(ctx);
  const ourSide = ctx.series.games[ctx.series.current].ourSide;

  return (
    <Panel testId="side-planner" title={`Side choice for game ${plan.game}`} className="shrink-0">
      <div className="flex flex-col gap-3 p-3">
        <p className="text-[12px] leading-snug text-ink-300">{plan.leanReason}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {plan.options.map((option) => {
            const opponentSide = option.side === "blue" ? "red" : "blue";
            return (
              <section key={option.side} className="flex flex-col gap-2 rounded-xl border border-ink-700 bg-ink-900/70 p-2.5">
                <h3 className={`text-sm font-bold capitalize ${option.side === "blue" ? "text-blue-side" : "text-red-side"}`}>{option.side}</h3>
                <div className="flex flex-col gap-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-300">You on {option.side}</span>
                    <span className="flex items-center gap-1.5"><b className="text-white">{recordLabel(option.ourRecord)}</b><Sample n={option.ourRecord[0]} /></span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-300">Them on {opponentSide}</span>
                    <span className="flex items-center gap-1.5"><b className="text-white">{recordLabel(option.theirRecord)}</b><Sample n={option.theirRecord[0]} /></span>
                  </div>
                </div>
                <div>
                  <div className="label mb-1">{option.side === "blue" ? "Your picks if drafting first" : "Their first picks when drafting first"}</div>
                  {option.firstPicks.length ? (
                    <ul className="flex flex-col gap-1">
                      {option.firstPicks.map((pick) => (
                        <li key={pick.champ} className="flex items-center gap-1.5 text-[11px]">
                          <ChampIcon name={pick.champ} size={26} />
                          <span className="min-w-0 flex-1">
                            <span className="mr-1 font-semibold text-ink-100">{pick.champ}</span>
                            <RoleTag role={pick.role} />
                            <span className="mt-0.5 block leading-tight text-ink-400">{pick.note}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-[11px] text-ink-400">No likely first picks in this data scope.</p>}
                </div>
                <button
                  className="btn mt-auto w-full justify-center"
                  data-testid={`take-${option.side}`}
                  aria-pressed={ourSide === option.side}
                  onClick={() => setSide(option.side)}
                >
                  Play {option.side}
                </button>
              </section>
            );
          })}
        </div>
        <div>
          <div className="label mb-1.5">Most contested champions · league picks and bans</div>
          <div className="flex flex-wrap gap-1.5">
            {plan.contested.map((champ) => (
              <span key={champ.champ} title={`${champ.champ}: ${champ.open ? "open for you" : "not open for you"}; presence ${champ.presence.toFixed(2)} per game`}>
                <ChampIcon name={champ.champ} size={30} muted={!champ.open} />
              </span>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}