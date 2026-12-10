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

The workflow runs on every push to `main` that touches `koktaxi/**` or the workflow file. Pull requests run the test job only. Deploys are serialized with the `koktaxi-production` concurrency group.

### GitHub repository secrets

| Secret | Value |
|---|---|
| `DEPLOY_URL` | Public app origin, for example `https://work-1-bpsyewoggghdxwce.prod-runtime.all-hands.dev` |
| `DEPLOY_TOKEN` | Long random token shared with the server |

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

- `log` — no `SMS_PROVIDER_URL`; the code is written to the outbox and, when `SMS_DEBUG=true`, returned as `debugCode` and auto-filled in the UI.
- `http` — `SMS_PROVIDER_URL` is set; the server sends:

```json
{
  "to": "+77001234567",
  "text": "KokTaxi: код подтверждения 123456. Никому не сообщайте.",
  "from": "KokTaxi"
}
```

`SMS_PROVIDER_TOKEN` is sent as `Authorization: Bearer ...`. The response may return `id` or `messageId`; it is stored on the outbox item.

To connect a Kazakhstan provider, point `SMS_PROVIDER_URL` at a small adapter that translates this contract to the provider API. The app does not need changes.

Admin status endpoint: `GET /api/admin/integrations/sms`.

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
