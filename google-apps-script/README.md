# Google Sheets backend deployment

1. Create a **private** Google spreadsheet owned by the project account. Do not share it publicly or publish it to the web. Copy the spreadsheet ID from its URL.
2. Open Extensions → Apps Script. Use one script project for this database so `LockService.getScriptLock()` serializes every writer. Do not manually edit production sheets while the app is running.
3. Run `npm ci` and `npm run build:gas` locally. Copy `Code.gs` and the generated `Engine.gs` into the script project. In Project Settings, enable viewing `appsscript.json`, then copy the supplied manifest. The manifest uses UTC and the advanced Sheets v4 service. In Services, enable **Google Sheets API**; if using a standard Cloud project, also enable that API in Google Cloud.
4. In Project Settings → Script Properties, set:
   - `SPREADSHEET_ID`: the private spreadsheet ID.
   - `APPS_SCRIPT_SECRET`: at least 32 random characters. Generate a separate 32-byte hexadecimal secret with Node's `crypto.randomBytes`; use this same value only in the Vercel server environment.
5. Run `initializeSheets` from the editor and authorize access as the owner. Initialization creates or validates the required schemas and freezes header rows. It never clears existing rows. Schema mismatches fail instead of overwriting data.
6. Deploy → New deployment → Web app. Execute as **Me**; allow access to **Anyone** so Vercel can reach the endpoint. Access to the web endpoint does not grant access to the private spreadsheet: every POST must carry a valid HMAC, timestamp and unique nonce. Workspace policy may prohibit anonymous web apps; use an account/deployment policy that permits this server-to-server architecture.
7. Copy the deployed `/exec` URL into Vercel's `APPS_SCRIPT_URL`. Set `STORAGE_MODE=sheets` and the same `APPS_SCRIPT_SECRET`. Do not use the editor-only `/dev` URL.
8. For updates, rebuild/copy `Engine.gs` and `Code.gs`, then Manage deployments → Edit → New version. Keep the URL stable or update Vercel's environment and redeploy.

The endpoint has no browser CORS workflow and no unauthenticated GET data endpoint. The Vercel server sends a JSON envelope containing `payload` (a serialized command), `timestamp` (Unix milliseconds), `nonce` (24 random bytes as hex) and `signature` (HMAC-SHA256 hex over `timestamp + '\n' + nonce + '\n' + payload`). Requests outside a five-minute window or with reused nonces are rejected. Signature checks happen before locking or reading private data.

Sheets: `Users`, `Messages`, `Reports`, `Dataset`, `XPTransactions`, `Sessions`, plus internal `RateLimits` and `Requests`. Messages additionally store an integer `revision` for moderator concurrency. Session rows contain SHA-256 token hashes only. Requests retains replay nonces for five minutes. Expired sessions are compacted during successful operations; user IDs are never reused.

Every operation reads one snapshot under the script lock. Domain validation happens in memory, then one advanced Sheets `batchUpdate` atomically writes the full state, XP ledger and replay nonce. A failed batch commits none of those writes. User strings use `userEnteredValue.stringValue`, which stores formula prefixes literally; avoid changing writes to `USER_ENTERED` or `setValues` for message data.

Keep the secret and spreadsheet visible only to owners. Back up the spreadsheet before version/schema changes. After deployment, verify two browser sessions receive different sequential identities; approve a fictional offensive sample, observe five XP, approve again, then mark non-offensive and verify zero XP. Confirm unauthorized export fails and the UTF-8 CSV contains only `text,label`.
