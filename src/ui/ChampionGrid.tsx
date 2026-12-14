import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { DRAFT_ORDER, canTake, nextStep, poolOwnerAt, unavailable } from "../engine/draft";
import { rolesOf } from "../engine/stats";
import type { Role } from "../engine/types";
import { ROLES, ROLE_LABEL } from "../engine/types";
import { useApp } from "../store";
import { ChampIcon } from "./bits";
import { useCtx } from "./useCtx";

export function ChampionGrid() {
  const ctx = useCtx();
  const lock = useApp((s) => s.lock);
  const addChampion = useApp((s) => s.addChampion);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<Role | "all">("all");
  const [hide, setHide] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const game = ctx.series.games[ctx.series.current];
  const stepIndex = nextStep(game);
  const done = stepIndex === -1;
  const actor = done ? "us" : poolOwnerAt(game, stepIndex);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tiles = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    return ctx.stats.champions
      .filter((c) => !q || c.toLowerCase().replace(/[^a-z0-9]/g, "").includes(q))
      .filter((c) => role === "all" || rolesOf(ctx.roles[c]).includes(role))
      .map((c) => {
        const why = unavailable(ctx.series, ctx.series.current, c, actor);
        return { champ: c, why, free: !done && canTake(ctx.series, ctx.series.current, c) };
      })
      .filter((t) => !hide || t.free)
      .sort((a, b) => {
        if (!q) return 0;
        const sa = a.champ.toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(q) ? 0 : 1;
        const sb = b.champ.toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(q) ? 0 : 1;
        return sa - sb;
      });
  }, [ctx, query, role, hide, actor, done]);

  const take = (champ: string) => {
    try {
      lock(champ);
      setQuery("");
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const firstFree = tiles.find((t) => t.free);
  const exact = ctx.stats.champions.some((c) => c.toLowerCase() === query.trim().toLowerCase());
  const step = done ? null : DRAFT_ORDER[stepIndex];

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="champion-grid">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
        <label className="relative min-w-[180px] flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && firstFree && query.trim()) take(firstFree.champ);
              if (e.key === "Escape") { setQuery(""); input.current?.blur(); }
            }}
            placeholder={step ? `Search a champion to ${step.type}  ( / )` : "Draft complete"}
            aria-label="Search champions"
            className="w-full rounded-[10px] border border-ink-600 bg-ink-900 py-2 pr-3 pl-9 text-sm text-ink-100 placeholder:text-ink-400 focus:border-gold focus:outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Role filter">
          {(["all", ...ROLES] as const).map((r) => (
            <button key={r} role="tab" aria-selected={role === r} className="chip" onClick={() => setRole(r)}>
              {r === "all" ? "All" : ROLE_LABEL[r]}
            </button>
          ))}
        </div>
        <button className="chip" aria-pressed={hide} onClick={() => setHide(!hide)} title="Hide champions that cannot be taken now">
          Available only
        </button>
      </div>
      <p className="px-4 pt-2 text-[11px] text-ink-400">
        Corner numbers: <span className="font-semibold text-blue-side">your</span> and <span className="font-semibold text-red-side">their</span> games on the champion in this data scope. Enter takes the first match.
      </p>
      <div className="mt-2 grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(74px,1fr))] content-start gap-1.5 overflow-y-auto px-3 pb-3">
        {tiles.map(({ champ, why, free }) => {
          const ours = ctx.us.bucket.picks[champ]?.g ?? 0;
          const theirs = ctx.them.bucket.picks[champ]?.g ?? 0;
          const tag = !why ? null : why.reason === "fearless" ? `G${why.game}` : why.reason === "banned" ? "BAN" : "PICK";
          const title = !why
            ? `${champ}: you ${ours} games, they ${theirs} games`
            : why.reason === "fearless"
              ? `${champ}: burned, picked in game ${why.game} by ${why.by === "us" ? ctx.us.name : ctx.them.name}`
              : `${champ}: already ${why.reason} this game`;
          return (
            <button
              key={champ}
              disabled={!free}
              onClick={() => take(champ)}
              title={title}
              data-champ={champ}
              data-state={free ? "free" : why?.reason ?? "closed"}
              className={`group relative flex flex-col items-center gap-1 rounded-xl border px-1 pt-2 pb-1.5 text-center transition ${
                free ? "border-transparent hover:border-gold hover:bg-ink-800" : "border-transparent opacity-60"
              }`}
            >
              <span className="relative">
                <ChampIcon name={champ} size={46} muted={!!why} />
                {ours > 0 && !why && <span className="absolute -top-1.5 -left-1.5 rounded-md bg-ink-950 px-1 text-[10px] font-bold text-blue-side ring-1 ring-ink-700">{ours}</span>}
                {theirs > 0 && !why && <span className="absolute -top-1.5 -right-1.5 rounded-md bg-ink-950 px-1 text-[10px] font-bold text-red-side ring-1 ring-ink-700">{theirs}</span>}
                {tag && (
                  <span className={`absolute inset-x-0 bottom-0 rounded-b-[10px] py-px text-[9px] font-extrabold tracking-wider ${why?.reason === "fearless" ? "bg-gold text-ink-950" : "bg-ink-950/90 text-ink-200"}`}>
                    {tag}
                  </span>
                )}
              </span>
              <span className={`w-full truncate text-[11px] font-medium ${why ? "text-ink-400 line-through" : "text-ink-200"}`}>{champ}</span>
            </button>
          );
        })}
        {tiles.length === 0 && (
          <div className="col-span-full flex flex-col items-center gap-3 py-10 text-sm text-ink-400">
            <span>No champion matches.</span>
            {query.trim().length >= 2 && !exact && role === "all" && (
              <button className="btn" onClick={() => { addChampion(query); toast.success(`${query.trim()} added to the champion list`); }}>
                <Plus size={14} /> Add "{query.trim()}" as a champion
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
