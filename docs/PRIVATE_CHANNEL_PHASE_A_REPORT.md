# Private Channel Phase A — authoritative membership

Date: 2026-11-24. No commit, no push, no hosted migration. Phase B was not started.

This is not a hosted verification. GoTrue and PostgREST are not running in this workspace, so the live JavaScript client was not executed against an HTTP session. Local evidence is Postgres on `127.0.0.1:54329` / `pasihai_fresh`, with `SET ROLE authenticated` and `request.jwt.claim.sub`. That is the value `auth.uid()` reads.

## Files inspected

- `src/config/privateChannelPolicy.js`
- `src/data/privateChannelRuntime.js`
- `src/data/repositories/spacesRepository.js`
- `src/data/repositories/supabaseSpacesRepository.js`
- `src/data/repositories/contentRepository.js`
- `src/services/spacesService.js`
- `src/services/feedService.js`
- `src/components/spaces/WorkspaceSettings.jsx`
- `supabase/migrations/045_private_channel.sql`
- `supabase/migrations/046_private_channel_invites.sql`
- Local policies on `space_members` and `is_space_member`

Map written before the edits: `docs/PRIVATE_CHANNEL_PHASE_A_MAP.md`.

## Files modified

- `src/config/privateChannelPolicy.js` — `classifyMembership`, `bindActor`, `authorizePrivateAction`. Disabled scopes stay disabled, including for Owner. A role string without a matching membership row is `forged_role`.
- `src/data/privateChannelRuntime.js` — session actor. Mock `privateMembers` remains the in-memory mirror of `space_members`, not a second table.
- `src/data/repositories/spacesRepository.js` — private operations bind the session actor. A claimed id is checked only after the channel is known to be private, so older non-private workspace calls are not rejected as forgeries.
- `src/data/repositories/contentRepository.js` — publish, comment, reaction, share, mention, report, and delete use the session actor. `draft.userId` cannot choose the actor.
- `src/data/repositories/supabaseSpacesRepository.js` — live methods load `space_members` for `auth.uid()` and the exact `space_id`.
- `src/services/spacesService.js` — wrappers for read, remove, and role change. Private post gate fails closed except when the id is not a private channel.
- `supabase/migrations/047_private_channel_membership.sql` — applied locally only.
- `scripts/verify-private-channel.mjs`
- `scripts/verify-private-channel-phase-a.mjs`

## Operation map

| Operation | Check |
| --- | --- |
| Read channel / post | Session actor, then membership on that `space_id`. Missing and denied both return `unavailable`. |
| Join request | Session actor. Private self-insert cannot be active. Invitation/link cannot self-join. |
| Accept invite | `private_channel_accept_invite`. Token hash, expiry, revoke, replay, and channel id. Writes `space_members` only through that RPC. |
| Approve | Active approver. Target id is not treated as the actor. |
| Remove member | Active owner, or admin only if saved `permissions.remove` allows it. Owner row cannot be removed. |
| Change role | Active owner only. Cannot grant a second owner. Self-promotion denied. |
| Settings | Active owner, or admin only with an explicit `rules` grant. `ownerFinalControl` stays true. |
| Publish / edit / delete / pin | Session actor plus `evaluatePublish` or `evaluateManage`. Pin has no separate endpoint; it is `managePrivatePost(..., 'pin')`. |
| Comment, reply, reaction, share, mention, report, block | Session actor plus `evaluateInteract`. Replies use `addComment`. There is no second reply engine. |

## Remaining `me`

| Use | Verdict |
| --- | --- |
| Default mock session id `'me'` | The prototype's signed-in user. Not accepted as a claim for another mock user. |
| Live claimed `'me'` | Alias only after `auth.uid()` returns a uuid. It is not proof by itself. |
| `uid === 'me' ? 'Wewe'` | Display label only. |
| `_postingAccess` for communities | Older community team lookup. Not the private-channel resolver. |
| `getAccess(id, userId)` | Older channel workspace helper. It still accepts a caller id. Private-channel deletes bind the session actor first. This helper is not authoritative for Private Channel. |

## Database

047, local only:

- `is_space_member` now requires `expires_at` null or in the future. Existing rows with null expiry are unchanged.
- `private_channel_guard_member` blocks self-assignment of owner, admin, or moderator; blocks private self-activation; blocks cross-channel `space_id` changes; blocks owner demotion and a second owner.
- Invite acceptance is the trusted writer of an active private membership. A client-set GUC does not bypass it.
- `space_member_can_manage` is security definer so the membership policies do not recurse.
- Trigger and config functions are not executable by `anon` or `authenticated`.
- `suspended` was not added. `banned` is the supported denial status.

## Local Supabase evidence

Rolled-back session on `pasihai_fresh`. Notices:

- Unauthenticated insert: `private_channel_unauthenticated`.
- Self-owner and self-admin: `private_channel_self_role`.
- Self-activate: `private_channel_self_activate`.
- Pending `is_space_member` = false.
- Approved member is active on that channel and not on the other channel.
- Expired `is_space_member` = false.
- Owner demotion: `private_channel_self_role`.
- Moderator cannot edit the owner. Self role change does not apply.
- Invite accept returns `{"status":"active"}` and writes `member/active`. Before accept, that user had no membership row.
- Replay, cross-channel, and revoked tokens: `private_channel_invite_invalid`.
- Client GUC `invite_accept` still cannot insert owner.
- Anon cannot execute the trigger function.
- A public community self-join as `member/active` still succeeds.

## Mock evidence

- `node scripts/verify-private-channel.mjs` → **39/39**
- `node scripts/verify-private-channel-phase-a.mjs` → **71/71**

The second script calls the repository methods as owner, admin, moderator, member, pending, banned, left, expired, and visitor for read, publish, comment, reaction, and share. It also covers forged id, forged role, unauthenticated access, cross-channel membership, settings, removal, and role change.

## Regression

- `node scripts/verify-group-governance.mjs` → **36/36**
- `node scripts/verify-group-creation.mjs` → **34/34**
- `npm run smoke` → **785/785**
- `npm run build` → exit 0. Chunk-size and dynamic-import warnings only.

## Blockers

- Live `supabase-js` methods were not executed. No PostgREST, no browser login, no hosted apply.
- Mock membership is still the in-memory mirror, not a query against local `space_members`.
- `getAccess` can still take a caller-supplied id for the older channel workspace. Private-channel operations do not use it as proof.
- SQL does not enforce content type, comments, reactions, or reports. Those checks are in the app resolver.
- No schedule worker. No Playwright. No screenshots.
- Phase B was not started.
