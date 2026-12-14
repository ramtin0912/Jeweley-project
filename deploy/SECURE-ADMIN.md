# Keeping the EvTag admin usable (writable) — and what to do about security

`DEMO_MODE="false"` in production means the admin panel is **writable**: you can add/edit
products, packages, posts, orders, and upload images. That is intentional for your own shop.
It also means the demo read-only guard (`server/middleware/demo.ts`) is off — so **whoever
knows the admin password can edit the site**.

Current password: `Evtag-Demo2026` (kept by owner decision; it is weak and has been shared
in chat/docs — anyone with it can change your catalog).

---

## A. Do this now: rotate the session secret

Rotating `ADMIN_SESSION_SECRET` instantly invalidates every existing admin session cookie
(including any that leaked), without changing the password.

cPanel → **Terminal**:

```bash
cd ~/evtag
cp .env .env.bak-$(date +%F)

# 1. generate a new secret
openssl rand -hex 32
#    → copy the 64-char hex output

# 2. edit .env (File Manager → .env → Edit) and set:
#    ADMIN_SESSION_SECRET="<paste the new hex>"
#    keep DEMO_MODE="false" and ADMIN_PASSWORD="Evtag-Demo2026"

# 3. restart the app
touch tmp/restart.txt
```

Verify: open `https://evtag.ir/admin` → log in → the dashboard loads and edits save.

---

## B. Change the admin password later (catalog is NOT reset)

**`ADMIN_PASSWORD` in `.env` only affects `prisma db seed`.** Changing it and restarting
the app does **not** change the bcrypt hash in the `admins` table — the old password keeps
working and the new one is rejected. You must run the update script once.

**Never run `prisma db seed` on the live site** — it deletes and recreates the admin *and*
resets every catalog table. Use the dedicated script instead:

```bash
cd ~/evtag

# one command: installs temp deps, updates only the admins row, cleans up, restarts
bash setup.sh --password 'Your-New-Strong-Password'
```

(Optionally also update `ADMIN_PASSWORD` in `.env` to the same value, so a future
re-seed uses it.)

Manual equivalent — needs only `pg` + `bcryptjs`, no Prisma client:

```bash
cd ~/evtag
npm install --no-save --no-audit --no-fund pg bcryptjs
node prisma/set-admin-password.mjs 'Your-New-Strong-Password'
node prisma/set-admin-password.mjs --check 'Your-New-Strong-Password'   # must print MATCH ✔
rm -rf node_modules package-lock.json
touch tmp/restart.txt
```

`--check` prints the database it connected to and whether the typed password matches the
stored hash. If it says `MATCH ✔` but the browser still rejects it, the browser is sending
a different string (autofill, caps lock, trailing space) — try a private window.

> Use **single quotes** around the password: `bash setup.sh --password 'P@ss$word'`.
> Double quotes let bash expand `$`; running without an argument used to source `.env`
> through bash, which also expanded `$`/backticks and split on spaces — that is fixed now
> (the Node script parses `.env` literally).

Verify:

```bash
# wrong/old password must fail
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://evtag.ir/api/admin/auth/login \
  -H 'Content-Type: application/json' -d '{"username":"admin","password":"Evtag-Demo2026"}'
# → 401

# new password must succeed
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://evtag.ir/api/admin/auth/login \
  -H 'Content-Type: application/json' -d '{"username":"admin","password":"Your-New-Strong-Password"}'
# → 200
```

---

## C. What is already safe (verified on evtag.ir, 2026-10-17)

| Check | Result |
|---|---|
| `POST /api/admin/auth/dev-login` (dev quick-login) | `404` — disabled in production |
| Wrong password | `401` |
| Admin API without a session | `401` |
| Logged-in session (`/api/admin/auth/me`) | `200 {"id":1,"username":"admin"}` |

## D. Not covered by "secure admin" (separate decisions)

- **Payments are still simulated.** `DEMO_PAYMENT="true"` marks every order `PAID`
  immediately without contacting Zarinpal — you collect no money. To take real payments:
  set `DEMO_PAYMENT="false"`, `ZARINPAL_SANDBOX="false"`, and a real
  `ZARINPAL_MERCHANT_ID`.
- **SMS OTP is not configured.** With no `KAVENEGAR_API_KEY`, `/api/auth/otp/send`
  returns the code to the browser (`devCode`). Fine for testing; configure Kavenegar
  before relying on phone verification.
- **Database password** (`EvtagDb2026pass`) was shared in chat — rotate it in cPanel →
  PostgreSQL Databases and update `DATABASE_URL` if you want it private again.
