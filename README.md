# Traktio

Traktio is a self-hosted Stremio add-on and web dashboard for tracking playback progress. It records activity from Stremio and can import watched history and active playback progress from Trakt.tv.

## Features

- Track movies and TV series from Stremio.
- View in-progress titles, playback progress, and full watch history in the dashboard.
- See episode previews, upcoming air dates, and episode details when metadata is available.
- Optionally import watched history and paused playback from Trakt.tv. Sync is one-way: Trakt.tv to Traktio.
- Protect the dashboard with an owner password or make it public.
- Run locally with Bun or deploy with Docker Compose.

## Requirements

- [Bun](https://bun.sh/) 1.4.3 or newer, or Docker with Docker Compose.
- A public HTTPS URL for an internet-facing deployment.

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

Set `BASE_URL` and replace the example `APP_PASSWORD` with a strong password. Bun loads `.env` automatically. Shell environment variables take precedence over values in the file.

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

Set `TMDB_API_KEY` in `.env`, or add a TMDB API key in **Configure → TMDB ratings**, to enable movie, series, and episode ratings plus TV episode artwork, air-date, and movie artwork enrichment. A key saved in Configure overrides the environment variable and applies without restarting Traktio. Without a key, Traktio uses available Cinemeta metadata and hides unavailable ratings.

### MDBList

Set `MDBLIST_API_KEY` in `.env`, or add an MDBList API key in **Configure → MDBList ratings**, to show aggregated IMDb, TMDB, Rotten Tomatoes, Metacritic, Trakt, and Letterboxd scores in the title detail dialog. Episode rows show the average of the available TMDB and IMDb episode ratings. A key saved in Configure overrides the environment variable and applies without restarting Traktio.

### Trakt.tv

Create an API application on [Trakt](https://trakt.tv/oauth/applications) and set its Client ID as `TRAKT_CLIENT_ID` in `.env`. Register `${BASE_URL}/api/trakt/callback` as the application's redirect URI, then restart Traktio.

In **Configure**, choose **Connect Trakt account** and authorize access. Traktio imports watched movies and episodes plus active playback progress. It syncs on server startup, every six hours, and when you select **Sync now**. Traktio does not send local activity back to Trakt.tv.

## Run with Docker Compose

Create `.env` from `.env.example`, set `BASE_URL` to the public URL, and replace the example `APP_PASSWORD`. Set `TRAKTIO_PUBLIC=false` to password-protect the dashboard or `true` to make it public. Add the optional TMDB and Trakt credentials if needed.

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

## Deploy to Cloudflare Workers Free + Turso Free

Traktio can also run on Cloudflare Workers with a Turso (libSQL) database. The Docker/Bun SQLite deployment remains supported.

1. Create a Turso database and copy its URL and auth token.
2. Copy `wrangler.toml.example` to `wrangler.toml` and set `BASE_URL`, `TURSO_DATABASE_URL`, and optional non-secret variables.
3. Add secrets (never commit them):
   ```sh
   bun run hash-password 'your-dashboard-password' 10000
   bunx wrangler secret put APP_PASSWORD_HASH
   bunx wrangler secret put SESSION_SECRET
   bunx wrangler secret put TURSO_AUTH_TOKEN
   # Optional: TMDB_API_KEY, MDBLIST_API_KEY, TRAKT_CLIENT_ID
   ```
   Precomputing `APP_PASSWORD_HASH` avoids hashing at startup, but unlocking the dashboard still runs PBKDF2 with the iteration count stored in the hash. `bun run hash-password` defaults to 100,000 iterations; use fewer (such as 10,000 above) if unlocking exceeds the Workers Free 10 ms CPU limit. Fewer iterations reduce brute-force resistance. `APP_PASSWORD` also works but hashes at startup.
4. Build the dashboard and deploy:
   ```sh
   bun run deploy:worker
   ```
5. Point Stremio at `https://<your-worker>.workers.dev/<config>/manifest.json`.

The Worker uses a Cron Trigger every six hours for event retention and Trakt sync. Workers Static Assets serve the dashboard; API and add-on JSON requests run through the Worker. Turso access is batched where possible to stay within the Workers Free 50-subrequest limit, but very large histories, watchlists, or Trakt sync datasets may still need a paid plan or manual cleanup.

## Install the Stremio add-on

1. Open your Traktio URL.
2. Go to **Configure**, enter `APP_PASSWORD`, and choose **Generate add-on link**.
3. Select **Install in Stremio**. If the button does not open Stremio, copy the tokenized install URL and add it through Stremio's add-on page.
4. Play a movie or episode in Stremio. Open `/dashboard` to review the tracked progress and activity.

Regenerating the add-on token invalidates the old URL. Install the new URL on each device. Existing tracking history remains attached to the same local account.

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `BASE_URL` | Yes | Public URL used to generate add-on links and the Trakt OAuth callback. |
| `APP_PASSWORD` | Yes | Owner password for add-on link generation and private dashboard access. |
| `APP_PASSWORD_HASH` | No | Precomputed PBKDF2 hash from `bun run hash-password`; alternative to `APP_PASSWORD`. |
| `SESSION_SECRET` | No | Optional secret used to sign the dashboard gate cookie. |
| `PORT` | No | Server port. Defaults to `7000`. |
| `DATABASE_PATH` | No | SQLite database path. Defaults to `./data/traktio.db`. |
| `TRAKTIO_PUBLIC` | No | Set to `true` to allow public dashboard access; defaults to `false`. |
| `TRUST_PROXY` | No | Set to `1` only behind a trusted reverse proxy. |
| `TZ` | No | Time zone used to group activity by day. Defaults to `Asia/Jakarta`. |
| `TMDB_API_KEY` | No | Optional fallback TMDB v3 API key for ratings, artwork, and episode schedule metadata. Can also be saved in Settings. |
| `MDBLIST_API_KEY` | No | Optional fallback MDBList API key for aggregated provider scores in title details. Can also be saved in Settings. |
| `TRAKT_CLIENT_ID` | No | Trakt API application Client ID for account connection and import. |

Never commit `.env`, credentials, database files, or tokenized add-on URLs.

## Data and privacy

- Traktio starts tracking after the add-on is installed; it does not import older Stremio history.
- Trakt imports are matched by IMDb ID. Removing an item from Trakt does not erase its local Traktio history.
- OAuth access and refresh tokens are stored in the local SQLite database. Protect the database volume and its backups.
- The add-on URL contains a tracking token. Anyone with the URL can submit activity to that Traktio account; do not share it publicly.
- Token hashes, rather than raw add-on tokens, are stored in SQLite.
- When `TRAKTIO_PUBLIC=true`, anyone can view the dashboard. Use `false` to require the owner password.
- Metadata and images may be provided by Cinemeta, TMDB, and MDBList and are subject to their availability and terms.
- Version 1 tracks movies and TV series.

## Development

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
bun run build
```

Database schema changes belong in a new numbered migration under `src/db/migrations/`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and pull request guidelines. Security issues should be reported privately as described in [SECURITY.md](SECURITY.md).

## License

Traktio is licensed under the MIT License. See [LICENSE](LICENSE).
