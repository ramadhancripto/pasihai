# Private Channel Phase B2 — final evidence report

Date of this completion run: 2026-11-26. Local database only: `pasihai_fresh` at `127.0.0.1:54329`.

This report does not accept the module. Acceptance belongs to the reviewer. Phase C has not started. Hosted Supabase was not queried and was not modified. Nothing was committed, pushed, merged, deployed, or released.

## A. Executive summary

Phase B2 was not accepted on the previous summary. This run re-read the policy source, inspected migration 049 on the local database, and found two remaining defects. Both were corrected in local migration `050_private_channel_publish_closure.sql` and re-tested.

What was corrected in this completion run:

- Authorized delete removed only the `space_posts` link. The `posts` row remained, and the author could then set `visibility` to `public` because the visibility guard applies only while the private link exists. Delete now removes the post. A direct delete of the link, including by the table owner, is rejected unless the post itself is being deleted under `deletePolicy`.
- `private_channel_create_post` stored a `media_url` on a text post while images were disabled. Media fields are now rejected with `media_unavailable` and no row. The insert and update triggers reject a private-channel link or update that carries media. The live repository returns `media_unavailable` before any upload when the channel is private.

What was verified:

- Saved field is `publishAuthority`. No `publishPolicy` key is written or read.
- Mock, service, repository, and SQL agree on the matrix values that were actually saved.
- Create, edit, delete, pin, unpin, visibility, content type, schedule, media, association, and cross-channel move were executed on the local paths listed in `docs/PRIVATE_CHANNEL_PHASE_B2_OPERATION_MATRIX.md`.
- Denied SQL calls left no private post, no media row, and no notification for the tested post.
- The verification transaction was rolled back.

What remains incomplete:

- GoTrue and PostgREST JavaScript-client integration is BLOCKED. No local binary and no `.env`.
- Scheduling has no worker and no SQL column. `worker` stays false.
- Image and video upload is NOT IMPLEMENTED. Calls end at `media_unavailable`.
- SQL does not store an approval-pending post. Mock can store a pending private post in memory. It was not in the public feed in a separate probe.
- Some actor/operation cells were not executed. Those cells are marked NOT VERIFIED or PARTIALLY VERIFIED in the matrix. They are not described as passes.

Completion decision: **READY FOR FINAL REVIEW**.

No known Phase B2 publishing bypass remains in the local paths that were executed. This is not module acceptance, and it is not a claim that the JavaScript client was tested.

## B. Original findings and remediation

The original eight findings remain in `docs/PRIVATE_CHANNEL_PHASE_B_REPORT.md`. They were not overwritten. This section records the root cause, the correction, and the evidence from this run.

### 1. Policy vocabulary — VERIFIED

Root cause: an earlier SQL helper compared role names with policy strings, and the task name `publishPolicy` did not match the saved field.

Correction already in 049, confirmed by reading source in this run: the saved field is `publishAuthority` in `src/config/privateChannelPolicy.js`, the private-channel wizard, and workspace settings. A search of `src`, `supabase`, `scripts`, and `docs` found no `publishPolicy` assignment. SQL reads `private_config->>'publishAuthority'`. Unknown SQL values fail closed through `private_channel_scope` to `owner_only`.

`permissions.publish` is not the publish gate. Publish uses `publishAuthority`. That is one engine, not a second one.

Evidence: mock `getPrivateConfig` read back `publishAuthority: all_members`, `pinPolicy: owner_admins`, `editPolicy: author`, `deletePolicy: owner_only`, `scheduledPublishing: false`, and `publishPolicy` absent. SQL `saved_publish_authority` was `all_members`. SQL `saved_publish_policy` was `absent`.

JS `normalizePrivateConfig` still defaults a missing `publishAuthority` to `owner_admins` when building a config object. SQL defaults a missing key to `owner_only`. Saved wizard and repository writes go through normalize, so the stored key is explicit. The mismatch applies to raw partial JSON, and SQL is the stricter side. It was not re-tested as a separate missing-key call in the final 82-row script. A rolled-back diagnostic earlier in this assignment did see an admin denied (`publish_denied`) when the key was absent.

### 2. Insert trigger author identity — VERIFIED

Root cause: `posts.author_id` is `uuid`. An earlier trigger selected it into `text`.

Correction in 049, still present: the insert trigger compares `post_author` and `auth.uid()` as `uuid`. The create function writes `author_id` from `auth.uid()` only.

Evidence: member create returned id `e11dc2f3-33fc-4895-a32a-528314cd3029`. After the author edit, the row was `22222222-2222-4222-8222-222222222222/edited-b2/private/text/no-media`. Denied image create left `orphan_image` 0. These ids existed only inside the rolled-back transaction.

### 3. Visibility — VERIFIED for linked posts, and corrected for delete

Root cause of the original finding: permissive `posts_update_own` does not get cancelled by another permissive policy. 049 added restrictive `posts_private_channel_update` and `posts_private_channel_update_guard`.

That stopped a linked update to `public`. It did not stop this sequence, found in a rolled-back diagnostic before 050: owner `private_channel_unlink_post` returned `removed: true`, the link count became 0, and the author `UPDATE` then set `visibility` to `public`.

Correction in 050: unlink deletes the `posts` row. `posts` delete cascades to `space_posts`. A private link cannot be deleted by itself. The post delete trigger requires `deletePolicy`. The table owner, whose `auth.uid()` is null, is denied.

Evidence after 050: member and table-owner visibility updates raised `private channel visibility denied` while linked. `still_private` was `private/no-media`. After owner unlink, post count was 0, link count was 0, the author update was `UPDATE 0`, and `public_rows_named_siri` was 0.

`posts_update_own` still exists. It does not override the restrictive policy or the trigger.

### 4. Content type — VERIFIED, with one media gap closed

Root cause: content type was checked on kind, but a text post could still carry `media_url` while images were off.

Correction in 050: create rejects `media_url`, `media_path`, and non-empty `media_meta` before insert. The link trigger rejects a post that already has media. The update trigger rejects a linked private post whose new row has media.

Evidence: member and owner image checks returned `type_disabled`. Kind RPC and direct kind update were denied. The row stayed `text`. `create_media_url` returned `media_unavailable`. `orphan_media` was 0. Direct media link raised `private channel media unavailable` and the link count was 0. Member and table-owner media updates raised the same error.

`file`, `document`, and `link` returned `unsupported_kind`. Their leftover row count was not selected. Status for that leftover count: PARTIALLY VERIFIED.

### 5. Author immutability and edit policy — VERIFIED

Root cause: mock edit copied the editor into `authorId`, and an owner short-circuit could be misread as permission to edit another author's post.

Correction: `editPolicy: author` is an author comparison in both `evaluateManage` and `private_channel_can_manage_post`. It does not use the owner short-circuit. `roleAllows` still returns true for owner after the `disabled` check, and that short-circuit is used for scopes that include owner by name (`owner_only`, `owner_admins`, `all_members`). It is not used to override `editPolicy: author` or private visibility.

Evidence: owner, admin, and moderator edits of the member post were `edit_denied`. Author edit kept `22222222-2222-4222-8222-222222222222`. Direct `UPDATE author_id` raised `private channel author immutable`. Mock forged `authorId` was `actor_mismatch`. When the mock policy was temporarily `author_owner_admins`, the admin edit kept `member-1`. That temporary policy was not repeated in SQL.

### 6. Pin, unpin, and delete — VERIFIED

Root cause: pin and delete were not separate from publish, and unpin could be confused with a different grant.

Correction: pin and unpin both use `pinPolicy` only. Delete uses `deletePolicy` only. 050 makes delete remove the post rather than only the link.

Evidence under `pinPolicy: owner_admins` and `deletePolicy: owner_only`: admin pin and unpin `ok`; member pin and unpin `pin_denied`; moderator pin `pin_denied`; admin edit and delete still `edit_denied` and `delete_denied` after pin was allowed. Owner pin and unpin `ok`. Owner delete removed the post. Admin unlink `delete_denied` and the link count stayed 1.

### 7. Atomic live publishing — PARTIALLY VERIFIED

Root cause: a public insert before private authorization, and a non-atomic link, could leave a public or orphaned post. 049 moved the private create into one function. 050 also stops delete from leaving a publishable row.

Evidence: denied image, media, and approval creates left 0 matching rows. A successful create had both a private post and a link on the original channel. Notifications for that post were 0. The script then rolled back. A forced failure between the two inserts inside the function was not executed, so the exception-handler subtransaction is PARTIALLY VERIFIED by structure and by the denied-before-insert counts, not by a mid-function fault injection.

The live `addPost` path calls `private_channel_can_publish` before upload and uses `private_channel_create_post` for a private channel. A private file is refused with `media_unavailable` before upload. That JavaScript was not executed against PostgREST. Status: NOT VERIFIED for the client, VERIFIED for the SQL function.

A direct `INSERT` into `posts` with `visibility: public`, followed by a failed private link, left one unlinked public row. That row was created by the direct posts insert, not by the private RPC. The private channel link count was 0. This is recorded so it is not mistaken for a private-channel publication.

### 8. Fail-closed authorization — PARTIALLY VERIFIED

Root cause: `not_found` and unexpected errors had been treated as permission.

Correction: `_privatePostGate` denies a missing config, a skipped or false manage result, and an unexpected error. `not_found` from mock `getPrivateConfig` still means the id is not a private channel, so the private gate skips and the existing non-private check continues. An inactive member on a private channel gets `unavailable`, not a skip. Live `assertPrivatePublish` now skips only when the space has no `private_config`. A private space is authorized through the existing policy function. Live `managePrivatePost` calls `private_channel_can_manage_post` and throws the SQL code instead of falling through on a missing method.

Evidence: review of a missing private post did not authorize. Revoked member publish was `not_member`. Signed-out publish, pin, edit, and delete were `unauthenticated`. A forced outage of the live auth service was not executed. JavaScript-client fail-closed behavior is NOT VERIFIED.

## C. Architecture and policy mapping

One engine: `src/config/privateChannelPolicy.js` and the membership row. SQL repeats those scopes in `private_channel_role_allows` and `private_channel_scope`. There is no second membership table and no second publishing engine. Posts stay in `posts` and `space_posts`.

Authoritative actor: mock `getSessionActor()`, live `supabase.auth.getUser()`, SQL `auth.uid()` from `request.jwt.claim.sub` or `request.jwt.claims`. Client actor, author, role, and policy values are not trusted.

| Saved value | Who is allowed if membership is active | Mock | SQL |
| --- | --- | --- | --- |
| `publishAuthority: owner_only` | Owner | `evaluatePublish` | `private_channel_can_publish` |
| `publishAuthority: owner_admins` | Owner, Admin | same | same |
| `publishAuthority: owner_admins_mods` | Owner, Admin, Moderator | same | same |
| `publishAuthority: all_members` | Owner, Admin, Moderator, Member | same | same |
| missing or unknown `publishAuthority` | SQL: Owner only. JS normalize default when building a new object: `owner_admins`. | default on normalize | `owner_only` |
| `pinPolicy: owner_only` | Owner. Unpin uses the same scope. | `evaluateManage` | `private_channel_can_manage_post` |
| `pinPolicy: owner_admins` | Owner, Admin. Not Moderator. | same | same |
| `editPolicy: author` | Author only. Owner does not override. | author comparison | author comparison |
| `editPolicy: author_owner_admins` | Author, or Owner/Admin | same | same |
| `editPolicy: owner_admins` | Owner, Admin | same | same |
| `deletePolicy: owner_only` | Owner | same | unlink deletes the post |
| `deletePolicy: owner_admins` | Owner, Admin | same | same |
| `deletePolicy: author_owner_admins` | Author, or Owner/Admin | same | same |
| content type off | Nobody, including Owner | `content_type` | `type_disabled` |
| visibility other than `private` | Nobody | `visibility_denied` | function, restrictive policy, and trigger |
| `scheduledPublishing: false` | Nobody | `schedule_disabled` | `schedule_disabled` |
| `scheduledPublishing: true` | Still nobody automatically | `schedule_unsupported` | `schedule_unsupported` |

Membership is active only when `status` is `active`, the role is known, and `expires_at` is null or in the future. Pending, expired, left, banned, visitor, and signed-out deny. A claimed role that does not match the membership row is `forged_role`.

Live publishing flow for a private channel:

1. Resolve the session user. Do not accept a different claimed id.
2. Call `private_channel_can_publish` before upload or insert.
3. If the caller sent a file or media URL, return `media_unavailable` and do not upload.
4. `private_channel_create_post` checks kind, media, membership, content type, publish scope, and approval, then inserts the private post and the channel link in one function.
5. Later edit, pin, unpin, and delete call the matching SQL function. Delete removes the post.

## D. Operation matrix

The full actor grid, with expected and observed results, is in `docs/PRIVATE_CHANNEL_PHASE_B2_OPERATION_MATRIX.md`. It uses the same labels as this report. Cells that were not executed are not marked VERIFIED.

## E. Database evidence

Migration `049_private_channel_publish_remediation.sql` was already applied locally before this run. It was not re-applied. Migration `050_private_channel_publish_closure.sql` was applied in this run to `pasihai_fresh` on `127.0.0.1:54329` only.

Neither migration was applied to hosted Supabase.

Functions used for publishing: `private_channel_can_publish`, `private_channel_can_manage_post`, `private_channel_can_schedule`, `private_channel_create_post`, `private_channel_edit_post`, `private_channel_set_pin`, `private_channel_unlink_post`. Helpers `private_channel_role_allows`, `private_channel_content_key`, and `private_channel_scope` are not granted to `anon` or `authenticated`.

Triggers present after 050:

- `space_posts_private_guard` before insert
- `space_posts_private_update_guard` before update
- `space_posts_private_delete_guard` before delete
- `posts_private_channel_update_guard` before update
- `posts_private_channel_delete_guard` before delete

Policies that matter: permissive `posts_update_own` still exists. Restrictive `posts_private_channel_update` must also pass. `space_posts_delete_by_policy` is permissive and is AND-ed with restrictive `space_posts_delete_private`. There is no permissive `DELETE` policy on `posts`, so an authenticated `DELETE` affects 0 rows. That 0-row result is not treated as success. The table-owner tests use the triggers, because the connecting superuser bypasses RLS even when `FORCE ROW LEVEL SECURITY` is on.

`auth.uid()` reads `request.jwt.claim.sub`, then `request.jwt.claims` `sub`. That is what the SQL script sets. It is not a GoTrue session.

Command:

```text
psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-phase-b2.sql
```

Result: exit 0. 82 evidence rows. Final check passed. `ROLLBACK`.

Rows that close the defects found in this run:

- `create_media_url`: `media_unavailable`. `orphan_media`: 0.
- `owner_unlink`: `removed: true`.
- `post_after_owner_delete`: 0.
- `link_after_owner_delete`: 0.
- `author_public_after_unlink`: `UPDATE 0`.
- `public_rows_named_siri`: 0.
- `owner_role_delete_link`: `private channel association immutable`.
- `owner_role_delete_post`: `private channel delete denied: unauthenticated`.
- `owner_role_visibility`: `private channel visibility denied`.
- `member_cross_insert`: `private channel cross association`. `cross_link_count`: 0.
- `approval`: `approval_required`. `approval_rows`: 0.
- `notif_main`: 0.
- `saved_publish_authority`: `all_members`. `saved_publish_policy`: `absent`.

The diagnostic that found the unlink leak was also rolled back. It is not part of the 82-row script. Before 050 it observed `second_post` as `public` after owner unlink. That result is the defect. The 82-row script is the result after the correction.

## F. Changed files

Already present before this completion assignment, and not rewritten here except where a new defect required a further edit:

- `supabase/migrations/049_private_channel_publish_remediation.sql` — previous local remediation. Not re-applied.
- Earlier private-channel policy, runtime, service, and repository edits from Phase B and the first B2 pass.
- `docs/PRIVATE_CHANNEL_PHASE_B_REPORT.md` and `docs/PRIVATE_CHANNEL_PHASE_B_MAP.md` — original findings kept. A completion note was appended.

Changed in this completion assignment:

- `supabase/migrations/050_private_channel_publish_closure.sql` — delete removes the post; link-only delete is rejected; media is rejected. Applied locally.
- `src/data/repositories/contentRepository.js` — private schedule is not stored; forged `authorId` is rejected; delete removes the remembered post; a private create with `scheduledFor` does not store a scheduled post.
- `src/data/repositories/supabaseContentRepository.js` — private file or media URL returns `media_unavailable` before upload.
- `src/data/repositories/supabaseSpacesRepository.js` — live `managePrivatePost` calls the SQL function; live `assertPrivatePublish` skips only a non-private space.
- `src/services/spacesService.js` — private schedule response is `changed: false`, `worker: false`, `automatic: false`.
- `scripts/verify-private-channel-phase-b2.mjs` — reads the saved policy back; removes the unconditional passing assertion; adds the closure cases.
- `scripts/verify-private-channel-phase-b2.sql` — expanded rolled-back evidence script.
- `docs/PRIVATE_CHANNEL_PHASE_B2_FINAL_REPORT.md` — this file.
- `docs/PRIVATE_CHANNEL_PHASE_B2_OPERATION_MATRIX.md` — actor grid.

Unrelated dirty files in the working tree were not edited for this assignment and are not part of Phase B2.

## G. Test results

All of these were executed in this completion run after the 050 edits. Counts below are from that run, not from an earlier summary.

```text
node scripts/verify-private-channel-phase-b2.mjs
72/72
exit 0

psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-phase-b2.sql
82 evidence rows, final check passed, ROLLBACK
exit 0

node scripts/verify-private-channel-phase-a.mjs
85/85
exit 0

node scripts/verify-private-channel.mjs
39/39
exit 0

node scripts/verify-group-creation.mjs
34/34
exit 0

node scripts/verify-group-governance.mjs
36/36
exit 0

npm run smoke
785/785
exit 0

npm run build
vite build completed, exit 0
```

No failing test was dropped from this list. `npm run build` printed existing chunk-size and dynamic-import warnings. It did not fail.

A separate mock probe, not part of the 72, created a member post under `approvalPolicy: members`. Observed status `pending`, visibility `private`, public-feed count 0. SQL approval inserted 0 rows. Those are different storage behaviors. Neither published a public post.

## H. Remaining limitations

- Media upload: NOT IMPLEMENTED. Authorization can pass and the operation still ends at `media_unavailable`. No Storage or Cloudinary upload is claimed for a private channel.
- Scheduling: NOT IMPLEMENTED as a worker. `worker` is false. `automatic` is false. There is no `posts.scheduled_for` column. An enabled `scheduledPublishing` flag does not publish later.
- JavaScript client: BLOCKED and NOT VERIFIED. `gotrue`, `postgrest`, and `docker` were not on `PATH`. There is no `.env` or `.env.local`. `SET ROLE` plus a JWT claim is not that test.
- Approval queue: NOT IMPLEMENTED in SQL. The function returns `approval_required` and inserts nothing. Mock can keep a pending private post in session memory.
- `file`, `document`, and `link` cannot be stored in `posts.kind`. They return `unsupported_kind`.
- `can_see_post` does not show `visibility: private` to a non-author. Other members do not see the row through ordinary `posts` SELECT. Channel read for other members is not solved by this publishing phase. Pin and delete use security-definer functions for that reason.
- The live repository methods added here were inspected and syntax-checked. They were not called through an authenticated Supabase client.
- Module 01 is not complete. Phase C has not started. Hosted schema was not changed.

## I. Earlier completion decision

The 2026-11-26 run recorded **READY FOR FINAL REVIEW**. The reviewer did not accept that package. The three issues below were open at that point. That decision is historical and is not the current decision.

## J. Review closure, 2026-11-26

Local migration `051_private_channel_publish_atomicity.sql` was applied once to `pasihai_fresh` at `127.0.0.1:54329`. It was not applied to hosted Supabase. No commit, push, merge, deploy, or release was made. Phase C has not started.

### 1. One fail-closed publishAuthority — executed

`owner_only` is now the default for a missing, null, empty, or unknown `publishAuthority` in `normalizePrivateConfig`, the wizard draft, `evaluatePublish`, and SQL `private_channel_publish_scope`. An explicit saved value is unchanged. There is no silent owner override of a saved restrictive value.

`scripts/verify-private-channel.mjs` executed the four JavaScript values. Result: 43/43, including four fail-closed checks. `scripts/verify-private-channel-phase-b2.sql` recorded `scope_missing`, `scope_null`, `scope_empty`, and `scope_unknown` as `owner_only`. An admin was `publish_denied` for the missing key and for the unknown value. The transaction rolled back.

### 2. Supported private publishing is one transaction — executed for SQL

`private_channel_create_post` now inserts the private `posts` row and its `space_posts` link in the same function. If the link fails, the post insert rolls back with it. The live repository calls that function and reads `postId`. It does not insert `public.posts` first.

A direct `posts` insert followed by a private link is not the supported path. Both the separate link and a same-statement insert-then-link were denied with `visibility_denied` for an authenticated caller. The legitimate public row from the direct insert remained, with no private link. `public_direct_survives` was 1. `private_links_of_public` was 0. The same-statement public insert was also denied. Its count was 0 because that insert and its failed link were one statement, so the denial rolled the public insert back. That is not a private orphan.

Approval-required publishing returns `approval_required` before either insert. `approval_rows` was 0. There is still no SQL pending-post table.

### 3. Multi-association delete — executed

`space_posts` can reference the same `posts` row from more than one space. `private_channel_unlink_post` now removes only the requested link. It deletes the `posts` row only when no other space still references it. `deletePolicy` is still checked before either delete.

The rolled-back probe linked one private post to the private channel and to a second non-private channel. Owner unlink returned `unlinked: true, postRemoved: false`. The post remained (`multi_post_remains` 1). The other channel's link remained (`multi_other_link_remains` 1). The private link count was 0. A second post with only the private link was removed with the link (`single_post_removed` 0, `single_link_removed` 0).

### 4. Additional executed cells

`feedService.createPost` was executed in mock mode for a private channel. The stored post was private and used the session actor. The same path denied missing, null, empty, and unknown `publishAuthority` before storage. This is not a GoTrue session.

The SQL script also executed the previously missing cells. Forged author insert was denied. Pending, expired, and visitor edit, delete, and pin were denied. Signed-out create, edit, delete, and pin returned `unauthenticated`. Counts are in the matrix. They are not copied from the earlier 82-row run.

`scripts/verify-private-channel-phase-b2.mjs`: 77/77. `scripts/verify-private-channel.mjs`: 43/43. SQL script: 98 evidence rows, exit 0, `ROLLBACK`.

### 5. Still blocked

GoTrue, PostgREST, Docker, and the Supabase CLI were not on `PATH`. There is no `.env`, `.env.local`, or `supabase/config.toml`. No config was added. The authenticated JavaScript client remains **BLOCKED / NOT VERIFIED**. `SET ROLE` plus a JWT claim is not that test.

The live repository method was syntax-checked with `node --check`. It was not called through an authenticated client.

### 6. Earlier closure decision

The closure run recorded **READY FOR REVIEW OF THE CLOSURE**. The reviewer did not accept Phase B2 on that package. The authenticated-client check and the member-read gap remained open. That decision is historical.

## K. Authenticated client and member read, 2026-11-26

The three closed issues in Section J were not reopened. Their 77/77, 43/43, and 98-row runs were not repeated.

### 1. Authenticated client — BLOCKED / NOT VERIFIED

A genuine authenticated Supabase client means `@supabase/supabase-js` talking to GoTrue and PostgREST. This was investigated against the existing project. It cannot be started here.

What was inspected:

- `package.json` has `@supabase/supabase-js` and `pg`. Those are a browser client and a Postgres driver. They are not GoTrue or PostgREST.
- `node_modules/@supabase` contains `auth-js`, `postgrest-js`, `supabase-js`, `storage-js`, `realtime-js`, `functions-js`, and `phoenix`. No server binary.
- `command -v gotrue`, `postgrest`, `docker`, and `supabase` returned not found. There is no `/var/run/docker.sock` and no `node_modules/.bin/supabase`.
- There is no `.env`, `.env.local`, or `supabase/config.toml`. `.env.example` has empty `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. It says not to put real secrets there. No key was invented and no production key was added.
- The local database on `127.0.0.1:54329` has the shim in `supabase/verify/supabase-shim.sql`: `auth.users` and `auth.uid()` reading `request.jwt.claim.sub`. That file says it is not Supabase. Postgres has no JWT or PostgREST setting. The only database listener is port 54329. No API port is open.
- Hosted Supabase was not queried and was not modified.

No fake client test was written. `SET ROLE` plus a JWT claim remains a local SQL probe. It is not a GoTrue or PostgREST session. The private publishing and management paths were not executed through an authenticated JavaScript client. That blocker stays **BLOCKED / NOT VERIFIED**.

### 2. Member read — not Phase C, implemented on the existing feed path

Phase A defined `readPrivatePost` and `canRead`. It did not open `posts` SELECT. Phase B2 publishing left the same gap: `can_see_post` returns false for `visibility = private` except to the author. Phase C is comments, reactions, sharing, mentions, notifications, reporting, and blocking. It has not started. Member read is not one of those operations, and no other named phase owns it. It is required before Module 01 is complete, so it was not left open.

`can_see_post` was not changed. Home feed, full-text search, and notification joins still use it. Opening it would place private text in those queries.

Active members read through the existing channel feed:

- `private_channel_member_active` is the membership check. It uses `space_members`, `status = active`, and a future `expires_at` only.
- `private_channel_list_posts` and `private_channel_read_post` return posts linked to the requested channel. They do not change `visibility` or `author_id`.
- Mock `listSpacePosts` and `readPrivatePost` use the same `canRead` rule. A denied or signed-out feed returns no text.
- Live `listSpacePosts` calls the list function when the space is private. A non-private space keeps the existing `space_posts` query. Live `readPrivatePost` calls the single-post function and returns `unavailable` without text when the post is missing or the caller cannot read it.
- Direct `posts` SELECT, `posts.fts`, and `space_posts` SELECT still hide the private row from another member. That is the leak boundary, not the channel feed.

Migration `052_private_channel_member_read.sql` was applied once to local `pasihai_fresh` at `127.0.0.1:54329`. It was not applied to hosted Supabase.

### 3. Commands and observed results

```text
psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -v ON_ERROR_STOP=1 -f supabase/migrations/052_private_channel_member_read.sql
exit 0

psql -h 127.0.0.1 -p 54329 -U postgres -d pasihai_fresh -v ON_ERROR_STOP=1 -f scripts/verify-private-channel-member-read.sql
exit 0, 20 evidence rows, ROLLBACK
```

SQL, rolled back, not a JavaScript client: owner, admin, moderator, and active member received the private text, the original author id, and the channel id. Pending, expired, banned, left, visitor, another space, and a missing post returned `unavailable` with no text. Signed-out returned `unauthenticated` with no text. Member `posts` SELECT, `fts`, and `space_posts` SELECT were 0. Notification rows for that post were 0. Visibility stayed `private`. Author stayed `c1111111-1111-4111-8111-111111111111`.

```text
node scripts/verify-private-channel-member-read.mjs
20/20
exit 0
```

Mock: the same four active roles received the text, author, and channel through `listSpacePosts`, `readPrivatePost`, and `feedService.getSpaceFeed`. Pending, expired, banned, left, and visitor were `unavailable` with no text. Signed-out failed closed with no text. Home feed items, search result items, and the notification preview did not contain the private text. The search response echoes the typed query. That echo is not a stored post.

```text
node scripts/verify-private-channel-phase-a.mjs
85/85
exit 0
```

This was a regression check of the edited `readPrivatePost`. It is not a new Phase B2 count and does not replace the earlier 85/85.

`node --check` passed for the four edited repository files and the new script. The live repository methods were not called through an authenticated client.

### 4. Still not implemented

Scheduling has no worker. Private media upload is not implemented. SQL has no approval queue. Those paths were not added. Their unsupported behavior is unchanged.

### 5. Current decision

**SUBMITTED FOR REVIEW — authenticated client remains BLOCKED / NOT VERIFIED**

Member read is implemented on the existing channel feed and was executed in mock and in rolled-back SQL. It was not executed through GoTrue or PostgREST. This does not accept Phase B2. It does not start Phase C. It does not start Public Channel Module 02. Nothing was committed, pushed, merged, deployed, or released.
