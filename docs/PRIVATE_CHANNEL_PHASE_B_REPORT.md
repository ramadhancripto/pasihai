# Private Channel Phase B — review evidence

Date of this review: 2026-11-26. No product code was changed for this review. Phase C was not started. Public Channel Module 02 was not started. Nothing was committed, pushed, merged, deployed, or applied to hosted Supabase.

This package does not ask for Phase B to be accepted as complete. The mock/service path enforces the saved policy for the operations exercised below. The SQL layer does not enforce that same policy, and the JavaScript client has not been run against GoTrue or PostgREST.

## 1. This report

`docs/PRIVATE_CHANNEL_PHASE_B_REPORT.md`

## 2. Publishing operation map

`docs/PRIVATE_CHANNEL_PHASE_B_MAP.md`

That file is the current trace. The first version was the pre-edit gap list. It is no longer the map to use for review.

## 3. Phase B files

These are the Phase B files. The working tree also contains older uncommitted work. Those other files are not part of this phase.

- `src/config/privateChannelPolicy.js`
- `src/data/privateChannelRuntime.js`
- `src/data/repositories/contentRepository.js`
- `src/services/spacesService.js`
- `src/data/repositories/supabaseContentRepository.js`
- `scripts/verify-private-channel-phase-a.mjs`
- `supabase/migrations/048_private_channel_publish.sql`
- `docs/PRIVATE_CHANNEL_PHASE_B_MAP.md`
- `docs/PRIVATE_CHANNEL_PHASE_B_REPORT.md`

`feedService.createPost` already called `assertPrivatePublish` before this phase. It was not edited for Phase B.

## 4. SQL objects from migration 048

Applied only to local database `pasihai_fresh` on `127.0.0.1:54329`.

Functions:

- `private_channel_can_publish(uuid, text, text)` — create, content type, visibility, schedule is not represented
- `private_channel_can_manage_post(uuid, uuid, text)` — edit, delete, pin, unpin
- `private_channel_guard_post()` — BEFORE INSERT trigger function on `space_posts`

Trigger:

- `space_posts_private_guard` BEFORE INSERT ON `space_posts` FOR EACH ROW EXECUTE FUNCTION `private_channel_guard_post()`

Policies:

- `space_posts_update_pin` — permissive UPDATE. Pin and unpin are chosen from the old and new `pinned` value.
- `space_posts_delete_private` — restrictive DELETE. Private rows also need `private_channel_can_manage_post(..., 'delete')`.
- `posts_private_visibility` — permissive UPDATE. It does not override `posts_update_own`, because permissive policies are combined with OR.

Column:

- `space_posts.pinned boolean not null default false`

Not present:

- No `posts.status`
- No `posts.scheduled_for`
- No schedule worker
- No media attach/remove policy

`private_channel_member_active` already requires `status = 'active'` and an unexpired `expires_at`. Pending and expired actors are `not_member` in the publish function. That part was observed.

## 5. Operation results

Two evidence sets are separated below. They are not the same test.

Mock/service probe: one-off Node process, not added to the suite. Session actor is `setSessionActor`. That is not a GoTrue session. Policy used: `publishAuthority: all_members`, text on, images off, `pinPolicy: owner_only`, `deletePolicy: owner_only`, `editPolicy: author`, then a second probe with images on and `editPolicy: author_owner_admins`.

SQL probe: `SET LOCAL role authenticated` plus `request.jwt.claim.sub`, inside a transaction that was rolled back. That is not a GoTrue session and not a PostgREST call.

### Create

| Actor | Mock/service result |
| --- | --- |
| Active member | Allowed. `authorId` is the session actor. `visibility` is `private`. |
| Owner, disabled image | Rejected `content_type`. |
| Visitor, pending, expired, signed out | Rejected `not_member` or `unauthenticated`. |
| Direct repository call with another `userId` | Rejected `actor_mismatch`. |
| Same member against another private channel | Rejected `not_member`. |

SQL, saved vocabulary `publishAuthority: all_members`:

- Active member text: `publish_denied`. This does not match the JavaScript policy, which allows the member.
- Active member image: `type_disabled`.
- Public visibility: `visibility_denied`.
- Owner image: `type_disabled`.
- Owner text: allowed.
- Pending and expired: `not_member`.
- Empty JWT subject: `unauthenticated`.

An earlier SQL call used `publishAuthority: "member"`. That string is not a saved policy value. It is not evidence that `all_members` works in SQL.

### Edit

| Actor | Mock/service result |
| --- | --- |
| Author | Allowed. Author stays `member-1`. |
| Direct call forging `userId` | Rejected `actor_mismatch`. |
| Admin, `editPolicy: author` | Rejected `edit_denied`. |
| Pending, expired | Rejected `not_member`. |
| Patch with another `spaceId` | Rejected `cross_channel`. |
| Call against another channel id | Rejected `not_member`. The post is not moved. |

SQL manage function, `editPolicy: author`:

- Author: allowed.
- Admin: `edit_denied`.
- Owner who is not the author: allowed. The JavaScript policy rejects that Owner. This is an Owner bypass in SQL.

Separate mock probe, `editPolicy: author_owner_admins`: an Admin edit returned `changed: true` and rewrote `authorId` from `member-1` to `admin-1`. That is an author rewrite on a permitted edit. It was not in the 85-count suite.

### Delete

| Actor | Mock/service result |
| --- | --- |
| Owner service call | `deleted: true`. |
| Admin direct and service, `deletePolicy: owner_only` | `delete_denied`. |
| Author direct | `delete_denied`. |
| Pending and expired service calls | `not_member`. |
| Delete call against another channel | `not_member`. |

SQL function: author and admin `delete_denied` for `owner_only`; Owner allowed. A `DELETE` statement was not executed in this review. The restrictive policy calls that function, but the statement itself was not run.

### Pin

| Actor | Mock/service result |
| --- | --- |
| Owner | Allowed. |
| Member and Admin, `pinPolicy: owner_only` | `pin_denied`. |
| Pending, expired | `not_member`. |
| Pin call against another channel | `not_member`. |

SQL, `pinPolicy: owner_admins`: Admin was `pin_denied`. JavaScript would allow that Admin. This is a false deny, caused by the scope vocabulary. An UPDATE statement was not executed.

### Unpin

Mock: Owner unpin allowed. Member unpin `pin_denied`. Pending and expired were not given a separate unpin row; their pin call was `not_member`, and unpin uses the same policy.

SQL: author unpin `unpin_denied` under `pinPolicy: owner_admins`. Owner pin function returned allowed. Owner unpin was not separately selected in the successful manage probe.

### Visibility

| Actor | Mock/service result |
| --- | --- |
| Member or Owner asking for `public` | `visibility_denied`. |
| Member asking for `private` | Allowed, value stays `private`. |
| Pending, expired | `not_member`. |
| Call against another channel | `not_member`. |

SQL: publish function rejects `public` with `visibility_denied`.

Direct `posts` update is not rejected. In a rolled-back transaction, the author updated a post that was linked to the private channel. `visibility` became `public` and `kind` became `image`. The link had to be inserted with the guard trigger disabled inside that transaction, because the trigger errors before a normal link can be created. The transaction was rolled back. The update still shows that `posts_update_own` permits the change once a link exists. `posts_private_visibility` is permissive, so it does not close that path.

### Scheduling

| Actor | Mock/service result |
| --- | --- |
| Member, policy on | Stored as scheduled. `worker: false`. `automatic: false`. |
| Explicit `publishScheduledPost` by that member | Status becomes published. `worker: false`. `automatic: false`. This is a direct call, not a worker. |
| Member, policy off, repository and service | `schedule_disabled`, `worker: false`. |
| Pending, expired | `not_member`, `worker: false`. |
| Schedule call against another channel id | `changed: false`, `worker: false`. The post is not found on that channel. It is not moved. |

No `setInterval` or `setTimeout` schedule worker was found in the publishing files. No `scheduled_for` column exists. SQL has no schedule operation.

### Content-type change

| Actor | Mock/service result |
| --- | --- |
| Author edit to `image` or `video` while disabled | `content_type`. |
| Owner create of disabled image | `content_type`. |
| Pending or expired `setPostStatus(..., 'published')` | `not_member`. |
| Member duplicate of an allowed text post | Allowed. The copy stays on the same channel and the author is the session actor. |

SQL insert guard is supposed to read `posts.kind`, but the trigger errors on the author comparison before that check can be treated as a completed enforcement. A later author update of `kind` is allowed by `posts_update_own`, as shown above.

### Media

| Actor | Mock/service result |
| --- | --- |
| Attach disabled image | `content_type`. No upload. |
| Attach image when the policy allows images | `media_unavailable`. Authorization passed, then the storage error was thrown. No file was stored. |
| Author remove | Allowed in the mock record. |
| Visitor attach | `not_member`. |
| Pending or expired remove | `not_member`. |
| Remove call against another channel | `not_member`. |

Live `addPost` can upload to Cloudinary or Storage before the private RPC if that infrastructure is configured. It is not configured here. This review does not claim an upload.

### Channel association

| Actor | Mock/service result |
| --- | --- |
| Member, Owner, service call to another channel | `cross_channel`. `changed: false`. |
| Same channel | `same-channel`. The post is not moved. |
| Pending, expired | `not_member`. |

SQL association is the `space_posts` insert. As the author, with a private post and an active membership, the insert raised:

`operator does not exist: text = uuid`

The trigger selects `posts.author_id` into `role text` and compares it with `auth.uid()`. The link was not created. This is a failed closed error, not a successful authorization check.

`space_posts_insert_member` also rejects a post already linked to another space through `space_post_linked_elsewhere`. That policy was not executed as a client statement in this review.

## 6. Separate test results

The checked-in suite does not have a separate file per operation. The counts below are the assertions inside `scripts/verify-private-channel-phase-a.mjs` and `scripts/verify-private-channel.mjs`, re-run for this review, plus the one-off probes above.

| Operation | In the 85-count file | One-off mock/service probe | SQL probe |
| --- | --- | --- | --- |
| Create | Member create, private visibility, forged author from the earlier assertion | Allow and deny observed | Vocabulary mismatch observed |
| Edit | Forge denied, author edit allowed, disabled type denied | Allow and deny observed | Owner non-author edit allowed |
| Delete | Admin denied | Owner allowed; author, admin, pending, expired denied | Function only |
| Pin | Member denied, Owner allowed | Same, plus pending, expired, cross-channel | Admin false deny for `owner_admins` |
| Unpin | Owner allowed | Member denied | Author denied by function |
| Visibility | Public denied | Owner and member public denied; private value stays private | Function denies public; direct update bypasses |
| Scheduling | Disabled schedule denied; no automatic publish | Policy-on store still `worker: false` | No SQL operation |
| Content type | Edit to image denied | Video edit denied; Owner create denied | Trigger errors; direct kind update bypasses |
| Media | Disabled attach rejected `content_type` | Allowed type then `media_unavailable` | Not exercised |
| Association | Cross-channel denied | Owner and member denied; same channel does not move | Insert errors on type mismatch |

## 7. Commands and counts

Re-run in this review, from `/home/user/pasihai`:

```text
node scripts/verify-private-channel-phase-a.mjs
85/85
exit 0

node scripts/verify-private-channel.mjs
39/39
exit 0

npm run smoke
785/785 zimepita.
exit 0
```

Local SQL catalog, not a test suite:

```text
PGPASSWORD=postgres psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh
```

`private_channel_can_publish` exists in `pasihai_fresh`. It does not exist in the local `postgres` database. No other `pasihai*` database exists on port 54329.

The one-off Node and `psql` probes were not saved as suite files. Their transactions were rolled back. They are not part of the 85, 39, or 785 counts.

## 8. Why 71/71 became 85/85

`71/71` was the Phase A run of `scripts/verify-private-channel-phase-a.mjs` before the publishing assertions were appended to that same file.

`85/85` is that same file after 14 assertions were added. It is not a new suite and it is not a JavaScript-client integration test.

The 14 added assertions are:

1. Member create records the session author and private visibility.
2. Edit cannot forge the author.
3. Author can edit their own text.
4. Disabled content type is rejected on edit.
5. Member cannot pin when pin policy is owner.
6. Owner can pin.
7. Unpin uses the same pin policy.
8. Visibility cannot become public.
9. Post cannot move to another channel.
10. Admin cannot delete a member post when delete policy is owner.
11. Visitor status change is denied.
12. Disabled schedule stays unsupported.
13. No worker publishes a scheduled post.
14. Media attach does not bypass type or storage checks.

`71 + 14 = 85`.

## 9. Scheduling remains `worker: false`

`scheduleSupport` returns `worker: false` whether the policy allows a stored time or not. `setPostSchedule`, `scheduleWorkspacePost`, and `publishScheduledPost` return `worker: false`. The review probe also returned `automatic: false` on every schedule result. There is no browser timer and no server worker. A stored schedule is not automatic publication. An explicit `publishScheduledPost` call can publish only when that call itself is authorized, and it still reports `worker: false`.

## 10. Migration 048 was local only

Command used earlier in Phase B:

```text
psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f supabase/migrations/048_private_channel_publish.sql
```

It exited 0. This review confirmed the functions and policies are present in `pasihai_fresh` only. Hosted `create_migration` was not called. Hosted Supabase was not queried in this review. Do not apply 048 to hosted Supabase without a separate authorization.

## 11. GoTrue and PostgREST

GoTrue and PostgREST JavaScript-client integration has not been verified.

There is no local `gotrue`, `postgrest`, or `docker` binary in this environment, and there is no `.env`. `@supabase/supabase-js` can be imported. It was not used against an authenticated local API. `SET ROLE` plus a JWT claim is not that test. The 85/85, 39/39, and 785/785 counts are not that test.

## 12. Remaining bypasses and unsupported operations

These are open. They are why this review does not call Phase B complete.

1. SQL publish and manage functions do not read the saved policy vocabulary. `all_members` does not authorize a member. `owner_admins` does not authorize an Admin pin. `editPolicy: author` does not stop the Owner in SQL.
2. `private_channel_guard_post` errors on `text = uuid` before it can complete an authorized link. The trigger is not a working enforcement of create or association.
3. `posts_update_own` is permissive. An author can change `visibility` to `public` and `kind` to a disabled type on a linked private post. The new visibility policy does not stop that.
4. Live `addPost` inserts the post, default visibility `public`, before the private RPC. If the RPC fails, the catch path does not delete that row. Only a failed `space_posts` insert deletes it.
5. Mock `editPost` rewrites `authorId` to the editor when a non-author is allowed to edit.
6. `_privatePostGate` still maps `not_found` to `{ ok: true }`. `reviewSpacePost`, `setWorkspacePostStatus`, and `duplicateWorkspacePost` still use it. `managePrivatePost` currently returns `skipped` rather than throwing `not_found`, so this branch was not shown firing. It remains a bypass if that code is thrown.
7. Live repository has no schedule, publish-scheduled, attach, remove, associate, status, or duplicate method. In live mode those service calls are not the mock checks.
8. Pin, unpin, edit, visibility, media, and association have service and repository enforcement, but no private-channel button was found. UI absence is not enforcement.
9. Full image and video upload is unsupported here. The allowed-type attach path returns `media_unavailable`.
10. Automatic scheduled publishing is unsupported. `worker` stays `false`.
11. Authenticated JavaScript-client coverage against local Supabase is unsupported in this environment.
12. Module 01 is not complete. A supported policy can still be bypassed by a direct `posts` update, and the SQL functions do not enforce the saved publish vocabulary.

Community create through the mock repository still stored a public post. `npm run smoke` remained 785/785. `scheduleWorkspacePost` on a community returned `denied` because `getAccess` rejects a non-channel type. That is the existing access function, not a private-policy decision. It is recorded so it is not mistaken for a private-channel result.

## Waiting

No further Phase B product changes were made in this review. Phase C is not started. Approval is required before any next phase.

# Phase B2 remediation

The findings above are preserved. This section records the correction. Phase C was not started. Hosted Supabase was not queried or changed. Nothing was committed or deployed.

Migration `049_private_channel_publish_remediation.sql` was applied only to local `pasihai_fresh` on `127.0.0.1:54329`. Migration 048 was not re-applied. The saved field remains `publishAuthority`. There is no second policy engine.

## Policy mapping

| Saved value | Mock / service | SQL |
| --- | --- | --- |
| `publishAuthority: all_members` | `roleAllows` | `private_channel_role_allows` |
| `publishAuthority: owner_only`, `owner_admins`, `owner_admins_mods` | same helper | same helper, unknown value fails closed to `owner_only` |
| `contentTypes` | `evaluatePublish` | checked before role, including for Owner |
| `pinPolicy: owner_only` or `owner_admins` | `evaluateManage` pin/unpin | independent of publish authority |
| `editPolicy: author` | author only; Owner does not override | same; Owner edit of another post is `edit_denied` |
| `editPolicy: author_owner_admins` | author, or Owner/Admin | same, and the edit does not change `author_id` |
| `deletePolicy: owner_only` | Owner only | same |
| visibility other than `private` | `visibility_denied` | function, restrictive RLS, and update trigger |
| `scheduledPublishing: false` | `schedule_disabled`, `worker: false` | `private_channel_can_schedule`, `worker: false` |

`roleAllows` still grants Owner unless the scope is `disabled`. `editPolicy: author` and private visibility do not use that short-circuit.

## Finding, cause, correction, evidence

1. SQL vocabulary mismatch. Cause: 048 compared role names to policy strings such as `all_members`. Correction: 049 uses the saved scopes. Evidence: member text with `all_members` is allowed; Admin pin with `owner_admins` is allowed; Owner edit with `editPolicy: author` is `edit_denied`.
2. Insert trigger `text = uuid`. Cause: `posts.author_id` was selected into `role text`. Correction: author is compared as `uuid`. Evidence: member create returned a private post with that member as author. A denied image create left 0 rows.
3. Permissive `posts_update_own` bypass. Cause: the 048 visibility policy was permissive, so it did not override the author update policy. Correction: restrictive `posts_private_channel_update` plus `posts_private_channel_update_guard`. Evidence: member and table-owner updates to `public` visibility, disabled `image` kind, and a new author were rejected. The row stayed `private/text` with the original author.
4. Live insert-before-authorization. Cause: `addPost` inserted a public post, then called the RPC. Correction: `private_channel_can_publish` runs before upload or insert. Private creates use `private_channel_create_post`, which inserts both rows in one function and rolls back on failure. Evidence: denied image RPC left 0 posts. This was not executed through the JavaScript client.
5. Author rewrite. Cause: mock `editPost` assigned `authorId` from the editor. Correction: the original author is kept. SQL `private_channel_edit_post` never writes `author_id`. Evidence: Admin edit under `author_owner_admins` kept `member-1`. Direct author update was rejected.
6. `_privatePostGate` fail-open. Cause: `not_found` returned `{ ok: true }`. Correction: `not_found` skips only a confirmed non-private space. A private channel error denies. Evidence: review of a missing private post did not authorize.
7. Live methods missing. Cause: schedule, pin, delete, media, and association were not on the live repository, so live mode could miss the policy. Correction: live methods call the SQL functions or return an explicit unsupported result. They do not call the mock repository. Pin and delete use `private_channel_set_pin` and `private_channel_unlink_post`.
8. UI absence is not enforcement. No new button was treated as proof. The tests call repository, service, and SQL.

## Operation evidence

Saved policy for the matrix: `publishAuthority: all_members`, `pinPolicy: owner_admins`, `editPolicy: author`, `deletePolicy: owner_only`, images off, `scheduledPublishing: false`.

Mock/service, `node scripts/verify-private-channel-phase-b2.mjs`: **60/60**.

- Create: member and Admin allowed; forged author, disabled image, pending, expired, visitor, signed-out, and cross-channel denied. Owner disabled image denied.
- Edit own: allowed, author unchanged. Forged author denied.
- Edit another post: Owner and Admin denied. Pending, expired, visitor, and signed-out denied. When the policy was temporarily `author_owner_admins`, Admin could edit and the author stayed `member-1`.
- Delete: Owner allowed. Admin, author, pending, expired, visitor, and signed-out denied.
- Pin: Admin allowed. Member, pending, expired, visitor, signed-out, and cross-channel denied.
- Unpin: Owner allowed. Member denied.
- Visibility: Owner, Admin, and member cannot set `public`. Pending and expired denied.
- Content type: disabled image edit denied. Owner cannot use another person's post to change type.
- Schedule: `schedule_disabled`, `worker: false`, `automatic: false`.
- Media: disabled type denied. Allowed type returns `media_unavailable`. No file stored.
- Association and move: cross-channel denied for member and Owner. Pending and expired denied.
- Revoked member cannot publish.

SQL, `psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f scripts/verify-private-channel-phase-b2.sql`, transaction rolled back. This is `SET ROLE` plus a JWT claim, not a GoTrue session.

- Member text allowed. Image `type_disabled`. Public `visibility_denied`. Schedule `schedule_disabled`, `worker: false`.
- Pending, expired, visitor: `not_member`. Signed-out: `unauthenticated`. Owner image: `type_disabled`.
- Denied image create left 0 rows. Allowed create stored `visibility: private` and the member as author.
- Admin pin allowed. Admin edit and delete denied. Owner edit denied. Owner pin and unpin allowed. Member pin `pin_denied`.
- Author edit kept the same author. Kind change to image denied and the kind stayed `text`.
- Direct member update of visibility, kind, and author rejected. The same visibility and association updates were rejected as the table owner, so RLS bypass does not skip the triggers. The link stayed on the original channel.
- Admin unlink denied and the link remained. Owner unlink removed it. Revoked member: `not_member`.

## Commands

```text
psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f supabase/migrations/049_private_channel_publish_remediation.sql
psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f scripts/verify-private-channel-phase-b2.sql
node scripts/verify-private-channel-phase-b2.mjs
60/60
node scripts/verify-private-channel-phase-a.mjs
85/85
node scripts/verify-private-channel.mjs
39/39
npm run smoke
785/785
```

## Remaining limitations

- GoTrue and PostgREST JavaScript-client integration has not been verified. No local GoTrue, PostgREST, or Docker binary is available, and there is no `.env`.
- Scheduling is not persisted in SQL. There is no worker. `worker` remains `false`. An authorized schedule does not publish later.
- Image and video upload is still unavailable. Authorization can pass and the call still ends at `media_unavailable`.
- SQL does not store an approval-pending post. If `approvalPolicy` requires approval, the create function does not insert a published row. Mock can still store a pending post. Neither path publishes it immediately.
- `posts.kind` cannot store `file`, `document`, or `link`. Those requests fail closed as `unsupported_kind` rather than being stored as another type.
- A private post is not visible through ordinary `posts` SELECT to a non-author, because `can_see_post` rejects `visibility = private`. Pin and delete therefore go through security-definer functions. Direct table updates by a non-author do not see the row. The triggers still block a table owner who bypasses RLS.
- Module 01 is not complete. Phase C has not started.

# Phase B2 completion run

The findings above are unchanged. This note records a later completion run. It does not replace them, and it does not accept the phase.

A rolled-back diagnostic before migration 050 found that `private_channel_unlink_post` removed the link and left the `posts` row. The author then set `visibility` to `public`. The same diagnostic stored a `media_url` on a text post while images were disabled. Migration `050_private_channel_publish_closure.sql` was applied only to local `pasihai_fresh` at `127.0.0.1:54329`. Delete now removes the post. Media fields are rejected. The completion evidence is in `docs/PRIVATE_CHANNEL_PHASE_B2_FINAL_REPORT.md` and `docs/PRIVATE_CHANNEL_PHASE_B2_OPERATION_MATRIX.md`.

This run, after that correction:

```text
node scripts/verify-private-channel-phase-b2.mjs
72/72

psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -f scripts/verify-private-channel-phase-b2.sql
82 evidence rows, ROLLBACK

node scripts/verify-private-channel-phase-a.mjs
85/85

node scripts/verify-private-channel.mjs
39/39

node scripts/verify-group-creation.mjs
34/34

node scripts/verify-group-governance.mjs
36/36

npm run smoke
785/785

npm run build
exit 0
```

Decision recorded there: READY FOR FINAL REVIEW. That is not reviewer acceptance. GoTrue and PostgREST were not tested. Hosted Supabase was not used. Phase C has not started.
