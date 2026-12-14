Explore this repository and write `.junie/guidelines.md` for future coding-agent sessions on this project.

Cover, from what you actually find in the files:
- what the project is and who it is for (README.md);
- the directory layout and what each part does;
- the exact commands to install, type-check, unit-test, build, and run the Playwright suite (read package.json, vite.config.ts, playwright.config.ts and .github/workflows/ci.yml), and which ones need a build first;
- the data pipeline, and the rule that licensed match data is never committed (README.md, .gitignore, pipeline/, scripts/);
- the code conventions you can observe in src/engine and src/ui (TypeScript strictness, naming, pure functions vs UI, how reasons and sample sizes are shown) and how tests are written in tests/ and e2e/;
- what to check before declaring a change finished.

Keep it under 120 lines of Markdown. Write only that one file. Do not change any other file. Do not run git commit or git push. Do not open or print anything under data-local/.
