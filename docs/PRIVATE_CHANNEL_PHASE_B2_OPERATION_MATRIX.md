# Private Channel Phase B2 — operation matrix

Completion run on 2026-11-26. Local only. This is evidence, not acceptance.

Saved policy used for the matrix, read back from the mock channel and stored in the SQL fixture:

- `publishAuthority: all_members`
- `pinPolicy: owner_admins`
- `editPolicy: author`
- `deletePolicy: owner_only`
- `contentTypes.images: false` (other media types off in the mock fixture)
- `scheduledPublishing: false`, then temporarily `true` for the schedule-enabled case
- `approvalPolicy: none`, then temporarily `all` for the SQL approval case

There is no saved `publishPolicy` key. The second SQL channel used `publishAuthority: owner_only` for the unauthorized-admin case.

Labels: VERIFIED means that actor/operation was executed in this completion run and the observed result matched the denial or allow below. PARTIALLY VERIFIED means a related path was executed and a listed path was not. NOT VERIFIED means that cell was not executed. NOT IMPLEMENTED means the product does not do that thing. BLOCKED means the runtime needed for that check is absent.

`SET ROLE` plus `request.jwt.claim.sub` is not a GoTrue session. It is labeled SQL, not JavaScript-client.

## Create

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Owner | Private text allowed. Disabled image denied. | SQL owner text created with `visibility: private`. Owner image `type_disabled`. Mock owner image `content_type`. | VERIFIED |
| Authorized Admin | Text allowed under `all_members`. | Mock author `admin-1`. SQL `admin_publish` ok. | VERIFIED |
| Unauthorized Admin | Denied when saved `publishAuthority` is `owner_only`. | Mock `publish_denied`, no id. SQL `admin_owner_only` `publish_denied`. | VERIFIED |
| Active Member | Text allowed. Disabled image denied. Media URL does not create a post. | Mock private text by `member-1`. SQL `member_text` ok and create id returned. Image `type_disabled`, 0 rows. Media URL `media_unavailable`, 0 rows. | VERIFIED |
| Moderator | Allowed by `all_members`. Pin is not implied. | Mock text by `mod-1`. SQL `mod_publish` ok. `mod_pin` `pin_denied`. | VERIFIED |
| Pending | Denied. | Mock and SQL `not_member`. | VERIFIED |
| Expired | Denied. | Mock and SQL `not_member`. | VERIFIED |
| Visitor | Denied. | Mock and SQL `not_member`. | VERIFIED |
| Signed-out | Denied. | Mock and SQL `unauthenticated`. | VERIFIED |
| Forged actor / author | Client id is not the author. | Mock create with another `userId` is `actor_mismatch`. SQL create has no actor argument; `author_id` is `auth.uid()`. A direct link of a post whose author is not the session user is rejected by the insert trigger (`private channel author mismatch` is the trigger text; this run executed the member's own public insert, not a forged `author_id` insert). | PARTIALLY VERIFIED |
| Direct repository | Session actor, private visibility. | Mock `addPost`. | VERIFIED |
| Direct service | `feedService.createPost` calls `assertPrivatePublish` before `addPost`. | Not executed in this run. | NOT VERIFIED |
| Direct SQL | RPC inserts post and link together, visibility private. A separate public `INSERT` is not linked. | Member create returned an id. After edit, row was `private/text/no-media` and linked to channel `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1`. Public insert then link: `visibility_denied`, link count 0. The unlinked public row is the direct `posts` insert, not the private RPC. | VERIFIED for the RPC. The leftover public row is recorded, not hidden. |

## Edit own post

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Author member | Text changes. Author unchanged. | Mock `changed` and `authorId` `member-1`. SQL `author_edit` ok, `authorId` `22222222-2222-4222-8222-222222222222`, visibility private. Row after edits still that author. | VERIFIED |
| Forged author | Denied. Author unchanged. | Mock `authorId` and `userId` patches `actor_mismatch`. SQL `UPDATE author_id` raised `private channel author immutable`. | VERIFIED |
| Service | Same as repository. | `editWorkspacePost` changed the author's own text. | VERIFIED |
| Owner / Admin editing their own post | Same author rule. | Not run as a separate post owned by those actors. | NOT VERIFIED |

## Edit another member's post

| Actor | Expected under `editPolicy: author` | Observed | Evidence |
| --- | --- | --- | --- |
| Owner | Denied. | Mock `edit_denied`. SQL `owner_edit_rpc` `edit_denied`. | VERIFIED |
| Admin | Denied. Pin does not grant edit. | Mock `edit_denied` after a successful pin. SQL `admin_edit_fn` and `admin_edit_rpc` `edit_denied`. | VERIFIED |
| Moderator | Denied. | Mock `edit_denied`. SQL `mod_edit` `edit_denied`. | VERIFIED |
| Pending | Denied. | Mock `not_member`. SQL `pending_edit` `not_member`. | VERIFIED |
| Expired | Denied. | Mock `not_member`. SQL expired delete was `not_member`; expired edit was not a separate call. | PARTIALLY VERIFIED |
| Visitor | Denied. | Mock `not_member`. SQL visitor pin was `not_member`; visitor edit was not a separate call. | PARTIALLY VERIFIED |
| Signed-out | Denied. | Mock `unauthenticated`. SQL `signed_out_edit` `unauthenticated`. | VERIFIED |
| `editPolicy: author_owner_admins` | Admin may edit. Author id stays the original member. | Mock admin edit `changed`, `authorId` still `member-1`. SQL not re-run for this temporary policy. | PARTIALLY VERIFIED |

## Delete

| Actor | Expected under `deletePolicy: owner_only` | Observed | Evidence |
| --- | --- | --- | --- |
| Owner | Removes the channel post. It cannot then become public. | Mock `deleted === true`, absent from `listSpacePosts`, later visibility change `changed !== true`. SQL `owner_unlink` `removed: true`. Post count 0. Link count 0. Author `UPDATE` after that was `UPDATE 0`. Public rows with the private text: 0. | VERIFIED |
| Admin | Denied. Link remains. | Mock `delete_denied`. SQL `admin_unlink` `delete_denied`. Link count after that call was 1. | VERIFIED |
| Author member | Denied. | Mock `delete_denied`. SQL manage `delete_denied`. Direct `DELETE` was `DELETE 0` because there is no permissive posts DELETE policy. That is not a successful delete. | VERIFIED |
| Moderator | Denied. | SQL `mod_delete` `delete_denied`. Mock delete by moderator was not a separate call. | PARTIALLY VERIFIED |
| Pending / visitor | Denied. | Mock `not_member`. SQL pending delete was not a separate call. Visitor pin was `not_member`. | PARTIALLY VERIFIED |
| Expired | Denied. | Mock `not_member`. SQL `expired_delete` `not_member`. | VERIFIED |
| Signed-out | Denied. | Mock `unauthenticated`. SQL `signed_out_delete` `unauthenticated`. | VERIFIED |
| Table owner, no JWT | Cannot delete the link or the post. | `private channel association immutable` on link delete. `private channel delete denied: unauthenticated` on post delete. | VERIFIED |
| Revoked member | Cannot publish after removal. | Mock `not_member`. SQL `revoked` `not_member`. | VERIFIED |

## Pin and unpin

| Actor | Expected under `pinPolicy: owner_admins` | Observed | Evidence |
| --- | --- | --- | --- |
| Owner | Pin and unpin allowed. | SQL both `ok`. Mock unpin `pinned: false`. | VERIFIED |
| Admin | Pin and unpin allowed. Edit and delete still denied. | SQL pin and unpin `ok`. Mock pin allowed, then edit `edit_denied`, then service unpin allowed. | VERIFIED |
| Member | Pin and unpin denied. | Mock and SQL `pin_denied` for both. | VERIFIED |
| Moderator | Denied. Publish does not grant pin. | Mock and SQL `pin_denied`. | VERIFIED |
| Pending | Denied. | Mock `not_member`. SQL `pending_pin` `not_member`. | VERIFIED |
| Expired | Denied. | Mock `not_member`. SQL expired pin was not a separate call. | PARTIALLY VERIFIED |
| Visitor | Denied. | Mock `not_member`. SQL `visitor_pin` `not_member`. | VERIFIED |
| Signed-out | Denied. | Mock `unauthenticated`. SQL `signed_out_pin` `unauthenticated`. | VERIFIED |
| Cross-channel | Denied. | Mock `not_member` for a post that is not in the other channel. | VERIFIED |

Unpin uses the same `pinPolicy` as pin. It is not treated as edit or delete.

## Visibility

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Owner, Admin, Member | Cannot set `public`. | Mock `visibility_denied` for all three. | VERIFIED |
| Author direct SQL | Trigger rejects `public` while linked. | `private channel visibility denied`. Row stayed `private`. | VERIFIED |
| Table owner direct SQL | Trigger rejects `public` while linked. | `private channel visibility denied`. | VERIFIED |
| After authorized delete | No row left to publish. | Post count 0. Author update `UPDATE 0`. | VERIFIED |
| Pending / expired | Denied. | Mock `not_member`. | VERIFIED |
| Visitor / signed-out visibility call | Denied. | Not a separate visibility call in this run. Their publish and pin calls were denied. | NOT VERIFIED for this operation |

## Content type

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Member create image | Denied while images are off. | Mock `content_type`. SQL `type_disabled`, `orphan_image` 0. | VERIFIED |
| Owner create image | Owner does not override a disabled type. | Mock `content_type`. SQL `type_disabled`. | VERIFIED |
| Member edit kind to image | Denied. | Mock `content_type`. SQL RPC `type_disabled`. Direct update `private channel content type denied: type_disabled`. Row stayed `text`. | VERIFIED |
| Owner edit of another post's kind | Denied by edit policy before a type change. | Mock `edit_denied`. | VERIFIED |
| `file`, `document`, `link` | Not stored as another kind. | SQL `unsupported_kind`. Row count for those texts was not selected. | PARTIALLY VERIFIED |

## Scheduling

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Member, policy false | `schedule_disabled`, `worker: false`, no automatic publish. | Mock reason `schedule_disabled`. Service `changed: false`, `worker: false`, `automatic: false`. SQL `schedule_disabled`, `worker: false`, `automatic: false`. | VERIFIED |
| Member, policy true | Still no worker and no stored schedule. | Mock `schedule_unsupported`, `changed: false`, `automatic: false`. SQL on the other channel `schedule_unsupported`, `worker: false`, `automatic: false`. | VERIFIED |
| Pending | Denied. | Mock `not_member`. | VERIFIED |
| Expired | Denied, worker false. | Mock `worker: false`. | VERIFIED |
| Automatic worker | Does not exist. | No `scheduled_for` column. No worker process. | NOT IMPLEMENTED |

## Media

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Member, images off | Denied before upload. | Mock `content_type`. | VERIFIED |
| Member, images on | Still no completed upload. | Mock `media_unavailable`. | VERIFIED |
| Visitor | Denied. | Mock `not_member`. | VERIFIED |
| SQL create with `media_url` | No row. | `media_unavailable`, `orphan_media` 0. | VERIFIED |
| Direct insert of a private post that already has `media_url`, then link | Link denied. | `private channel media unavailable`, link count 0. | VERIFIED |
| Author or table owner `UPDATE media_url` while linked | Denied. | Both raised `private channel media unavailable`. Row `no-media`. | VERIFIED |
| Live JavaScript upload | Must not upload before a private refusal. | Code returns `media_unavailable` before Cloudinary or Storage upload. Not executed. No GoTrue client. | NOT VERIFIED |

## Channel association and cross-channel move

| Actor | Expected | Observed | Evidence |
| --- | --- | --- | --- |
| Member | Cross-channel denied. | Mock `cross_channel`. SQL insert of the linked post into the other channel: `private channel cross association`. Cross link count 0. | VERIFIED |
| Owner | Cannot move the link. | Mock `cross_channel`. Table-owner `UPDATE space_id` raised `private channel association immutable`. Link stayed on `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1`. | VERIFIED |
| Service | Same denial. | `associateWorkspacePost` `cross_channel`. | VERIFIED |
| Pending / expired | Denied. | Mock `not_member`. | VERIFIED |
| Public post then private link | Link denied. | `private channel publish denied: visibility_denied`. Link count 0. | VERIFIED |

## Fail-closed

| Case | Observed | Evidence |
| --- | --- | --- |
| Missing post review | `changed !== true`. | VERIFIED, mock service |
| Approval required | SQL `approval_required`, `approval_rows` 0. | VERIFIED |
| Mock approval | A separate probe stored `status: pending`, `visibility: private`, and the public feed count for that text was 0. SQL does not store that pending row. | PARTIALLY VERIFIED. Approval queue is NOT IMPLEMENTED in SQL. |
| Unexpected repository error | `_privatePostGate` returns deny for a thrown error other than confirmed non-private `not_found`. | Code inspected. A forced live auth outage was not executed. | PARTIALLY VERIFIED |
| JavaScript client | No GoTrue, PostgREST, Docker, or `.env`. | BLOCKED |

## Commands for the earlier matrix

```text
node scripts/verify-private-channel-phase-b2.mjs
72/72

psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f scripts/verify-private-channel-phase-b2.sql
exit 0, 82 evidence rows, ROLLBACK
```

The 72/72 and 82-row results are the earlier run. They are not the closure run.

## Closure run, 2026-11-26

Migration `051_private_channel_publish_atomicity.sql` was applied to local `pasihai_fresh` only. These rows are new. They do not replace the table above.

| Case | Observed | Evidence |
| --- | --- | --- |
| Missing, null, empty, and unknown `publishAuthority` | JavaScript normalize and `evaluatePublish` use `owner_only` and deny an admin. SQL scope returns `owner_only` for all four. Admin `publish_denied` for missing and unknown. | VERIFIED. `verify-private-channel.mjs` 43/43. SQL `scope_missing`, `scope_null`, `scope_empty`, `scope_unknown`. |
| `feedService.createPost` private path | Mock mode stored a private post by the session actor. The same path denied all four missing values before storage. | VERIFIED in mock mode only. Not a GoTrue session. |
| Direct public insert plus private link | Authenticated separate link and same-statement link both returned `visibility_denied`. No private link was stored. The separate public row remained. | VERIFIED, SQL, rolled back. |
| Approval required | `approval_required` before insert. `approval_rows` 0. | VERIFIED, SQL. |
| One post in two spaces | Owner unlink removed only the private link. The post and the other space's link remained. | VERIFIED. `multi_post_remains` 1, `multi_other_link_remains` 1, `multi_private_link_removed` 0. |
| One post in one space | Owner unlink removed the link and the post. | VERIFIED. `single_post_removed` 0, `single_link_removed` 0. |
| Forged author, pending, expired, visitor, signed-out | Denied on the create, edit, delete, and pin cells that the earlier matrix marked unverified. | VERIFIED in this SQL script. See the 98-row output. Not a JavaScript client. |
| Authenticated JavaScript client | No GoTrue, PostgREST, Docker, Supabase CLI, `.env`, or `config.toml`. | BLOCKED / NOT VERIFIED. |

```text
node scripts/verify-private-channel.mjs
43/43

node scripts/verify-private-channel-phase-b2.mjs
77/77

psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f scripts/verify-private-channel-phase-b2.sql
exit 0, 98 evidence rows, ROLLBACK
```

## Member read and authenticated client, 2026-11-26

The rows above were not re-run. These rows are the new run only.

| Case | Observed | Evidence |
| --- | --- | --- |
| Authenticated JavaScript client | No GoTrue, PostgREST, Docker, Supabase CLI, Docker socket, `.env`, or `config.toml`. JS packages are clients only. No credential was invented. Hosted Supabase was not used. | BLOCKED / NOT VERIFIED. Not a pass. |
| Owner, admin, moderator, active member read | Channel feed and single read returned the private text, the original author, and the channel id. Visibility stayed `private`. | VERIFIED in mock, 20/20. VERIFIED in SQL, rolled back. Not a GoTrue session. |
| Pending, expired, banned, left, visitor, other space, missing post | `unavailable`, no private text. | VERIFIED in mock and SQL. |
| Signed-out | Mock feed returned no text. SQL returned `unauthenticated` and no text. | VERIFIED. |
| Home feed, `posts` SELECT, `posts.fts`, `space_posts` SELECT | Private text was not returned. `can_see_post` was not opened. | VERIFIED. SQL counts were 0. Mock home feed items did not contain the text. |
| Search and notification preview | Search result items and the redacted notice did not contain the private text. SQL notification rows for the post were 0. | VERIFIED. The search response echoes the typed query. That is not the stored post. |
| Schedule worker, media upload, SQL approval queue | Not added. | NOT IMPLEMENTED. |

```text
psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -v ON_ERROR_STOP=1 -f supabase/migrations/052_private_channel_member_read.sql
exit 0

psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-member-read.sql
exit 0, 20 evidence rows, ROLLBACK

node scripts/verify-private-channel-member-read.mjs
20/20
exit 0

node scripts/verify-private-channel-phase-a.mjs
85/85
exit 0
```

The 85/85 run checked the edited `readPrivatePost`. It does not replace the earlier Phase A result.
