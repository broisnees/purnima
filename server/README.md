# Purnima server

The sync server for Purnima. It publishes two kinds of calendar data to the apps:

- **core**, which I maintain: BS month-length tables, tithi overrides, and national events. A core event can hide a computed festival and replace it with the official date.
- **organisations** (schools, offices, government bodies, communities): their own holidays and events, a brand colour and a logo. People follow one with its join code or pick it from the public directory.

The model is **compute locally, correct remotely**. The app computes BS dates, tithis and the standard festivals on the device, so it works offline and opens instantly. The server only sends corrections and additions, as a delta per source, and the app stores them locally. The wire contract lives in [`../shared/api.ts`](../shared/api.ts); the server parses and converts dates with the app's own [`../src/lib/bs.ts`](../src/lib/bs.ts).

Bun, `Bun.serve` and `bun:sqlite` (WAL). No framework, no npm dependencies. The same routes also run on Cloudflare, with D1 as the database (see [Cloudflare](#cloudflare)).

## Run

```sh
cd server
bun run seed     # optional: a demo school with a few BS 2083 events
bun run start    # or: bun run dev (restarts on change)
bun test
```

The dashboard is at <http://localhost:8787/admin>.

On first start without `THITHI_ADMIN_TOKEN`, the server makes a super token, stores only its hash, and prints it once:

```
Super admin token (shown once, only its hash is stored):

  tho_...
```

`bun run seed` prints the same way, one line each:

```
super token: tho_...              (only when this run created it)
demo-school token: tho_...
demo-school join code: K7QF-3MXP
```

Seeding skips everything when `demo-school` already exists. A lost super token is replaced by setting `THITHI_ADMIN_TOKEN`, which always wins over the stored hash.

### Docker

The server imports `src/lib` and `shared` from the app, so the build context is the repo root. BuildKit (the default builder in current Docker) reads `server/Dockerfile.dockerignore` and sends only those folders.

```sh
docker build -f server/Dockerfile -t purnima-server .
docker run -d -p 8787:8787 -v thithi-data:/data -e THITHI_ADMIN_TOKEN=tho_yourtoken purnima-server
docker exec <container> bun src/seed.ts   # optional demo data
```

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Listen port. |
| `THITHI_DB` | `./data/thithi.db` | SQLite file. Its folder is created. `/data/thithi.db` in Docker. |
| `THITHI_ADMIN_TOKEN` | unset | Super token. Unset: generated on first start and printed once. |
| `THITHI_PUBLIC_URL` | the request's origin | The address apps and AI agents use. Set it to the public `https` address once the server is hosted. |
| `THITHI_GOOGLE_CLIENT_ID`, `THITHI_GOOGLE_CLIENT_SECRET` | unset | Google sign-in for the dashboard. Create an OAuth client (Web application) in Google Cloud and add `<THITHI_PUBLIC_URL>/auth/google/callback` as a redirect URI (`http://localhost:8787/auth/google/callback` locally). Unset: only token sign-in. |
| `THITHI_AI` | on when a credential exists | `0` turns off photo and PDF import. Import uses Claude through `ANTHROPIC_API_KEY` or a profile from `ant auth login`. |
| `THITHI_TRUST_PROXY` | unset | `1` to take the client IP from the last `X-Forwarded-For` entry. Set it behind a proxy, or the auth rate limit sees every request as the proxy's. |

## API

Public routes send `Access-Control-Allow-Origin: *` and JSON. Every error is `{ "error": "..." }` with the matching status. Dates are day numbers (days since 1970-01-01). Admin write bodies also take `"bs:2083-09-15"` and `"ad:2026-12-30"`.

### Public

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/v1/sync?c=core:0,kmc-school:12` | `SyncResponse`. At most 20 sources. Cursor 0 is a full snapshot without tombstones; otherwise rows with a newer revision plus `deleted` ids. `gone: true` for an unknown or deleted org. Weak `ETag`, 304 on `If-None-Match`, gzip above 1 KB. |
| GET | `/v1/join/:code` | `JoinResponse`. Ignores case, dashes and spaces. |
| GET | `/v1/orgs?q=` | `DirectoryResponse`: public orgs matching name or slug, at most 50. |
| GET | `/v1/orgs/:slug` | `OrgProfile` of a public org. |
| GET | `/v1/orgs/:slug/logo/:hash.png` | The logo, cached for a year (`immutable`). `OrgProfile.logo` is this path. |
| GET | `/v1/festival-keys` | `{ festivals: [{ key, en, ne }] }`: every computed festival, for `hides`. |
| GET | `/healthz` | `{ ok: true, version }` |

### Admin

`Authorization: Bearer <token>`. The super token can do everything; an org token only manages its own org and its events. Ten failed sign-ins a minute from one IP answer 429. Bodies are capped at 1 MB, logos at 256 KB, calendar photos and PDFs at 10 MB. `core` has no write route for anyone: a write to it answers 403.

| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| GET | `/v1/admin/me` | any | `{ role: 'super' }` or `{ role: 'org', org }` |
| GET | `/v1/admin/orgs` | super | `{ orgs }` with join codes |
| POST | `/v1/admin/orgs` | super | `{ slug, name, kind, color, public, about?, website? }` → `{ org, token, joinCode }` |
| PATCH | `/v1/admin/orgs/:slug` | super, own org | Any of name, kind, color, public, about, website, `weekStart` (0 Sunday to 6 Saturday), `weekend` (up to 3 weekdays). `null` clears about and website. |
| DELETE | `/v1/admin/orgs/:slug` | super | Tombstone: apps get `gone`, the slug stays taken. |
| PUT / DELETE | `/v1/admin/orgs/:slug/logo` | super, own org | PUT takes a raw PNG body. |
| POST | `/v1/admin/orgs/:slug/token` | super, own org | `{ token }`, shown once; the old one stops working. |
| GET / POST | `/v1/admin/orgs/:slug/join-code` | super, own org | Show or rotate: `{ joinCode }` |
| GET | `/v1/admin/sources/:source/events?from=&to=` | super, own org | `{ events }` overlapping the day range, by start date. `core` is super only. |
| POST | `/v1/admin/sources/:source/events` | super, own org | A `WireEvent` without `id`. `end` defaults to `start`, spans at most 366 days. `hides` only on core. |
| PATCH / DELETE | `/v1/admin/sources/:source/events/:id` | super, own org | PATCH merges and revalidates the whole event. |
| POST | `/v1/admin/sources/:source/events/import` | super, own org | `{ csv }` with columns title, title_ne, start, end, holiday, icon, color, note, repeat. All rows or none; a failure returns `errors: [{ line, error }]`. |
| GET | `/v1/admin/sources/:source/events.json` | super, own org | Every event with BS date strings, ready to edit. |
| PUT | `/v1/admin/sources/:source/events.json?dry=1` | super, own org | `{ events }` becomes the whole calendar in one revision. Items with an `id` update, without one are added, missing ones are removed. Answers `{ added, updated, removed, unchanged }`; `dry=1` only counts. Errors list every bad item. |
| POST | `/v1/admin/sources/:source/extract?hint=` | super, own org | Raw image (PNG, JPEG, WebP, GIF) or PDF body. Claude reads the calendar and returns `{ events, notes }` for review; nothing is saved. 503 without a credential. |
| GET | `/v1/admin/features` | any | `{ ai, publicUrl, mcp }` |
| GET | `/v1/admin/core/bs-years` | any | `{ years }` |
| GET | `/v1/admin/core/tithis` | super | `{ tithis }` |
| POST | `/mcp` | own org | MCP over Streamable HTTP (stateless JSON-RPC). Tools: get_calendar_info, list_events, add_events, update_event, delete_events, replace_all_events, convert_date. |
| POST | `/mcp/public` | public | The national calendar over MCP, read-only, no account. Tools: get_day, find_festival, list_festivals, find_tithi, convert_date. |
| GET | `/llms.txt` | public | The API explained for AI agents. |

## The core calendar

`core/core.json` is the only way to change `core`: BS month lengths (`bsYears`), tithi corrections (`tithis`) and national events (`events`, each with a stable lowercase `id`). On start the server reconciles the database with the file in one revision: changed rows update, events missing from the file become tombstones, and an unchanged file publishes nothing. A file with mistakes stops the server with every problem listed. Run `bun run core:check` before committing a change.

### Sync details

- Every write takes the next global revision from `meta.rev` in its own transaction and stamps the rows it changes. `source_rev` keeps each source's latest revision, so the ETag is a hash of the requested cursors and those revisions: a 304 never reads the event tables.
- Deleted events, removed tithi overrides (`tithi: -1`) and removed BS years (`months: []`) stay as rows so the removal reaches apps that already hold them. A full snapshot leaves them out.
- A cursor newer than the source's revision (the database was restored from an older backup) gets a full snapshot.
- Every calendar has a visibility. **public**: in the directory. **code**: hidden; the join code follows it. **invite**: no join code; only one-time links (`POST /v1/invite/:token`) let a phone follow.
- Joining by code or link returns a follower key. The app sends its keys as `X-Thithi-Keys: slug=key,...`. An invite-only calendar without a valid key comes back as `{ gone: true, locked: true }`, so switching a calendar to invite-only keeps everyone who already joined and drops everyone else.

## Public MCP

`/mcp/public` answers questions like "when is Dashain?" for any AI assistant that speaks MCP. It needs no key, reads nothing from the database and changes nothing. The answers come from the app's own calendar code in `../src/lib` with the corrections in `core/core.json`, so the assistant and the app agree. "Today" is the date in Nepal.

Every result starts with `answer`, a sentence an assistant can repeat, followed by the details. Dates can be written as "tomorrow", "15 Poush 2083" or "2083-09-15" (a plain year up to 2034 is AD, later ones BS), and near spellings of a festival still find it.

**Speed.** `worker/mcp.ts` runs this endpoint as a Worker of its own, `purnima-mcp`, near the caller instead of next to the database in Seoul. Its route takes `/mcp/public` ahead of the main Worker, which answers the same way when the route is absent. It speaks MCP 2026-07-28 (no handshake, a tool list clients may keep for an hour) and the older versions. Finished answers stay in memory, up to 4 MB, keyed by the day in Nepal.

```sh
bunx wrangler deploy -c wrangler.mcp.jsonc
```

Deploy it together with the main Worker whenever `core.json` or the calendar code changes, or the two answer differently.

BS 2067 to 2083 follow published calendars ([coverage](core/COVERAGE.md)). Days outside those years carry `calculated: true` and a note that the official date can differ. When a new year is published in `core.json`, move `PUBLISHED` in `src/mcp-public.ts` with it.

```sh
claude mcp add --transport http purnima https://purnima.safis.fyi/mcp/public
```

Followed calendars, personal events and Google Calendar are not reachable here. They need a signed-in user, which belongs on `/mcp` behind authentication.

## Accounts and sharing

Anyone can sign in with Google at `/admin`, make calendars (up to 20 owned per account) and share them:

- **Team.** An owner makes a one-time editor link (`kind: editor`). The person signs in with Google and becomes an editor: they edit events and the profile. Owners also manage visibility, links, the team and agent keys. A calendar always keeps one owner.
- **Followers.** One-time follow links (1 to 50 at a time, 1 to 30 days) for any visibility. Each works once, for one phone. Opening it in a browser shows instructions and does not use it up. "Remove all followers" revokes every follower key.
- **AI agents.** Owners make named agent keys. A key edits events (REST and `/mcp`) for that one calendar and nothing else; each can be revoked alone.

The super token stays as the server operator's key, and old per-org admin tokens keep working as owner tokens.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/auth/google?next=#/...` | anyone | Starts Google sign-in (PKCE). |
| POST | `/auth/logout` | session | Ends the session. |
| GET | `/v1/auth` | anyone | `{ google }`: whether Google sign-in is set up. |
| GET / PATCH / DELETE | `/v1/admin/orgs/:slug/members[/:id]` | member / owner | Team list, `{ role }`, remove (anyone may leave). |
| GET / POST / DELETE | `/v1/admin/orgs/:slug/invites[/:id]` | editor (follow), owner (editor) | `{ kind, count, days, label }` makes links, shown once. |
| DELETE | `/v1/admin/orgs/:slug/followers` | owner | Revokes every follower key. |
| POST | `/v1/admin/invites/accept` | session | `{ token }` joins a team from an editor link. |
| GET / POST / DELETE | `/v1/admin/orgs/:slug/keys[/:id]` | owner | Agent keys, `{ label }`; the key is shown once. |
| GET / POST | `/v1/invite/:token` | anyone | Look at, or use, a follow link. POST answers `{ org, key }`. |
| GET | `/i/:token` | anyone | The page a link opens in a browser. |

## Onboarding an organisation

1. I create the org from the dashboard (Organisations → New organisation) or with `POST /v1/admin/orgs`.
2. The dashboard shows the admin token and join code once, with copy buttons. I hand both to the organisation over a private channel.
3. They sign in at `/admin` with the token, set their colour, logo, about text and week, and add events on the calendar, in the JSON view, from a photo or PDF of their printed calendar, or through an AI assistant over MCP.
4. They publish the join code (notice board, website, a poster). People type it in the app to follow the calendar. A public org also appears in the in-app directory.

A lost token is rotated from the org's page by me or by the org; the join code rotates the same way without dropping anyone who already joined.

## Backup

Everything lives in one SQLite file. With the server stopped, copy `thithi.db`. While it runs, writes may still sit in `thithi.db-wal`, so either copy all of `thithi.db`, `-wal` and `-shm` together, or take a consistent snapshot:

```sh
sqlite3 data/thithi.db ".backup 'Purnima-$(date +%F).db'"
```

A clean shutdown (SIGINT or SIGTERM) checkpoints the WAL into the main file.

## Deployment

- Run it behind a TLS proxy (Caddy, nginx, a platform's edge) and set `THITHI_TRUST_PROXY=1`. The server speaks plain HTTP.
- It needs one persistent volume for `THITHI_DB`. Fly.io (a volume mounted at `/data`), Railway (a volume), or any VPS with Docker or Bun all work. Run one instance: SQLite is the single writer.
- Set `THITHI_ADMIN_TOKEN` from the platform's secret store rather than relying on the printed one.
- Sync responses carry `Cache-Control: no-cache` with an ETag, so a CDN in front can revalidate cheaply; logos are immutable and cache forever.

## Cloudflare

Live at <https://purnima.safis.fyi> (dashboard at `/admin`), on the `broisnees` account. The old address, <https://thithi.jotko.workers.dev>, serves the same Worker and stays on because installed apps sync from it (`DEFAULT_SERVER` in `src/config.ts`).

### How it runs

- **One Worker, one D1 database.** The Worker ([`worker/index.ts`](worker/index.ts)) runs the same route table as Bun ([`src/routes.ts`](src/routes.ts)) with the `purnima` D1 database behind it. The Worker keeps nothing between requests, so any number of copies can run at once.
- **Storage adapter.** [`src/sql.ts`](src/sql.ts) is one call: `batch`, a list of statements that all apply or none do. [`src/sql-bun.ts`](src/sql-bun.ts) wraps `bun:sqlite`; [`src/sql-d1.ts`](src/sql-d1.ts) wraps D1. [`src/app.ts`](src/app.ts) is the Bun side: file database, dashboard files from disk, gzip.
- **Read, then write.** D1 has no transaction that spans a read and a write. A write that depends on what it read carries that assumption in its batch (`bump` and `commit` in [`src/schema.ts`](src/schema.ts)): if someone got in between, the batch rolls back and runs again from a fresh read.
- **Core calendar.** Each copy of the Worker compares the hash of the bundled `core/core.json` with the one in the database on its first request and syncs it when they differ, so a core change ships with `wrangler deploy`.
- **Dashboard.** `bun scripts/build-assets.ts` (run by `wrangler deploy` as the build command) writes `dist/`: `admin.html`, the prebuilt `admin/bs.js`, the icons and a `_headers` file with the page's CSP. Workers Static Assets serves those without running the Worker.
- **Client IP.** The auth rate limit keys on `CF-Connecting-IP`. The count is in the database for a minute, under a keyed hash of the address.
- **Compression.** Cloudflare compresses responses itself, so the Worker never gzips.

### Deploy

```sh
cd server
bun install
bunx wrangler d1 migrations apply purnima --remote   # only after adding a file to migrations/
bunx wrangler deploy        # builds dist/, bundles worker/index.ts, uploads both
```

`bunx wrangler dev` runs the same thing locally with a local D1 (`bunx wrangler d1 migrations apply purnima --local` first). A change to the tables goes in both `src/db.ts` or `src/accounts.ts` and a new file in `migrations/`; `test/d1.test.ts` fails when they differ. Put local secrets in `server/.dev.vars` (gitignored), for example `THITHI_ADMIN_TOKEN=tho_local`.

After changing `wrangler.jsonc`, run `bunx wrangler types --env-interface CfEnv` and check the Worker with `bunx tsc --noEmit -p tsconfig.worker.json`.

### Secrets and settings

| Name | Kind | Meaning |
| --- | --- | --- |
| `THITHI_ADMIN_TOKEN` | secret | The super token. My copy is in `server/.cloudflare-admin-token` (gitignored). |
| `THITHI_PUBLIC_URL` | var in `wrangler.jsonc` | `https://purnima.safis.fyi`. |
| `THITHI_GOOGLE_CLIENT_ID`, `THITHI_GOOGLE_CLIENT_SECRET` | secrets, set | Google sign-in. The OAuth client (Web application) lists `https://purnima.safis.fyi/auth/google/callback` as the redirect URI. |
| `ANTHROPIC_API_KEY` | secret, unset | AI photo and PDF import. |

Rotate the super token:

```sh
bun -e "import {randomBytes} from 'node:crypto'; process.stdout.write('tho_'+randomBytes(32).toString('base64url'))" > .cloudflare-admin-token
bunx wrangler secret put THITHI_ADMIN_TOKEN < .cloudflare-admin-token
```

`wrangler secret put` deploys a new version, and the new token works as soon as that version is live.

### Where the data lives

Everything is in the `purnima` D1 database (Asia-Pacific). Look at it with `bunx wrangler d1 execute purnima --remote --command "SELECT ..."` or in the Cloudflare dashboard.

- **Copy:** `bunx wrangler d1 export purnima --remote --output data/purnima.sql`. It holds email addresses and token hashes, so keep it in `data/` (gitignored).
- **Undo:** `bunx wrangler d1 time-travel restore purnima --timestamp <time>` goes back to any minute of the last 7 days (30 on the paid plan).

Before D1 the data lived in the `Thithi` Durable Object. Its class is still in the Worker, unused, because removing it deletes that copy.

### Limits

- **One database, one writer.** D1 runs one query at a time. An unchanged sync is a single query of indexed lookups. Free plan: 5 million rows read and 100,000 written a day, 50 queries a request; a request here stays under 30.
- **Storage.** 500 MB per database on the free plan, 10 GB on the paid one; values up to 2 MB (logos are capped at 256 KB); at most 100 bound parameters per statement, so long lists travel as one JSON parameter.
- **Latency.** Static files answer from the nearest edge. API calls travel to the one region that holds the database, so they cost one extra hop from far away.
- **AI import** has not been tried on Workers. It runs only once `ANTHROPIC_API_KEY` is set; `ant auth login` profiles do not exist there.

