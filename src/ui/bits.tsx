import type { ReactNode } from "react";
import type { Role } from "../engine/types";
import { ROLE_LABEL } from "../engine/types";

function hue(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function abbr(name: string) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(" ").filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  const w = words[0] ?? "?";
  return w[0].toUpperCase() + (w[1] ?? "").toLowerCase();
}

/** Champion marker drawn from the name alone: the app ships no game artwork. */
export function ChampIcon({ name, size = 40, muted = false }: { name: string; size?: number; muted?: boolean }) {
  const h = hue(name);
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-[10px] font-bold text-white/95 select-none"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, size * 0.36),
        background: muted ? "var(--color-ink-700)" : `linear-gradient(140deg, hsl(${h} 62% 44%), hsl(${(h + 40) % 360} 58% 26%))`,
        boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.12)",
        filter: muted ? "grayscale(1)" : undefined,
        opacity: muted ? 0.55 : 1,
      }}
    >
      {abbr(name)}
    </span>
  );
}

export const ROLE_SHORT: Record<Role, string> = { top: "TOP", jungle: "JNG", mid: "MID", bot: "BOT", support: "SUP" };

export function RoleTag({ role }: { role: Role | null }) {
  if (!role) return null;
  return (
    <span title={ROLE_LABEL[role]} className="rounded bg-ink-700 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-ink-300">
      {ROLE_SHORT[role]}
    </span>
  );
}

export function Panel({ title, right, children, className = "", testId }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; testId?: string }) {
  return (
    <section className={`panel flex min-h-0 flex-col ${className}`} data-testid={testId}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-2 border-b border-ink-700 px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-ink-100">{title}</h2>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Bar({ value, tone = "gold" }: { value: number; tone?: "gold" | "blue" | "red" }) {
  const color = tone === "gold" ? "var(--color-gold)" : tone === "blue" ? "var(--color-blue-side)" : "var(--color-red-side)";
  return (
    <span className="block h-1 w-full overflow-hidden rounded-full bg-ink-700">
      <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </span>
  );
}

export function Sample({ n }: { n: number }) {
  return <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-semibold text-ink-400" title="Sample size (games)">n={n}</span>;
}
