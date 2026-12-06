// Phase 0.5 security gate — space_posts RLS hardening verification.
// F1: INSERT attach must be author-owned + community-context + no cross-space reattach.
// F2: SELECT join rows must not leak existence of posts the user cannot see (can_see_post).
//
// Usage: node space-posts-security-test.mjs [dbName] [--expect=legacy|hardened]
//   legacy   → proves the vulnerabilities exist (run BEFORE migration 041).
//   hardened → proves the hardened policies enforce allow+deny (run AFTER 041).
// Only ever points at the local Postgres on 127.0.0.1:54329 (never a hosted project).
import pg from 'pg';

const args = process.argv.slice(2);
const dbName = args.find((a) => !a.startsWith('--')) || 'pasihai_fresh';
const modeArg = args.find((a) => a.startsWith('--expect=')) || '--expect=hardened';
const MODE = modeArg.split('=')[1];
if (!['legacy', 'hardened'].includes(MODE)) {
  console.error(`Unknown mode: ${MODE} (use --expect=legacy|hardened)`);
  process.exit(2);
}
const HOST = process.env.PG_HOST || '127.0.0.1';
if (!['127.0.0.1', 'localhost'].includes(HOST)) {
  throw new Error(`Refusing to run security harness against non-local host "${HOST}"`);
}
const PORT = Number(process.env.PG_PORT || 54329);

// ── Personas & fixtures (stable UUIDs) ───────────────────────────────────────
const U = {
  visitor: '11111111-1111-4111-8111-111111111111',
  pending: '22222222-2222-4222-8222-222222222222',
  member: '33333333-3333-4333-8333-333333333333',
  owner: '44444444-4444-4444-8444-444444444444',
  admin: '45454545-4545-4545-8455-454545454545',
  moderator: '46464646-4646-4646-8466-464646464646',
  suspended: '50505050-5050-4505-8505-505050505050',
  outsider: '60606060-6060-4606-8606-606060606060',
};
const SPACE_C1 = 'c1000000-0000-4000-8000-000000000001'; // public community (primary)
const SPACE_C1PRIV = 'c1000000-0000-4000-8000-000000000002'; // private community
const SPACE_C2 = 'c2000000-0000-4000-8000-000000000002'; // outsider's community
const P = {
  pub: 'a1000000-0000-4000-8000-000000000001', // public, author=member   → c1
  other: 'a1000000-0000-4000-8000-000000000002', // public, author=owner    → c1
  privOther: 'a1000000-0000-4000-8000-000000000003', // PRIVATE, author=owner  → c1 (F2 leak target)
  own: 'a1000000-0000-4000-8000-000000000004', // PRIVATE, author=member → c1 (author sees own)
  followers: 'a1000000-0000-4000-8000-000000000005', // followers, author=owner → c1
  privC1priv: 'a1000000-0000-4000-8000-000000000006', // public, author=owner   → c1priv (member allowed)
  visitorFresh: 'a1000000-0000-4000-8000-000000000010', // unlinked, author=visitor
  pendingFresh: 'a1000000-0000-4000-8000-000000000011', // unlinked, author=pending
  memberFresh: 'a1000000-0000-4000-8000-000000000012', // unlinked, author=member
  ownerFresh: 'a1000000-0000-4000-8000-000000000013', // unlinked, author=owner
  suspendedFresh: 'a1000000-0000-4000-8000-000000000014', // unlinked, author=suspended
  outsiderFresh: 'a1000000-0000-4000-8000-000000000015', // unlinked, author=outsider
  memberPrivFresh: 'a1000000-0000-4000-8000-000000000016', // unlinked, author=member (for c1priv attempt)
  otherCommunity: 'a1000000-0000-4000-8000-000000000020', // linked c2, author=outsider (reattach target)
  ownerStranger: 'a1000000-0000-4000-8000-000000000021', // unlinked, author=owner (F1 attack target)
  memberStranger: 'a1000000-0000-4000-8000-000000000022', // unlinked, author=member (F1 attack target)
};
const C1_LINKED = [P.pub, P.other, P.privOther, P.own, P.followers];

const db = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: dbName });
await db.connect();

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

async function asUser(uid, fn, { role = 'authenticated' } = {}) {
  try {
    await db.query('BEGIN');
    await db.query(`SET LOCAL ROLE ${role}`);
    if (uid) await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    const r = await fn();
    await db.query('ROLLBACK');
    return r;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

// INSERT attempt helper: returns 'allow' | 'deny:<msg>'
async function tryInsert(uid, spaceId, postId) {
  try {
    await asUser(uid, () =>
      db.query(`INSERT INTO space_posts (space_id, post_id) VALUES ($1, $2)`, [spaceId, postId]),
    );
    return 'allow';
  } catch (e) {
    return `deny:${e.message}`;
  }
}

// SELECT the set of c1 join-row post_ids visible to the persona.
async function visibleC1(uid, role = 'authenticated') {
  const r = await asUser(
    uid,
    () => db.query(`SELECT post_id FROM space_posts WHERE space_id = $1`, [SPACE_C1]),
    { role },
  );
  return r.rows.map((x) => x.post_id).sort();
}

const eqSet = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// ── Setup (superuser — RLS does not apply to postgres) ───────────────────────
try {
  for (const [name, id] of Object.entries(U)) {
    await db.query(
      `INSERT INTO auth.users (id, email) VALUES ($1, $2)
       ON CONFLICT (id) DO NOTHING`,
      [id, `${name}@phase05.test`],
    );
  }
  const mkSpace = async (id, slug, name, visibility, creator) => {
    await db.query(
      `INSERT INTO spaces (id, name, slug, type, creator_id, visibility)
       VALUES ($1, $2, $3, 'community', $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [id, name, slug, creator, visibility],
    );
  };
  await mkSpace(SPACE_C1, 'phase05-c1', 'Phase05 C1', 'public', U.owner);
  await mkSpace(SPACE_C1PRIV, 'phase05-c1priv', 'Phase05 C1 Priv', 'private', U.owner);
  await mkSpace(SPACE_C2, 'phase05-c2', 'Phase05 C2', 'public', U.outsider);
  const mkMember = async (space, user, role, status) => {
    await db.query(
      `INSERT INTO space_members (space_id, user_id, role, status)
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [space, user, role, status],
    );
  };
  await mkMember(SPACE_C1, U.owner, 'owner', 'active');
  await mkMember(SPACE_C1, U.admin, 'admin', 'active');
  await mkMember(SPACE_C1, U.moderator, 'moderator', 'active');
  await mkMember(SPACE_C1, U.member, 'member', 'active');
  await mkMember(SPACE_C1, U.pending, 'member', 'pending');
  await mkMember(SPACE_C1, U.suspended, 'member', 'banned');
  await mkMember(SPACE_C1PRIV, U.member, 'member', 'active');
  await mkMember(SPACE_C2, U.outsider, 'member', 'active');

  const mkPost = async (id, author, visibility) => {
    await db.query(
      `INSERT INTO posts (id, author_id, kind, text, visibility)
       VALUES ($1, $2, 'text', $3, $4) ON CONFLICT (id) DO NOTHING`,
      [id, author, `phase05 ${visibility}`, visibility],
    );
  };
  await mkPost(P.pub, U.member, 'public');
  await mkPost(P.other, U.owner, 'public');
  await mkPost(P.privOther, U.owner, 'private');
  await mkPost(P.own, U.member, 'private');
  await mkPost(P.followers, U.owner, 'followers');
  await mkPost(P.privC1priv, U.owner, 'public');
  await mkPost(P.visitorFresh, U.visitor, 'public');
  await mkPost(P.pendingFresh, U.pending, 'public');
  await mkPost(P.memberFresh, U.member, 'public');
  await mkPost(P.ownerFresh, U.owner, 'public');
  await mkPost(P.suspendedFresh, U.suspended, 'public');
  await mkPost(P.outsiderFresh, U.outsider, 'public');
  await mkPost(P.memberPrivFresh, U.member, 'public');
  await mkPost(P.otherCommunity, U.outsider, 'public');
  await mkPost(P.ownerStranger, U.owner, 'public');
  await mkPost(P.memberStranger, U.member, 'public');

  const mkLink = async (space, post) => {
    await db.query(
      `INSERT INTO space_posts (space_id, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [space, post],
    );
  };
  for (const p of [P.pub, P.other, P.privOther, P.own, P.followers]) await mkLink(SPACE_C1, p);
  await mkLink(SPACE_C1PRIV, P.privC1priv);
  await mkLink(SPACE_C2, P.otherCommunity);
  console.log('fixtures: OK\n');
} catch (e) {
  console.error('fixture setup failed:', e.message);
  process.exit(2);
}

// ── F1: INSERT attach matrix ─────────────────────────────────────────────────
// expected[mode] = 'allow' | 'deny' — legacy documents the vulnerability,
// hardened documents the post-041 contract.
const insertCases = [
  // Legit workflow that must keep working in BOTH modes (author links own post).
  ['member links OWN post → allow', U.member, P.memberFresh, SPACE_C1, 'allow', 'allow'],
  ['owner links OWN post → allow', U.owner, P.ownerFresh, SPACE_C1, 'allow', 'allow'],
  // Community context + membership: denied in both modes.
  ['visitor (no membership) attach → deny', U.visitor, P.visitorFresh, SPACE_C1, 'deny', 'deny'],
  ['pending member attach → deny', U.pending, P.pendingFresh, SPACE_C1, 'deny', 'deny'],
  ['suspended member attach → deny', U.suspended, P.suspendedFresh, SPACE_C1, 'deny', 'deny'],
  ['outsider attach into c1 → deny (community context)', U.outsider, P.outsiderFresh, SPACE_C1, 'deny', 'deny'],
  ['member attach into private c1priv (owner is NOT a member) → deny', U.owner, P.ownerFresh, SPACE_C1PRIV, 'deny', 'deny'],
  // F1 vulnerability: attaching ANOTHER user's post (target is unlinked).
  ['F1 member attaches OWNER\'s post', U.member, P.ownerStranger, SPACE_C1, 'allow', 'deny'],
  ['F1 owner attaches MEMBER\'s post', U.owner, P.memberStranger, SPACE_C1, 'allow', 'deny'],
  ['F1 admin attaches OWNER\'s post', U.admin, P.ownerStranger, SPACE_C1, 'allow', 'deny'],
  ['F1 moderator attaches OWNER\'s post', U.moderator, P.ownerStranger, SPACE_C1, 'allow', 'deny'],
  // F1b: cross-space re-attachment (double community membership of one post).
  ['F1 member re-attaches post already in c2 → c1', U.member, P.otherCommunity, SPACE_C1, 'allow', 'deny'],
];

console.log(`── F1 INSERT matrix (expect=${MODE}) ──`);
for (const [name, uid, post, space, legacyExp, hardExp] of insertCases) {
  const expected = MODE === 'legacy' ? legacyExp : hardExp;
  const res = await tryInsert(uid, space, post);
  const got = res.startsWith('allow') ? 'allow' : 'deny';
  check(`${name} → ${expected}`, got === expected, `got=${got} ${res.startsWith('deny') ? res.slice(5, 140) : ''}`);
}

// ── F2: SELECT join-row visibility (existence concealment) ───────────────────
console.log(`\n── F2 SELECT matrix (expect=${MODE}) ──`);
const fullC1 = [...C1_LINKED].sort();
// hardened expectations: only rows whose post satisfies can_see_post(persona).
const hardVis = {
  [U.visitor]: [P.pub, P.other].sort(),
  [U.pending]: [P.pub, P.other].sort(),
  [U.member]: [P.pub, P.other, P.own].sort(),
  [U.owner]: [P.pub, P.other, P.privOther, P.followers].sort(),
  [U.admin]: [P.pub, P.other].sort(),
  [U.moderator]: [P.pub, P.other].sort(),
  [U.suspended]: [P.pub, P.other].sort(),
  [U.outsider]: [P.pub, P.other].sort(),
};
const selectCases = [
  ['visitor', U.visitor, 'authenticated'],
  ['pending member', U.pending, 'authenticated'],
  ['active member', U.member, 'authenticated'],
  ['owner', U.owner, 'authenticated'],
  ['admin', U.admin, 'authenticated'],
  ['moderator', U.moderator, 'authenticated'],
  ['suspended member', U.suspended, 'authenticated'],
  ['outsider (other community)', U.outsider, 'authenticated'],
  ['anon (unauthenticated)', null, 'anon'],
];
for (const [label, uid, role] of selectCases) {
  const got = await visibleC1(uid, role);
  // hardened: anon has NO readable rows on `posts` (posts policies are TO
  // authenticated), so the join must conceal everything — no functional loss
  // since unauthenticated clients cannot read posts content in any mode.
  const expected = MODE === 'legacy'
    ? fullC1
    : role === 'anon' ? [] : (hardVis[uid] ?? [P.pub, P.other].sort());
  check(`${label} sees ${expected.length} c1 join rows`, eqSet(got, expected),
    `got=[${got.join(',')}] want=[${expected.join(',')}]`);
}

// Direct record access to a restricted post (posts RLS baseline — must hold in BOTH modes).
console.log(`\n── F2 direct record access (posts RLS baseline) ──`);
for (const [label, uid] of [['visitor', U.visitor], ['pending member', U.pending], ['outsider', U.outsider]]) {
  const r = await asUser(uid, () => db.query(`SELECT id FROM posts WHERE id = $1`, [P.privOther]));
  check(`${label} cannot SELECT owner's private post directly`, r.rowCount === 0, `rows=${r.rowCount}`);
}
{
  const r = await asUser(U.member, () => db.query(`SELECT id FROM posts WHERE id = $1`, [P.own]));
  check(`member CAN SELECT own private post directly`, r.rowCount === 1, `rows=${r.rowCount}`);
}

// Private community space gate (must hold in BOTH modes — no regression).
console.log(`\n── private community gate (c1priv) ──`);
for (const [label, uid] of [['visitor', U.visitor], ['pending member', U.pending], ['suspended', U.suspended], ['outsider', U.outsider]]) {
  const r = await asUser(uid, () => db.query(`SELECT post_id FROM space_posts WHERE space_id = $1`, [SPACE_C1PRIV]));
  check(`${label} cannot see private c1priv join rows`, r.rowCount === 0, `rows=${r.rowCount}`);
}
{
  const r = await asUser(U.member, () => db.query(`SELECT post_id FROM space_posts WHERE space_id = $1`, [SPACE_C1PRIV]));
  check(`active c1priv member CAN see c1priv join row`, r.rowCount === 1, `rows=${r.rowCount}`);
}

// Indirect relationship query: count must follow the same visibility rules.
console.log(`\n── indirect relationship query (count) ──`);
{
  const r = await asUser(U.visitor, () => db.query(`SELECT count(*)::int AS n FROM space_posts WHERE space_id = $1`, [SPACE_C1]));
  const want = MODE === 'legacy' ? 5 : 2;
  check(`visitor count on c1 = ${want}`, r.rows[0].n === want, `n=${r.rows[0].n}`);
}
{
  const r = await asUser(U.member, () => db.query(`SELECT count(*)::int AS n FROM space_posts WHERE space_id = $1`, [SPACE_C1]));
  const want = MODE === 'legacy' ? 5 : 3;
  check(`member count on c1 = ${want}`, r.rows[0].n === want, `n=${r.rows[0].n}`);
}

console.log(`\nspace-posts security (${MODE}): ${pass}/${pass + fail} passed`);
await db.end();
process.exit(fail === 0 ? 0 : 1);
