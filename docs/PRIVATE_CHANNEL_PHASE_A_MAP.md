# Private Channel Phase A — operation map

Written before the Phase A code edits. This is the trace, not a completion claim.

Authoritative live membership is `public.space_members` for the exact `space_id`. The actor is `auth.uid()`, not a client id. Mock keeps one in-memory list on the channel record (`privateMembers`) as the session mirror of that table. It is not a second product table.

`suspended` is not a stored status. The check constraint is `pending | active | banned | left`. Banned is the supported denial. An unknown status is denied.

## Current gaps found before this phase

| Gap | Where |
| --- | --- |
| Actor defaults to `'me'` and a caller can pass another user id | `spacesRepository` private methods, `contentRepository` like/share/comment/report, `spacesService` defaults |
| Role is trusted when passed next to a membership row | `evaluatePublish` / `evaluateInteract` / `evaluateManage` |
| `space_members` INSERT allows `auth.uid() = user_id` with any role | local policy `space_members_insert_join` |
| UPDATE allows owner/admin to change any role, including self-promotion | `space_members_update_admin` has no WITH CHECK |
| Expiry is not part of `is_space_member` | local function checks `status = 'active'` only |
| Invite RPC is sound; a direct insert can still invent a membership | no member-write trigger |
| Live repository reads `private_config` for any authenticated user and does not load `space_members` for publish, comment, role, or removal | `supabaseSpacesRepository.js` |
| Config guard allows the write when `auth.uid()` is null | `private_channel_guard_config` |

## Operation to check

| Operation | Entry | Authorization after this phase |
| --- | --- | --- |
| Read channel | `readPrivateChannel` | Session actor, then `space_members` row for that `space_id`. Missing and denied both `unavailable`. |
| Read post | `readPrivatePost` | Same actor bind, then `canRead`. No post text in the denial. |
| Join request | `requestPrivateJoin`, `join` | Actor is the session user. Policy `evaluateJoin`. Private channel self-insert cannot be active. |
| Accept invite | `acceptPrivateInvite` / `private_channel_accept_invite` | Actor is `auth.uid()`. Token hash, expiry, revoke, replay, and channel id are checked. Membership is written only by that RPC. |
| Approve member | `approvePrivateRequest` | Actor must be an active approver. Target is not the actor id. Pending does not become active without this. |
| Remove member | `removePrivateMember` | Active owner, or admin only if saved `permissions.remove` says so. Owner row cannot be removed. |
| Change role | `changePrivateRole` | Active owner only. Cannot grant a second owner. Self-promotion denied. |
| Update config | `updatePrivateConfig` | Active owner, or admin only with explicit `rules` grant. `ownerFinalControl` stays true. |
| Publish | `assertPrivatePublish`, `contentRepository.addPost`, `feedService.createPost` | Session actor plus active membership plus saved publish authority and content type. `draft.userId` cannot choose the actor. |
| Edit / delete | `managePrivatePost`, workspace delete/status/duplicate | Same actor bind, then `evaluateManage`. |
| Pin | `managePrivatePost(..., 'pin')` | Same. No separate pin endpoint exists. |
| Comment / reply | `addComment`, `feedService.addComment` | Same interact check. Replies are comments; there is no second reply engine. |
| Reaction / share / mention / report / block | `toggleLike`, `repost`, `addComment` mention, `reportItem`, `blockChannelUser` | Session actor plus `evaluateInteract`. Disabled scope stays disabled for Owner. |

Direct repository calls use the same functions. They do not get a second, weaker check.
