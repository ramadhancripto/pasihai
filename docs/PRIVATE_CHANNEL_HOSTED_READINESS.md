# Private Channel — hosted readiness

Date: 2026-11-24. Status: **not approved, not applied**.

Hosted project `lbcpacijbiukqcpkfktp` (eu-central-1) was last read without `private_config`, `expires_at`, or `space_invites`. Do not call `create_migration`. Do not run 045 or 046 against hosted until this checklist is explicitly approved.

## What would change

1. `supabase/migrations/045_private_channel.sql`
   - `spaces.private_config jsonb`
   - `space_members.expires_at`
   - `space_invites` (token hash, expiry, uses, revoke)
   - owner-only read policy on invites
   - trigger that forces `ownerFinalControl`
   - trigger that blocks a `space_posts` insert when the author is not an active member
2. `supabase/migrations/046_private_channel_invites.sql`
   - `private_channel_create_invite`, `private_channel_accept_invite`, `private_channel_revoke_invite`
   - execute granted to `authenticated` only
   - execute revoked from `anon` and from `authenticated` on the trigger helpers

## Compatibility

- Existing visibility check stays `public|listed|private`. Hidden channels must be written as `private`, which the live repository already does. Do not widen the check.
- Existing join check stays `open|request|invite`. Wizard values `invitation` and `link` must be mapped to `invite` before insert. Do not store those words in `join_mode`.
- Do not write private wizard state into `public_config` or `community_config`.
- 045 and 046 do not alter group or community tables.

## App behavior if applied

- `createSpace` for a private channel writes `private_config`.
- `getPrivateConfig` / `updatePrivateConfig` read and write that column. A missing column raises `private_channel_schema_missing` and does not pretend the save worked.
- `createPrivateInvite` calls the RPC. If the RPC is missing, it fails closed.

## App behavior if not applied

That is the current hosted state. A private-channel create against hosted fails on the missing column and must surface that error. No hosted create was attempted, so this remains a code-path claim, not a hosted test.

## Rollback

045 and 046 are additive. A rollback would drop the three invite RPCs, the invite policies, the two triggers, `space_invites`, `space_members.expires_at`, and `spaces.private_config`. That drops invite rows and private config. It does not drop spaces. Do not run that on hosted without a backup and a separate approval.

## Not ready

- No hosted dry run.
- No proof the hosted `auth.uid()` path matches the local `request.jwt.claim.sub` test.
- Content-type, comment, reaction, and report rules are not in SQL. Hosted direct inserts of those actions are not covered by 045.
- No worker for scheduled posts.

## Approval needed before any hosted change

- Confirm 045 and 046 text.
- Confirm rollback is acceptable.
- Then, and only then, apply to hosted and re-read `information_schema` before any live create.
