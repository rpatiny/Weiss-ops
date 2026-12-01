# Go-live checklist (roadmap stage 5)

What is already in the code and what still needs someone with access to the company accounts.

## Done in the repository

- **Automated checks on every push / pull request** (`.github/workflows/ci.yml`): `npm ci` → `npm run typecheck` →
  `npm test` (Vitest, business rules in `src/domain/__tests__`) → `npm run build`. A red cross on GitHub means one of these failed.
- **Cloud mode** ready: Supabase client, real-time sync, offline queue kept on the device, resync after reconnects
  (`src/data/cloud/*`, `supabase/schema.sql`).
- **E-mail sign-in** ready: `VITE_AUTH_MODE=email` switches staff login from PIN to Supabase Auth (accounts approved by the Master).

## Needs the company accounts (cannot be done from the code)

1. **Supabase project** (supabase.com, or self-hosted on a company VM — see "Servidor próprio" in `CLAUDE.md`).
   - Run `supabase/schema.sql` in the SQL editor (tables `profiles` and `records`, row-level security, real-time).
   - The first account created becomes Master; the others wait for approval.
2. **Vercel environment variables** (Project → Settings → Environment Variables), then **Redeploy**:
   - `VITE_SUPABASE_URL` = Project URL (`https://<ref>.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` = anon / publishable key
   - `VITE_AUTH_MODE` = `email` (recommended for production; PIN mode cannot separate staff at database level)
   - Check: the version tag in the bottom-right corner shows `cloud · e-mail`.
3. **Load the data**: on first cloud access choose "Restore backup" (JSON exported from Data & Backup) or start empty.
4. **Customer portal** — before giving any customer a link: serve it through a Supabase Edge Function (or `security definer`
   RPC) that checks username + 6-digit password + project token and returns only the approved report, with rate limiting.
   Move photos to Supabase Storage.
5. **Daily backup**: enable Supabase Point-in-Time Recovery (paid plan) or schedule a daily `pg_dump` to company storage.
6. **Shop floor devices**: print the shop-floor QR poster (Workshop hours → top of the page) and set each engineer's clock PIN
   (Employees → engineer → Clock PIN).

## Smoke test after go-live

1. Office: Projects → **Receive unit** → schedule the disassembly.
2. Engineer phone: scan the QR → name → PIN → "Is this your project?" → Start → Complete phase.
3. Office (another computer): the hours appear within seconds; quote → Approved + customer PO.
4. Logistics: purchase request → SAP PO → GR; Dispatch → delivery note → Mark delivered.
