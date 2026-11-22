# PasiHai — Improvement Session Report

**Date:** 2026-11-22
**Branch:** `fix/pasihai-phase1-security-integrity`
**Baseline:** `1dabf3f`
**Final commit:** `f55b21d`
**Commits on branch:** 30 · **Files changed:** 44 (+6,459 / −171)
**Working tree:** clean except untracked `docs/screenshots/`

> Nothing was pushed, merged, deployed, or applied to the hosted project.
> No production data was touched.

---

## 1. Final test results (all reproducible)

| Check | Result |
|---|---|
| `npm run build` | **PASS** — 7.5 s |
| Entry chunk | **1,093.21 kB / 303.38 kB gzip** |
| 20 `test:*` suites | **543 checks, 0 failures** |
| `npm run smoke` | **546/546** (hermetic — identical with or without `.env.local`) |
| `supabase/verify/run-migrations.mjs` | **49/50 apply from scratch** (the 50th is the known-broken `PASIHAI_FULL_MIGRATION.sql`, item M4) |
| `supabase/verify/phase1-behaviour.mjs` | **34/34** — real PostgreSQL 17 + shim |
| `supabase/verify/phase5-behaviour.mjs` | **26/26** — real PostgreSQL 17 + shim |

`test:live` and `test:hosted-relay` **SKIP** without staging credentials and
are **not** counted as passing.

---

## 2. Migrations added (10)

Every one recorded with rollback instructions inside the file.

| File | Purpose | Applies |
|---|---|---|
| `039_phase1_authorization_repairs.sql` | notification/comments/reactions authz | OK |
| `040_security_definer_hardening.sql` | `search_path`, unqualified names | OK |
| `041_atomic_direct_conversation.sql` | atomic direct-chat creation | OK |
| `042_revoke_anon_from_all_rpcs.sql` | close anon reach on 16 definer RPCs | OK |
| `043_account_deletion_requests.sql` | deletion intent table, RLS forced | OK |
| `044_comment_soft_delete_policy.sql` | **fixes a defect that made comment deletion impossible** | OK |
| `045_message_reactions.sql` | message reactions, participant-scoped | OK |
| `046_chat_media_storage.sql` | private chat bucket, conversation-scoped | OK |
| `047_private_accounts_follow_requests.sql` | `is_private`, `status`, request inbox | OK |
| `048_can_see_post_accepted_follow.sql` | visibility requires an **accepted** follow | OK |

**None applied to the hosted project.** That is decision **D4**, still awaiting
your approval.

---

## 3. Defects found by testing, not by reasoning

These are the substance of the session. Each was found by running the
statement, not by reading the code.

**3.1 Comment soft-delete was impossible for every user.**
`comments_select_visible` required `deleted_at IS NULL`, and PostgreSQL
applies the SELECT policy to the **new** row of an UPDATE. Setting
`deleted_at` therefore violated the row's own SELECT policy:

```
ERROR: 42501: new row violates row-level security policy for table "comments"
LOCATION: ExecWithCheckOptions, execMain.c
```

Bisected: `USING (true)` passes, `USING (can_see_post(...))` alone passes,
`USING (deleted_at IS NULL)` alone fails. `posts` never had the bug because
`can_see_post()` returns TRUE for the author *before* checking `deleted_at`.
Invisible until now because no client code called `deleteComment`. Fixed in
`044` with a one-branch author carve-out.

**3.2 I introduced a privilege escalation and caught it.**
My first `follows` UPDATE policy allowed either party. On real PostgreSQL
that produced `UPDATE 1` when a **requester accepted their own request** —
a stranger could let themselves into a private account. RLS gates which
*rows* you may write, not which *transition* you may make. Now followee-only.

**3.3 A feature that only ever worked in the mock.**
`chatService.reactToMessage` existed and looked implemented. In live mode it
was `throw new Error('…bado hazijaunganishwa…')` with code
`NOT_IMPLEMENTED`; only the in-memory fixture incremented a counter. There
was no `message_reactions` table at all.

**3.4 Two more success-shaped no-ops.**
`attachMedia(convId)` returned `{ convId }` and uploaded nothing — and no
chat storage bucket existed to upload to. `markThreadRead` did not exist, so
unread badges only cleared via "mark all read".

**3.5 A hole my own migration would have opened.**
Adding follow requests to a schema where `can_see_post` matched *any* row in
`follows` would have meant **the request itself unlocked the posts**. Private
accounts would have been decorative. `048` requires `status = 'accepted'`.

**3.6 Declining a request silently did nothing.**
`follows_delete_own` is follower-only, so a *target* deleting a pending
request affected 0 rows and reported success. `047` adds a narrow policy: the
followee may delete a **pending** row addressed to them, and nothing else.

**3.7 Two of my own test assertions were wrong**, and I fixed the assertions
rather than the code: one matched the word "optimistically" inside a comment
saying we *don't* do that; another matched `message_reactions` while checking
the post `reactions` table was untouched.

---

## 4. Completed this session

| Area | What is now real | Evidence |
|---|---|---|
| **Smoke harness** | `npm run smoke` repaired — four independent root causes (live-root binding, non-hermetic env, construction-time stub, stale assertion) | 546/546 |
| **Account sessions** | `signOutAllDevices()` global scope; `listSessions()` returns an explicit `limitation` instead of inventing devices | `test:phase2` |
| **Data export** | 17 sections under normal RLS, phones excluded, per-section `errors[]` so a failed read never reads as "no data" | `test:phase2` |
| **Account deletion** | `FUTA` + password; blocks on group ownership; records intent; **never** claims deletion. 6 attacks refused at the DB | `test:phase2`, 043 verify |
| **Post writes** | edit, soft delete, repost (reference carried explicitly in `media_meta.repost_of` — no fake column) | `test:phase3` |
| **Comment writes** | edit, soft delete, **replies now actually write `parent_id`** (was read-only for the feature's whole life) | `test:phase3` |
| **Message reactions** | real table + toggle/replace semantics; thread fetched in **one** `.in()` query | `test:phase4`, 11 DB behaviours |
| **Read receipts** | `markThreadRead` / `listReadState`; "seen" backed by the other side's own row | `test:phase4`, 3 DB behaviours |
| **Typing indicators** | Realtime broadcast, ephemeral by design; states its own limits in code | `test:phase4` |
| **Attachments** | validate → participation → upload → insert → signed URL, with orphan cleanup | `test:phase4`, 11 validator cases + 6 storage cases |
| **Private accounts** | `is_private`, follow approvals, decline, graph no longer enumerable | `test:phase5`, 26 DB behaviours |
| **Bundle** | entry chunk **1,330.71 → 1,093.21 kB** (−18.6% gzip) | build output |

---

## 5. Known limitations — stated plainly

- **The client cannot delete an account.** It can only file an intent. A
  privileged backend worker (service_role) does not exist yet. The UI must
  say "request submitted", never "deleted".
- **`listSessions()` cannot list other devices.** Supabase exposes no client
  endpoint for it. It returns the current session plus a `limitation` string.
- **Typing indicators are best-effort.** No offline queue, no reconnect
  survival — a stale "is typing" would be a lie.
- **Feeds show the author their own deleted comments.** That is the price of
  making soft-delete possible at all and matches how posts already behaved;
  `listComments` filters client-side.
- **Reposts are posts referencing a post.** The schema has no repost column.
- **1,093 kB entry chunk** is still large. What remains is `react-dom` and
  the supabase client — genuine first-screen dependencies. Splitting them
  would defer needed functionality.
- **`PASIHAI_FULL_MIGRATION.sql` still fails** (duplicate schema source, M4).
- **UI wiring not done** for: session list, data export, deletion, post
  edit/delete, comment replies, reactions picker, read receipts, typing,
  private-account toggle, follow-request inbox. The services and database
  are ready; the screens are not.
- **MFA (P2-8) not wired.**
- **`test:live` / `test:hosted-relay` unverified** — need staging credentials.

---

## 6. Remaining security issues

| # | Issue | Status |
|---|---|---|
| 1 | Live `handle_new_user` has **no `search_path`** and unqualified `INSERT INTO profiles` | Fixed in `040`, **not applied to live** |
| 2 | Live `notifications_insert_auth` still lets a user write to another's inbox | Fixed in `039`, **not applied to live** |
| 3 | Live `reactions_select_all USING (true)` | Fixed in `039`, **not applied to live** |
| 4 | Orphan auth user `pasihai01@gmail.com` (no profile row) | Diagnosed; fix requires `040` live |
| 5 | `016`, `034` (partial), `039`–`048` | **Unapplied — decision D4** |

The repo is safe; **the deployed system is not**, and the gap is entirely the
unapplied migration set.

---

## 7. Readiness

| | Score | Basis |
|---|---|---|
| Repo | **~8/10** | 543 checks, 546 smoke, migrations verified on real PostgreSQL |
| Deployed | **~5.5/10** | unchanged — migrations not applied |

The gap is deployment, not code.

---

## 8. Decisions needed from you

| # | Decision | Blocks |
|---|---|---|
| **D4** | Apply `016`, `034`, `039`–`048` to the live project (rehearsal → branch → one at a time)? | Every live security fix. **Highest value action available.** |
| **D3 (revised)** | Retention window before irreversible deletion, and build the privileged deletion worker now or later? | Completing P2-7 |
| **D2** | `entity_type` selectable at signup, or `person`-only? | P2-4 |
| **D1** | Delete the two accidentally tracked files? | P1-L1 |
| **D5** | Merge or discard duplicate/orphan DM conversations? | P1-H4 residue |

---

## 9. Recommended next steps

1. **Approve D4.** Everything else is secondary; the security fixes exist and
   are tested but do nothing for real users while unapplied.
2. **Wire the UI** for the services that are now ready (sessions, export,
   deletion, reactions, follow requests). The database and services are done;
   these are screen-level tasks.
3. **Build the deletion worker** as an edge function, then flip the UI
   wording from "request submitted" to "deleted".
4. **Continue Phase 5**: reporting/blocking UI, moderation queue, spaces roles.
5. **Phase 8 remainder**: loading/error-state audit, mobile sweep, a11y.

---

*Every claim above is backed by a command that can be re-run. Where something
did not work — the `libphonenumber` swap, my own first follow policy — it is
recorded rather than quietly dropped.*
