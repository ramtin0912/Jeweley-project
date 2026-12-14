# EvTag — first deploy (cPanel, no shell needed except step 5)

## 1. Create the PostgreSQL database
cPanel → **PostgreSQL Databases**
1. Database name field: type **`first`** → cPanel creates `evtagirn_first`
2. Username field: type **`admin`** → cPanel creates `evtagirn_admin`
   Password: **`EvtagDb2026pass`**
3. Add user to database → **ALL PRIVILEGES**

(cPanel prefixes both with your account name — type only the short suffix.)

(Same user/db names as before; the password is intentionally letters+digits so the
connection URL needs no percent-encoding.)

## 2. Create the Node.js app
cPanel → **Setup Node.js App** → *Create Application*:

| Field | Value |
|---|---|
| Node.js version | 22 (or highest ≥ 20.19) |
| Application mode | Production |
| Application root | `evtag` |
| Application URL | `evtag.ir` |
| Application startup file | `app.js` |

## 3. Upload the build
File Manager → home folder (NOT public_html) → folder `evtag` → **Upload**
`evtag-deploy.tgz` → right-click → **Extract** (path `/home/evtagirn/evtag`).
Then delete the `.tgz`.
Enable **Settings → Show Hidden Files** so you can see `.output` and `.env`.

You must see directly inside `evtag`: `app.js  package.json  setup.sh  .output  prisma  .env`

## 4. Create the config file
File Manager → inside `evtag` → **+ File** → name `.env` → Edit → paste the block from
cPanel email / from the chat (DATABASE_URL, UPLOAD_DIR, UPLOAD_MAX_TOTAL_MB,
ADMIN_SESSION_SECRET, ADMIN_PASSWORD, DEMO_MODE, DEMO_PAYMENT, NODE_ENV).

## 5. Apply schema + demo catalog
cPanel → **Terminal**:
```bash
cd ~/evtag && bash setup.sh --seed
```

## 6. Domain
IRNIC panel → set nameservers to serverha's (from the welcome email).

## Verify
`https://evtag.ir/` → 200, `/products` shows 6 pieces, `/admin` login,
then edit a product, upload a photo, and check the product page.
