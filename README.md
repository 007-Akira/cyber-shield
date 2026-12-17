# CyberShield — The Arena

A Malayalam and Manglish moderation research application built from the supplied Google Stitch screens. Participants receive a pseudonym and persistent browser session without registering. A human moderator reviews samples, approves dataset entries, and awards reversible XP. The optional private inference service runs the supplied **CyberShield-v0.1** binary MuRIL model. Human moderation and XP remain independent of AI predictions. Without a configured or available service, messages retain a genuine **not analysed** status.

## Run locally

Requires Node.js 22.12+ (tested with Node 24) and npm.

```sh
npm ci
npm run setup
npm run dev
```

Setup asks for a moderator passphrase of at least 12 characters, hides terminal input, and writes an ignored `.env` containing only its scrypt hash and a random CSRF secret. Open **http://localhost:3000**. Use `/admin` with that passphrase to review samples. The local mock database starts empty and persists in `.local/mock-data.json`; the interface clearly identifies mock mode. Stop the server before deleting this file to reset local data. One development server owns this file; use the Sheets adapter for multiple instances.

Alternatively, copy `.env.example` to `.env`, generate secrets, and set the password hash manually. Never commit `.env`, a plaintext passphrase, spreadsheet credentials, or access tokens.

To generate a hash without putting a password in command history (Bash):

```sh
read -rsp 'Moderator passphrase: ' arena_password
printf '\n'
printf '%s' "$arena_password" | node scripts/hash-password.mjs
unset arena_password
```

Place the resulting `scrypt$...` string in `ADMIN_PASSWORD_HASH`, enclosed in single quotes in `.env`. Enter it without extra quotes in Vercel's environment editor. The scrypt format records N=32768, r=8, p=3 with a random 128-bit salt. There is no default moderator password. Password rotation requires replacing the hash; remove existing admin rows from Sessions under maintenance if immediate revocation is required.

## Screens

- `/`: landing page, research notice, session restoration and entry.
- `/chat`: single shared chatroom, literal Unicode messages, report/contest dialog, recent activity and current XP/rank.
- `/rankings`: weekly and all-time standings, rank hierarchy and progress.
- `/admin`: server-authenticated moderator passkey.
- `/admin/dashboard`: overview, live messages, review queue, approved dataset and UTF-8 CSV export.

The dark industrial palette, Anton/Inter/Noto Sans Malayalam fonts, shield/rank SVGs, message cards, terminal login and sidebar follow `design/stitch-export.html`. Its prototype JavaScript has been removed. Shared design tokens are in `tailwind.config.cjs`; the CDN is not used by the application. Font and background requests require internet; system fonts and the dark background remain usable when unavailable.

## Architecture

```text
React + React Router → same-origin Vercel API → storage adapter
                                            ├─ local development JSON mock
                                            └─ HMAC-signed Apps Script → private Sheets
```

`server/domain.ts` is the authoritative domain engine. It handles sessions, server-assigned identity, moderation, duplicate detection, XP and rankings. The same code is bundled into `google-apps-script/Engine.gs` with `npm run build:gas`. Production executes it inside an Apps Script lock and commits all sheet updates in one atomic Google Sheets API batch. Vercel checks password hashes, issues random tokens, verifies CSRF, validates requests and proxies signed storage operations. Apps Script also verifies every privileged session. Browser-provided IDs and XP never grant identity or awards.

All timestamps are UTC ISO strings; the UI displays browser-local times. Active means a participant has made an authenticated chat/leaderboard/send/report request in the last **60 seconds**. Visible chat tabs poll every four seconds, pause while hidden, and exponentially back off to a maximum of one minute after errors. History loads in blocks of 50; moderator pages and rankings use 25 rows. Expired sessions are rejected server-side. Participant sessions last 365 days, moderator sessions eight hours; both use hashed random 256-bit tokens and HttpOnly cookies. Production uses Secure, SameSite=Strict and `__Host-` cookie names.

Mutations require the configured origin and a signed double-submit CSRF token, including participant entry and login. Moderator login attempts are limited in shared storage to five per IP per 15 minutes and 100 globally per 15 minutes. Join/message/report limits also run in shared storage. Production trusts Vercel's ingress IP header, never a submitted participant identifier. The server refuses to boot in production with mock storage or incomplete configuration.

### Dataset and XP rules

Human labels and AI predictions are independent. The uploaded model returns binary `Offensive` / `Not_offensive` predictions, shown with uncalibrated model scores; it does not assign the five human dataset categories. Reports request review; they never directly classify a message. Moderators may classify any message, dismiss reports without changing classification, reject samples or approve them after confirming fictional research suitability. Use **Save classification** to confirm an offensive category without awarding XP; **Approve training sample** also approves inclusion in the dataset.

An approved offensive sample earns five XP once. Non-offensive/unsupported-language examples can enter the dataset but earn zero XP. Rejection or non-offensive reclassification appends a reversal to `XPTransactions`; repeated approval is idempotent. A stale moderation revision returns HTTP 409 so two moderators cannot silently overwrite a decision. Reapproving a previously rejected sample restores its net award to five, never ten. The ledger remains auditable.

Duplicate detection hashes NFKC-normalized, lowercased text with collapsed whitespace and zero-width format characters removed; original text is retained. Exact normalized duplicates of currently approved samples are blocked across all participants. This is not a semantic similarity detector. Moderator review must reject paraphrased duplicates and attacks on real participants. Rank thresholds: Rookie 0, Challenger 100, Contender 250, Veteran 500, Elite 1000, Arena Legend 2500.

Weekly standings start Monday 00:00 UTC and sum this week's **net XP transactions**, including reversals; negative weekly values are possible when reversing older approvals. Weekly approved counts are net XP / 5, floored at zero. All-time counts are currently approved unique offensive samples. Rank badges always use all-time XP. Ties are ordered by sequential participant ID.

Machine labels preserve the existing dataset vocabulary:

| Stored label                           | Interface name                |
| -------------------------------------- | ----------------------------- |
| `Not_offensive`                        | Non-offensive                 |
| `Offensive_Targeted_Insult_Individual` | Targeted individual insult    |
| `Offensive_Targeted_Insult_Group`      | Targeted group insult         |
| `Offensive_Untargetede`                | Untargeted offensive language |
| `not-malayalam`                        | Unsupported language          |

**`Offensive_Untargetede` intentionally retains the existing spelling for dataset compatibility.**

CSV export contains only `text,label`, original Unicode text, RFC-style escaped quotes/newlines, CRLF records and a UTF-8 BOM. Participant/session data is excluded. Formula-like text is deliberately retained for training fidelity: import CSV text columns as plain text when inspecting them in spreadsheet software. Google Sheets storage itself uses literal `stringValue`, so user content never executes as spreadsheet formulas.

## Deploy

Follow [Google Apps Script setup](google-apps-script/README.md), then [Vercel deployment](docs/deployment.md). The spreadsheet stays private. Never put credentials in `VITE_*` variables. Build the Apps Script bundle again after domain changes, and deploy the updated Apps Script version separately from Vercel.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

API tests use local loopback listeners. Browser tests create an isolated mock database and random test-only moderator credentials, run desktop (1440×1000) and mobile (390×844) Chromium flows, and save screenshots in `test-results/`. Configure `PLAYWRIGHT_CHROME_PATH` for your Chrome executable (default `/opt/google/chrome/chrome`); alternatively remove `executablePath` in `playwright.config.ts` and run `npx playwright install chromium`.

Tests cover registration persistence and concurrency, authorization, moderator auth/logout/rate limits, CSRF, cookie attributes, messages, reporting, Unicode/HTML-safe rendering, duplicate detection, stale revisions, approval idempotence and reversals, rank thresholds, leaderboard calculations, CSV privacy, Apps Script signatures/replay protection and atomic commit failure. Actual hosted Sheets/Vercel verification requires owner credentials and is a deployment step.

## MuRIL inference integration

[The inference service guide](inference-service/README.md) covers extracting the supplied archive, installing CPU dependencies, setting `AI_API_URL` / `AI_API_KEY`, and running `npm run dev:ai` beside the web app. Weights remain outside Git and the frontend. The service uses the artifact's threshold of 0.06 and maximum token length of 128. Scores are uncalibrated; targeted insult categories and unsupported-language detection require human review.

Messages are stored before the private authenticated service is called. Valid predictions are persisted separately from human labels and never award XP. A four-second inference timeout or service failure leaves chat and manual moderation usable. `GET /api/session/me` reports model health without exposing its URL or key. Existing messages are not automatically backfilled. Run `npm run test:ai` for the Python service tests and `npm test` for integration coverage.

## Operational limits

This is a small research-room backend. It reads and atomically rewrites the sheet snapshot per operation to keep identity allocation and moderation/XP changes consistent. Apps Script serializes operations and has execution/concurrency quotas; benchmark expected participant counts before a public study. HTTP 503 is surfaced to the UI rather than falling back to mock data. A network timeout may occur after a successful commit; reload before resubmitting a message. Approval retries remain idempotent. Move to a transactional database and incremental queries for sustained high traffic. Retention/deletion policy, research consent process and backups should be set by the study owner before collecting live data.

API details: [docs/api.md](docs/api.md). Original implementation brief: [docs/requirements.md](docs/requirements.md).
