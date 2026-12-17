# CSN Ops — Admin Panel for CSN Signature Events

Standalone internal panel for **approvals, pass generation, guest list, gate scanning and revenue**. Replaces the Telegram approve/reject buttons and the old gate-scan flow. It is a **separate Vercel project**, not linked from the public booking site, with its own env vars.

The public site (`csn-events`) stays untouched for customers — it keeps taking bookings and sending Telegram **notifications** only.

## Pages

| Route | What it does |
| --- | --- |
| `/` | Login — single 6-digit TOTP code → 12-hour session cookie |
| `/bookings` | All bookings (incl. REJECTED, status pills) · filter by status / tier / date · search name, phone, UTR, booking ID · **Approve** (sets APPROVED + generates the pass image instantly, shows **Send via WhatsApp** with pre-filled text + Download) · **Reject** · **Regenerate** · pending count in the browser tab title (e.g. `Bookings (3)`) |
| `/guests` | Approved bookings only · name, phone, tier, qty, checked-in status, pass time · search + **CSV export** |
| `/scan` | Camera QR scan + manual booking-ID / phone lookup · verifies the QR signature · VALID / ALREADY / INVALID / NOT APPROVED · **Undo Check-in** |
| `/revenue` | Expected / Confirmed / Pending totals + per-tier breakdown · **manual Refresh button only, no auto-sync** |

## Security model

- Separate Vercel project with a **random, non-obvious name** (never "admin"); no links from the public site; `noindex` + robots-disallowed.
- Supabase **SERVICE_ROLE_KEY server-side only** — every DB call runs in an API route; the key never reaches the browser.
- Login = single shared TOTP (`SCANNER_TOTP_SECRET`, 6 digits from any authenticator app).
- Session = HS256 JWT signed with `QR_SIGNING_SECRET`, stored in an **httpOnly cookie, 12-hour expiry**.
- Rate limit: **5 failed attempts per IP per 5 minutes**, persisted in the `login_attempts` table.
- Middleware protects every page and API — including `/scan`, so scanning never prompts for a second login.
- Pass QRs carry the same `<bookingId>:<hmac>` signature format as the public site (shared `QR_SIGNING_SECRET`), so passes generated in either place verify everywhere.

## One-time setup

1. **Supabase SQL Editor** → run `supabase/admin-schema.sql` (creates `login_attempts`; idempotent).
2. Generate a TOTP secret:
   ```
   node scripts/gen-totp-secret.mjs
   ```
3. Add that secret to your authenticator app: **Google Authenticator → + → Enter a setup key → paste → Save**.
4. Set the env vars below (locally in `.env`, in production in Vercel → Settings → Environment Variables).

## Environment variables

| Key | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Same Supabase project as the public site |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API → `service_role` (SECRET) |
| `SCANNER_TOTP_SECRET` | The base32 secret from setup step 2 |
| `QR_SIGNING_SECRET` | **MUST be identical to the public site's value** — otherwise passes generated here won't verify at the scanner (and the session cookie uses it too) |

## Run locally

```
bun install
cp .env.example .env      # fill in the 4 values
bun run dev               # http://localhost:3100
bun run test              # unit tests (TOTP / JWT / QR signing / pass image)
```

## Deploy (GitHub Desktop + Vercel)

1. **GitHub Desktop** → File → Add existing repository → select this folder → **Publish repository** (keep it **Private**).
2. **Vercel** → Add New → Project → Import that repo → set the project name to something non-obvious (e.g. `csn-ops-x7k2` — **not** "admin") → paste the 4 env vars → Deploy.
3. Open the deployment URL → sign in with the 6-digit code → approve a test booking → scan it.

## Event open/close without Telegram

The old `/eventclose` and `/eventopen` bot commands are gone (Telegram is notification-only now). To open/close an event, run one line in the Supabase SQL Editor:

```sql
update public.events set active = false where slug = 'boiler-room-xmas';  -- close
update public.events set active = true  where slug = 'boiler-room-xmas';  -- reopen
```
