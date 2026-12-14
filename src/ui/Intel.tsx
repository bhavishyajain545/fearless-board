import { useMemo, useState } from "react";
import { burnedFor } from "../engine/draft";
import { buildPrep } from "../engine/prep";
import { depthChart, lineup, pct, rate } from "../engine/stats";
import { ROLES, ROLE_LABEL } from "../engine/types";
import { ChampIcon, Panel, Sample } from "./bits";
import { useCtx } from "./useCtx";

const TABS = ["Pools", "Bans", "Series shift", "Macro"] as const;

export function Intel() {
  const ctx = useCtx();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Pools");
  const them = ctx.them.bucket;
  const gone = burnedFor(ctx.series, ctx.series.current, "them");
  const game = ctx.series.games[ctx.series.current];
  const taken = new Set(game.actions.filter((a): a is string => !!a));
  const players = lineup(ctx.them);
  const prep = useMemo(() => buildPrep(ctx), [ctx]);

  return (
    <Panel testId="intel" className="xl:h-full" title={<span className="truncate">Opponent: {ctx.them.name}</span>} right={<Sample n={them.games} />}>
      <div className="border-b border-ink-700 px-4 py-2.5 text-[12px] text-ink-300">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span><b className="text-white">{them.wins}-{them.games - them.wins}</b> ({pct(rate(them.wins, them.games))})</span>
          <span className="text-blue-side">Blue {them.blue[1]}-{them.blue[0] - them.blue[1]}</span>
          <span className="text-red-side">Red {them.red[1]}-{them.red[0] - them.red[1]}</span>
          <span>First pick {them.first[1]}-{them.first[0] - them.first[1]}</span>
          <span>Second pick {them.second[1]}-{them.second[0] - them.second[1]}</span>
        </div>
        <div className="mt-1 text-[11px] text-ink-400" title={ctx.them.events.map((e) => e.name).join("\n")}>
          From {ctx.them.events.length} event{ctx.them.events.length === 1 ? "" : "s"}: {ctx.them.events.map((e) => e.name.replace(/^.* - /, "")).join(", ")}
          {ctx.series.minPatch !== null && <> · Patches {ctx.them.patches ? `${ctx.them.patches[0]} to ${ctx.them.patches[1]}` : "none available"}</>}
        </div>
      </div>
      <div className="flex gap-1 px-3 pt-2.5" role="tablist" aria-label="Opponent tendencies">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className="chip" onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === "Pools" && (
          <div className="flex flex-col gap-3">
            {ROLES.map((role) => {
              const chart = depthChart(ctx.them, role).slice(0, 7);
              return (
                <div key={role} data-role={role}>
                  <div className="mb-1 flex items-baseline justify-between">
                    <span className="text-[12px] font-bold text-ink-100">{ROLE_LABEL[role]} <span className="font-medium text-ink-400">{players[role] ?? ""}</span></span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {chart.length === 0 && <span className="text-[12px] text-ink-500">No games in this scope.</span>}
                    {chart.map((c) => {
                      const burned = gone.has(c.champ);
                      const used = taken.has(c.champ);
                      const off = burned || used;
                      return (
                        <div key={c.champ} className="flex items-center gap-2 text-[12px]" data-burned={burned || undefined}>
                          <ChampIcon name={c.champ} size={22} muted={off} />
                          <span className={`w-[92px] truncate font-medium ${off ? "text-ink-500 line-through" : "text-ink-100"}`}>{c.champ}</span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700">
                            <span className="block h-full rounded-full" style={{ width: `${(c.g / chart[0].g) * 100}%`, background: off ? "var(--color-ink-500)" : "var(--color-red-side)" }} />
                          </span>
                          <span className="w-[74px] text-right text-ink-300">{burned ? <b className="text-gold">burned</b> : used ? "taken" : `${c.g} g · ${c.w}-${c.g - c.w}`}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {tab === "Bans" && (
          <div className="flex flex-col gap-4 text-[12px]">
            <List title="They ban" hint={`of ${them.games} games`} rows={prep.theirBans.map((b) => ({ champ: b.champ, n: b.n, note: `${b.p1} first phase` }))} max={them.games} />
            <List title="Banned against them" hint="what other teams respect" rows={prep.bansAgainst.map((b) => ({ champ: b.champ, n: b.n, note: pct(rate(b.n, them.games)) }))} max={them.games} />
            <List title="Their first pick when drafting first" hint={`of ${prep.firstPickGames} such games`} rows={prep.firstPicks.map((b) => ({ champ: b.champ, n: b.n, note: pct(rate(b.n, prep.firstPickGames)) }))} max={prep.firstPickGames} />
          </div>
        )}
        {tab === "Series shift" && (
          <div className="flex flex-col gap-2 text-[12px]">
            <p className="text-ink-300">Champions they reach for more often in games 3 to 5 than in games 1 and 2: what the draft looks like once the first choices are burned.</p>
            {prep.shift.length === 0 && <p className="text-ink-500">No clear shift in this scope ({them.gameNo.slice(2).reduce((a, b) => a + b, 0)} late-series games on record).</p>}
            {prep.shift.map((s) => (
              <div key={s.champ} className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5">
                <ChampIcon name={s.champ} size={26} />
                <span className="flex-1 font-semibold text-white">{s.champ}</span>
                <span className="text-right text-ink-300">
                  <b className="text-warn">{pct(rate(s.late, s.lateGames))}</b> late ({s.late} of {s.lateGames})<br />
                  {pct(rate(s.early, s.earlyGames))} early ({s.early} of {s.earlyGames})
                </span>
              </div>
            ))}
          </div>
        )}
        {tab === "Macro" && (
          <div className="flex flex-col gap-1 text-[12px]">
            <p className="mb-1 text-ink-300">Early-game habits, as context for the draft: a team that takes first dragon most games is drafting for bot-side priority.</p>
            {prep.macro.length === 0 && <p className="text-ink-500">No objective data in this scope.</p>}
            {prep.macro.map((m) => (
              <div key={m.label} className="flex justify-between border-b border-ink-700/60 py-1"><span className="text-ink-300">{m.label}</span><span className="font-semibold text-white">{m.value}</span></div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function List({ title, hint, rows, max }: { title: string; hint: string; rows: { champ: string; n: number; note: string }[]; max: number }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between"><span className="font-bold text-ink-100">{title}</span><span className="text-[11px] text-ink-400">{hint}</span></div>
      {rows.length === 0 && <span className="text-ink-500">Nothing on record.</span>}
      <div className="flex flex-col gap-1">
        {rows.map((r) => (
          <div key={r.champ} className="flex items-center gap-2">
            <ChampIcon name={r.champ} size={22} />
            <span className="w-[92px] truncate font-medium text-ink-100">{r.champ}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700"><span className="block h-full rounded-full bg-ink-300" style={{ width: `${max ? (r.n / max) * 100 : 0}%` }} /></span>
            <span className="w-[92px] text-right text-ink-300"><b className="text-white">{r.n}</b> · {r.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
