# Vercel deployment

1. Deploy the private Sheets backend using [these instructions](../google-apps-script/README.md).
2. Import this repository into Vercel. Use the Vite framework preset, build command `npm run build` and output directory `dist`. Node.js 24 or 22 is supported. The committed `vercel.json` routes API requests to the Node function and application routes to React.
3. Configure server-side environment variables:

| Variable              | Production value                                                           |
| --------------------- | -------------------------------------------------------------------------- |
| `STORAGE_MODE`        | `sheets` (mandatory)                                                       |
| `APP_ORIGIN`          | Exact HTTPS origin, e.g. `https://your-project.vercel.app`, without a path |
| `CSRF_SECRET`         | Independent random secret of at least 32 characters                        |
| `ADMIN_PASSWORD_HASH` | Output of the local hash command, without shell quotes                     |
| `APPS_SCRIPT_URL`     | Deployed Google Apps Script `/exec` URL                                    |
| `APPS_SCRIPT_SECRET`  | Same signing secret as Apps Script properties                              |
| `AI_API_URL`          | Optional HTTPS base URL of the separately hosted inference service         |

4. Deploy. Set `APP_ORIGIN` to the final domain and redeploy if the domain changes. Separate preview deployments need their own exact origin and preferably a separate study spreadsheet and signing secret. Production never falls back to mock storage.
5. Verify the landing page, enter the chat, reload to confirm persistent identity, and test moderator login/review/export/logout. Use a second browser context to check shared messages and active counts. Confirm a stale or missing moderator cookie returns 401 from all moderator data endpoints. See the backend deployment guide for the XP reversal smoke test.

`__Host-` cookies require HTTPS; local development uses unprefixed cookies on HTTP. Mutation requests must originate from `APP_ORIGIN` and include the CSRF token set by `GET /api/session/me`. Vercel automatically provides production mode; secrets stay in server modules. Do not add `VITE_` prefixes.

The function has a 30-second limit; the Apps Script fetch times out at 25 seconds. Slow or unavailable storage returns a visible error, never fabricated data. Because an uncertain network response can follow a committed write, reload before resending chat content. The moderation operation itself is idempotent and uses revisions to reject stale edits.

Deployment is not performed by the local build. You must own/authorize the spreadsheet and provide Vercel settings. Hosted Google and Vercel endpoints require a real deployment smoke test after configuration.

Implementation references: [Vercel request headers](https://vercel.com/docs/headers/request-headers), [Google Sheets atomic batch updates](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate).

For the model service, follow [the inference deployment guide](../inference-service/README.md). Configure the same private `AI_API_KEY` in both environments. No `VITE_` prefix is used. Rebuild and redeploy Apps Script `Engine.gs` after this integration; the sheet schema is unchanged. The 950 MB model runs outside Vercel.
