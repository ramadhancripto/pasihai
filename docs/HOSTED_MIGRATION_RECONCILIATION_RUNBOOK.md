# Hosted Migration & Realtime Reconciliation Runbook

> **Status:** Preparation & audit guide only. **No production SQL has been executed from this repository session.** Every change below requires explicit operator approval, a fresh database backup, and a successful staging run first.

## 1. Repository Baseline (`supabase/migrations/`)

- Ordered sequential migrations run `001` through `083` (plus `007b` and `008b`; `82` files total).
  - `082_business_module.sql`: full Business module schema (`businesses`, `business_products`, `business_customers`, `business_orders`, `business_order_items`, `business_campaigns`, `business_tasks`), `FORCE ROW LEVEL SECURITY`, owner/buyer policies, server-authoritative RPCs (`place_business_order`, `update_business_order_status`, `adjust_business_stock`), and `supabase_realtime` entries.
  - `083_live_contract_completions.sql`: atomic `vote_on_poll`, atomic `private_channel_create_poll`, durable `media_distribution_requests` table + persistent `private_channel_request_media_distribution` / `private_channel_get_media_request` RPCs, and `supabase_realtime` check.
- Use `node scripts/deploy-supabase-safe.mjs --mode=plan` (offline) or `--mode=preflight` (read-only) before staging/production deploys. Production mode refuses execution unless `--confirm-staging-passed`, `--confirm-production`, and `PASIHAI_PROD_SQL_AUTHORIZED=YES` are all provided.
- **Intentional numbering gaps:** `021`, `039`, and `040` have no migration files in `supabase/migrations/`. Do not treat those three numbers as missing files.
- `031_chat_rls_security_repair.sql` already uses valid `COMMIT;` syntax on line 74 (no `COMMIT();` typo exists in the migration itself).
- `PASIHAI_FULL_MIGRATION.sql` is a historical aggregate snapshot — do **not** run it on an existing hosted database that already has `001`–`038`.

## 2. Step 1 — Read-Only Preflight (Always First)

Run the strictly read-only preflight against a staging clone or production (with `psql` or the Supabase SQL Editor):

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/verify/reconcile-preflight.sql
```

Confirm before touching anything:
1. Which version prefixes exist in `supabase_migrations.schema_migrations` (the prior 2026-12-09/10 production audit of project `lbcpacijbiukqcpkfktp` showed `001`–`038` minus `021` plus three `2026-11-26` entries, with `041`–`081` absent and 0 tables in `supabase_realtime`).
2. Whether any table/column/RPC from `041`–`081` was applied manually out-of-band without a `schema_migrations` row.
3. `anon_can_execute` is `false` on all private/definer RPCs (enforced by `060_revoke_anon_from_all_rpcs.sql` and `081_definer_grant_hygiene.sql`).
4. `pasihai-post-media` (`018`), `pasihai-status-media` (`017`), and `pasihai-chat-media` (`066`) all exist with `is_public = false`.
5. `supabase_realtime` publication includes `chat_messages`, `notifications` (and `message_reactions` once `065` is applied).

## 3. Relationship Between `supabase/migrations/041..081` and `supabase/fixes/`

Do **not** blindly run both `supabase/migrations/041..081` and `supabase/fixes/080..083` — they overlap:

| Proposed fix file | Ends with | Overlap / Notes |
| --- | --- | --- |
| `080_hosted_interaction_columns_PROPOSED.sql` | `COMMIT;` | Strict subset of `081` (`comments.mentioned_user_ids` from `054` + `chat_messages.client_id` from `071`). |
| `081_hosted_chat_DEPLOYMENT_PROPOSED.sql` | `COMMIT;` | Bundles DM/read-receipt prerequisites from `059`, `070`, `071` + `080`. |
| `082_hosted_interactions_DEPLOYMENT_PROPOSED.sql` | `COMMIT;` | Bundles `045`–`054`, `057`, `069` with a preflight guard aborting if `private_channel_*` already exist. |
| `083_hosted_realtime_DEPLOYMENT_PROPOSED.sql` | `COMMIT;` | Publishes `chat_messages` and `notifications` **only** (omits `message_reactions`, unlike `065_realtime_publication.sql`). |
| `084_security_and_contract_hardening_PROPOSED.sql` | `ROLLBACK;` | Review-only dry run hardening `get_mutual_friends`, `profiles.relay_*`, plus optional `user_content_preferences` / `private_channel_media_distribution_requests`. Change `ROLLBACK;` to `COMMIT;` **only** after explicit review & approval. |
| `poll_vote_atomic_PROPOSED.sql` | `ROLLBACK;` | Review-only rehearsal artifact for `vote_on_poll` (promoted into numbered `083_live_contract_completions.sql`). Keep as review artifact; apply via `083` after staging rehearsal. |
| `profile_location_PROPOSED_20261211.sql` | Review-only | Optional; live UI keeps `profile.location` disabled until deployed. |

## 4. Recommended Ordered Reconciliation Path (Preferred: Canonical `041`–`081`)

On a **fresh staging clone** of production (and only after taking a point-in-time snapshot of production):

1. **Take backup & test clean migration guard locally:**
   Run `node supabase/verify/migration-guard-test.mjs` against a disposable Postgres instance (port `54329` or configured connection) to verify `001`–`081` apply cleanly from scratch.
2. **Apply canonical `041` through `081` in strict numeric order** (skipping `080`–`083` in `supabase/fixes/` so there is no duplication):
   - `041`–`044`: space posts RLS, community platform config, group creation & governance guards.
   - `045`–`054`: private channel schema, invites, membership, publish atomicity (`051` enforces `media_unavailable`), member reads, interactions.
   - `055`–`064`: block/friendship integrity, status media cleanup, phase-1 auth repairs, `SECURITY DEFINER` hardening, atomic direct conversations, revoke `anon` from all RPCs, comment soft-delete, message reactions, space ownership, anon private-table lock-down.
   - `065`–`073`: `supabase_realtime` publication (`chat_messages`, `message_reactions`, `notifications`), private `pasihai-chat-media` bucket, private accounts, default function privileges, follow-request notifications, read-receipt privacy, chat message idempotency, definer oracle guards, media owner guard (`pasihai/<purpose>/<user_id>/`).
   - `074`–`081`: private-channel media listing/publishing/engagement, community governance + authorization, relay quota system (`078`), live RPC contract completion (`080`), definer grant hygiene (`081`).
3. **If using the minimal staged emergency path instead:** apply `081` -> `082` -> `083` (skip `080` because `081` includes it), then record the corresponding `schema_migrations` entries so future `supabase db push` does not replay them, and plan the follow-up pass for `041`–`044`, `055`–`056`, `058`, `060`–`068`, `072`–`081`.
4. **Optional reviewed hardening (only after approval):**
   - `poll_vote_atomic_PROPOSED.sql` (switch `ROLLBACK;` -> `COMMIT;` or promote to `082_vote_on_poll.sql`).
   - `084_security_and_contract_hardening_PROPOSED.sql` (switch `ROLLBACK;` -> `COMMIT;` after inspecting `get_mutual_friends` and `profiles.relay_*` impacts).
5. **Re-run `reconcile-preflight.sql`** and verify `NOTIFY pgrst, 'reload schema';` completed.

## 5. Post-Reconciliation Live Verification Checklist

With two dedicated non-admin test accounts and live environment variables:

```bash
node scripts/test-hosted-post-feed.mjs
node scripts/test-live-rest.mjs
node scripts/test-realtime-subscription.mjs
node scripts/test-edge-cloudinary-sign.mjs
node scripts/test-hosted-account-access.mjs
node scripts/test-two-account-live.mjs
```

Also confirm:
- Account A triggers a follow request / comment / chat message -> Account B receives the event via `supabase_realtime` (`liveUpdates.status('notifications') === 'SUBSCRIBED'` and `liveUpdates.status('chat') === 'SUBSCRIBED'`).
- Account B's notification row maps `actor.avatarUrl`, `unread: true`, and `userId`, and `markRead` updates `read_at`.
- Uploading a `visibility: 'private'` or `'followers'` post with an attachment writes to private `pasihai-post-media` (never public Cloudinary) and cannot be read by an unauthorized Account B.
- Uploading a channel avatar/cover as `image/gif` is rejected client-side (matching `cloudinarySign.js` `SIGN_PURPOSES.channel.image`), while `image/webp` / `image/png` / `image/jpeg` succeed.
