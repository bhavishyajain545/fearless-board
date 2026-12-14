import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Relative base so the same build works on GitHub Pages (/fearless-board/) and locally.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
