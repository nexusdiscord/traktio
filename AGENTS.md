# Repository Guidelines

## Project Structure & Module Organization

The backend is in `src/`: `domain/` contains core rules, `db/` contains SQLite access and ordered SQL migrations, `addon/` handles Stremio requests, and `web/` contains HTTP routes and authentication. The React/Vite dashboard lives in `web/src/`. Bun tests are grouped in `tests/unit/` and `tests/integration/`, with shared setup in `tests/helpers/`. Operational files include `scripts/`, `Dockerfile`, and `docker-compose.yml`.

## Build, Test, and Development Commands

Use Bun 1.4.3 or newer and install with `bun install --frozen-lockfile`.

- `bun run dev` starts the backend with hot reload.
- `bun run dev:web` starts the Vite dashboard and proxies API requests to the local backend.
- `bun test` runs the unit and integration suites.
- `bun run typecheck` checks both backend and web TypeScript projects.
- `bun run build` type-checks and builds the production web assets.
- `bun run start` starts the production server; `docker compose up -d --build` builds and starts the container.

## Coding Style & Naming Conventions

Use strict TypeScript and keep modules focused by domain. Match nearby code: single-quoted strings, two-space indentation, and no required semicolons. Use descriptive `camelCase` names for values and functions, and `PascalCase` for React components and types. No formatter or linter command is configured, so keep changes consistent with the surrounding files.

## Testing Guidelines

Write tests with Bun's `bun:test` APIs (`describe`, `it`, and `expect`). Name test files `*.test.ts` or `*.test.tsx`, and place them under the matching unit or integration directory. Reuse helpers from `tests/helpers/`; integration tests should clean up resources such as temporary databases in `finally` blocks. Run `bun test` and `bun run typecheck` for changes that affect behavior or types.

## Commit & Pull Request Guidelines

Recent history uses short, imperative subjects with prefixes such as `fix:`, `docs:`, and `feat:` (for example, `fix: load .env at startup`). Keep commits focused. PRs should explain the user-visible change, note relevant configuration or migration effects, link an issue when applicable, and include test/typecheck results. Add screenshots for dashboard or other visual changes.

## Security & Configuration

Copy `.env.example` to `.env` for local setup. Keep passwords, tokens, and deployment values out of commits; do not commit `.env` or local database data. Add schema changes as a new numbered migration in `src/db/migrations/`.
