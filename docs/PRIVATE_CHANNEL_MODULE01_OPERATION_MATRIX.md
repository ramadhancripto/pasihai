# Private Channel Module 01 — operation matrix

Date: 2026-11-26. Local `pasihai_fresh` only. Authenticated JS client is BLOCKED / NOT VERIFIED and is not marked pass.

`SET ROLE` plus a JWT claim proves the SQL function and RLS path only. It does not prove a GoTrue or PostgREST session.

A cell is `pass` only if that role's positive case was executed in this remediation run. `denied` means the executed probe returned a denial code and did not return private text. `not verified` means the live JS client was not started. `gap` means the operation has no private-channel trigger and was not closed.

| Operation | Owner | Admin | Moderator | Member | Pending | Expired | Banned | Left | Visitor | Signed out | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Create channel and persist config | pass | n/a | n/a | n/a | n/a | n/a | n/a | n/a | denied | denied | phase A 85/85; `verify-private-channel.mjs` 44/44 |
| Membership and roles | pass | policy | policy | request only | no access | no access | no access | no access | no access | denied | `047`; phase A 85/85 |
| Publish and manage | pass | policy | policy | policy | denied | denied | denied | denied | denied | denied | B2 77/77; closed issues remain closed |
| Read private post | pass | pass | pass | pass | denied | denied | denied | denied | denied | denied | member-read SQL 20 rows; mock 20/20 |
| Comment INSERT | pass | pass | pass | pass | `not_member` | `not_member` | `not_member` | `not_member` | `not_member` | `unauthenticated` | Phase C SQL 59 rows; mock 20/20 |
| Comment UPDATE own text | n/a | n/a | n/a | pass | n/a | n/a | n/a | n/a | n/a | n/a | `member_comment_edit` = ok |
| Comment UPDATE move post | denied | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | `comment_move` = `comment_update_denied` |
| Reply | n/a | n/a | n/a | pass | denied | denied | denied | denied | denied | denied | `member_reply` = ok; parent row count 1 |
| Reaction INSERT | n/a | n/a | pass | pass | denied | denied | denied | denied | denied | denied | `mod_reaction` and `member_reaction` = ok |
| Reaction UPDATE | denied | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | `reaction_update` did not change emoji; stored value stayed `like` |
| Share or forward | no public link | n/a | n/a | no public link | denied | denied | denied | denied | `not_member` | denied | `share_message` null; `external_share` and `public_copy` = `share_denied` |
| Mention | n/a | n/a | n/a | pass if resolved member | denied | denied | denied | denied | denied | denied | `member_mention` ok; unresolved / non-member / blocked denied |
| Mention and comment notices | redacted | n/a | n/a | redacted | n/a | n/a | n/a | n/a | `unavailable` | n/a | notice body has no private text; visitor insert denied |
| Report INSERT | n/a | n/a | n/a | pass, including while blocked | denied | denied | denied | denied | denied | denied | `blocked_member_report` = ok; details null |
| Report DELETE | gap | gap | gap | gap | gap | gap | gap | gap | gap | gap | no private DELETE trigger |
| Notification DELETE | gap | gap | gap | gap | gap | gap | gap | gap | gap | gap | no private DELETE trigger |
| Block member | pass | owner protected | pass against member | pass against equal member; owner protected; off-policy `blocking_off` | denied | denied | denied | denied | denied | denied | SQL block rows; mock self/owner/outside denied |
| Direct `space_blocks` INSERT | denied | denied | denied | denied | denied | denied | denied | denied | denied | denied | `permission denied for table space_blocks`; zero policies |
| Public channel comment | unchanged | unchanged | unchanged | pass | n/a | n/a | n/a | n/a | sees public only | n/a | `public_comment` 1; visitor private comments 0 |
| Studio block on non-private space | pass | n/a | n/a | `denied` | n/a | n/a | n/a | n/a | n/a | n/a | creator studio 60/60; C3 `hassan` denied |
| Live supabase-js session | not verified | not verified | not verified | not verified | not verified | not verified | not verified | not verified | not verified | not verified | no GoTrue or PostgREST |

Denied codes observed in the Phase C SQL probe: `not_member`, `unauthenticated`, `blocked`, `share_denied`, `unavailable`, `mention_unresolved`, `mention_denied`, `self_block`, `owner_protected`, `blocking_off`, `actor_mismatch`, `comment_update_denied`, and `permission denied for table space_blocks`.
