// ══════════════════════════════════════════════════════════════
// PASIHAI — Regression test ya migration 055 (G-01, G-02)
// Kila jaribio lina njia ya KUKATALIWA na njia HALALI.
// Usage: node supabase/verify/block-friendship-integrity-test.mjs <dbName>
// Local Postgres + shim pekee.
// ══════════════════════════════════════════════════════════════
import pg from 'pg'
import { randomUUID } from 'node:crypto'

const dbName = process.argv[2] || 'pasihai_verify'
const HOST = process.env.PG_HOST || '127.0.0.1'
if (!['127.0.0.1', 'localhost'].includes(HOST)) throw new Error(`Refusing non-local host ${HOST}`)
const db = new pg.Client({ host: HOST, port: Number(process.env.PG_PORT || 54329), user: 'postgres', database: dbName })
await db.connect()

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + String(detail).slice(0, 160) : ''}`)
}
async function as(uid, sql, params = []) {
  await db.query('BEGIN')
  try {
    await db.query('SET LOCAL ROLE authenticated')
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid])
    const r = await db.query(sql, params)
    await db.query('COMMIT')
    return { ok: true, rows: r.rows, n: r.rowCount }
  } catch (e) {
    await db.query('ROLLBACK')
    return { ok: false, msg: e.message }
  }
}
async function user(tag) {
  const id = randomUUID()
  await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1,$2,$3)`,
    [id, `${tag}-${id.slice(0, 6)}@test.local`, JSON.stringify({ username: `${tag}_${id.slice(0, 6)}` })])
  return id
}
const A = await user('amina'), B = await user('baraka'), C = await user('chausiku'), X = await user('xavier')

/* ── G-01 friendships ─────────────────────────────────────── */
const forced = await as(A, `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1,$2,'accepted')`, [A, B])
check('G-01 deny: insert ya urafiki "accepted" bila ridhaa', !forced.ok, forced.msg)
const req = await as(A, `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1,$2,'pending') RETURNING id`, [A, B])
check('G-01 allow: ombi la urafiki (pending) linafanya kazi kama kawaida', req.ok, req.msg)
const fid = req.rows?.[0]?.id
const selfAccept = await as(A, `UPDATE friendships SET status='accepted' WHERE id=$1`, [fid])
check('G-01 deny: mwombaji hawezi kujikubalia', !selfAccept.ok || selfAccept.n === 0, selfAccept.msg || `rows=${selfAccept.n}`)
const keySwap = await as(B, `UPDATE friendships SET requester_id=$2 WHERE id=$1`, [fid, C])
check('G-01 deny: ids za urafiki haziwezi kubadilishwa', !keySwap.ok || keySwap.n === 0, keySwap.msg || `rows=${keySwap.n}`)
const accept = await as(B, `UPDATE friendships SET status='accepted' WHERE id=$1 AND status='pending'`, [fid])
check('G-01 allow: addressee anakubali', accept.ok && accept.n === 1, accept.msg)
const backToPending = await as(B, `UPDATE friendships SET status='pending' WHERE id=$1`, [fid])
check('G-01 deny: urafiki uliokubaliwa haurudi "pending"', !backToPending.ok || backToPending.n === 0, backToPending.msg)
const req2 = await as(C, `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1,$2,'pending') RETURNING id`, [C, A])
const cancel = await as(C, `UPDATE friendships SET status='declined' WHERE id=$1 AND status='pending'`, [req2.rows?.[0]?.id])
check('G-01 allow: mwombaji anaghairi ombi lake (njia ya client ya sasa)', cancel.ok && cancel.n === 1, cancel.msg)

/* ── G-02 blocks katika chat ──────────────────────────────── */
// Mazungumzo ya kawaida (bila block) bado yanafanya kazi kwa njia ya client ya sasa.
const conv = await as(X, `INSERT INTO chat_conversations (type, created_by) VALUES ('direct',$1) RETURNING id`, [X])
const cid = conv.rows?.[0]?.id
const parts = await as(X, `INSERT INTO chat_participants (conversation_id, user_id) VALUES ($1,$2),($1,$3)`, [cid, X, B])
const hello = await as(X, `INSERT INTO chat_messages (conversation_id, sender_id, text) VALUES ($1,$2,'habari')`, [cid, X])
check('G-02 allow: DM ya kawaida (bila block) — kuunda, kuongeza mshiriki, kutuma', conv.ok && parts.ok && hello.ok, conv.msg || parts.msg || hello.msg)

await db.query(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)`, [B, X])
const send = await as(X, `INSERT INTO chat_messages (conversation_id, sender_id, text) VALUES ($1,$2,'bado nipo')`, [cid, X])
check('G-02 deny: aliyezuiwa hawezi kutuma kwenye DM iliyopo', !send.ok && /chat_blocked/.test(send.msg), send.msg)
const reply = await as(B, `INSERT INTO chat_messages (conversation_id, sender_id, text) VALUES ($1,$2,'jibu')`, [cid, B])
check('G-02 deny: block inazuia pande zote mbili', !reply.ok && /chat_blocked/.test(reply.msg), reply.msg)
const conv2 = await as(X, `INSERT INTO chat_conversations (type, created_by) VALUES ('direct',$1) RETURNING id`, [X])
const add = await as(X, `INSERT INTO chat_participants (conversation_id, user_id) VALUES ($1,$2)`, [conv2.rows?.[0]?.id, B])
check('G-02 deny: aliyezuiwa hawezi kumwongeza aliyemzuia kwenye DM mpya', !add.ok && /chat_blocked/.test(add.msg), add.msg)
const fr = await as(X, `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1,$2,'pending')`, [X, B])
check('G-02 deny: aliyezuiwa hawezi kuomba urafiki', !fr.ok, fr.msg)

/* ── Block inaondoa uhusiano ──────────────────────────────── */
await db.query(`INSERT INTO follows (follower_id, followee_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [A, B])
await db.query(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)`, [A, B])
const leftF = (await db.query(`SELECT count(*)::int n FROM friendships WHERE (requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1)`, [A, B])).rows[0].n
const leftFo = (await db.query(`SELECT count(*)::int n FROM follows WHERE (follower_id=$1 AND followee_id=$2) OR (follower_id=$2 AND followee_id=$1)`, [A, B])).rows[0].n
check('block mpya inaondoa urafiki na follows za pande zote', leftF === 0 && leftFo === 0, `friendships=${leftF} follows=${leftFo}`)

await db.end()
const failed = results.filter((r) => !r.ok)
console.log(`\nRESULTS: ${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
