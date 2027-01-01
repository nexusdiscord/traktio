# Traktio

Traktio is a self-hosted Stremio add-on and web dashboard for tracking playback progress. It records activity from Stremio and can import watched history and active playback progress from Trakt.tv.

## Features

- Track movies and TV series from Stremio, including playback progress, watched states, and library events.
- Dashboard with continue watching, up next, playback progress, and full watch history.
- Watchlist and a release calendar for followed series.
- Watch statistics with All time, This year, and This month filters.
- Mark whole titles or individual episodes as watched or unwatched.
- Title details with cast, directors and creators, similar titles, trailers, and episode previews when metadata is available.
- Ratings and aggregated scores from TMDB and MDBList when those integrations are configured.
- Search for movies, series, and people (requires a TMDB API key).
- Custom Stremio catalogs, including MDBList playlist import (requires an MDBList API key), plus a built-in watchlist catalog.
- Optionally import watched history and paused playback from Trakt.tv. Sync is one-way: Trakt.tv to Traktio.
- Protect the dashboard with an owner password or make it public.
- Run locally with Bun or Docker Compose, or deploy to Cloudflare Workers with Cloudflare D1 or Turso on the free plans.

## Requirements

- [Bun](https://bun.sh/) 1.5.0 or newer, or Docker with Docker Compose.
- A public HTTPS URL for an internet-facing deployment.
- For the Cloudflare deployment: a free Cloudflare account and a GitHub account (fork the repository, or let the Deploy button copy it into your account).

## Quick start with Bun

Install the locked dependencies:

```sh
bun install --frozen-lockfile
```

Create a local environment file and set the required values:

```sh
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Set `BASE_URL` and a strong `APP_PASSWORD`. Bun loads `.env` automatically. Shell environment variables take precedence over values in the file.

Start the server:

```sh
bun run dev
```

Open `http://localhost:7000`. To use the Vite development server with API proxying, run this in a second terminal:

```sh
bun run dev:web
```

## Optional integrations

### TMDB

Set `TMDB_API_KEY` in `.env`, or add a TMDB API key in **Settings → Ratings → TMDB**, to enable movie, series, and episode ratings plus TV episode artwork, air-date, and movie artwork enrichment. A TMDB key is also required for search, title credits, similar titles, trailers, and person/company pages. A key saved in Settings overrides the environment variable and applies without restarting Traktio. Without a key, Traktio uses available Cinemeta metadata and hides unavailable ratings.

### MDBList

Set `MDBLIST_API_KEY` in `.env`, or add an MDBList API key in **Settings → Ratings → MDBList**, to show aggregated IMDb, TMDB, Rotten Tomatoes, Metacritic, Trakt, and Letterboxd scores in the title detail dialog. Episode rows show the average of the available TMDB and IMDb episode ratings. The MDBList key is also required to import an MDBList playlist into a custom catalog. A key saved in Settings overrides the environment variable and applies without restarting Traktio.

### Trakt.tv

Create an API application on [Trakt](https://trakt.tv/oauth/applications) and set its Client ID as `TRAKT_CLIENT_ID` in `.env` (or as a Worker secret on Cloudflare). Register `${BASE_URL}/api/trakt/callback` as the application's redirect URI, then restart Traktio.

In **Settings**, choose **Connect Trakt account** and authorize access. Traktio imports watched movies and episodes plus active playback progress. It syncs on server startup, every six hours, and when you select **Sync now**. Traktio does not send local activity back to Trakt.tv.

## Run with Docker Compose

Create `.env` from `.env.example`, set `BASE_URL` to the public URL, and set a strong `APP_PASSWORD`. Set `TRAKTIO_PUBLIC=false` to password-protect the dashboard or `true` to make it public. Add the optional TMDB, MDBList, and Trakt credentials if needed.

Build and start the service:

```sh
docker compose up -d --build
```

Check the service:

```sh
docker compose ps
curl http://localhost:7000/healthz
```

SQLite data is stored in the `traktio-data` named volume and survives container recreation. Back up this volume to preserve tracking history and the connected Trakt account.

For an internet-facing deployment, use HTTPS through a reverse proxy. Set `TRUST_PROXY=1` only when the application is behind a trusted proxy that overwrites forwarded headers.

## Deploy to Cloudflare Workers + D1 (free plans)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/nexusdiscord/traktio)

Traktio runs on the Cloudflare Workers Free plan with a Cloudflare D1 database by default, which is also free. Turso (libSQL) remains supported as an alternative database. No VPS or paid plan is needed. The Bun and Docker self-hosted SQLite deployments remain supported.

### One-click deploy with the button

1. **Fork this repository first** (recommended): choose **Fork** on GitHub so the deployment has its own copy in your account and you can pull future updates. Then open the deploy page for your fork by replacing `<your-github-username>` in this URL:
   `https://deploy.workers.cloudflare.com/?url=https://github.com/<your-github-username>/traktio`
   If you skip the fork, clicking the **Deploy to Cloudflare** button above still works: Cloudflare copies the upstream repository into your GitHub account automatically.
2. Authorize GitHub and Cloudflare. Cloudflare opens the setup page for the repository.
3. Keep the detected build command (`bun run build`) and deploy command (`bun run deploy`). Cloudflare provisions the Worker, the `traktio-db` D1 database bound as `DB`, the static assets, and the six-hour Cron Trigger from [`wrangler.toml`](wrangler.toml). No database ID or manual D1 setup is required.
4. On the setup page fill in the two required secrets:
   - `APP_PASSWORD` — a strong owner password for the dashboard and add-on links.
   - `SESSION_SECRET` — any long random string, for example from `openssl rand -hex 32`.
   Optional integrations can be left empty; add them later in the Cloudflare dashboard under your Worker's **Settings → Variables and Secrets**.
5. Select **Deploy** and wait for the build to finish.
6. Open `https://<your-worker>.<your-subdomain>.workers.dev`. `GET /healthz` should return `{"ok":true}`.
7. Go to `/configure` (**Settings**), enter the owner password, select **Generate add-on link**, then **Install in Stremio**.

The first request after deployment applies all SQL migrations to D1 in one atomic batch, tracked in the `schema_migrations` table. `BASE_URL` is optional on Workers: add-on links and the Trakt OAuth callback use the request origin, so `workers.dev` URLs and custom domains work without extra configuration. To force a different public URL, add `BASE_URL` as a Worker variable (not a secret) in the dashboard or under `[vars]` in `wrangler.toml`.

### Deploy from the CLI with Wrangler

Prerequisites: a free Cloudflare account and [Bun](https://bun.sh/) 1.5.0 or newer.

```sh
bun install --frozen-lockfile
bunx wrangler login
bunx wrangler secret put APP_PASSWORD
bunx wrangler secret put SESSION_SECRET
bun run deploy
```

`bun run deploy` builds the dashboard and runs `wrangler deploy`. On the first deploy, Wrangler (4.45 or newer) creates the `traktio-db` D1 database, binds it as `DB`, and writes the new `database_id` back into [`wrangler.toml`](wrangler.toml); commit that change if you track the repository in Git. Optional secrets: `TMDB_API_KEY`, `MDBLIST_API_KEY`, `TRAKT_CLIENT_ID`.

Check the deployment:

```sh
curl https://traktio.<your-subdomain>.workers.dev/healthz
```

#### Password hashing on the free plan

Unlocking the dashboard verifies the password with PBKDF2 using the iteration count stored in the hash. Workers Free allows 10 ms of CPU time per invocation. When only `APP_PASSWORD` is provided, the Worker hashes it once per isolate with 10,000 iterations so startup fits that budget. To control the iteration count yourself, precompute a hash and store it instead:

```sh
bun run hash-password 'your-dashboard-password' 10000
bunx wrangler secret put APP_PASSWORD_HASH
```

When `APP_PASSWORD_HASH` is set it takes precedence over `APP_PASSWORD`. The hash script defaults to 100,000 iterations; use a lower count such as 10,000 on Workers Free if unlocking exceeds the CPU limit. Fewer iterations reduce brute-force resistance, so choose a long, unique password.

### Alternative database: Turso (libSQL)

Turso (libSQL) is supported for Workers as an alternative to D1 on Turso's free tier. The Worker picks the database automatically: a D1 binding named `DB` takes precedence; when it is absent, `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` select Turso. The Deploy to Cloudflare button uses the committed [`wrangler.toml`](wrangler.toml) and therefore provisions D1; for Turso, deploy from the CLI.

1. Create a Turso database and note its URL and auth token.
2. Replace the D1 configuration with the Turso template:
   ```sh
   cp wrangler.toml.example wrangler.toml    # PowerShell: Copy-Item wrangler.toml.example wrangler.toml
   ```
   Then set `TURSO_DATABASE_URL` under `[vars]` in `wrangler.toml` (or as a Worker variable in the Cloudflare dashboard). Keep the auth token out of the file.
3. Store the secrets and deploy:
   ```sh
   bun install --frozen-lockfile
   bunx wrangler login
   bunx wrangler secret put TURSO_AUTH_TOKEN
   bunx wrangler secret put APP_PASSWORD
   bunx wrangler secret put SESSION_SECRET
   bun run deploy
   ```
4. Open `/healthz` and `/configure` (**Settings**) as above. Migrations run automatically on the first request and are tracked in `schema_migrations`, exactly like D1.

The Worker uses the Turso (libSQL) adapter for this mode, with the same schema and features. Turso's own free-plan limits apply to the database; the D1 limits listed below do not. [`wrangler.toml.example`](wrangler.toml.example) is a template you copy over `wrangler.toml` — Wrangler does not read it automatically.

### Develop against local D1

```sh
bun install --frozen-lockfile
cp .dev.vars.example .dev.vars    # PowerShell: Copy-Item .dev.vars.example .dev.vars
# Edit .dev.vars: set APP_PASSWORD and SESSION_SECRET
bun run dev:worker
```

Open `http://localhost:8787`. `dev:worker` builds the dashboard and starts `wrangler dev` with a local D1 database stored under `.wrangler/state`.

### Cloudflare free-plan limits to keep in mind

- Workers Free includes 100,000 requests per day and 10 ms of CPU time per invocation. D1 Free includes 5 million rows read per day, 100,000 rows written per day, 5 GB total storage, a 500 MB maximum database size, and 50 queries per Worker invocation.
- Playing a title sends one add-on event; the event row, progress upsert, and related state are committed as a single D1 batch to keep query counts low.
- Large Trakt imports or very large histories and watchlists can exceed the free per-invocation or daily limits. Importing from Trakt is optional.
- The Cron Trigger runs every six hours for event retention and automatic Trakt sync and is included in the free plan.
- Limits and terms are set by Cloudflare; see [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

### Back up D1

Use **Cloudflare dashboard → D1 → traktio-db → Export**, or after the database ID has been written into `wrangler.toml`:

```sh
bunx wrangler d1 export traktio-db --remote --output=traktio-backup.sql
```

## Install the Stremio add-on

1. Open your Traktio URL.
2. Go to **Settings** (`/configure`), enter `APP_PASSWORD`, and choose **Generate add-on link**.
3. Select **Install in Stremio**. If the button does not open Stremio, copy the tokenized install URL and add it through Stremio's add-on page.
4. Play a movie or episode in Stremio. Open `/dashboard` to review the tracked progress and activity.

Regenerating the add-on token invalidates the old URL. Install the new URL on each device. Existing tracking history remains attached to the same local account.

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `BASE_URL` | Yes for Bun/Docker; optional on Workers | Public URL used to generate add-on links and the Trakt OAuth callback. On Workers it defaults to the request origin. |
| `APP_PASSWORD` | Yes (or set `APP_PASSWORD_HASH`) | Owner password for add-on link generation and private dashboard access. |
| `APP_PASSWORD_HASH` | No | Precomputed PBKDF2 hash from `bun run hash-password`; alternative to `APP_PASSWORD`. |
| `SESSION_SECRET` | No | Optional secret used to sign the dashboard gate cookie. |
| `PORT` | No | Server port. Defaults to `7000`. |
| `DATABASE_PATH` | No | SQLite database path for Bun/Docker. Defaults to `./data/traktio.db`. Ignored on Workers, which use the `DB` D1 binding or Turso instead. |
| `TURSO_DATABASE_URL` | No | Turso (libSQL) URL for the Workers alternative database. Used only when the D1 binding `DB` is absent. |
| `TURSO_AUTH_TOKEN` | No | Turso database auth token. Store as a Worker secret, never in `wrangler.toml`. |
| `TRAKTIO_PUBLIC` | No | Set to `true` to allow public dashboard access; defaults to `false`. |
| `TRUST_PROXY` | No | Set to `1` only behind a trusted reverse proxy. |
| `TZ` | No | Time zone used to group activity by day. Defaults to `Asia/Jakarta`. |
| `TMDB_API_KEY` | No | Optional fallback TMDB v3 API key for ratings, artwork, and episode schedule metadata. Can also be saved in Settings. |
| `MDBLIST_API_KEY` | No | Optional fallback MDBList API key for aggregated provider scores in title details. Can also be saved in Settings. |
| `TRAKT_CLIENT_ID` | No | Trakt API application Client ID for account connection and import. |

Never commit `.env`, credentials, database files, or tokenized add-on URLs.

On Cloudflare Workers the database comes from the `DB` D1 binding in [`wrangler.toml`](wrangler.toml) (`database_name = "traktio-db"`). If that binding is not present, the Worker uses `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` instead. `PORT`, `DATABASE_PATH`, and `TRUST_PROXY` only apply to the Bun/Docker server. Set secrets with `wrangler secret put` or the dashboard; never put them in `wrangler.toml`.

## Data and privacy

- Traktio starts tracking after the add-on is installed; it does not import older Stremio history.
- Trakt imports are matched by IMDb ID. Removing an item from Trakt does not erase its local Traktio history.
- OAuth access and refresh tokens are stored in the SQLite, D1, or Turso database. Protect the database volume (or your Cloudflare/Turso account and database) and its backups.
- The add-on URL contains a tracking token. Anyone with the URL can submit activity to that Traktio account; do not share it publicly.
- Token hashes, rather than raw add-on tokens, are stored in the database.
- When `TRAKTIO_PUBLIC=true`, anyone can view the dashboard; owner-only settings still require the owner password. Use `false` to require the owner password for the dashboard too.
- Metadata and images may be provided by Cinemeta, TMDB, and MDBList and are subject to their availability and terms.
- Version 1 tracks movies and TV series.

## Development

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
bun run build
```

Database schema changes belong in a new numbered migration under `src/db/migrations/`; run `bun run generate:migrations` to regenerate the embedded migration list.

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and pull request guidelines. Security issues should be reported privately as described in [SECURITY.md](SECURITY.md).

## License

Traktio is licensed under the MIT License. See [LICENSE](LICENSE).
