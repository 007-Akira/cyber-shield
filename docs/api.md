# API

Same-origin API, JSON over HTTPS in production. Successful JSON responses are `{ "data": ... }`; failures are `{ "error": { "code": "...", "message": "..." } }` with an HTTP status. CSV export is the exception. No participant ID, pseudonym, XP or rank in a submitted body is trusted.

Start with `GET /api/session/me` to restore identity and set a signed CSRF cookie. All POST requests require `Content-Type: application/json`, the exact `Origin` configured in `APP_ORIGIN`, and `X-CSRF-Token` matching the signed CSRF cookie. Cookies are sent by the browser; never put session tokens in localStorage or URL parameters.

| Method / path              | Authentication     | Body/query and result                                                                       |
| -------------------------- | ------------------ | ------------------------------------------------------------------------------------------- |
| POST `/api/session/join`   | CSRF               | `{}` → participant; creates or restores a persistent browser cookie                         |
| GET `/api/session/me`      | Optional session   | `{participant, admin, storage, inference}`; participant is null if absent/expired           |
| GET `/api/messages`        | Participant        | optional `before=m-51`; latest 50 before cursor, `{messages, active, participant, hasMore}` |
| POST `/api/messages`       | Participant + CSRF | `{text}`; 1–2000 characters, original Unicode, returns message                              |
| POST `/api/reports`        | Participant + CSRF | `{message_id, report_type: "missed" or "incorrect"}`; repeated open reports deduplicated    |
| GET `/api/leaderboard`     | Participant        | `period=weekly` or `alltime`, `page=1`; `{items,total,page,pages,current}`                  |
| POST `/api/admin/login`    | CSRF + rate limit  | `{password}` → `{ok:true}` and moderator cookie                                             |
| POST `/api/admin/logout`   | Moderator + CSRF   | `{}` → invalidates session and clears cookie                                                |
| GET `/api/admin/stats`     | Moderator          | `{total,active,manual,ai,pending,approved}`                                                 |
| GET `/api/admin/messages`  | Moderator          | `filter=all`, `manual`, `ai`, or `pending`; `page=1`; paginated messages                    |
| POST `/api/admin/moderate` | Moderator + CSRF   | `{message_id,revision,decision,label?,fictional?}` → updated message                        |
| GET `/api/admin/dataset`   | Moderator          | `page=1`; approved samples, 25 per page                                                     |
| GET `/api/admin/export`    | Moderator          | UTF-8 CSV attachment, columns `text,label` only                                             |

Moderation decisions: `classify` (requires a machine label), `approve` (requires label and `fictional:true`), `reject`, `dismiss`. `fictional:true` records moderator confirmation of research suitability; it does not automate that judgment. The message's current integer `revision` is required. A stale revision returns 409 `CONFLICT`; refresh the message and reconsider. Repeated approval of the same approved label is a no-op. An existing approved normalized duplicate returns 409 `DUPLICATE`.

Dataset labels: `Not_offensive`, `Offensive_Targeted_Insult_Individual`, `Offensive_Targeted_Insult_Group`, `Offensive_Untargetede` (original spelling preserved), `not-malayalam`. Client-facing readable names are in `src/shared.ts`.

Statuses: `Unreviewed`, `Pending review`, `Confirmed offensive`, `Confirmed non-offensive`, `Rejected`. New messages start with null AI fields. If configured inference succeeds, the server saves a binary `Offensive` / `Not_offensive` label, uncalibrated class score and model version. Failure leaves the fields null. AI predictions do not change human classifications or XP. `inference` in the session response reports configured/available status and, when healthy, model version and threshold; it never includes the private service URL or key. A report moves an unreviewed message to pending review; it does not erase a previous human decision. `incorrect` reports require a genuine offensive AI prediction. Dismissal resolves open reports without changing an existing human classification.

Error statuses: 400 invalid body/label/decision, 401 absent/expired session or incorrect passkey, 403 CSRF/origin failure, 404 missing route/message, 409 duplicate/conflicting review, 413 oversized request, 415 unsupported content type, 429 rate limit, 503 configuration/storage failure. Message/report rates are per participant; registration and login rates use hashed ingress IPs. Messages and reports do not expose reporter identities publicly.
