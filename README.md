# Oboe Journey

Responsive Japanese study app organized around learner-owned decks. Study sessions stay within the deck and practice mode the learner selected.

## Requirements

- Node.js 24 or newer (the project is currently checked with Node 26.13)
- pnpm 12.23.0 (pinned in `package.json`)
- MongoDB is optional for the initial app shell; features that persist accounts and decks require a local or Atlas database.

## Local development

```powershell
pnpm install
Copy-Item .env.example .env
pnpm db:start
pnpm dev
```

The web client runs at `http://localhost:5173`; the Fastify API runs at `http://localhost:3000`. The API liveness endpoint is `GET /health`.

In local development, use the web origin configured in `WEB_ORIGIN`. If it is a loopback address or a private IPv4 address, requests from `localhost` or `127.0.0.1` on the same port redirect to that explicitly configured origin so authentication cookies and exact-origin checks agree. Other hosts are not redirected or trusted. To use a LAN address, set `WEB_ORIGIN` to the web address and set both `BETTER_AUTH_URL` and `VITE_API_BASE_URL` to the API address on that same host; restart both servers after changing `.env`. If the LAN address changes, update these three settings. If the web page cannot reach the API, check that both processes are running.

`pnpm db:start` starts a local MongoDB container bound only to `127.0.0.1:27017`; Docker Desktop must be running. The API and Vite load the root `.env` file, and Vite exposes only variables prefixed with `VITE_` to browser code.

Set `BETTER_AUTH_SECRET` in `.env` to a unique random value of at least 32 characters before starting the API with MongoDB. Run `pnpm db:setup` before using the app for the first time.

Email verification, password recovery, and optional reminders support Resend or Brevo. The default `EMAIL_PROVIDER=resend` uses `EMAIL_API_KEY` and `EMAIL_FROM`; the Resend test sender is limited to the account owner. For Brevo, set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY` and `BREVO_FROM` to a sender verified in Brevo. Brevo may require separate transactional-email activation and may rewrite free-address senders; verify delivery before relying on it. With no email configuration, recovery reports that email is not configured. Never commit credentials.

To diagnose activation failures, check the deployed API's `Brevo sandbox probe` log or run `pnpm --filter @nihongo/api exec tsx src/checkMail.ts` on the affected host. This check uses a fixed test address and sandbox drop mode. An accepted response verifies API access only. For `ip_not_authorized`, compare the service's current outbound ranges in Render with Brevo's authorized IPs. Keep unknown-IP blocking enabled. For `invalid_credentials`, check the deployed provider and secret binding. Match the support reference to the API request ID without logging addresses, codes, credentials or provider bodies.

After a failed send, wait for the server's retry time. A failed resend preserves the previous code and its original expiry. Guests linking an existing account can review device and account decks after signing in. Confirming a merge transfers new starter decks and their positions. Existing copies keep their current reviews and schedules. Unmerged sessions stay on the device. Removing guest progress requires separate confirmation.

Card audio accepts MP3, WAV, Ogg, WebM and MP4 audio up to 5 MB. Card images accept PNG, JPEG and WebP up to 5 MB. In development, uploads are stored in the ignored `apps/api/.media/` directory. For production, configure all four `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET_NAME` values for a private Cloudflare R2 bucket; without them uploads are unavailable. Media is served by the authenticated API and is not publicly accessible. Browser recording requires microphone permission, and text-to-speech requires a Japanese voice on the device.

An owned deck can import up to 200 vocabulary cards from a UTF-8 CSV file (up to 512 KB). The importer previews rows and lets the learner map Japanese, meaning and optional reading columns before saving valid rows. CSV import does not attach audio files or audio links; add recordings to individual cards after import. A deck can be published explicitly when it contains 1–200 cards. Its text, including examples, notes, tags and grammar exercises, becomes public; private audio and images are not shared. Downloading creates an independent private copy. Signed-in users can report a public deck once; operators with database access can inspect open reports with `pnpm moderation list` and resolve one with `pnpm moderation resolve <report-id> dismiss` or `pnpm moderation resolve <report-id> unpublish`. Keep access to the database limited to trusted operators. If a public deck subsequently exceeds 200 cards, it is temporarily unavailable in public discovery until its size is reduced.

Cards can be marked as vocabulary, kanji or grammar. A grammar cloze uses one answer in `{{...}}`; three optional distractors enable multiple choice, otherwise learners type the answer. The kanji writing pad checks each stroke's order, direction and approximate position against locally hosted KanjiVG data. It allows ungraded practice when reference data is unavailable; recognition is approximate and the learner still rates recall separately. Stroke data is © Ulrich Apel and KanjiVG contributors, licensed CC BY-SA 3.0; source and attribution are in `apps/web/public/kanji-strokes/README.txt`.

The interface supports Vietnamese and English. The selection is stored in the current browser; learner-created and community card content stays in its original language. Starter decks copied to a library use the interface language selected at the time of copying.

Starter content is maintained in this project: the basic kana, voiced sounds and combinations, plus a small set of beginner vocabulary and kanji examples. N5 is an approximate study label, not an official JLPT vocabulary list. User-created decks can optionally specify a JLPT level; discovery filters use the declared level and actual card types. Published decks are anonymous unless their owner explicitly opts in to show their profile name. Browsing and practice remain available to guests; signed-in learners can explicitly create a private copy to record FSRS progress, or choose an unsaved practice session.

Review ratings and FSRS scheduling are stored per user, card and practice mode. The daily goal and new-card limit affect the recommended queue; learners can deliberately study extra cards. An unfinished session is stored with the account and can be resumed on another device; the browser also keeps a local backup. In-app reminders are shown when the app is opened on an enabled study day and reviews are due. Optional email reminders require a verified learner email, configured provider credentials, and a running API. The API checks for due reminders every five minutes; `pnpm reminders:run` also supports an external scheduler. The job uses a per-user and local-day key, a lease and provider idempotency keys; uncertain Brevo sends are only retried within a conservative ten-minute window, while Resend allows a longer retry window. The in-process scheduler cannot run while the API is stopped or asleep; use an external scheduler for reliable hosted delivery. No real sender is provisioned by this repository. Run `pnpm db:setup` after updating to apply the review-history indexes to a configured development database.

Run `pnpm db:setup` to apply collection validators and indexes. Run `pnpm db:verify` to check setup idempotency, required collections/indexes, and validator enforcement against a database named with `_dev` or `_test`. Use `pnpm db:seed` only with a development database whose name ends in `_dev`; the script refuses other database names and production mode. Stop the local database with `pnpm db:stop`.

## Signed-in study

The signed-in start page combines the active session and weekly timetable with daily goals. A deck can have one weekly study time and multiple weekdays in the account time zone. Archiving preserves the cards and history. The owner can retain due reviews or pause the deck and restore it later.

New cards and scheduled reviews have separate queues. Free practice and quizzes leave the saved session and review history untouched. After an official rating of Again or Hard, the current browser session can repeat that card for reinforcement. These extra answers never submit another review. Leaving or reloading clears pending reinforcement. The official session can resume across devices.

## Verification

Install Python 3.12 or newer and Chromium (`pnpm exec playwright install chromium`), then start local MongoDB.

```powershell
pnpm verify:quick
pnpm test:e2e:ui
pnpm verify:local
```

The quick command checks conventions and staged scope. The UI command runs the screenshot journeys. The full command also verifies MongoDB schema, runs unit/API tests, builds the apps and runs every Playwright journey. Both browser commands collect new desktop/mobile evidence using the coverage list in `e2e/ui-coverage.json`. Open the printed report to review the images. A complete screenshot report confirms coverage; visual review checks the actual layout.

The Python verification runner uses isolated local test databases and runs browser servers on ports 15173 and 13000. Reports and screenshots are saved in `test-results/verification`. CI also runs the full command and uploads the report.

Do not put credentials in `.env.example`; keep local secrets in the ignored `.env` file.

## Hosted accounts

The connected Worker serves the SPA and forwards same-origin API requests to the fixed Render service. Keep the Worker hostname stable so browser-only guest progress remains available. Configure Render with the same HTTPS origin in `WEB_ORIGIN` and `BETTER_AUTH_URL`, a dedicated MongoDB database, and independent `BETTER_AUTH_SECRET` and `OBOE_ORIGIN_SECRET` values. Store only the latter as an encrypted Worker secret. Never put either in Vite configuration. Apply the initial product schema separately before bringing up a new database. Startup ensures the activation collection and its expiry and unique indexes.

Set `EMAIL_PROVIDER=brevo`, `BREVO_FROM` and `BREVO_API_KEY` on Render for transactional email. Check outbound IP authorization and the startup sandbox status before testing with users. The sandbox never measures inbox delivery. Production reminders require explicit opt-in through `REMINDERS_ENABLED=1`. Sample activation messages are restricted to isolated loopback test environments.

Run `pnpm verify:local` and `pnpm cf:connected:check`. Release the verified API revision first, check `/ready`, then run `pnpm cf:deploy` with the Worker secret configured. Confirm anonymous sessions and private route protection on the Worker URL. Use `pnpm cf:guest:deploy` only for an intentional guest-only rollback. Both modes publish to the same hostname.

## Diagnosing failures

Run `pnpm typecheck` to check the shared contracts, API, React client and Playwright sources. Run `pnpm lint` for type-aware promise checks and module rules. Warnings fail the check. Use `pnpm verify:quick` before running the complete local gate.

Each verification run prints the path to its own `index.html`. Start with the first failed step, check the commit and durations in `report.json`, and run its reproduction command from the repository root. A Playwright failure includes its project, test file, line and available trace and screenshot. For example, run `pnpm exec playwright test e2e/journey.spec.ts --project=mobile --workers=1 --trace on`. Inspect the resulting trace locally with `pnpm exec playwright show-trace <path-to-trace.zip>`. Keep traces private as they can contain browser state.

For a server failure, copy the support reference from the UI or the `x-request-id` response header. Search API logs for that request ID. Record the route template, status, time, browser, viewport and exact steps with test data. Omit emails, cookies, activation links and request bodies. Add a failing regression test before fixing the defect and rerun the full gate.

## Git hooks

pnpm install enables Husky. Before each commit, Prettier formats staged files and ESLint checks staged JavaScript and TypeScript. The hook also runs the project type check. Before a push, the local verification gate runs static checks, MongoDB-backed tests, build, formatting and Playwright; it needs local MongoDB and Chromium. Use Conventional Commits, for example `feat(web): add deck editor`.
