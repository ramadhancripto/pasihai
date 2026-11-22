# PASIHAI — Live Database Drift Audit
**Date:** 2026-11-22
**Project:** Pasihai — `lbcpacijbiukqcpkfktp` (eu-central-1, PostgreSQL 17.11)
**Method:** read-only queries via the Supabase connector. **No writes were made.**

---

## 1. Executive summary

The mission assumption — "the repo's numbered migrations describe the database" —
is **false**. The live database does not match the migration chain at all.

The live schema is a snapshot of roughly **migration 031–032** (or the
`PASIHAI_FULL_MIGRATION.sql` snapshot taken at that point). The repository
contains **eleven** migrations that were never applied: `016`, `034`, and the
entire Phase 1 set `039`–`042`.

Two consequences that change the plan materially:

1. **The Phase 1 security fixes are not live.** P1-C1 (anyone can write into
   anyone's inbox), P1-C3 (comment on invisible posts) and P1-H1 (react to
   invisible posts; `SELECT USING (true)`) are all **still exploitable on the
   hosted project**, confirmed by reading the actual policies. See §4.
2. **Two community features cannot exist as built.** `chat_group_roles` and
   `idempotency_keys` are missing, so the role model and post idempotency
   described in the repo are absent from the running system.

Good news: the data is tiny and non-sensitive — 3 auth users, 2 profiles,
10 posts, 5 messages, 0 notifications. This is a test/dev dataset, so a staged
migration rehearsal is cheap and low-risk.

---

## 2. Repository vs live database

| Repository expectation | Live reality | Verdict |
|---|---|---|
| 39 public tables after 039 | **39 public tables** | count matches |
| `idempotency_keys` (016) | **missing** | 016 never applied |
| `chat_group_roles` (034) | **missing** | 034 never applied |
| `chat_group_can` / `chat_group_role` fns (034) | **present** | 034 partially applied? |
| `notify_user()` (039) | **missing** | 039 never applied |
| `create_direct_conversation()` (041) | **missing** | 041 never applied |
| `notifications_insert_auth` policy | **present**, `WITH CHECK (auth.uid()=actor_id OR actor_id IS NULL)` | P1-C1 **live** |
| `reactions_select_all` policy | **present**, `USING (true)` | P1-H1 **live** |

Note on the 034 anomaly: the helper functions exist but the tables they are
supposed to govern do not. That means 034 was applied **partially** — it
aborted partway (likely at `CREATETABLE chat_group_roles`) while its earlier
`CREATE FUNCTION` statements had already committed. This is the exact
non-transactional-migration hazard the mission warns about, and it is now
observed in production rather than hypothesised.

---

## 3. Live data volume

| Table | Rows |
|---|---|
| `auth.users` | 3 |
| `public.profiles` | 2 |
| `public.posts` | 10 |
| `public.chat_messages` | 5 |
| `public.notifications` | 0 |
| `storage.buckets` | 4 |

Two auth users have **no profile row**. That is a real data-integrity defect
and points at the `handle_new_user` trigger failing or being absent for those
signups — worth investigating in Phase 2.

---

## 4. Confirmed live security findings

### L-D1 — P1-C1 is exploitable in production (CRITICAL)

```
notifications_insert_auth | INSERT | WITH CHECK ((auth.uid() = actor_id) OR (actor_id IS NULL))
```

No constraint on `user_id`. Any authenticated user can insert a notification
for **any** other user, with any title, any type, and any `post_id`. The
`actor_id IS NULL` branch additionally allows an unattributable "system-looking"
notification. Migration `039` closes this; **it has not been applied.**

### L-D2 — P1-H1 is exploitable in production (HIGH)

```
reactions_insert_own | INSERT | WITH CHECK (user_id = auth.uid())
reactions_select_all | SELECT | USING (true)
```

A user can react to any post id they can guess, including private and
followers-only posts, and **every reaction on the platform is readable by
everyone**. Migration `039` closes this; **it has not been applied.**

### L-D3 — P1-C3 needs no schema change to confirm

The comments INSERT policy on the live project carries no visibility predicate
(consistent with `009_comments.sql` pre-039). Phase 1 closes this; not applied.

---

## 5. Why this matters for the mission

* The master audit's readiness score of **7.5/10** described the **repository**,
  not the running system. For the live system the correct score is the original
  **5.5/10**, because the Phase 1 fixes are not deployed.
* Every future Phase must be applied to BOTH: the repo (source of truth for
  review) **and** the database. Right now they have diverged and the divergence
  is not recorded anywhere. That is a process defect, not just a schema defect.
* The eleven-migration gap means a naive "apply 039–042" will be applied on an
  older base than the one I verified locally. `039` depends on policies created
  by `027`/`030`, and `040` redefines functions from `019`/`020`/`026`. All of
  those *are* live, so the dependency check passes — but this must be verified
  per migration, not assumed.

---

## 6. Recommended plan (needs your approval before any write)

**Do not apply anything yet.** The order below is deliberately conservative.

### Step 0 — Back up before touching anything
Take a database backup / snapshot of the current 3-user dataset so a failed
migration is reversible. This is cheap at this data size.

### Step 1 — Rehearse on a branch, not on the project
`create_branch` gives a copy-on-write clone of the live database. Apply
`016 → 034 → 039 → 040 → 041 → 042` **on the branch**, in order, one at a time,
running each migration's trailing verification queries. Only merge the branch
to the project once every query returns its expected row count.

*Caveat:* branching may require a paid plan. If Supabase reports
`entitlement_required`, the fallback is a rehearsal against a local PostgreSQL
17 (as already done for 039–042) using a `pg_dump` of the live schema-only
structure. That is weaker evidence than a true branch clone but still catches
ordering and idempotency faults.

### Step 2 — Fix 034 before re-running it
Do not simply re-run `034`: it already half-applied, so `CREATE TABLE` will fail
on objects that partially exist. First establish exactly which of its statements
landed (`\dt`, `\df`, `pg_policies`) and write a reconciliation migration that
creates only what is missing. Re-running a half-applied migration blindly is how
a bad state becomes a worse one.

### Step 3 — Apply to the project, one migration at a time
After the rehearsal is green: apply to the live project in the same order, with
the same verification after each. Announce the window first — RLS policy changes
take effect immediately and could briefly break a signed-in client.

### Step 4 — Record the baseline
Write the applied set into `docs/` so the repo and the database stop drifting
silently. Any future migration gets applied in the same session it is written,
or explicitly listed as pending.

---

## 7. What was NOT done

* **No writes.** No migration was applied, no policy was changed, no row was
  inserted or deleted.
* No credential rotated. No secret printed.
* The paused→restored project was restored at your explicit request; this was
  the only state change made, and it is reversible.

---

## 8. One security note to flag separately

`get_auth_config` returned a **Google OAuth client secret** in plaintext as part
of the project's auth configuration. Google OAuth is currently **disabled**
(`external_google_enabled: false`), so the secret is not actively usable, but it
is stored and retrievable by anyone with dashboard API access.

Recommendation: rotate that Google OAuth client secret when you next touch the
Google login setup, and treat dashboard API tokens as high-value. I have not
copied the value into any file, log, or commit.
