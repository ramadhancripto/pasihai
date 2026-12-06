# PasiHai — Audit of migrations 055–064 and hosted compatibility (2026-11-28)

**Status:** all ten files are local only. None has been run against the hosted project `lbcpacijbiukqcpkfktp`.
**Evidence:** run A logs were from an interrupted session and are not shipped. Current evidence: `docs/evidence/run-D/`, `docs/evidence/readonly-proof-B/`.
**Round 2 (2026-11-28):** §2 was reproduced independently; migrations 065–068, the 066 policy fixes and the corrected prove-readonly procedure are in `docs/PASIHAI_REPAIR_ROUND2_2026-11-28.md` §4–§5. M-3 is closed by 068; M-4 is closed by 068.

## 1. Per-migration review

| # | Purpose | Objects changed | Depends on | Idempotent | Notes / risk |
| --- | --- | --- | --- | --- | --- |
| 055 | Block + friendship integrity | `is_blocked_pair()`; triggers on friendships, chat_participants, chat_messages, blocks; policy `friendships_insert_own` (pending only, not blocked) | 007, 008, 012 | Yes (DROP IF EXISTS / OR REPLACE) | Trigger `blocks_cleanup_relationships` **deletes** friendship and follow rows when a block is created. That is intended behaviour, but it is destructive for existing data on first use, not on migration |
| 056 | Owner can see/delete own status media | storage policy `status_media_select_own_folder` | 017 | Yes | Storage schema only |
| 057 | Server-validated notifications; visibility on comment/reaction insert | `notify_user()` (SECURITY DEFINER, `search_path=''`); REVOKE INSERT on notifications from anon/authenticated; policies `comments_insert_auth`, `reactions_insert_own`, `reactions_select_all` | 009, 013, **053** (`private_channel_comment_visible`) | Yes | Any old client build that inserts notifications directly will get *permission denied* after this. The current client uses the RPC |
| 058 | SECURITY DEFINER hardening | `search_path=''` + schema-qualified bodies for ~20 functions incl. `handle_new_user`, `is_space_member`, `can_see_post` | **045** (`space_members.expires_at`), 047 | Yes | Fixes live signup. `is_space_member` now ignores expired memberships (PORT-PATCH) |
| 059 | Atomic direct conversation | `create_direct_conversation(uuid)` | 012, 055 | Yes | Refuses blocked pairs; returns the existing DM instead of a duplicate |
| 060 | Remove anon/PUBLIC EXECUTE on SECURITY DEFINER functions | loop over `pg_proc` | — | Yes | Applies to whatever functions exist **at the time it runs**. Functions created later get the default grant again (see §4) |
| 061 | Comment soft-delete visibility | policy `comments_select_visible` | 009 | Yes | — |
| 062 | Message reactions | table `message_reactions` + 4 policies + 2 indexes | 012 | Yes (IF NOT EXISTS) | Participants only; emoji whitelist |
| 063 | Space ownership and governance | `private_channel_guard_member()` (recreated with an owner-bootstrap clause); policy `spaces_update_admin`; owner backfill | **045, 046, 047** | Yes | The backfill **inserts** owner rows for spaces that have none; run once, it is a data change |
| 064 | Anon cannot read relationship/messaging tables | REVOKE ALL FROM anon on 16 tables; GRANT EXECUTE to anon on 4 read-only predicates | **047, 053, 054** for the predicates | Yes | Skips missing tables/functions silently |

Checks performed on every file: SECURITY DEFINER functions all set `search_path`; no `GRANT ... TO PUBLIC`; every new table has RLS enabled; every policy references `auth.uid()` or a visibility predicate; no `DROP TABLE`, no `TRUNCATE`, no data deletion in the migration bodies.

## 2. Applying to a database at 036 (what a hosted DB without local 037–054 looks like)

Executed on `compat_036` (001–036 only), each file applied separately:

| 055 | 056 | 057 | 058 | 059 | 060 | 061 | 062 | 063 | 064 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| OK | OK | **FAIL** `private_channel_comment_visible` missing | **FAIL** `space_members.expires_at` missing | OK | OK | OK | OK | **FAIL** `space_member_can_manage` missing | OK (skips missing predicates) |

**Conclusion:** 055–064 cannot be applied on their own. They need the local-only community and private-channel chain 037–054 first.

## 3. What is known about the hosted schema

From the fix branch's read-only drift audit (`docs/LIVE-DB-DRIFT-2026-11-22.md`, not re-verified here):

- the hosted schema is roughly at **031–032**;
- 016 (`idempotency_keys`) was never applied, and 034 was **partially** applied (functions exist, `chat_group_roles` table missing);
- 3 auth users, 10 posts, 5 messages (test data).

So the real path to hosted is **016 → 033 → 034 (repair the partial state) → 035 → 036 → 037–054 → 055–064**, not 055–064 alone. Local migrations 037 and 038 also share numbers with the relay branch's 037/038. If the relay versions were ever run on hosted, the comparison in §5 will show it (`chat_relay_*` objects).

## 4. Findings

| ID | Severity | Finding | Where |
| --- | --- | --- | --- |
| M-1 | High (process) | 057, 058, 063 hard-depend on local 045–054. Order must be enforced | migration chain |
| M-2 | High (process) | Hosted has a partial 034; re-running 034 must be rehearsed on a copy first | `034_group_roles_permissions.sql` |
| M-3 | Medium | 060 only protects functions that exist when it runs. A later migration that creates a SECURITY DEFINER function regains anon EXECUTE through default privileges unless it revokes explicitly | `060_revoke_anon_from_all_rpcs.sql` |
| M-4 | Low | `contact_friend_state` and `contact_message_gate` are SECURITY INVOKER and still executable by anon. RLS and 064 make them return nothing, but the grant is unnecessary | `032_contacts_and_phone_identity.sql` |
| M-5 | Info | 055's block trigger and 063's owner backfill change data by design; both are logged in the file headers | 055, 063 |
| M-6 | Info | Every RPC called by `src/` exists after 064 and is executable by `authenticated` (checked against `pg_proc`) | `src/**` `.rpc(...)` |

## 5. Read-only hosted comparison (prepared, NOT executed)

- SQL: `supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql` — one `SELECT` inside `BEGIN TRANSACTION READ ONLY … ROLLBACK`, catalog only, no user rows, function bodies as md5.
- Proof (round 2 version: `supabase/verify/prove-readonly.sh`, log in `docs/evidence/readonly-proof-B/`; the earlier draft below is superseded):
  - `static-scan.log`: 3 statements (BEGIN READ ONLY, SELECT, ROLLBACK), no forbidden token (`prove-readonly.mjs`). The scanner flags an injected `UPDATE` (`scanner-selftest-with-update.log`).
  - `runtime.log`: run on the local DB; schema dump hash and per-table insert/update/delete counters identical before and after.
  - `write-refused-demo.log`: the same transaction wrapper with an injected `INSERT` is refused by PostgreSQL: *cannot execute INSERT in a read-only transaction*.
- Compare tool: `node supabase/verify/hosted-schema-compare.mjs <snapshot.json>`. It runs locally only and was validated on the 036 simulation (`simulated-compare-036.md`), where it lists the missing tables, policies, functions and triggers, each with the migration that creates it, and the prerequisites of 055–064.

**Waiting for your approval** before anyone runs the SQL on the hosted project. It would be run by you in the Supabase SQL editor (or through an approved read-only connector); the JSON result is then compared locally.
