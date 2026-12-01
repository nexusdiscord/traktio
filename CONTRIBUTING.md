# Contributing to Traktio

Thanks for helping improve Traktio. Please use English for issues, pull requests, code comments intended for contributors, and user-facing documentation.

## Development setup

Use Bun 1.4.3 or newer:

```sh
bun install --frozen-lockfile
cp .env.example .env
```

Set `BASE_URL` and a strong `APP_PASSWORD` in `.env`. Optional TMDB and Trakt credentials are not needed for most local development or tests.

Run the backend and web development server in separate terminals:

```sh
bun run dev
bun run dev:web
```

## Before opening a pull request

Run the checks affected by your change. For behavior or type changes, run the full set:

```sh
bun test
bun run typecheck
bun run build
```

Add or update tests under `tests/unit/` or `tests/integration/` for behavior changes. Keep database schema changes in a new numbered migration under `src/db/migrations/`.

For dashboard changes, include a screenshot in the pull request description. Document any new environment variables in `.env.example` and `README.md`. Never include real credentials, local databases, or tokenized add-on URLs.

## Pull requests

- Keep changes focused and explain the user-visible behavior.
- Include relevant test and build results.
- Note configuration or migration changes.
- Use a short imperative commit subject with a prefix such as `feat:`, `fix:`, or `docs:`.
