# Speed Typer

The [live competitive version](https://speed-typerr.vercel.app) lives on the [speed-typerr-production branch](https://github.com/prince5489/Speed-Typer/tree/speed-typerr-production). Keep this branch separate from `main`, which also serves another website. Automatic Vercel deployments are disabled for this branch.

The existing HTML, CSS and plain JavaScript test runs with a single Node.js server. Node handles accounts, SQLite, server-side scoring and live updates. No bundler or external database service is needed.

## Run locally

Use Node.js 24.11 or later with the built-in `node:sqlite` module. Node 24 may print an experimental SQLite warning. From this folder run

```sh
npm start
```

Open [Speed Typer](http://127.0.0.1:8765/). No build or dependency install is required to run the application. Stop the server with Ctrl+C. Use the same scheme, hostname and port as before to see existing guest history. Opening index.html directly supports local practice only.

Choose **Login → Create an account** to register. Usernames are public, case-insensitive and limited to 3–24 letters, numbers or underscores. Passwords are 15–128 characters. The avatar is generated from initials and Friend ID. Copy the ID from Profile or Friends. To try the social flow locally, open the same URL in another browser profile and create a second account. Use Friends to search for the full ID and send a request. Accept it from the other account. Both accounts need to select the same difficulty and duration to compare records.

## Configuration

Set environment variables in the shell or process manager. No .env loader is used.

| Variable | Default | Purpose |
| --- | --- | --- |
| HOST | 127.0.0.1 | HTTP listener |
| PORT | 8765 | HTTP port |
| ORIGIN | http://127.0.0.1 followed by the selected port | Exact browser origin, including scheme and nonstandard port, without a trailing slash |
| DB_PATH | .data/speed.sqlite in the project | SQLite file on a persistent writable volume |
| CHROME_CHANNEL | chrome | Playwright browser channel for browser tests |

Example for a single Node process behind a same-host HTTPS reverse proxy

```sh
HOST=127.0.0.1 PORT=8765 ORIGIN=https://typing.example.com DB_PATH=/srv/speed/data/speed.sqlite npm start
```

Replace the example domain with the actual public origin. Remote friends need access to the same hosted instance. Terminate TLS at the proxy, forward the original Origin header, disable buffering for /api/events and allow long-lived connections. Keep the Node port private. Serve through Node's asset allowlist. Never publish the project directory or database as a static folder. Apply per-client rate limiting at the proxy. The app also limits by socket address, so a shared proxy shares the login budget. One process owns the live event streams and rate limits.

SQLite creates the schema in schema.sql on startup with foreign keys and WAL enabled. Keep its directory private and persistent. Use SQLite's backup command or stop the server and copy the database with any WAL files for a consistent backup. DB_PATH=:memory: is suitable for disposable development only.

## Data and scoring

- Guests use the existing speedtyper.test.* browser records. Login keeps these separate. Logging out returns to local history. Guest scores cannot be submitted to the leaderboard.
- Accounts have salted scrypt password digests and random 30-day sessions. The database holds a hash of the session identifier. Cookies are HttpOnly, SameSite=Lax and Secure on HTTPS. POST requests require the configured origin and JSON. Logout revokes the current session. Account recovery and email collection are not implemented.
- The server issues a passage and records the first-key start. Only one ranked attempt per account may be active. Starting a new attempt replaces the previous one. The client submits elapsed times and keystrokes for replay. Password inputs are separate. Raw test keystrokes are processed in memory and excluded from history. Only completed, validated scores and per-second summaries enter the results table.
- WPM is the remaining correct character count divided by five and by elapsed minutes. Accuracy counts correct attempts divided by all typed characters, so backspace does not erase mistakes. Rankings use rounded WPM, then rounded accuracy, then earlier record time. Personal bests are distinct for each mode and duration. Choose a duration in History to inspect the separate bests. Profile shows the overall best and average test accuracy.
- Timers are 15, 30, 60 or 120 seconds. Server checks include challenge ownership, single use, server elapsed time, valid ordered events, burst limits, a 300 WPM cap and a submission grace period of 30 seconds. A failed verification displays an unranked result. These checks cannot prove a human typed the sequence.
- Leaderboards contain the viewer and accepted friends. Weekly means a rolling seven days. Arrows compare against positions before the latest matching test in the current group. Server-sent events refresh rankings and notifications. The open ranking page also refreshes every minute. Pending requests, record alerts and acceptance messages appear in Friends. Removing a friend revokes leaderboard access and removes shared alerts.

## Tests

```sh
npm ci
npm test
npm run test:browser
```

The browser suite requires Google Chrome and the pinned Playwright development dependency. Tests start isolated loopback servers on ports 18981 and 18982 and remove their temporary SQLite databases on exit. The API suite advances timestamps only in its disposable database. The browser suite uses real 15-second timers in separate guest and member contexts. Neither suite seeds the app database.

## Hosted Speed Typer

The [production site](https://speed-typerr.vercel.app) uses the Vercel project `speed-typer` and a dedicated Neon PostgreSQL database. The current release was deployed directly. The GitHub main branch shared with another site still contains the older version. A Git-triggered release from that branch could replace this version.

- Vercel runs `node build.js` to copy only the public assets into dist. API functions use api/[action].js, server.js and database.js. The production project supplies DATABASE_URL through its Neon integration. Keep this secret in Vercel. The schema in postgres.sql initializes on first database access.
- Hosted requests require the exact speed-typerr.vercel.app HTTPS origin configured in server.js. Account and ranking refreshes poll every five seconds while visible and idle. Local SQLite uses server-sent events. Browser history, local SQLite accounts and hosted accounts are separate. No local database or account credentials belong in a deployment.
- For a local PostgreSQL browser regression run `TEST_PG=1 npm run test:browser` after npm ci. This uses an isolated PGlite instance. For an actual PostgreSQL development server set SPEED_POSTGRES=1 and supply a separate TLS-enabled development DATABASE_URL. Never run automated fixture tests against a real database.
- To publish this workspace to the same project with an authenticated Vercel CLI, use `vercel link --project speed-typer --scope prince5490`, verify the project, then `vercel deploy --prod`. Keep .vercelignore in place. Do not deploy from the older shared branch.

## Owner dashboard

Open the live [owner setup page](https://speed-typerr.vercel.app/#owner-setup) and register or sign in. Confirm the account shown and enter the private one-use code on that page. After activation use **Admin** in the navigation. The owner can search all registered users, filter by mode and duration, and sort their test counts, speed, accuracy, mistakes and latest test. Guest tests stay on the guest device. The dashboard is read-only.

Registration never grants admin access by itself. The server checks a single database owner ID for each admin request. The private setup code expires after seven days and is invalidated atomically when used. No dashboard credentials belong in version control, a URL, or the deployment.

A trusted operator can provision the first setup code locally using `node setup-owner.js`. For the hosted instance run the same command locally with SPEED_POSTGRES=1 and the production DATABASE_URL supplied securely by Vercel. The script writes a mode-0600 file inside the ignored .data folder and stores only the code digest in the database. It refuses to replace an owner or an unexpired code. After activation delete the consumed local code file. When replacing an expired unused code, move its file aside before running the script again.

## Hindi practice

The designated account receives a language selector after signing in. It starts in Hindi and remembers the last language chosen on that device. Use a device Hindi input method or choose the built-in layout on a physical keyboard and hold Shift for alternate characters. Hindi tests use the existing timer and normalized Unicode code points for scoring. The passage groups vowel signs and conjuncts visually. Hindi history and personal records are separate from English and excluded from the shared English leaderboard. Existing scores default to English.

Run `TEST_PG=1 node test/hindi.js` to exercise the input and saved-score flow using isolated test data.
