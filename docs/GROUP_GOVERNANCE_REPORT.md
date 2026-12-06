# Group Governance & Sensitive Content — ripoti ya utekelezaji

Tarehe: 2026-11-24. Hakuna commit, push, merge, deploy, wala hosted migration.

Engine ni moja. Roles bado ni `owner` / `admin` / `moderator` / `member` (034). Admin Lead si role. Community membership haiwi Group membership. Group Creation haijengwa upya.

## Wapi mamlaka inaishi

| Tabaka | Faili | Kinachofanya |
|---|---|---|
| Resolver | `src/config/groupGovernance.js` | `evaluateGroupPermission`, templates, `evaluateSensitiveContent` |
| Huduma | `src/services/groupGovernanceService.js` | teua, simamisha, idhini, sera, kesi, dharura |
| Mpaka wa mock | `src/data/repositories/chatRepository.js` | settings/role/send zinakataa bypass |
| Huduma ya Chat | `src/services/chatService.js` | `governance`, send, transfer audit |
| Maoni/chapisho | `src/services/feedService.js` | maoni na chapisho yanatumia uamuzi uleule wa usalama |
| UI | `src/components/chat/GroupGovernance.jsx` | sehemu isiyoruhusiwa haionyeshwi |
| SQL (haijawekwa hosted) | `supabase/migrations/044_group_governance_guard.sql` | Owner pekee anabadilisha governance JSON; strict role |

Hifadhi: `stage_config.governance` (safu ya 043). Hakuna jedwali jipya.

## Utangulizi

1. Sio mwanachama hai → `ROLE_INACTIVE`
2. Kitendo kinacholindwa na si Owner → `DENIED`
3. Zuio dhahiri (`deny`) → `RESTRICTED` (linashinda Owner na sehemu)
4. Mgao umesimamishwa au muda umeisha → `RESTRICTED` / `TEMPORARILY_EXPIRED`
5. Owner → `ALLOWED`
6. `approval` bila idhini → `APPROVAL_REQUIRED`
7. Grant ya kitendo, kisha sehemu
8. Uwazi wa mwanachama na ombi la idhini
9. Legacy `groupCan` — kuteua Admin kunahitaji `manage_roles` kwenye orodha, si null-permissions
10. `DENIED`

Vilivyolindwa: `group.ownership.transfer`, `group.ownership.replace`, `group.adminlead.appoint`, `group.emergency.grant`, `group.audit.delete`, `group.governance.engine`, `sensitive_content.override_platform`.

## Sehemu 18

| # | Sehemu | Hali |
|---|---|---|
| 1 | Ownership | Uhamisho bado ni RPC/mock iliyopo. Audit inaongezwa baada ya kufaulu. Hakuna auto-promote. |
| 2 | Admins | Template, suspend, remove (uanachama unabaki). Recommended template inatumia `moderators`. |
| 3 | Moderators | Role tofauti. Grant ya `sensitive_content.review` pekee. |
| 4 | Catalogue | Roles 4 tu. Templates si roles. |
| 5 | Delegation | Sehemu + kitendo + zuio. Admin hawezi kugawa asichonacho. |
| 6 | Content | Sera kwa aina zilizopo. Send inakataa, si kuficha kitufe tu. |
| 7 | Membership | Idhini inatekeleza `group.members.remove` pekee. Owner haondolewi. |
| 8 | Restrictions | Zuio dhahiri linashinda sehemu. |
| 9 | Approvals | Re-check, mara moja, hakuna kujithibitishia (si Owner). Haiwashi vitendo vilivyolindwa. |
| 10 | Audit | Ongezeko tu, hakuna miili ya ujumbe. Admin hawezi kufuta. |
| 11 | Temporary | `expiresAt` inakaguliwa kila ombi. |
| 12 | Policies | `ownershipProtected` haizimiki. |
| 13 | Admin Lead | Mmoja, lazima awe Admin, hakuna ruhusa zaidi. Kuondoa Admin kunafuta Lead. |
| 14 | Versions | Muhtasari wa mabadiliko. Hakuna rollback inayorudisha mamlaka iliyofutwa. |
| 15 | Disputes | Muhtasari. Mfunguzi hawezi kujichunguza. |
| 16 | Emergency | Kufungua si kutoa ufikiaji. Saa 4. Haihamishi umiliki. |
| 17 | Accountability | Hesabu ya matukio. Hakuna alama. |
| 18 | Transparency | Uongozi tu. Audit/kesi hazionyeshwi kwa mwanachama. |

## Module 19

`evaluateSensitiveContent` ni kanuni za maneno, si skana ya picha, video, sauti, wala AI.

- Siri (`password:` / private key) → `QUARANTINED`
- Maneno ya kudhuru moja kwa moja na viungo vya wizi → `BLOCKED`
- Maneno ya dhiki → `ALLOW_WITH_WARNING` na bendera ya msaada
- Media isiyochanganuliwa → `REVIEW_REQUIRED` tu ikiwa `requireScanForMedia`
- Bendera `blockProhibited: false` haizimi sheria za jukwaa

Inatumika kwenye: kutuma ujumbe (service na mock repository), utafutaji wa ujumbe, maoni, na chapisho. Gallery, downloads, na arifa za media hazina URL fupi wala preview-stripping tofauti — hazijakamilika.

## Mpaka wa usalama

- Mock `updateGroupSettings` inakataa mabadiliko ya governance ikiwa muigizaji si Owner na hana `group.governance.delegate`.
- Mock `groupSetMember` inakataa badiliko la role kwenye kikundi `strictDelegation` bila grant.
- Hosted: 044 haijawekwa. 043 pia haijawekwa hosted. Kuandika `stage_config` kwenye hosted kutashindwa hadi 043 iwe na idhini ya wazi.
- Live `sendMessage` bado inategemea RLS ya mshiriki. Trigger ya maneno kwenye `chat_messages` haipo. Usalama wa hosted kwa Module 19 ni sehemu tu (service), si database.

## Majaribio

- `node scripts/verify-group-governance.mjs` — 36/36
- `node scripts/verify-group-creation.mjs` — 34/34
- `npm run smoke` — 785/785
- `verify-hubs.mjs` 29/29, `verify-community-platform.mjs` 96/96
- `npm run build` — imefaulu (5.98s)

## Haijakamilika (usiripoti kama imekamilika)

- Hakuna skana ya picha/video/sauti/malware.
- Hakuna ulinzi wa picha za skrini. Usiandike hivyo.
- Hosted 043 na 044 hazijawekwa.
- Idhini inatekeleza kitendo kimoja tu (`group.members.remove`).
- Change preview/rollback ya UI ni orodha ya matoleo, si diff inayorudisha hali.
- Disputes hazina uhifadhi wa ushahidi tofauti na muhtasari.
- Emergency UI haionyeshi tofauti ya “kesi imefunguliwa” dhidi ya “ufikiaji umethibitishwa” kwa kina cha workflow.
- Community independence: hakuna njia inayokopi roles za Jumuiya kuwa roles za Kikundi. Hilo ni kwa kutokuwepo kwa njia, si kwa jaribio la hosted.
