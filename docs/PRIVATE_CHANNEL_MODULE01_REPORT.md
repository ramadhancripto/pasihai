# Private Channel — Module 01 report

Date: 2026-11-24. HEAD still `e4aacb9`. No commit, no push, no hosted migration.

This is not a completion claim. A supported policy can still be stored and not enforced on every path. Those paths are listed in E.

## A. Implemented in code

Policy and runtime stay in `src/config/privateChannelPolicy.js` and `src/data/privateChannelRuntime.js`. No second membership, content, or notification engine.

- `roleAllows` treats `disabled` as closed for every role, including Owner.
- `evaluateManage` and `scheduleSupport` exist. Schedule support always reports `worker: false`.
- Posts are remembered without their text. `channelForPost` finds them. `redactNotice` strips restricted text and the post id.
- Mock create, join, invite, approve, publish, interact, delete, and settings update go through those checks.
- Direct mock content calls (`addPost`, `toggleLike`, `repost`, `addComment`, `reportItem`, `removeSpacePost`) call the same asserts.
- Home feed drops a restricted post. Gundua search drops a hidden channel and returns identity only for a discoverable one.
- Notification push and notification list both redact.
- Workspace settings reads the stored policy and saves privacy, join, publish, and comments. A failed save shows the error and does not toast success.
- Live repository `createSpace` writes `private_config` and fails with `private_channel_schema_missing` if the column is absent. `getPrivateConfig`, `updatePrivateConfig`, and `createPrivateInvite` fail the same way. They do not fall back to `public_config` or `community_config`.
- SQL `045_private_channel.sql` and `046_private_channel_invites.sql` are files only until applied. 046 stores a SHA-256 of the token. The raw token is returned once by the RPC and is not written to `space_invites`.

## B. Mock evidence

Command: `node scripts/verify-private-channel.mjs`

Result this session, after the completion edits: **39/39**.

Covered: persist and reopen, hidden vs discoverable, disabled content type, owner final control, pending join, visitor publish denial, owner cannot bypass a disabled type, approve, expiry stored, disabled comments, invite required, token not echoed, accept, revoke/replay, directory identity only, hidden absent from directory and search, admin cannot moderate or pin when policy is owner-only, direct image publish denied, private post absent from home feed, direct reaction/share/report denied, pending and expired cannot publish, missing and unauthorized reads both return `unavailable`, notification has no post text or post id, policy update keeps owner control, comment works after the policy is opened, schedule returns `worker: false`, invite token fails on another channel.

Command: `npm run smoke`

Result this session, after the same edits: **785/785**. The earlier 785/785 was from before these edits and is not this evidence.

`npm run build` was exit 0 earlier in the module. It was not re-run after the last settings and gate edits.

## C. Local Supabase

Database: `127.0.0.1:54329` / `pasihai_fresh`. Not hosted.

045 was already applied. It was not re-applied. Confirmed still present: `spaces.private_config`, `space_members.expires_at`, `space_invites`, triggers `spaces_private_config_guard` and `space_posts_private_guard`. Visibility check is still `public|listed|private`. Join check is still `open|request|invite`. App values `hidden`, `invitation`, and `link` are mapped in the live repository, not stored as those words.

046 was applied this session (`COMMIT`). Then execute was revoked from `anon` on all six `private_channel_*` functions, and from `authenticated` on the three trigger/helper functions. Invite RPCs remain executable by `authenticated` only.

Rolled-back local session, `SET LOCAL ROLE authenticated` plus `request.jwt.claim.sub`:

- Non-owner create: `private_channel_invite_denied`.
- Owner create returned a token. `space_invites.token_hash` did not equal the raw token (`raw_leaks = 0`).
- Accept returned `{"status":"active"}`.
- Replay, cross-channel, revoked, and expired accepts all raised `private_channel_invite_invalid`.

That is a SQL function test with the JWT claims set in the session. It is not a browser login and not an RLS suite. The fixture rows were rolled back.

## D. Hosted Supabase

Project `lbcpacijbiukqcpkfktp` was read earlier. It has no `private_config`, no `expires_at`, no `space_invites`. 045 and 046 were not applied. No live `createSpace` was called. Hosted behavior is unverified.

## E. Limitations — still open

- Mock membership is `privateMembers` on the channel record, parallel to `space_members`. It is not a second product engine, but it is not the SQL table either.
- Several content gates still use actor `'me'` when the caller does not pass a user id.
- Pin and edit are gated on the workspace service paths that were found (`reviewSpacePost`, `setWorkspacePostStatus`, `duplicateWorkspacePost`, `deleteWorkspacePost`, `scheduleWorkspacePost`). A UI control that calls `contentRepository` directly for pin/edit is not separately proven.
- Search suggestions, link previews, and shared-link resolvers outside Gundua search were not each traced.
- Workspace settings edits four fields. The rest of the wizard policy is readable and saved only if included in the patch. There is no full settings editor.
- SQL 045 still enforces membership on insert, not content type, schedule, comments, reactions, or reports.
- There is no schedule worker. The code returns `worker: false`. Nothing auto-publishes.
- No screenshot protection, no media or AI scan, no Playwright, no screenshots.
- No claim that an unauthorized user cannot infer existence from every error path. The mock read path returns the same `unavailable` for missing and denied. Other endpoints were not compared.

## F. Deployment readiness

See `docs/PRIVATE_CHANNEL_HOSTED_READINESS.md`. Do not apply 045 or 046 to hosted until that checklist is approved. Applying them is a schema change, not a code deploy.

## G. Security and regression

- Group governance: `node scripts/verify-group-governance.mjs` → **36/36**.
- Group creation: `node scripts/verify-group-creation.mjs` → **34/34**.
- Smoke includes the community and public-channel cases and passed 785/785.
- No Playwright run. No hosted RLS run. No security scan was performed, so none is claimed.
