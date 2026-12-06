# Test evidence — how to reproduce

All commands run only against `127.0.0.1` (PostgreSQL 16 on 54329, local live stack on 54321). Nothing here contacts the hosted Supabase project.

## One command

```bash
bash scripts/verify-all.sh            # logs → docs/evidence/<timestamp>/ , summary in SUMMARY.txt
```

It runs: build, smoke, the fresh migration chain, 9 DB suites, the private-channel SQL checks, a clean rebuild of the live stack, the live E2E **twice**, and every `scripts/test-*.mjs`. Setup of the live stack (Linux/WSL, GoTrue + PostgREST binaries, `.env.e2e.local`) is in `scripts/live-stack/README.md`.

## Run A (2026-11-28) — `docs/evidence/run-A/`

| Suite | Result | Log |
| --- | --- | --- |
| Build / smoke | PASS / 785/785 | `build.log`, `smoke.log` |
| Migrations (fresh) | 63/63 | `db-migrate.log` |
| behavior · contacts · groups · groups-rbac | 8/8 · 35/35 · 14/14 · 61/61 | `db-*.log` |
| messages-security · storage-rls · space-posts · block-friendship · migration-guard | 42/42 · 17/17 · 32/32 · 13/13 · 45/45 | `db-*.log` |
| Private-channel SQL checks | exit 0 (ON_ERROR_STOP) | `db-private-channel-sql.log` |
| Live E2E, run 1 and run 2 (fresh accounts each run) | **43/43**, 43/43 (as recorded in `run-A/SUMMARY.txt`) | `e2e-live-run1.log`, `e2e-live-run2.log` |
| Script tests | all exit 0 except post-studio (exit 1, see the Creator Studio note in the repair report) and live-rest (exit 2 = SKIP, no credentials) | `script-*.log` |

Correction (round 2): an earlier version of this table said 45/45; the logs of run A say 43/43. Later runs: run B 56/56 ×2, run C 69/69 ×2, run D — see `run-D/SUMMARY.txt` and `docs/PASIHAI_REPAIR_ROUND2_2026-11-28.md`.

## Negative controls (do the checks detect regressions?)

A passing test only means something if it fails when the fix is removed. The live stack was rebuilt **without** a given migration and the same E2E was run:

| Removed | Result | Checks that failed (as they should) | Log |
| --- | --- | --- | --- |
| 058 | stops at login | signup ×3, login (`handle_new_user` search_path) | `negative-without-058.log` |
| 057 | 39/43 | notification forgery allowed; real notification not created; unread; comment/like on a hidden post allowed | `negative-without-057.log` |
| 063 + 064 | 40/43 | createSpace reports the missing owner; creator not owner; member can rename (rows=1) | `negative-without-063-064.log` |
| 064 | 44/45 | anon reads reactions/follows without "permission denied" | `negative-without-064.log` |

**Finding from this exercise:** the original anon check passed even without 064, because the `reactions` table was empty when anon queried it (a vacuous pass). The E2E now (a) has a signed-in user like a public post first, and (b) requires anon to get *permission denied* on `reactions` and `follows`, not just an empty list. That is why the count went from 43 to 45.
