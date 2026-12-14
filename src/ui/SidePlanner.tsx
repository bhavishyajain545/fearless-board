import type { Choice, Target } from "../engine/side";
import { selectionPlan } from "../engine/side";
import type { GW, Side } from "../engine/types";
import { useApp } from "../store";
import { ChampIcon, Panel, RoleTag, Sample } from "./bits";
import { useCtx } from "./useCtx";

const LABEL: Record<Choice, string> = { blue: "Blue side", red: "Red side", first: "Draft first", second: "Draft second" };
const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

function recordLabel(record: GW) {
  return `${record[1]}-${record[0] - record[1]}`;
}

function TargetList({ title, targets }: { title: string; targets: Target[] }) {
  return (
    <div>
      <div className="label mb-1">{title}</div>
      {targets.length ? (
        <ul className="flex flex-col gap-0.5">
          {targets.map((target) => (
            <li key={target.champ} className="flex items-center gap-1.5 text-[11px]" title={`${target.champ}: ${target.note}`}>
              <ChampIcon name={target.champ} size={20} />
              <span className="font-semibold text-ink-100">{target.champ}</span>
              <RoleTag role={target.role} />
              <span className="min-w-0 flex-1 truncate text-ink-400">{target.note}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-[11px] text-ink-400">No likely picks in this data scope.</p>}
    </div>
  );
}

export function SidePlanner() {
  const ctx = useCtx();
  const chooseSelection = useApp((s) => s.chooseSelection);
  const plan = selectionPlan(ctx);
  const game = ctx.series.games[ctx.series.current];
  const ourSide = game.ourSide;
  const weDraftFirst = (game.firstPick ?? "blue") === ourSide;

  const isCurrent = (choice: Choice) =>
    choice === "blue" || choice === "red" ? ourSide === choice : choice === "first" ? weDraftFirst : !weDraftFirst;
  const take = (choice: Choice) => {
    if (choice === "blue" || choice === "red") chooseSelection(choice, weDraftFirst ? choice : other(choice));
    else chooseSelection(ourSide, choice === "first" ? ourSide : other(ourSide));
  };

  return (
    <Panel testId="side-planner" title={`First Selection for game ${plan.game}`} className="!min-h-min">
      <div className="flex flex-col gap-2 p-2.5">
        <ul className="flex flex-col gap-1">
          {plan.options.map((option) => (
            <li key={option.choice} data-testid={`option-${option.choice}`} className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900/70 px-2 py-1 text-[11px]">
              <span className="flex w-[76px] shrink-0 flex-col leading-tight">
                <b className={option.choice === "blue" ? "text-blue-side" : option.choice === "red" ? "text-red-side" : "text-ink-100"}>{LABEL[option.choice]}</b>
                {plan.best === option.choice && <span className="w-fit rounded bg-gold/20 px-1 text-[9px] font-bold uppercase tracking-wide text-gold" data-testid="lean-tag">lean</span>}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1 whitespace-nowrap"><span className="w-9 text-ink-400">You</span><b className="text-white">{recordLabel(option.ourRecord)}</b><Sample n={option.ourRecord[0]} /></span>
                <span className="flex items-center gap-1 whitespace-nowrap"><span className="w-9 text-ink-400">Them</span><b className="text-white">{recordLabel(option.theirRecord)}</b><Sample n={option.theirRecord[0]} /></span>
              </span>
              <button
                className="btn shrink-0 !px-2.5 !py-1 !text-[11px]"
                data-testid={`take-${option.choice}`}
                aria-pressed={isCurrent(option.choice)}
                onClick={() => take(option.choice)}
              >
                Take
              </button>
            </li>
          ))}
        </ul>
        <p className="text-[11px] leading-snug text-ink-300">{plan.reason}</p>
        <TargetList title="If you draft first" targets={plan.ourFirstPicks} />
        <TargetList title="If they draft first" targets={plan.theirFirstPicks} />
        <div>
          <div className="label mb-1">Most contested</div>
          <div className="flex flex-wrap gap-1">
            {plan.contested.map((champ) => (
              <span key={champ.champ} title={`${champ.champ}: ${champ.open ? "open for you" : "not open for you"}; picked or banned in ${Math.round(champ.presence * 100)}% of games`}>
                <ChampIcon name={champ.champ} size={26} muted={!champ.open} />
              </span>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}
