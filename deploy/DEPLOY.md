# Deploying EvTag to cPanel (Node.js + PostgreSQL)

The build is **self-contained**: never run `npm install` or `npm run build` on the host
(`node_modules` is 554 MB and the build needs 1.4 GB RAM). Upload the 13 MB artifact instead.

## 1. App in cPanel

cPanel → **Setup Node.js App** → *Create Application*:

| Field | Value |
|---|---|
| Node.js version | 22 (or ≥ 20.19) |
| Application mode | Production |
| Application root | `evtag` (→ `/home/USER/evtag`) |
| Application URL | `evtag.ir` (or `shop.evtag.ir` first) |
| Application startup file | `app.js` |

Add the environment variables from `env.production.example` (cPanel UI, not a `.env` file —
Passenger reads them from the app config).

## 2. Upload

```bash
scp evtag-deploy.tgz USER@HOST:~/evtag/
ssh USER@HOST
cd ~/evtag && tar xzf evtag-deploy.tgz && rm evtag-deploy.tgz
mkdir -p ~/uploads
```

The tarball contains `app.js`, `package.json`, `.output/` and `prisma/`.

## 3. Database

cPanel → **PostgreSQL Databases**: create database `evtag` + user, grant all privileges.
Put the connection string in `DATABASE_URL` (see env example). `localhost` is correct.

## 4. Schema + seed (run from your machine, through an SSH tunnel)

No Prisma CLI is installed on the host:

```bash
ssh -N -L 5433:localhost:5432 USER@HOST &
DATABASE_URL="postgresql://DBUSER:DBPASS@localhost:5433/DBNAME?schema=public" \
ADMIN_PASSWORD="<choose>" npx prisma migrate deploy
DATABASE_URL="postgresql://DBUSER:DBPASS@localhost:5433/DBNAME?schema=public" \
ADMIN_PASSWORD="<same>" npx prisma db seed
```

(Or, on the host in cPanel Terminal: `npm i --no-save prisma && npx prisma migrate deploy`.)

## 5. Restart and verify

```bash
touch ~/evtag/tmp/restart.txt   # cPanel creates tmp/; if missing: mkdir -p ~/evtag/tmp && touch ...
curl -sI https://evtag.ir/ | head -1                 # 200
curl -s https://evtag.ir/api/products | head -c 200  # JSON catalog
```

Then: `https://evtag.ir/admin` → log in → edit a product → upload a photo → check the
product page on the storefront.

## 6. TLS + hygiene

- cPanel → **SSL/TLS Status** → run AutoSSL for `evtag.ir` and `www.evtag.ir`; force HTTPS.
- Nightly DB dump: `pg_dump "$DATABASE_URL" | gzip > ~/backups/evtag-$(date +%F).sql.gz`
  (host backups are weekly only).
- Logs: `~/evtag/.output` is replaced on every deploy; uploads live in `~/uploads` and
  survive deploys.

## Redeploy

```bash
scp evtag-deploy.tgz USER@HOST:~/evtag/ && ssh USER@HOST \
  'cd ~/evtag && tar xzf evtag-deploy.tgz && rm evtag-deploy.tgz && touch tmp/restart.txt'
```
