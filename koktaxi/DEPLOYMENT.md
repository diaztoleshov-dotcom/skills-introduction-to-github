# KokTaxi deployment and integrations

## CI/CD flow

```
git push origin main
        |
        v
GitHub Actions: .github/workflows/deploy-koktaxi.yml
        |
        +-- npm ci
        +-- start server
        +-- npm test (69 checks)
        |
        v
POST /api/deploy (Bearer DEPLOY_TOKEN)
        |
        v
scripts/deploy-server.sh
        |
        +-- git fetch origin main
        +-- git reset --hard origin/main
        +-- npm ci --omit=dev
        +-- restart node server/index.js
        +-- GET /api/health
        |
        v
Production updated
```

The workflow runs on every push to `main` that touches `koktaxi/**` or the workflow file. Pull requests run the test job only. Deploys are serialized with the `koktaxi-production` concurrency group. The workflow currently pins `DEPLOY_URL` to the active runtime host; update that value if the workspace moves.

### GitHub repository secrets

| Secret | Value |
|---|---|
| `DEPLOY_TOKEN` | Long random token shared with the server |

The public app origin is pinned in `.github/workflows/deploy-koktaxi.yml` (`DEPLOY_URL`). Update that value if the workspace moves.

The server reads `DEPLOY_TOKEN` from `koktaxi/.env` (not committed) or the process environment. The same value must be stored in GitHub. Rotate both together.

### Manual deploy

```bash
cd /workspace/project/skills-introduction-to-github
bash koktaxi/scripts/deploy-server.sh
```

### Status

```bash
curl -H "Authorization: Bearer $DEPLOY_TOKEN" \
  "$DEPLOY_URL/api/deploy/status"
```

`/api/health` is public and returns `{ ok, app, time, sha }`.

## SMS gateway architecture

`server/sms.js` owns delivery and keeps the OTP outbox for local debugging. `server/index.js` only issues and verifies codes.

Current modes:

- `log` — `SMS_PROVIDER` is empty and `SMS_PROVIDER_URL` is not set; the code is written to the outbox and, when `SMS_DEBUG=true`, returned as `debugCode` and auto-filled in the UI.
- `autocall` — `SMS_PROVIDER=autocall`; the server sends a real OTP SMS through AutoCall:

```http
POST https://autocall.kz/api/v1/otp/sms
Authorization: Bearer <AUTOCALL_API_KEY>
Content-Type: application/json
```

```json
{
  "number": "+77011234567",
  "code": "123456",
  "brand": "KokTaxi",
  "language": "ru",
  "ttl": 300,
  "custom_id": "login"
}
```

`AUTOCALL_SMS_BRAND`, `AUTOCALL_SMS_LANGUAGE` and `AUTOCALL_OTP_TTL` control the OTP payload. `AUTOCALL_OTP_CALLBACK_URL` is optional and must be a public HTTPS URL. The response `id`, `status` and `cost` are stored on the outbox item.

- `http` — `SMS_PROVIDER_URL` is set; the server sends:

```json
{
  "to": "+77001234567",
  "text": "KokTaxi: код подтверждения 123456. Никому не сообщайте.",
  "from": "KokTaxi"
}
```

`SMS_PROVIDER_TOKEN` is sent as `Authorization: Bearer ...`. The response may return `id` or `messageId`; it is stored on the outbox item.

When a real provider is active, `SMS_DEBUG` is forced off by the server, so OTP codes are not returned to the browser and `/api/auth/sms/outbox` is disabled.

Admin status endpoint: `GET /api/admin/integrations/sms`.

## AutoCall.kz balance integration

`server/autocall.js` checks the account balance through `GET /api/v1/balance`. OTP SMS delivery is implemented in `server/sms.js` when `SMS_PROVIDER=autocall`.

```env
AUTOCALL_API_KEY=...
AUTOCALL_BASE_URL=https://autocall.kz/api/v1
AUTOCALL_TIMEOUT_MS=8000
AUTOCALL_LOW_BALANCE=200
AUTOCALL_BALANCE_TTL_MS=30000
AUTOCALL_BALANCE_CHECK_MS=0
```

- The key is read only by the Node server and is never returned to the browser.
- The server performs a non-blocking balance check at startup when the key is present.
- `AUTOCALL_BALANCE_CHECK_MS` optionally refreshes the balance on an interval; `0` disables it.
- `AUTOCALL_LOW_BALANCE` controls the low-balance warning in the admin panel.

Admin endpoints:

- `GET /api/admin/integrations/autocall` — configuration and last known balance.
- `GET /api/admin/integrations/autocall/balance` — cached balance.
- `GET /api/admin/integrations/autocall/balance?refresh=1` — force a live request.

Both endpoints require an admin session. Upstream failures return `502` with a machine-readable `code` such as `AUTOCALL_AUTH`, `AUTOCALL_RATE_LIMIT`, `AUTOCALL_TIMEOUT` or `AUTOCALL_UNAVAILABLE`.

## Google sign-in (Firebase Authentication)

The login screen has a Google button. The browser uses the Firebase Web SDK and sends the Firebase ID token to `POST /api/auth/google`; the server verifies it with the Identity Toolkit API and either logs in a linked account or returns a short-lived signup ticket for phone completion.

1. Create a Firebase project.
2. Enable **Authentication → Sign-in method → Google**.
3. Add the production host to **Authentication → Settings → Authorized domains**.
4. Add a Web app and copy its config into `koktaxi/.env`:

```env
FIREBASE_API_KEY=...
FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
FIREBASE_PROJECT_ID=your-project
FIREBASE_APP_ID=...
```

5. Restart the server. `GET /api/auth/google/config` returns `enabled: true`.

Existing users are matched by `googleId` or email. New Google users complete a short phone form and become verified passengers.

## Runtime files

- `koktaxi/.env` — secrets and SMS configuration, ignored by git.
- `koktaxi/server/data.json` — demo/runtime data, ignored by git and preserved across deploys.
- `/tmp/koktaxi.pid` — current server PID.
- `/tmp/koktaxi-deploy-status.json` — last deploy status.
- `/tmp/koktaxi-deploy.log` — deploy output.
