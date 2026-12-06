# PASIHAI — Universal Group Creation (Stages 1–10)

Delivery report. One creation engine. No commit, push, merge, or deploy.

Date: 2026-11-24. Branch `release/pasihai-ui-ux-20261123`. HEAD unchanged (no commit).

## Decision

Stages 1, 3, 5, 6, 7, 8, 9 and 10 were specified. Stages 2 and 4 were not pasted. They are implemented minimally on existing fields so the 10-stage flow and Review stay complete. They are marked **partial** below.

Privacy is independent of the parent Community. There is no forced-private lock. Secure defaults: privacy `private`, discoverability `hidden`, joining `approval` (maps to existing `join_method = request`).

## Architecture reused

| Concern | Existing piece | What changed |
| --- | --- | --- |
| Wizard UI | `GroupWizard.jsx` | Orchestration only: 10 stages, draft, validation, Save Progress, success |
| Stage bodies | new `GroupWizardStages.jsx` | Same engine, not a second wizard |
| Create service | `chatService.createGroup` | Same function. Files stay inside the payload. Parent is checked. Request id is idempotent |
| Settings model | `groupSettingsShape.js` | `discoverability` + `stageConfig` mapped onto one row |
| Permissions | `groupPermissions.js` + `chat_group_can` (034) | Mirror extended; SQL replaced in 043 |
| Chat | existing Group Chat | No second messaging store |
| Community link | `spacesGroupLinks` + `parentContext` | Metadata, not a new table |
| Notifications | `activityRepository` + personal prefs store | No second notification engine |
| Group Home | existing Chat thread (`setActiveId`) | Success CTA opens that home |

Group record is created only when the user confirms Stage 9. Stage 10 does not create again.

## Files

**New**

- `src/config/groupCreationStages.js`
- `src/config/groupNotificationPolicy.js`
- `src/data/groupMemberPrefs.js`
- `src/components/chat/GroupWizardStages.jsx`
- `supabase/migrations/043_group_creation_stages.sql`
- `scripts/verify-group-creation.mjs`
- `scripts/verify-group-creation-ui.mjs`
- `docs/GROUP_CREATION_STAGES_REPORT.md`

**Changed**

- `src/components/chat/GroupWizard.jsx`
- `src/components/chat/GroupScreens.jsx`
- `src/App.jsx`
- `src/pages/Chat.jsx`
- `src/services/chatService.js`
- `src/services/spacesService.js`
- `src/data/repositories/chatRepository.js`
- `src/data/repositories/gunduaRepository.js`
- `src/data/repositories/supabaseGunduaRepository.js`
- `src/data/repositories/groupSettingsShape.js`
- `src/config/groupLimits.js`
- `src/config/groupPermissions.js`
- `src/styles/groups.css`
- `scripts/verify-hubs.mjs`
- `scripts/verify-community-platform.mjs`

## Stage status

| Stage | Status | Notes |
| --- | --- | --- |
| 1 Identity | Implemented + tested | Name required and trimmed in validation. Logo, description, cover optional. Live preview uses entered values, not sample data. Skip helper shown. Image type/size checked against existing limits. Failed optional image does not block create (existing live warning path). |
| 2 Purpose & category | Partial | Spec was not pasted. Reuses type, purpose, goals, language, parent community, location/procedures. Not invented beyond existing fields. |
| 3 Privacy & access | Implemented + tested | Public/Private, Discoverable/Hidden, Anyone / Request / Invitation are independent. Access Summary describes behaviour. Defaults: Private + Hidden + Request to Join. Parent does not lock privacy. |
| 4 Membership | Partial | Spec was not pasted. Approval authority, capacity (existing 1024 ceiling), up to 3 join questions, who can invite, welcome message. Stored in `stage_config.membership` plus existing `member_limit` / `who_can_add`. |
| 5 Roles | Implemented + tested | Four roles already exist (034). Seven Admin toggles map to existing action keys. Recommended defaults match the spec. Skip / Customize / Recommended. Creator is Owner. No Admin is appointed during creation. Template is applied when an Owner resets grants after creation. |
| 6 Chat | Implemented, enforcement partial | Availability, posting policy, media, replies, reactions, edit, history, notification default. See enforcement table. |
| 7 Safety | Implemented as configuration | Reporting, blocking, spam, authority, actions, rules, review mode are stored and shown on Review. They reuse existing report/block/moderation tools. No new appeal engine. Assisted mode does not claim AI penalties. |
| 8 Notifications | Implemented, delivery partial | Group defaults vs personal prefs are separate. New-member default applies once and does not overwrite. Quiet hours are a personal preference, checked by `shouldDeliver`. Not a new scheduler. |
| 9 Review & create | Implemented + tested | All sections, Edit per section, cross-stage validation, explicit Create, idempotent request id, canonical id handed to Stage 10. |
| 10 Success → Group Home | Implemented + tested | Swahili copy is verbatim. Primary CTA is Open Group Home. Chat is not the landing page. Refresh of the success screen does not create another group. |

## Mapping onto the existing schema

| Logical value | Stored as |
| --- | --- |
| groupPrivacy | `privacy` (`public` \| `private`) — 033 |
| groupJoiningRule | `join_method`: open→`direct`, approval→`request`, invite_only→`invite` |
| groupDiscoverability | `discoverability` — **043** |
| Stages 4–8 | `stage_config` JSONB — **043** |
| whoCanSend | `who_can_reply`: `all` \| `admins_moderators` (new) \| `admins` |
| reactions | `who_can_react`: `all` \| `admins` \| `none` (new) |
| parent community | `parentContext` on the conversation + `stage_config.parent` + existing `spacesGroupLinks` |

## Security

- Client privacy is not the boundary. `chat_group_can` (043) denies send/media when chat is off, denies media when policy is `text`, honours `admins_moderators` and `reactions = none`.
- History `since_join` is in the SELECT policy, using `chat_participants.joined_at` (server), not a client timestamp.
- `images_voice` is enforced on INSERT (`media_type` image or audio only).
- Edit policy `author` / `admins` / `none` is in `chat_group_guard_message_update`.
- Hidden groups are excluded from ordinary Gundua search. Private + Discoverable listings omit purpose and member count.
- `group_settings_select` stays members-only. Public cards use `chat_group_public_listings` (SECURITY DEFINER, listing columns only).
- Invalid parent community id is rejected. A community the user has not joined is rejected. A joined member, Owner, or Admin may associate (preserves existing N19 metadata behaviour).
- Community membership does not add Group membership. Community roles do not become Group roles.
- Personal notification prefs are not written into `chat_group_settings`, so the Owner cannot read or overwrite them.
- Logo/cover still use the existing `group-media` bucket and policies. Optional upload failure does not fail the group.

## Enforcement table

| Control | UI + draft | Server |
| --- | --- | --- |
| Privacy / join method | Yes | Existing RLS + join services |
| Discoverability Hidden | Yes | Listings function + Gundua filter. Settings row is not publicly readable |
| Posting policy | Yes | `chat_group_can` + JS mirror |
| Chat disabled | Yes | `chat_group_can` denies send/media/react for non-owner |
| Media text / images+voice | Yes | `chat_group_can` + INSERT policy |
| Replies toggle | Stored | **Partial.** No reply-specific RLS column. Cross-group reply is already blocked by conversation id |
| Reactions none | Yes | `who_can_react` check |
| Edit policy | Yes | Message update guard |
| History since join | Yes | SELECT policy |
| New-member temporary restrictions | Stored | **Unsupported as a worker.** No reliable expiry job exists. Not faked |
| Appeals | Explained in UI | **Unsupported.** No appeal engine was added |
| Assisted moderation | Copy only | **Partial.** No new classifier. Existing spam flags stay platform-level and cannot be switched off by the Owner |
| Quiet hours | Personal prefs | Checked in `shouldDeliver`. Not attached to every mock `sendMessage` (that would change the shared inbox counts). Live push worker does not exist |
| Duplicate notifications | `shouldDeliver` + event id | Tested in unit script. Not a new queue |

## Tests

| Gate | Result |
| --- | --- |
| `npm run build` | Pass |
| `npm run smoke` | **785/785** |
| `node scripts/verify-group-creation.mjs` | **34/34** |
| `node scripts/verify-group-creation-ui.mjs` | **22/22** (mobile 390×844, stages 1–10, edit, create once, Open Group Home) |
| `node scripts/verify-hubs.mjs` | **29/29** (old forced-private lock replaced) |
| `node scripts/verify-community-platform.mjs` | **96 pass, 0 fail, JS_ERRORS=0** |
| Local PG `043` on `pasihai_fresh:54329` | Applied. Hidden excluded from listings. Private listing has null purpose and null member count. Invalid discoverability rejected |

`scripts/groups-ux-journey.mjs` is still the stale legacy wizard (`.psh-gw`). It is not a regression gate.

## Hosted Supabase

Migration **043 was not applied** to hosted project `lbcpacijbiukqcpkfktp`.

Prior authorization covered 037, 038, 041 and 042 only. Applying 043 needs an explicit yes. Until then, live `createGroup` that writes `discoverability` / `stage_config` will fail on the hosted schema. Mock mode (current default, no `.env`) is unaffected.

## Remaining limitations

1. Stages 2 and 4 are minimal until their specs are pasted.
2. Hosted 043 is pending authorization.
3. Replies toggle, temporary new-member restrictions, and assisted moderation are stored and described, not fully enforced by a new worker.
4. Quiet hours and personal prefs are enforced by the policy helper, not by a push scheduler.
5. Appeals do not exist on the platform; none were invented.
6. `images_voice` is enforced by `media_type` on insert. The composer does not yet hide every unsupported attach button; the server still rejects the write.
7. Group names are not unique. No new uniqueness rule was added.
8. No commit, push, merge, or deploy was made.
