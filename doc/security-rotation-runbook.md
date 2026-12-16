# Credential rotation runbook

**Why this exists.** The deployment workflow previously read `JWT_SECRET` from `secrets.JWT_SECRET || vars.JWT_SECRET` and fed `JWT_SECRET_PREVIOUS` from `vars.JWT_SECRET` only. That is evidence the signing secret has been stored as a GitHub *variable* (plain text, visible to anyone with repository access, printed unmasked in logs). It was then written into the Worker as a plain-text `[vars]` entry, visible in the Cloudflare dashboard and API. Separately, an unpinned third-party action (`GitRML/delete-workflow-runs@main`) ran in a job whose environment held the Cloudflare token and signing secret.

Whether any value was actually read by someone who should not have is unknown. Treat all of them as exposed. Removing them from the workflow (done in this change) stops *future* exposure only; **the old values are still valid until they are rotated.**

Rotation is an operator task. It needs GitHub and Cloudflare access that the development tooling does not have, and nothing here has been run against production.

## What must be rotated

| Credential | Where it lives today | Why |
|---|---|---|
| `JWT_SECRET` | GitHub variable (likely) and Worker plain-text var | Forges any session token |
| `PASSWORD` (initial admin password) | Same | Admin sign-in |
| `CLOUDFLARE_API_TOKEN` | GitHub secret **or variable** (the old workflow allowed either) | Full deploy rights to the account |
| Integration credentials in the `setting` table (Turnstile secret, Resend tokens, S3 keys, Telegram bot token, OAuth client secrets, webhook secret) | D1 | `/setting/query` previously returned prefixes of some and the full value of OAuth and webhook secrets to every holder of `setting:query`. Rotate at the provider, then re-enter in Settings. |
| WhatsApp / VAPID values, if set as plain Worker variables | Cloudflare dashboard | Check with the audit script below |

Nothing in the committed history contains a real credential: the only `jwt_secret` literals in git history are the upstream project's published placeholder defaults (13, 36 and 49 characters). **If production ever ran with one of those, anyone can forge a session. Rotating `JWT_SECRET` fixes that too.**

## Preserving accounts, mail, finance records and settings

Rotation changes secrets only. It runs no migration and touches no table.

- **Sessions:** a new `JWT_SECRET` signs out every member once. They sign in again with their existing password and authenticator. No account is changed.
- **Authenticator seeds** are encrypted in D1 with a key derived from the *old* `JWT_SECRET`. They stay readable because the old value is kept as `ENCRYPTION_KEY_PREVIOUS`. Each seed moves onto the new `ENCRYPTION_KEY` automatically the next time its owner signs in. **Do not drop `ENCRYPTION_KEY_PREVIOUS` until every enrolled member has signed in at least once**, otherwise the login path would treat their authenticator as unreadable.
- **Image-proxy links** minted before the change keep working until they expire (one hour).
- **Mail, attachments, finance and CRM data** do not depend on these secrets.

## Order of operations

1. **Safety net.** Record the current Worker version. Take a D1 Time Travel bookmark or `wrangler d1 export` (read-only) and store it off the machine. Confirm someone can sign in as an administrator right now.
2. **Inventory what is exposed (read-only):**
   ```
   CLOUDFLARE_API_TOKEN=<read-only token> CLOUDFLARE_ACCOUNT_ID=<id> WORKER_NAME=<worker> \
     node mail-worker/scripts/audit-worker-bindings.mjs
   ```
   It prints binding names and types, never values. In GitHub, list **Settings -> Secrets and variables -> Actions -> Variables**; any credential that appears under *Variables* was stored in plain text.
3. **Generate new values** (keep them in a password manager, not in chat or files):
   `JWT_SECRET`, `ENCRYPTION_KEY`, `PROXY_SIGNING_KEY`, `INIT_SECRET` each as `openssl rand -hex 32`. A new `CLOUDFLARE_API_TOKEN` scoped to this Worker, its D1 database, KV namespace and R2 bucket only. A new initial admin `PASSWORD`. From the Resend dashboard: the webhook signing secret (`whsec_...`).
4. **Put them in GitHub as *Secrets* (not Variables)** under the protected `production` environment:
   `JWT_SECRET` (new), `ENCRYPTION_KEY`, `PROXY_SIGNING_KEY`, `INIT_SECRET`, `RESEND_WEBHOOK_SECRET`, `PASSWORD`, `CLOUDFLARE_API_TOKEN`, and **`ENCRYPTION_KEY_PREVIOUS` = the old `JWT_SECRET` value**.
5. **Delete the old GitHub *Variables*** named `JWT_SECRET`, `PASSWORD`, `CLOUDFLARE_API_TOKEN` and any other credential. Revoke the **old Cloudflare API token** in the Cloudflare dashboard.
6. **Register the Resend webhook secret** in Resend so deliveries are signed (the endpoint now rejects unsigned calls with 401, and returns 503 until `RESEND_WEBHOOK_SECRET` is set; delivery status updates pause until then).
7. **Deploy** with the *Deploy XPass HQ to Cloudflare Workers* workflow (manual dispatch, protected environment). Credentials now go up as encrypted Worker secrets with the deployment.
   *Verify in staging first if possible:* changing a binding from plain-text variable to secret in a single deployment is expected to work with `--secrets-file`, but it has not been exercised against your account.
8. **Confirm:** re-run the audit script. Every sensitive binding should read `encrypted secret`. Sign in as an administrator, then as one other member; check the shared inbox, a finance page and a sent test message.
9. **Rotate provider credentials** (Turnstile, Resend API tokens, S3, Telegram, OAuth client secrets, webhook secret) at each provider and re-enter them in Settings. The form now shows `********` for stored values and keeps them if left unchanged.
10. **Sign in as the admin and change the admin password** in the app. The `PASSWORD` secret only seeds an admin that does not yet exist.
11. **Later, once every enrolled member has signed in:** remove `ENCRYPTION_KEY_PREVIOUS`.

## Migrations after this change

`GET /init/<secret>` is removed. When a migration is genuinely needed (see `doc/deployment-safety.md`):

```
curl -X POST https://<worker-host>/api/init -H "x-init-token: <INIT_SECRET>"
```

With no `INIT_SECRET` (32+ characters) configured the endpoint is disabled. `JWT_SECRET` is not accepted. Local development: `pnpm --dir mail-worker setup:local` now generates both `jwt_secret` and `init_secret`.

## Rollback

Everything above is secret/config. To roll back, redeploy the previous Worker version from the Cloudflare dashboard. Do not restore the old plain-text variables; if sessions need to keep working, keep the *new* `JWT_SECRET`.
