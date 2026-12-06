# Private Channel Phase B — publishing operation map

Review map as of 2026-11-26. This replaces the pre-edit gap list. It is a trace, not a completion claim.

Posts stay in the existing `posts` / `space_posts` / mock `session.myPosts` path. There is no second post engine. A private channel is a `spaces` row with `private_config`, type `channel`. Local `spaces.type` does not allow `private_channel`.

Default repository mode is mock. There is no `.env`. `spacesService` calls `contentRepository` from `src/data/repositories/index.js`, which is the mock repository unless `VITE_SUPABASE_MODE=live`.

## Current entry points

| Operation | UI | Service | Mock repository | Live repository | SQL |
| --- | --- | --- | --- | --- | --- |
| Create | `panels.jsx` and workspace compose call `feedService.createPost` | `feedService.createPost` calls `assertPrivatePublish` when `spaceId` is set | `contentRepository.addPost` uses the session actor, rejects a mismatched `userId`, calls `assertPublish`, forces `visibility: private` | `supabaseContentRepository.addPost` inserts `posts` first, then calls `private_channel_can_publish`, then inserts `space_posts` | `posts_insert_own`; trigger `space_posts_private_guard`; RPC `private_channel_can_publish` |
| Edit | No editor button found | `editWorkspacePost` | `editPost` → `editPrivatePost` | `editPost` calls `private_channel_can_manage_post` then updates `posts` | `posts_update_own` is still permissive and does not call the manage function |
| Delete | No private delete button found | `deleteWorkspacePost` calls `managePrivatePost('delete')` before the old access check | `removeSpacePost` calls `assertManage` | `removeSpacePost` calls the manage RPC, then deletes `space_posts` | Permissive `space_posts_delete_author_or_admin` AND restrictive `space_posts_delete_private` |
| Pin | No pin button found | `pinWorkspacePost` | `setPostPin` → `pinPrivatePost` | `setPostPin` calls the manage RPC, then updates `space_posts.pinned` | Permissive `space_posts_update_pin` |
| Unpin | No unpin button found | `pinWorkspacePost(..., false)` | Same pin policy, action `unpin` | Same, action `unpin` | Same update policy, action chosen from the new `pinned` value |
| Visibility | No visibility control found | `setWorkspacePostVisibility` | `setPostVisibility` rejects anything other than `private` | Calls the publish RPC, then always returns `visibility_denied` and does not update | `posts_update_own` still allows the author to set `visibility = public` |
| Schedule | `WorkspacePosts.jsx` calls `scheduleWorkspacePost` | Private path calls `setPostSchedule` and returns `worker: false` | `setPostSchedule` checks `assertPublish` with `scheduledFor` | No live schedule method | No `scheduled_for` column and no worker |
| Publish scheduled | No timer and no worker | `publishScheduledWorkspacePost` | `publishScheduledPost` is an explicit call. It returns `worker: false` and `automatic: false` | No live method | Unsupported |
| Content-type change | Create kind, or edit `kind` | `editWorkspacePost` | Edit of a different kind calls `assertPublish` | Live edit calls the publish RPC when `patch.kind` is set | Insert trigger reads `posts.kind`. A later `posts` update does not |
| Media attach | Create rejects a file in mock mode | `attachWorkspaceMedia` | Authorization first, then `media_unavailable` | No attach method. Live `addPost` can upload before the private check if Storage or Cloudinary is configured | No media-authorization policy |
| Media remove | No remove control found | `removeWorkspaceMedia` | Uses edit permission, then clears mock media | No remove method | No media-remove policy |
| Associate / move | Create `spaceId` only | `associateWorkspacePost` | Cross-channel target is `cross_channel`. Same channel does not move the post | No associate method. A second `space_posts` insert is the live association path | Insert trigger, plus `space_post_linked_elsewhere` on the insert policy |

## What each layer actually decides

Mock and service calls use `privateChannelPolicy.js` and `privateChannelRuntime.js`. Membership comes from `space.privateMembers`. Pending, expired, banned, left, visitor, and signed-out actors are not active. A disabled content type stays disabled for the Owner.

The SQL functions do not use that vocabulary. `publishAuthority` in the app is `owner_only`, `owner_admins`, `owner_admins_mods`, or `all_members`. The SQL function compares those strings to roles `owner`, `admin`, `moderator`, and `member`. Pin, edit, and delete scopes have the same mismatch. The Owner short-circuit in SQL allows an Owner to edit a post when `editPolicy` is `author`. The JavaScript policy does not.

The insert trigger currently errors before it can finish those checks. `role` is `text` and `auth.uid()` is `uuid`, so `role is distinct from actor` raises `operator does not exist: text = uuid`. A rolled-back insert as the author did not create the link.

## Phase B2 current enforcement

The trace above is the review finding and is kept. After migration 049, the decisions are:

| Saved policy | Enforcement |
| --- | --- |
| `publishAuthority` | `evaluatePublish` and `private_channel_can_publish`. Unknown value fails closed to `owner_only`. |
| `contentTypes` | Checked before role. Owner does not bypass a disabled type. |
| `pinPolicy` | `evaluateManage` and `private_channel_can_manage_post` for `pin` and `unpin` only. Not implied by publish rights. |
| `editPolicy: author` | Author only. Owner and Admin are denied. |
| `deletePolicy` | `owner_only` is Owner only. `author_owner_admins` also allows the author. |
| visibility | Anything other than `private` is denied. A linked post cannot be updated to `public`. |
| association | `space_id` and `post_id` are immutable. A second link is rejected. |

Live private create calls `private_channel_can_publish` before upload or insert, then `private_channel_create_post` for the atomic write. Failed authorization does not insert a post. Pin uses `private_channel_set_pin`. Delete uses `private_channel_unlink_post`. Edit uses `private_channel_edit_post` and does not change `author_id`.

Triggers: `space_posts_private_guard`, `posts_private_channel_update_guard`, `space_posts_private_update_guard`.

Restrictive policy: `posts_private_channel_update`. Permissive delete addition: `space_posts_delete_by_policy`, still AND-ed with restrictive `space_posts_delete_private`.

## Phase B2 completion correction

The enforcement table above is the earlier remediation trace. It is kept. One sentence in it was incomplete: owner unlink removed the link, and the post row could then become `public` because the visibility guard applies only while the link exists. Migration 050 changes `private_channel_unlink_post` so the authorized delete removes the `posts` row. A direct delete of `space_posts` for a private channel is rejected unless that post delete is in progress. Media URL and media path are rejected on create, link, and update.

New triggers: `posts_private_channel_delete_guard`, `space_posts_private_delete_guard`.

The current actor grid is `docs/PRIVATE_CHANNEL_PHASE_B2_OPERATION_MATRIX.md`. The completion decision is in `docs/PRIVATE_CHANNEL_PHASE_B2_FINAL_REPORT.md`. It is not acceptance.
