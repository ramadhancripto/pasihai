# Local live stack (Supabase-compatible, for tests only)

This is the stack used for the 2026-11-28 E2E evidence. It runs the real Supabase auth server (GoTrue) and PostgREST against a **local** PostgreSQL, so the app's real Supabase repositories can be tested with several accounts, without touching the hosted project.

**Linux or WSL only.** It does not include Realtime, the Storage API or Edge Functions.

## Requirements

- PostgreSQL 16 on `127.0.0.1:54329` with roles `postgres`, `supabase_auth_admin`, `authenticator`, `anon`, `authenticated` and `service_role`
- `auth`: GoTrue v2.177.0 binary (from the supabase/auth releases), put in this folder, with its SQL migrations in `gotrue-migrations/`
- `postgrest`: PostgREST v12.2.3 binary, put in this folder
- Node 20+

## Use

```bash
cd scripts/live-stack
./rebuild.sh          # fresh DB pasihai_live: GoTrue schema + shim + supabase/migrations/0*.sql, then starts the stack
. ./env.sh && node keys.mjs > keys.env   # local anon/service keys signed with the LOCAL test secret
```

Create `.env.e2e.local` in the project root (it is not shipped, because `.env*` files are kept out of tooling):

```
VITE_SUPABASE_MODE=live
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<ANON_KEY from keys.env>
```

Then:

```bash
npx vite build --ssr scripts/e2e-live-stack.mjs --mode e2e --outDir node_modules/.e2e
node node_modules/.e2e/e2e-live-stack.js           # expected: 43/43
npx vite --mode e2e --port 5173 --host 127.0.0.1 &  # then:
node scripts/live-stack/ui-live.cjs                 # expected: 5/5 (Playwright)
```

The JWT secret in `env.sh` / `postgrest.conf` is a throwaway value for this local stack. Never reuse it anywhere else.
