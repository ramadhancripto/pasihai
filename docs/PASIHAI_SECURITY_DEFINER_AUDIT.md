# PasiHai — SECURITY DEFINER function audit (generated)
Generated from `pg_catalog` of a local database built from the full migration chain (2026-11-28), inside a READ ONLY transaction. Regenerate: `node supabase/verify/secdef-audit.mjs`.

**Columns.** *API* = callable through PostgREST `/rpc` (non-trigger and EXECUTE for anon/authenticated). *Auth check* = body references `auth.uid()`/role or a membership predicate. *Validation* = explicit RAISE / NULL / length / whitelist checks. *search_path* = pinned to `''` (safe) or other. *Risk* is a mechanical first pass; every non-LOW row was then reviewed by hand (§2).

| # | Function | Trigger-only (tables) | anon | auth | service | PUBLIC | API | App calls | Auth check | Validation | Writes | search_path | Risk |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `blocks_cleanup_relationships()` | yes (blocks) | — | yes | yes | — | — | — | — | — | yes | public, pg_temp | LOW |
| 2 | `can_see_post(posts)` | — | yes | yes | yes | — | yes | — | yes | — | — | '' | MEDIUM |
| 3 | `chat_group_add_member(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | yes | '' | LOW |
| 4 | `chat_group_can(uuid,uuid,text)` | — | — | yes | yes | — | yes | yes | yes | yes | — | '' | LOW |
| 5 | `chat_group_is_active(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 6 | `chat_group_is_banned(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 7 | `chat_group_join(uuid)` | — | — | yes | yes | — | yes | — | yes | yes | yes | '' | LOW |
| 8 | `chat_group_leave(uuid)` | — | — | yes | yes | — | yes | — | yes | yes | yes | '' | LOW |
| 9 | `chat_group_public_listings(text)` | — | — | yes | yes | — | yes | yes | — | — | — | '' | MEDIUM |
| 10 | `chat_group_role(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | — | — | '' | LOW |
| 11 | `chat_group_set_member(uuid,uuid,text,text,jsonb)` | — | — | yes | yes | — | yes | — | yes | yes | yes | '' | LOW |
| 12 | `chat_group_slow_mode_ok(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | yes | — | '' | MEDIUM |
| 13 | `chat_group_transfer_ownership(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | yes | '' | LOW |
| 14 | `chat_media_can_access(text,text)` | — | — | yes | yes | — | yes | — | yes | — | — | '' | LOW |
| 15 | `chat_messages_guard_blocks()` | yes (chat_messages) | — | yes | yes | — | — | — | — | yes | — | public, pg_temp | LOW |
| 16 | `chat_my_read_states()` | — | — | yes | yes | — | yes | yes | yes | — | — | '' | LOW |
| 17 | `chat_participants_guard_blocks()` | yes (chat_participants) | — | yes | yes | — | — | — | yes | yes | — | public, pg_temp | LOW |
| 18 | `chat_read_receipts(uuid)` | — | — | yes | yes | — | yes | yes | yes | — | — | '' | LOW |
| 19 | `cleanup_expired_relay_queue()` | — | — | — | yes | — | — | — | — | — | yes | public, pg_temp | LOW |
| 20 | `clear_my_phone()` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 21 | `create_direct_conversation(uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 22 | `credit_mb(uuid,numeric,numeric,numeric,text,uuid,text,text)` | — | — | — | yes | — | — | — | — | yes | yes | public, pg_temp | LOW |
| 23 | `enforce_chat_group_member_limit()` | yes (chat_participants) | yes | yes | yes | yes | — | — | — | yes | — | '' | LOW |
| 24 | `ensure_profile(uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 25 | `follows_guard()` | yes (follows) | — | — | yes | — | — | — | — | yes | — | '' | LOW |
| 26 | `follows_notify()` | yes (follows) | — | — | yes | — | — | — | — | — | yes | '' | LOW |
| 27 | `friendships_guard_transition()` | yes (friendships) | — | yes | yes | — | — | — | yes | yes | — | public, pg_temp | LOW |
| 28 | `handle_new_user()` | yes (users) | yes | yes | yes | yes | — | — | — | yes | yes | '' | LOW |
| 29 | `is_blocked_by(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | — | '' | LOW |
| 30 | `is_blocked_pair(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | — | '' | LOW |
| 31 | `is_chat_group_owner(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 32 | `is_chat_member(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 33 | `is_conversation_creator(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 34 | `is_conversation_participant(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 35 | `is_space_member(uuid,uuid)` | — | yes | yes | yes | — | yes | — | — | — | — | '' | MEDIUM |
| 36 | `lookup_contact_phone(text)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 37 | `lookup_contact_phones(text[])` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 38 | `notify_user(uuid,text,text,text,uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 39 | `phone_hmac(text)` | — | — | yes | yes | — | yes | yes | yes | yes | — | '' | LOW |
| 40 | `posts_private_channel_delete_guard()` | yes (not attached) | yes | yes | yes | yes | — | — | yes | yes | — | public | LOW |
| 41 | `private_channel_accept_invite(uuid,text)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 42 | `private_channel_assert_mentions(uuid,uuid[],text)` | — | — | yes | yes | — | yes | — | yes | yes | — | public | LOW |
| 43 | `private_channel_block_member(uuid,uuid)` | — | — | yes | yes | — | yes | yes | yes | — | yes | public | LOW |
| 44 | `private_channel_can_block(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | — | public | LOW |
| 45 | `private_channel_can_interact(uuid,text)` | — | — | yes | yes | — | yes | — | yes | yes | — | public | LOW |
| 46 | `private_channel_can_interact_post(uuid,text)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 47 | `private_channel_can_manage_post(uuid,uuid,text)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 48 | `private_channel_can_publish(uuid,text,text)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 49 | `private_channel_can_schedule(uuid,text)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 50 | `private_channel_comment_row_visible(uuid)` | — | yes | yes | yes | — | yes | — | yes | — | — | public | MEDIUM |
| 51 | `private_channel_comment_visible(uuid)` | — | yes | yes | yes | — | yes | — | yes | — | — | public | MEDIUM |
| 52 | `private_channel_create_invite(uuid,uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 53 | `private_channel_create_post(uuid,text,text,text,text,jsonb)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 54 | `private_channel_edit_post(uuid,uuid,text,text,boolean)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 55 | `private_channel_guard_config()` | yes (spaces) | — | — | yes | — | — | — | yes | yes | — | public | LOW |
| 56 | `private_channel_guard_interaction()` | yes (comments, reactions, reports, shares) | yes | yes | yes | yes | — | — | yes | yes | — | public | LOW |
| 57 | `private_channel_guard_member()` | yes (space_members) | — | — | yes | — | — | — | yes | yes | — | public | LOW |
| 58 | `private_channel_guard_notification()` | yes (notifications) | yes | yes | yes | yes | — | — | — | yes | — | public | LOW |
| 59 | `private_channel_guard_post()` | yes (space_posts) | — | — | yes | — | — | — | yes | yes | — | public | LOW |
| 60 | `private_channel_guard_post_delete()` | yes (posts) | — | — | yes | — | — | — | yes | yes | — | public | LOW |
| 61 | `private_channel_guard_post_update()` | yes (posts) | yes | yes | yes | yes | — | — | yes | yes | — | public | LOW |
| 62 | `private_channel_guard_repost()` | yes (posts) | yes | yes | yes | yes | — | — | — | yes | — | public | LOW |
| 63 | `private_channel_guard_space_post_delete()` | yes (space_posts) | — | — | yes | — | — | — | yes | yes | — | public | LOW |
| 64 | `private_channel_guard_space_post_update()` | yes (space_posts) | yes | yes | yes | yes | — | — | yes | yes | — | public | LOW |
| 65 | `private_channel_list_comments(uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 66 | `private_channel_list_posts(uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 67 | `private_channel_member_active(uuid,uuid)` | — | — | — | yes | — | — | — | — | — | — | public | LOW |
| 68 | `private_channel_mention_notice()` | yes (comments) | yes | yes | yes | yes | — | — | — | yes | yes | public | LOW |
| 69 | `private_channel_notice_space(uuid,text,text)` | — | — | yes | yes | — | yes | — | — | yes | — | public | MEDIUM |
| 70 | `private_channel_notification_visible(uuid,text,text)` | — | — | yes | yes | — | yes | — | yes | — | — | public | LOW |
| 71 | `private_channel_reaction_visible(uuid)` | — | — | yes | yes | — | yes | — | yes | — | — | public | LOW |
| 72 | `private_channel_read_post(uuid,uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | — | public | LOW |
| 73 | `private_channel_report_visible(text,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | — | public | LOW |
| 74 | `private_channel_revoke_invite(uuid,uuid)` | — | — | yes | yes | — | yes | — | yes | yes | yes | public | LOW |
| 75 | `private_channel_set_pin(uuid,uuid,boolean)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 76 | `private_channel_space_for_post(uuid)` | — | — | yes | yes | — | yes | — | — | — | — | public | MEDIUM |
| 77 | `private_channel_unblock_member(uuid,uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 78 | `private_channel_unlink_post(uuid,uuid)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public | LOW |
| 79 | `provider_heartbeat()` | — | — | yes | yes | — | yes | — | yes | — | yes | public, pg_temp | LOW |
| 80 | `register_relay_provider(integer,numeric)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public, pg_temp | LOW |
| 81 | `relay_message(uuid,text,text,integer,integer,integer,integer,text)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | public, pg_temp | LOW |
| 82 | `set_my_phone(text)` | — | — | yes | yes | — | yes | yes | yes | yes | yes | '' | LOW |
| 83 | `space_member_can_manage(uuid)` | — | — | yes | yes | — | yes | — | yes | — | — | public | LOW |
| 84 | `space_post_linked_elsewhere(uuid,uuid)` | — | — | yes | yes | — | yes | — | — | — | — | public | MEDIUM |
| 85 | `space_posts_private_link_guard()` | yes (space_posts) | yes | yes | yes | yes | — | — | yes | yes | — | public | LOW |
| 86 | `spaces_public_config_guard()` | yes (spaces) | yes | yes | yes | yes | — | — | yes | yes | — | public | LOW |
| 87 | `update_comment_count()` | yes (comments) | yes | yes | yes | yes | — | — | — | yes | yes | '' | LOW |
| 88 | `update_follow_counts()` | yes (follows) | — | — | yes | — | — | — | — | — | yes | '' | LOW |
| 89 | `update_friends_count()` | yes (friendships) | yes | yes | yes | yes | — | — | — | — | yes | '' | LOW |
| 90 | `update_poll_votes_count()` | yes (poll_votes) | yes | yes | yes | yes | — | — | — | — | yes | '' | LOW |
| 91 | `update_reaction_count()` | yes (reactions) | yes | yes | yes | yes | — | — | — | — | yes | '' | LOW |
| 92 | `update_share_count()` | yes (shares) | yes | yes | yes | yes | — | — | — | — | yes | '' | LOW |

**Totals:** 92 SECURITY DEFINER functions · trigger-only 28 · API-callable 61 · anon-callable (non-trigger) 4 · search_path not pinned 0 · flagged for review 15

---

## 2. Manual review of the flagged functions (round 3)

| Function(s) | Finding | Decision | Evidence |
| --- | --- | --- | --- |
| `ensure_profile(uuid)` | **Was HIGH.** Any authenticated user could call it with another user's id: account-existence oracle (error vs result), full profile row returned, profile created on their behalf. The app only calls it with the user's own id (`supabaseIdentityRepository.getCurrentUser`). | **Fixed (072):** `p_user_id` must equal `auth.uid()` (no user session = service/admin is allowed). | `definer-oracle-test` 3/8 before → 8/8 after |
| `is_blocked_by`, `is_blocked_pair` | **Was MEDIUM.** Callable as `/rpc` with any two ids: "did A block B?" oracle. Every call site passes the caller as one argument (RLS) or runs inside a trigger. | **Fixed (072):** allowed in triggers, for a participant, or without a user session; otherwise 42501. `is_blocked_pair` `search_path` normalised to `''`. | Same test; all DB suites + private-channel SQL suites pass |
| `private_channel_create_post / edit_post / set_pin / unlink_post` | Scanner flagged "writes without auth check". **False positive:** they read the caller from `request.jwt.claim.sub` and delegate to `private_channel_can_publish` / `private_channel_can_manage_post`. | No change. Scanner updated to recognise the pattern. | `verify-private-channel-phase-b2.sql`, `-phase-c.sql`, `-member-read.sql` (denied paths) |
| `chat_group_is_active`, `is_chat_member`, `is_conversation_participant`, `is_chat_group_owner`, `is_conversation_creator`, `chat_group_slow_mode_ok` | Read-only membership predicates taking `(conversation, user)`. An authenticated user can ask about another user **only if they know the conversation UUID**; conversation ids are random and never exposed to non-members (RLS on `chat_conversations`). | **Accepted (MEDIUM → LOW in practice).** Not guarded: `chat_group_is_active` is used by 8 policies (7 with `auth.uid()`), and the remaining one plus storage policies (066) pass other values. | Policy dependency query in the round-3 report |
| `chat_group_is_banned` | Used by `participants_insert_permitted` with the **new member's** id (not the caller), so a self-only guard would break adding members. | **Accepted**, documented. | Same |
| `is_space_member(uuid,uuid)` | anon-executable (064, Public Preview). Used by 2 policies without `auth.uid()` as an argument, so it cannot be restricted to self. Leaks "is user U a member of space S" for a known space id. Private-channel membership is the sensitive case. | **Open (MEDIUM).** Needs a policy refactor (e.g. `is_space_member_self(space)`) before the predicate can be locked down. | — |
| `private_channel_comment_visible`, `_row_visible`, `can_see_post` | anon-executable on purpose (064, Public Preview of public content). Read-only; return false for private content without a session. | Accepted (by design). | `space-posts-security-test` 32/32 |
| `chat_group_public_listings(text)`, `private_channel_space_for_post`, `private_channel_notice_space`, `space_post_linked_elsewhere` | Read-only lookups without a caller check; they return listing / linkage data that RLS already allows the caller to read, or are used inside policies. | Accepted (LOW–MEDIUM). Re-check when the hosted snapshot is available. | — |

## 3. Migration 068 verified independently of existing grants

068 changes **default privileges**, i.e. grants given to functions created **after** it runs. It does not alter the privileges of any existing function. Verified separately:

1. **Existing functions unchanged by 068 (measured):** on a database built from 001–067, EXECUTE for anon/authenticated on all 156 public functions was captured, 068 alone was applied, and the capture repeated (`docs/evidence/round3/068-existing-function-privileges.diff`): identical (the only exceptions are the two functions 068 names explicitly: `contact_friend_state`, `contact_message_gate`).
2. **New functions:** `default-privileges-test` creates a function after the chain: anon has no EXECUTE, PUBLIC none, authenticated yes (5/5; 1/5 before 068).
3. **Side effect found and handled:** the PUBLIC revoke is global (PostgreSQL has no per-schema way to remove it). It broke a test harness's `pg_temp` helper (round 2, run C). 068 restores PUBLIC on `extensions`; other custom schemas need explicit grants. **Must be rehearsed on a hosted copy.**
