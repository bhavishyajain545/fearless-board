import { createContext, useContext } from "react";
import type { Context } from "../engine/recommend";

export const Ctx = createContext<Context | null>(null);

export function useCtx(): Context {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("No draft context");
  return ctx;
}
