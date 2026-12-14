import { motion } from "motion/react";
import { Lightbulb, Radar } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { suggest } from "../engine/recommend";
import { useApp } from "../store";
import { Bar, ChampIcon, Panel, RoleTag } from "./bits";
import { useCtx } from "./useCtx";

const TONE = { good: "text-good", warn: "text-warn", info: "text-ink-300" } as const;
const MARK = { good: "+", warn: "!", info: "·" } as const;

export function Suggestions() {
  const ctx = useCtx();
  const lock = useApp((s) => s.lock);
  const result = useMemo(() => suggest(ctx), [ctx]);

  if (!result) {
    return (
      <Panel title="Suggestions" testId="suggestions" className="shrink-0">
        <p className="p-4 text-sm text-ink-300">This draft is complete. Record the result, then start the next game: every champion picked here is carried into the Fearless tracker.</p>
      </Panel>
    );
  }
  const ours = result.actor === "us";
  const top = result.items[0]?.score ?? 1;
  return (
    <Panel
      testId="suggestions"
      className="shrink-0"
      title={
        <span className="flex items-center gap-2">
          {ours ? <Lightbulb size={15} className="text-gold" /> : <Radar size={15} className="text-red-side" />}
          {ours ? `Suggested ${result.type}s for you` : `What ${ctx.them.name} may ${result.type}`}
        </span>
      }
      right={<span className="text-[11px] font-semibold text-ink-400">{result.label}</span>}
    >
      <ol className="flex max-h-[520px] xl:max-h-[46vh] flex-col gap-1.5 overflow-y-auto p-2.5">
        {result.items.length === 0 && <li className="p-2 text-sm text-ink-400">Not enough history in this data scope to suggest anything. Widen the data scope in the top bar.</li>}
        {result.items.map((item, i) => (
          <motion.li key={`${result.label}-${item.champ}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.025, duration: 0.18 }}>
            <button
              onClick={() => { try { lock(item.champ); } catch (e) { toast.error((e as Error).message); } }}
              data-suggestion={item.champ}
              title={ours ? `Lock ${item.champ} as your ${result.type}` : `Record ${item.champ} as their ${result.type}`}
              className="group w-full rounded-xl border border-ink-700 bg-ink-900 p-2.5 text-left transition hover:border-gold"
            >
              <span className="flex items-center gap-2.5">
                <ChampIcon name={item.champ} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-white">{item.champ}</span>
                    <RoleTag role={item.role} />
                    <span className="ml-auto text-[11px] font-bold text-ink-400 group-hover:text-gold">{ours ? "Lock" : "Record"}</span>
                  </span>
                  <span className="mt-1.5 block"><Bar value={(item.score / top) * 100} tone={ours ? "gold" : "red"} /></span>
                </span>
              </span>
              <ul className="mt-2 flex flex-col gap-0.5 pl-0.5">
                {item.reasons.slice(0, 4).map((r) => (
                  <li key={r.text} className="flex gap-1.5 text-[12px] leading-snug text-ink-300">
                    <span className={`w-2 shrink-0 text-center font-bold ${TONE[r.tone]}`}>{MARK[r.tone]}</span>
                    <span>{r.text}</span>
                  </li>
                ))}
              </ul>
            </button>
          </motion.li>
        ))}
      </ol>
      <p className="border-t border-ink-700 px-4 py-2 text-[11px] leading-snug text-ink-400">
        Ranked by a fixed, documented formula over the counts shown. Small samples are pulled toward 50%. The call is yours.
      </p>
    </Panel>
  );
}
