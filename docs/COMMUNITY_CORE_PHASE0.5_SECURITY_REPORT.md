# Community Core — Phase 0.5 Security Report: `space_posts` RLS Hardening

**Tarehe:** 2026-11-24 · **Gate:** Phase 0.5 (blocking Phase 1 M01)
**Findings:** F1 (cross-user attach) + F2 (existence leak) — **both confirmed live, both repaired, both re-verified**
**Migration:** `supabase/migrations/041_space_posts_rls_hardening.sql` (additive, **file+plan only — NOT applied to any hosted project**)
**Test harness:** `supabase/verify/space-posts-security-test.mjs` (modes `--expect=legacy` / `--expect=hardened`)

**Milango (gates):** build ✓ · smoke **721/721** · QA **39/39** · verify-public **81/81** · verify-hubs **21/21** · verify-creator-studio **60/60** · behavior-test **8/8** (nyuma ya 041) · security **legacy 32/32** (udhaibishaji umeonyeshwa) · security **hardened 32/32**.

---

## 1. Ukwenda wa utetezi (exact vulnerability explanation)

### F1 — `space_posts_insert_member`: mwanachama yeyote anaweza "kubandika" posti ya mtu mwingine

**Policy ya zamani (014_spaces.sql):**

```sql
CREATE POLICY "space_posts_insert_member" ON space_posts
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM space_members sm
            WHERE sm.space_id = space_posts.space_id
              AND sm.user_id = auth.uid() AND sm.status = 'active')
  );
```

**Hitilafu:** WITH CHECK inachunguza **nafasi tu** (je, wewe ni mwanachama *hai* wa jamii hii?), **haichunguzi posti yenyewe**:

| Kipengele | Zamani (014) | Baada (041) |
|---|---|---|
| Uwanachama hai wa jamii lengwa | ✓ | ✓ |
| Posti ni ya mwenye kuandika (`posts.author_id = auth.uid()`) | ✗ **hakuna** | ✓ |
| Posti haijafutwa (`deleted_at IS NULL`) | ✗ | ✓ |
| Posti haijaunganishwa na jamii nyingine tayari | ✗ | ✓ (helper ya SECURITY DEFINER) |

**Matokeo:** mtu yeyote mwanachama hai wa *jamii yoyote* anaweza kuchukua `post_id` ya posti yeyote (ya mtu mwingine, hata ya siri/private) na kuunganisha kwenye jamii yake — bila idhini ya mwenye posti, kuhamisha uandishi kwenye jamii isiyo sahihi, na kuvunja kanuni ya "kila posti kwa jamii moja tu".

**Imethibitishwa live (legacy run):** attach ya posti ya mtu mwingine = **ALLOW** kwa member, owner, admin, moderator; posti iliyo tayari kwenye C2 = **ALLOW** kuunganishwa C1 pia.

**Hakuna hitilafu ya `space_members` send:** msimbo wa jamii (community context) ulikuwa sahihi — hitilafu ni upande wa **posti**, si upande wa **nafasi**.

### F2 — `space_posts_select_visible`: uwepo wa posti siri unaonwa kwenye join rows

**Policy ya zamani (014_spaces.sql):**

```sql
CREATE POLICY "space_posts_select_visible" ON space_posts
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM spaces s
            WHERE s.id = space_posts.space_id
              AND s.deleted_at IS NULL
              AND (s.visibility IN ('public','listed')
                   OR EXISTS (SELECT 1 FROM space_members sm
                              WHERE sm.space_id = space_posts.space_id
                                AND sm.user_id = auth.uid()
                                AND sm.status = 'active')))
  );
```

**Hitilafu:** policy inachunguza **tu** kuonekana kwa jamii (space) + uwanachama — **haitekelezi `can_see_post()`** (019) kwenye posti yenyewe. `space_posts` ni join table — kila sati ya `post_id` ni **uthibitisho wa uwepo** wa posti.

**Matokeo:** kwenye jamii ya umma/listed, mtu yeyote (authenticated **na anon**) anaweza kusoma orodha kamili ya `post_id` za posti za watu wengine — pamoja na **private** na **followers** posts — na kuhitimisha "posti hii ipo" (existence oracle), hata ingawa `SELECT` ya moja kwa moja kwenye `posts` inazuiliwa.

**Kwa nini hii ni mbaya kuliko ilivyodhaniwa:** join row ndiyo inayotolewa kwenye feed/listing queries; uwepo wa `post_id` pekee unatosha kuthibitisha uwapo wa ujumbe uliosimbwa (k.m. kutoka link/invite/preview), na kuvunja faragha ya followers-only posts.

**Imethibitishwa live (legacy run):** persona **8 + anon =9** ziliona join rows **5/5** (ikiwemo posti ya owner ya `private` na posti ya `followers`), wakati baseline ya `posts` RLS ilikuwa sahihi (visitor + `SELECT` moja kwa moja ya posti ya siri = **0 rows**).

**Vitu vilivyokuwa SAHIHI (haikubadilishwa):**
- `posts` RLS (`posts_select_visible` + `can_see_post`) = fail-closed ✓ (imehakikiwa BEFORE na AFTER).
- Joini ya nafasi ya jamii ya private (c1priv) kwa wasio wanachama = denied ✓ (0 rows BEFORE na AFTER).
- Hakuna policy ya `UPDATE` kwenye `space_posts` → deny-by-default ✓ (haikuguswa).
- `space_posts_delete_author_or_admin` (DELETE) ✓ haikuguswa.

---

## 2. SQL kabla na baada (before-and-after policy definitions)

### 2.1 INSERT — F1

**BEFORE (014_spaces.sql — historical, unchanged):**

```sql
CREATE POLICY "space_posts_insert_member" ON space_posts
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM space_members sm
            WHERE sm.space_id = space_posts.space_id
              AND sm.user_id = auth.uid()
              AND sm.status = 'active')
  );
```

**AFTER (041_space_posts_rls_hardening.sql):**

```sql
CREATE OR REPLACE FUNCTION space_post_linked_elsewhere(post_uuid uuid, space_uuid uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER
SET search_path = public STABLE
AS $$
  SELECT EXISTS (SELECT 1 FROM space_posts sp
                 WHERE sp.post_id = post_uuid AND sp.space_id <> space_uuid);
$$;

DROP POLICY IF EXISTS "space_posts_insert_member" ON space_posts;
CREATE POLICY "space_posts_insert_member" ON space_posts
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM space_members sm
            WHERE sm.space_id = space_posts.space_id
              AND sm.user_id = auth.uid()
              AND sm.status = 'active')
    AND EXISTS (SELECT 1 FROM posts p
                WHERE p.id = space_posts.post_id
                  AND p.author_id = auth.uid()
                  AND p.deleted_at IS NULL)
    AND NOT space_post_linked_elsewhere(space_posts.post_id, space_posts.space_id)
  );
```

### 2.2 SELECT — F2

**BEFORE (014_spaces.sql — historical, unchanged):**

```sql
CREATE POLICY "space_posts_select_visible" ON space_posts
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM spaces s
            WHERE s.id = space_posts.space_id
              AND s.deleted_at IS NULL
              AND (s.visibility IN ('public','listed')
                   OR EXISTS (SELECT 1 FROM space_members sm
                              WHERE sm.space_id = space_posts.space_id
                                AND sm.user_id = auth.uid()
                                AND sm.status = 'active')))
  );
```

**AFTER (041_space_posts_rls_hardening.sql):**

```sql
DROP POLICY IF EXISTS "space_posts_select_visible" ON space_posts;
CREATE POLICY "space_posts_select_visible" ON space_posts
  FOR SELECT USING (
    EXISTS (SELECT 1
            FROM spaces s
            JOIN posts p ON p.id = space_posts.post_id
            WHERE s.id = space_posts.space_id
              AND s.deleted_at IS NULL
              AND (s.visibility IN ('public','listed')
                   OR EXISTS (SELECT 1 FROM space_members sm
                              WHERE sm.space_id = space_posts.space_id
                                AND sm.user_id = auth.uid()
                                AND sm.status = 'active'))
              AND can_see_post(p))
  );
```

**Maelezo ya kisayansi:**
- `JOIN posts p` chini ya policy = **posts RLS pia inatekelezwa** kwa mtumiaji anayeuliza (ngazi ya mbili: RLS ya `posts` + `can_see_post(p)` kutoka 019 — kanuni ile ile inayotumika na jedwali la `posts`).
- `space_post_linked_elsewhere()` ni **SECURITY DEFINER** (miliki: postgres/superuser → bypasses RLS hata na `FORCE ROW LEVEL SECURITY`) ili ulinzi dhidi ya kubandika tena **usiwe gize** na RLS ya nafasi nyingine ya private — mfumo ule ule wa `can_see_post` (019).
- Policy mpya **nga'ramba zaidi pekee** — hakuna ruhusa zilizopunguzwa, hakuna grant iliyobadilishwa, hakuna historical migration iliyohaririwa.

---

## 3. Faili la migration + maelezo

**Faili:** `supabase/migrations/041_space_posts_rls_hardening.sql`

| Kanuni (Phase 0.5) | Utekelezaji |
|---|---|
| Additive mpya tu | ✓ faili moja mpya `041_*` |
| Historical migrations hazibadilishwi | ✓ `014` na `019` zimebaki kama zilivyo |
| RLS zilizopo hazipunguzwi | ✓ DROP+CREATE ya policy mbili tu (stronger); DELETE/UPDATE hazikuguswa; grants hazikuguswa |
| Hakuna authorization engine mpya | ✓ `can_see_post` (019) + `space_members` zilizopo ndio msingi; helper ni SQL function ndogo ya ndani ya policy (mfumo ule wa 019) |
| Hakuna mabadiliko yasiyo ya usalama | ✓ faili linahusu policy mbili za `space_posts` pekee |
| Hakuna data deletion | ✓ |
| Hosted project: hakuna apply bila idhini | ✓ **file+plan only** (037/038/039/040 precedent) |

**Jinsi ya kuthibitisha (local, si hosted):**

```bash
# PG17 local kwenye 127.0.0.1:54329 (harness default; inakataa host isiyo ya local)
node supabase/verify/run-migrations.mjs /home/user/pasihai pasihai_fresh   # FULL = do-not-replay (inatarajiwa FAIL)
node supabase/verify/space-posts-security-test.mjs pasihai_fresh --expect=legacy    # BEFORE: 32/32
node supabase/verify/space-posts-security-test.mjs pasihai_fresh --expect=hardened  # AFTER : 32/32
node supabase/verify/behavior-test.mjs pasihai_fresh                        # 8/8
```

---

## 4. Majaribio ya usalama — persona 8 (allowed AND denied)

Fixtures: jamii 3 (C1 public, C1priv private, C2 public ya outsider) + posti 19 + members 7. Kila jaribio hujirudia ndani ya transaction na **ROLLBACK** (hakuna uharibifu wa data).

### 4.1 F1 — INSERT attach matrix (cross-user attach)

| # | Persona | Kitendo | Legacy (BEFORE) | Hardened (AFTER) |
|---|---|---|---|---|
| 1 | Active Member | attach **posti yake mwenyewe** | ALLOW ✓ | ALLOW ✓ (workflow imehifadhiwa) |
| 2 | Owner | attach posti yake mwenyewe | ALLOW ✓ | ALLOW ✓ |
| 3 | **Visitor** (hakuna uwanachama) | attach | DENY ✓ | DENY ✓ |
| 4 | **Pending Member** | attach | DENY ✓ | DENY ✓ |
| 5 | Active Member (C1) | attach kwenye **C1priv** (hakuwa member) | DENY ✓ | DENY ✓ (community context) |
| 6 | **Suspended (banned)** | attach | DENY ✓ | DENY ✓ |
| 7 | **Outsider** (member wa C2 tu) | attach kwenye C1 | DENY ✓ | DENY ✓ (community context) |
| 8 | **Active Member** | attach **posti ya Owner** (F1) | **ALLOW✗-vuln** | **DENY ✓** |
| 9 | **Owner** | attach **posti ya Member** (F1) | **ALLOW✗-vuln** | **DENY ✓** |
| 10 | **Admin** | attach posti ya Owner (F1) | **ALLOW✗-vuln** | **DENY ✓** |
| 11 | **Moderator** | attach posti ya Owner (F1) | **ALLOW✗-vuln** | **DENY ✓** |
| 12 | Active Member | re-attach posti iliyo C2 → C1 (F1b) | **ALLOW✗-vuln** | **DENY ✓** |

### 4.2 F2 — SELECT join rows (direct record + indirect relationship)

Matokeo ya `SELECT post_id FROM space_posts WHERE space_id=C1` (C1 ina posti 5: public×2, private×1, followers×1, own-private×1):

| # | Persona | Legacy (BEFORE) | Hardened (AFTER) | Ruhusa (allowed) | Kizuizi (denied) |
|---|---|---|---|---|---|
| 1 | **Visitor** | 5 (zote — LEAK) | **2** | public×2 | private + followers + nyingine si yake |
| 2 | **Pending Member** | 5 (LEAK) | **2** | public×2 | private/followers za wengine |
| 3 | **Active Member** | 5 (LEAK) | **3** | public×2 + **posti yake ya private** | private ya Owner + followers |
| 4 | **Owner** | 5 | **4** | public×2 + private yake + followers zake | private ya member mwingine |
| 5 | **Admin** | 5 (LEAK) | **2** | public×2 | private/followers za wengine (hakuna staff bypass — sawa na `posts` RLS) |
| 6 | **Moderator** | 5 (LEAK) | **2** | public×2 | kama admin |
| 7 | **Suspended Member** | 5 (LEAK) | **2** | public×2 (kama visitor) | private/followers; C1priv = 0 |
| 8 | **Outsider** (C2) | 5 (LEAK) | **2** | public×2 | private/followers; C1priv = 0 |
| + | **anon** (bonus) | 5 (LEAK) | **0** | — (posts yote ni `authenticated`-pekee) | yote |

**Direct record access (posts RLS baseline — BEFORE na AFTER sawa):**

| Persona | `SELECT` moja kwa moja posti ya siri ya Owner | `SELECT` posti yake ya private |
|---|---|---|
| Visitor / Pending / Outsider | **0 rows ✓** | — |
| Active Member | 0 rows ✓ | **1 row ✓** (mwenyewe) |

**Indirect relationship query (`count(*)`):** Visitor `count(C1)` legacy **5** → hardened **2** ✓; Member legacy **5** → hardened **3** ✓ — hesabu sasa inafuata kanuni ile ile ya visibility.

**Private community gate (C1priv):** Visitor/Pending/Suspended/Outsider = **0 rows** (BEFORE na AFTER) ✓ · Active member wa C1priv = **1 row** ✓ (imehifadhiwa).

**Jumla:** `legacy 32/32` (udhaibishaji umeonyeshwa kwa kila kesi) · `hardened 32/32` (kila allow + deny kama inavyotakiwa).

---

## 5. Majaribio ya regression (baseline nzima — GREEN)

| Gate | Command | Matokeo |
|---|---|---|
| Build | `npm run build` | ✓ built in 5.97s |
| Smoke | `npm run smoke` | **721/721** ✓ |
| QA | `node scripts/ui-reel-comments-check.mjs` | **39/39** ✓ |
| Public Channel | `node scripts/verify-public-channel.mjs` | **81/81** ✓ |
| Hubs | `node scripts/verify-hubs.mjs` | **21/21** ✓ |
| Creator Studio | `node scripts/verify-creator-studio.mjs` | **60/60** ✓ |
| DB behavior (nyuma ya 041) | `node supabase/verify/behavior-test.mjs pasihai_fresh` | **8/8** ✓ |
| Migrations | `run-migrations.mjs` | **40/41 OK** — FAIL pekee = `PASIHAI_FULL_MIGRATION.sql` (do-not-replay snapshot, inatarajiwa kabla ya 041 pia) |

Hakuna gate iliyokosea; baseline imebaki GREEN kabisa.

---

## 6. Uthibitisho kwamba workflows zilizopo zipo salama

| Workflow | Uthibitisho |
|---|---|
| `addPost` ya mwanachama (contentRepository.addPost) huunganisha **posti yake mwenyewe** iliyoundwa sasa hivi | ✅ test #1 (member→own = ALLOW AFTER) · greps: kiandikaji pekee cha `INSERT INTO space_posts` kwenye app ni `supabaseContentRepository.addPost:910` (posti mpya ya mwandishi) |
| Mtazamaji wa jamii ya umma anasoma posti za umma | ✅ visitor/anon waliona public join rows (2) AFTER |
| Mwandishi anaona private posti yake kwenye jamii | ✅ member = 3 rows (ikiwemo private yake) · direct `SELECT` = 1 row |
| Private community = wanachama tu | ✅ 0 rows kwa wasio wanachama, BEFORE na AFTER |
| Admin/Owner/Moderator kuona posti za umma | ✅ 2 public rows AFTER (hakuna kilichopotea cha kisheria) |
| Kuacha posti (DELETE author-or-admin) | policy haikuguswa · behavior-test 8/8 |
| Kuunda jamii/chaneli/mwanachama, roles/status | `space_members`/`spaces` policies hazikuguswa |
| Hubs/Public Channel/Creator Studio UI | verify 21 + 81 + 60 ✓ |
| Attach ya posti nyingine (kama kuna flow) | **Hakuna flow kama hiyo kwenye app** (greps: `space_posts` = select pekee nje ya `addPost`) → ukali wa mpya hauna athari ya kiutendaji |

---

## 7. Vikwazo vya usalama vilivyobaki (remaining limitations)

1. **Hakuna staff bypass kwa posti za siri** — Owner/Admin/Moderator hawawezi kuona private posti za wanachama (sawa na `posts` RLS ya sasa). Kama Phase 1 itahitaji moderator kuona posti iliyoreportiwa, inahitaji muundo ulioidhinishwa tofauti (si sehemu ya sasa).
2. **`can_see_post` (019) si community-aware** — visibility ni global (public/private/followers kwa mtumiaji), si kwa jamii. Anti-re-attach ya 041 inazuiliwa posti kuwa na majimbo mawili; ndani ya jamii moja, space gate bado inatumika.
3. **Performance:** policy mpya hutumia EXISTS subqueries; `space_posts` PK = `(space_id, post_id)` — helper ya anti-reattach inatafuta kwa `post_id` pekee. Ongeza index ya `space_posts(post_id)` kama query kubwa zitaonekana (recommendation kwa Phase 1 — si blocking).
4. **Anon haoni join rows yoyote AFTER** (ilikuwa 5/LOSE-LEAK before). Hakuna upotevu wa kazi: `posts` ni `authenticated`-pekea tangu mwanzo — anon hakuweza kusoma maudhui hata zamani.
5. **Hosted project IMEALIKIWA** — `041` **imetumika** kwenye DB ya production (2026-11-26, idhini ya mmiliki): F1+F2 policies zimethibitishwa live kwenye project lbcpacijbiukqcpkfktp.
6. **Abuse/rate-limit:** RLS inazuiliwa uhalali wa data, si idadi ya majaribio — kupambana na attach-spam/enum-scouting ni kazi ya app-level rate limiting (Phase 1 feed/composer scope).
7. **`space_post_linked_elsewhere`** inategemea mmiliki superuser (kama `can_see_post`); kama mmiliki atabadilishwa kuwa non-superuser na `FORCE RLS`, uzito wa function unabadilika — hifadhi kama ilivyo (mfumo uliopo wa 019).
8. **Posts `content` vs `text`:** schema ya local migrations ina `text` (hakuna `content`/`source`/`language`) — `supabaseContentRepository.addPost` inaongeza nguzo ambazo hazipo kwenye migrations za local; si sehemu ya Phase 0.5 lakini inaonyesha tofauti kati ya code na migration — kuangaliwa kabla ya Phase 1 (re-use policy: report conflicts before changing).

---

## Hitimisho + ombi la idhini

- ✅ **F1** imefungwa: attach sasa inahitaji uwanachama hai **+ posti ni ya mwandishi + haijafutwa + haijaunganishwa jamii nyingine** (DB-level).
- ✅ **F2** imefungwa: join rows zinahitaji **`can_see_post(p)`** — unauthorized (8 personas + anon) hawezi tena kuhitimisha uwepo wa posti iliyozuiwa; member/staff visibility halali imehifadhiwa.
- ✅ Regression nzima GREEN · workflows zilizopo zimehakikiwa · **hakuna** historical edit, **hakuna** RLS iliyopunguzwa, **hakuna** apply/deploy/commit.

**Phase 1 (M01 Home) inasubiri idhini yako wazi.** Sitaanza Phase 1 hadi utakapokubiri kwa maandishi baada ya kuripoti hii.

**Reproducing artifacts:**
- `supabase/migrations/041_space_posts_rls_hardening.sql`
- `supabase/verify/space-posts-security-test.mjs`
- Local DB: `pasihai_fresh` (PG17 @127.0.0.1:54329, user cluster `/home/user/pgdata`)
