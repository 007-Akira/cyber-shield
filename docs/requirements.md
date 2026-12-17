# CyberShield — The Arena

Build a complete, functional web application for a Malayalam and Manglish offensive-language detection research project.

## 1. Design reference

The file `design/stitch-export.html` contains five complete HTML documents generated using Google Stitch.

Read the entire file before implementation.

Use these designs as the authoritative visual reference. Do not redesign the application or replace the existing designs with generic components.

Preserve:

- Dark industrial arena aesthetic.
- Black, red and metallic colour palette.
- Anton, Inter and Noto Sans Malayalam typography.
- Page layouts, icons and visual hierarchy.
- Message bubbles and moderation indicators.
- XP progression and rank badges.
- Responsive mobile and desktop layouts.

Convert the static HTML into reusable React TypeScript components. Migrate the Tailwind CDN configuration into the project's local Tailwind configuration.

Remove prototype scripts, fake messages, hardcoded passwords, demo controls and static statistics.

## 2. Technology stack

- React with Vite
- TypeScript
- Tailwind CSS
- React Router
- Vercel serverless API functions
- Google Apps Script
- Google Sheets as persistent storage

Do not implement MuRIL training or inference yet. Prepare the application architecture for future integration with a Python FastAPI inference service.

## 3. Routes

Implement the following routes:

- `/` — Landing page
- `/chat` — Shared chatroom
- `/rankings` — Leaderboard
- `/admin` — Moderator authentication
- `/admin/dashboard` — Protected moderator dashboard

## 4. Participant authentication

Participants must not need to register, enter an email address, choose a username or provide a password.

When a participant clicks Enter the Arena:

1. Create a participant record on the server.
2. Assign an automatically generated sequential pseudonym, such as `test-user-001`.
3. Generate a cryptographically random session token.
4. Remember the participant using a secure persistent browser session cookie.
5. Restore the same identity and previous XP on subsequent visits.

Do not use device fingerprinting.

Do not trust participant IDs, pseudonyms, ranks or XP submitted by the client.

Allocate sequential IDs atomically to avoid duplicate pseudonyms during concurrent registration.

## 5. Chatroom

Implement a single shared chatroom accessible to all participants.

Features:

- Send and receive text messages.
- Display participant pseudonyms, avatars and timestamps.
- Support Malayalam Unicode text and Manglish.
- Automatically scroll to new messages when appropriate.
- Preserve scroll position when reading earlier messages.
- Display the current participant's XP and rank.
- Display an accurate active participant count based on recent activity.
- Navigate to the leaderboard.
- Report offensive messages.
- Contest incorrect AI flags.
- Display moderation status.

Use polling initially, approximately every 3–5 seconds, with backoff after API errors. Avoid unnecessary polling when the browser tab is hidden.

Include a research notice explaining that the room collects training samples. Require participants to use fictional examples rather than target actual individuals.

Treat all submitted messages as untrusted plain text. Never render user-provided HTML. Do not use `dangerouslySetInnerHTML` or interpolate message content into raw HTML.

Remove the prototype Clear Feed and Restore Sample Stream controls from the participant interface.

## 6. Moderation workflow

Each message should have independent AI prediction and human moderation fields.

Possible moderation statuses:

- Unreviewed
- Pending review
- Confirmed offensive
- Confirmed non-offensive
- Rejected

Participants can report a message, but cannot directly change its classification.

Moderators must be able to:

- View all messages.
- Filter manually reported messages.
- Confirm offensive content.
- Mark content as non-offensive.
- Dismiss reports.
- Change classifications.
- Approve samples for the training dataset.
- Reject duplicate or unsuitable samples.

Use the following dataset labels, matching the existing dataset:

- Not_offensive
- Offensive_Targeted_Insult_Individual
- Offensive_Targeted_Insult_Group
- Offensive_Untargetede
- not-malayalam

Use readable names in the interface while retaining the original machine-readable dataset labels. Document the existing spelling of Offensive_Untargetede as a compatibility decision.

Allow moderators to review and classify messages even when they have not been reported.

Until the AI service is configured, all new messages should have a genuine not-analysed AI status. Never display fabricated AI predictions or confidence scores.

## 7. XP and leaderboard

Award 5 XP to a participant for each unique, moderator-approved offensive training sample they contributed.

Requirements:

- Award XP only after moderator approval.
- Award XP a maximum of once per eligible sample.
- Duplicate, rejected, non-offensive and unreviewed messages earn zero XP.
- Do not award XP for severity of offensive content.
- Reverse an XP award if the sample is subsequently rejected or reclassified as non-offensive.
- Maintain an auditable XP transaction history.
- Calculate XP and ranks exclusively on the server.

Rank thresholds:

- Rookie: 0 XP
- Challenger: 100 XP
- Contender: 250 XP
- Veteran: 500 XP
- Elite: 1000 XP
- Arena Legend: 2500 XP

Implement the rank progression display from the Stitch reference.

The leaderboard must support:

- Weekly rankings.
- All-time rankings.
- Pseudonyms.
- Rank icons.
- Approved contribution counts.
- XP totals.
- Highlighting the current participant.

Never reward harassment directed at real participants.

## 8. Moderator authentication

The moderator login should require a single password configured by the project owner.

Implement proper server-side authentication.

- Use Argon2id or another established password-hashing implementation.
- Store only the password hash in server-side environment variables.
- Provide a script or documented command to generate the password hash locally without committing the plaintext password.
- Use cryptographically secure session tokens and HttpOnly cookies.
- Set appropriate Secure and SameSite cookie attributes in production.
- Implement session expiration and logout.
- Protect all moderator routes and API endpoints.
- Add login rate limiting and CSRF protection.
- Never expose password hashes, session secrets or backend credentials in the frontend bundle.
- Remove all hardcoded prototype credentials.

Do not rely solely on frontend route guards.

## 9. Moderator dashboard

Preserve the existing Stitch dashboard design.

Implement functional sections for:

- Overview
- Live Messages
- Review Queue
- Dataset

Display real statistics for:

- Total messages.
- Active participants.
- Manually flagged messages.
- AI-flagged messages, when integration is available.
- Pending reviews.
- Approved training samples.

Provide filtering, pagination and loading/error states.

Allow moderators to export the approved training dataset as a UTF-8 CSV compatible with the existing dataset.

The default training export should contain only:

- text
- label

Exclude participant identifiers and session information.

## 10. Google Sheets database

Create the following sheets with initialization code:

### Users

- id
- pseudonym
- created_at
- last_active_at
- status

### Messages

- id
- user_id
- text
- created_at
- ai_label
- ai_confidence
- model_version
- human_label
- moderation_status
- reviewed_at

### Reports

- id
- message_id
- reporter_id
- report_type
- status
- created_at
- resolved_at

### Dataset

- id
- message_id
- text
- label
- approval_status
- approved_at
- normalization_hash

### XPTransactions

- id
- user_id
- message_id
- xp_delta
- reason
- created_at

### Sessions

- token_hash
- user_id
- session_type
- created_at
- expires_at

Store timestamps in UTC and display them in the relevant local timezone.

Preserve Unicode content during storage and CSV export.

Normalize text only for duplicate detection; retain the original text for training.

## 11. Google Apps Script integration

Create a `google-apps-script/` directory containing the backend script and clear deployment instructions.

Use Apps Script to read and write Google Sheets.

Keep the spreadsheet private.

Route privileged requests through the Vercel server-side API, which authenticates sessions before calling Apps Script.

Authenticate all server-to-Apps-Script requests using server-side secrets and signed requests. Do not expose the Apps Script backend credentials to clients.

Use appropriate locking and idempotency mechanisms for concurrent participant creation, dataset approval and XP transactions.

Prevent spreadsheet formula injection by storing user-submitted content as literal text.

Handle errors and avoid partially completed moderation and XP operations.

## 12. API design

Implement endpoints equivalent to:

- POST /api/session/join
- GET /api/session/me
- GET /api/messages
- POST /api/messages
- POST /api/reports
- GET /api/leaderboard
- POST /api/admin/login
- POST /api/admin/logout
- GET /api/admin/stats
- GET /api/admin/messages
- POST /api/admin/moderate
- GET /api/admin/dataset
- GET /api/admin/export

Validate all input and enforce permissions server-side.

Use typed API responses and consistent error formats.

## 13. Future AI integration

Create a separate inference service interface.

Prepare for a future environment variable named `AI_API_URL`.

The future service will return:

- message_id
- predicted_label
- confidence
- model_version

If the AI service is unavailable or disabled, the chatroom must continue to work with manual moderation.

Do not train or download any model during this implementation.

## 14. Local development

Provide a mock storage adapter for local development so the user can test the complete application before configuring Google Sheets.

Clearly separate development mocks from production data.

Production must not silently fall back to mock authentication or mock storage.

Create `.env.example` with all required configuration variables and placeholders.

Include a `.gitignore` that excludes environment files, credentials, build outputs and generated dependencies.

## 15. Testing

Implement tests for:

- Participant registration and session persistence.
- Unique pseudonym allocation.
- Sending and retrieving messages.
- Reporting messages.
- Moderator authentication.
- Unauthorized access rejection.
- Dataset approval.
- Duplicate detection.
- Idempotent XP awards.
- XP reversal.
- Rank thresholds.
- Leaderboard calculations.
- Safe rendering of user messages.

Verify the interface on mobile and desktop.

Run linting, TypeScript checks, automated tests and the production build.

## 16. Deliverables

Provide:

- Complete application source code.
- Google Apps Script source.
- Google Sheets initialization function.
- Environment variable template.
- Local development instructions.
- Vercel deployment instructions.
- Moderator password setup instructions.
- API documentation.
- README explaining the architecture and future MuRIL integration.

Implement the application in manageable stages, starting with the existing Stitch UI, then local functionality, followed by Google Sheets integration.

Do not stop after producing a plan. Implement and test the working application.

Preserve the original UI throughout the implementation.
