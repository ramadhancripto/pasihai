// Hosted test: reuses A's existing public/private test fixture pair. Writes
// labeled comments, messages, and possibly a follow using confirmed accounts.
// Like and bookmark checks restore B's starting state on the test fixture.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import 'fake-indexeddb/auto'

const productionRef = 'lbcpacijbiukqcpkfktp'
const stagingMode = process.argv.includes('--staging')
const stagingRef = process.env.PASIHAI_STAGING_PROJECT_REF
if (stagingMode) {
  const key = process.env.PASIHAI_STAGING_PUBLISHABLE_KEY
  if (!/^[a-z0-9]{20}$/.test(stagingRef || '') || stagingRef === productionRef || !key?.startsWith('sb_publishable_')) {
    console.error('BLOCKED: staging requires a distinct project reference and its staging publishable key. No hosted requests made.')
    process.exit(2)
  }
  Object.assign(process.env, {
    VITE_SUPABASE_MODE: 'live', VITE_SUPABASE_URL: `https://${stagingRef}.supabase.co`, VITE_SUPABASE_PUBLISHABLE_KEY: key,
  })
}

const credentials = [
  { email: process.env.PASIHAI_TEST_EMAIL, password: process.env.PASIHAI_TEST_PASSWORD },
  { email: process.env.PASIHAI_TEST_B_EMAIL, password: process.env.PASIHAI_TEST_B_PASSWORD },
]
if (credentials.some(({ email, password }) => !email || !password)) {
  console.error('BLOCKED: configure PASIHAI_TEST_EMAIL, PASIHAI_TEST_PASSWORD, PASIHAI_TEST_B_EMAIL and PASIHAI_TEST_B_PASSWORD locally.')
  process.exit(2)
}

const reportDir = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'state'), 'PasiHai', 'verification')
const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`
const report = join(reportDir, `${runId}.jsonl`)
mkdirSync(reportDir, { recursive: true, mode: 0o700 })
writeFileSync(report, '', { flag: 'wx', mode: 0o600 })
console.log(`Results file: ${report}`)
const sensitive = [...credentials.flatMap(({ email, password }) => [email, password]), process.env.PASIHAI_STAGING_PUBLISHABLE_KEY].filter(Boolean)
const results = []
function record(status, stage, detail = '') {
  let safe = String(detail).replace(/\bBearer\s+\S+/gi, '[redacted]').replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[redacted]')
  for (const secret of sensitive) safe = safe.split(secret).join('[redacted]')
  safe = safe.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 300)
  const entry = { at: new Date().toISOString(), status, stage, ...(safe ? { detail: safe } : {}) }
  appendFileSync(report, `${JSON.stringify(entry)}\n`)
  if (['PASS', 'FAIL', 'SKIP'].includes(status)) results.push(entry)
  console.log(`${status}: ${stage}${safe ? ` — ${safe}` : ''}`)
}
async function verify(label, run, blockedReason) {
  if (blockedReason) {
    record('SKIP', label, blockedReason)
    return null
  }
  record('START', label)
  try {
    const result = await run()
    record('PASS', label)
    return result ?? true
  } catch (error) {
    const code = error?.details?.originalError?.code || error?.code
    const prefix = typeof code === 'string' && /^[A-Z0-9_]{3,30}$/.test(code) ? `[${code}] ` : ''
    record('FAIL', label, `${prefix}${error?.message || 'Unknown error'}`)
    return null
  }
}

// Bound individual hosted requests so a stalled connection cannot block
// every later stage. This wraps fetch only in the verification process.
const realFetch = globalThis.fetch.bind(globalThis)
globalThis.fetch = (input, init = {}) => realFetch(input, {
  ...init, signal: AbortSignal.any([init.signal || input?.signal, AbortSignal.timeout(20_000)].filter(Boolean)),
})
let testOnline = true
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => testOnline })
const environments = []
const clients = []
async function connect(credentials, label) {
  // An independent application module graph and SDK session for each account.
  const vite = await createServer({
    configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, ws: false }, appType: 'custom',
  })
  environments.push(vite)
  const { isSupabaseLive, getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  assert.ok(isSupabaseLive, 'The app must be configured in live mode.')
  if (stagingMode) {
    const { supabaseConfig } = await vite.ssrLoadModule('/src/lib/supabaseConfig.js')
    assert.ok(new URL(supabaseConfig.url).hostname === `${stagingRef}.supabase.co`, 'The live Vite configuration does not point to the approved staging project.')
  }
  const client = getSupabaseClient()
  assert.ok(client, 'The existing live client must initialize.')
  clients.push(client)
  const { data, error } = await client.auth.signInWithPassword(credentials)
  if (error) throw new Error(`${label}: sign-in failed (${error.code || error.name})`)
  assert.ok(data.session && data.user?.id, `${label}: no authenticated session`)
  const verified = await client.auth.getUser()
  assert.ifError(verified.error)
  assert.equal(verified.data.user?.id, data.user.id)
  const repos = await vite.ssrLoadModule('/src/data/repositories/index.js')
  assert.equal(repos.REPOSITORY_MODE, 'supabase')
  await repos.waitForSupabaseRepos()
  const { feedService } = await vite.ssrLoadModule('/src/services/feedService.js')
  const { chatService } = await vite.ssrLoadModule('/src/services/chatService.js')
  const { notificationService } = await vite.ssrLoadModule('/src/services/notificationService.js')
  return { client, userId: data.user.id, feedService, chatService, repos, notificationService, load: (id) => vite.ssrLoadModule(id) }
}

function noError(operation, error) {
  if (error) throw new Error(`${operation}: ${error.code || 'error'} ${error.message}`)
}

record('START', stagingMode ? 'Hosted staging verification' : 'Hosted verification')
try {
  const a = await verify('Account A authenticated session', () => connect(credentials[0], 'A'))
  const b = await verify('Account B authenticated session', () => connect(credentials[1], 'B'))
  const pair = await verify('Independent sessions for distinct accounts', () => {
    assert.ok(a.client !== b.client, 'Sessions did not use independent client instances.')
    assert.ok(a.userId !== b.userId, 'The two sign-ins resolved to the same account.')
  }, (!a || !b) && 'Both accounts must authenticate.')
  const noPair = !pair && 'Two independent authenticated accounts are required.'
  for (const [account, label] of [[a, 'A'], [b, 'B']]) {
    await verify(`${label} reads its real profile`, async () => {
      const profile = await account.repos.identityRepository.getUser(account.userId)
      assert.ok(profile?.id === account.userId, 'No readable profile row for this signed-in user.')
    }, !account && 'This account did not authenticate.')
  }

  const tag = randomUUID()
  const fixtureStage = stagingMode ? 'Publish a new synthetic fixture pair on staging' : 'Resolve A’s existing public/private test pair (no post creation)'
  const fixtures = await verify(fixtureStage, async () => {
    const prefix = { public: 'PasiHai feed verification ', private: 'PasiHai private verification ' }
    if (stagingMode) {
      const out = {}
      for (const visibility of ['public', 'private']) {
        const text = `${prefix[visibility]}${tag}`
        const saved = await a.feedService.createPost({ kind: 'text', text, visibility })
        assert.ok(saved?.id && !saved.queued && saved.authorId === a.userId, 'Staging did not confirm a persisted post.')
        out[`${visibility}Post`] = { id: saved.id, text, visibility, author_id: a.userId }
      }
      return out
    }
    const rows = await Promise.all(Object.entries(prefix).map(async ([visibility, text]) => {
      const res = await a.client.from('posts').select('id,author_id,text,visibility')
        .eq('author_id', a.userId).eq('visibility', visibility).like('text', `${text}%`)
        .is('deleted_at', null).order('created_at', { ascending: false }).limit(50)
      noError(`Find ${visibility} fixture`, res.error)
      return res.data || []
    }))
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
    const requested = process.env.PASIHAI_TEST_FIXTURE_MARKER
    if (requested && !uuid.test(requested)) throw new Error('The optional fixture marker must be a UUID.')
    const privateByMarker = new Map(rows[1].map((row) => [row.text.slice(prefix.private.length), row]))
    for (const publicPost of rows[0]) {
      const marker = publicPost.text.slice(prefix.public.length)
      if (uuid.test(marker) && (!requested || marker === requested) && privateByMarker.has(marker)) {
        record('INFO', 'Reusing fixture run', marker)
        return { publicPost, privatePost: privateByMarker.get(marker) }
      }
    }
    throw new Error('No matching existing public/private fixture pair belongs to A. No new posts were created.')
  }, !a && 'Account A is unavailable.')
  const publicPost = fixtures?.publicPost
  const noFixture = noPair || (!fixtures && 'A matching fixture pair is unavailable.')
  async function getPost(account, id, columns) {
    const res = await account.client.from('posts').select(columns).eq('id', id).is('deleted_at', null).maybeSingle()
    noError('Read fixture post', res.error)
    return res.data
  }
  const readable = await verify('B reads the existing public post under RLS', async () => {
    const data = await getPost(b, publicPost.id, 'id,author_id,text,visibility')
    assert.ok(data?.author_id === a.userId && data.text === publicPost.text && data.visibility === 'public',
      'B cannot read the expected public row.')
  }, noFixture)
  await verify('B cannot read A’s existing private post under RLS', async () => {
    assert.equal(await getPost(b, fixtures.privatePost.id, 'id'), null, 'B could see the private fixture.')
  }, noFixture)
  const noPublic = noFixture || (!readable && 'B could not read the public fixture.')
  const readCounts = () => getPost(a, publicPost.id, 'reactions_count,comments_count')
  await verify('B likes and unlikes; A sees the persisted reaction counts', async () => {
    const liked = async () => (await b.repos.contentRepository.listLikes()).includes(publicPost.id)
    const initial = await liked()
    const baseline = (await readCounts()).reactions_count
    try {
      for (const desired of [!initial, initial]) {
        assert.equal(await b.feedService.toggleLike(publicPost.id), desired)
        assert.equal(await liked(), desired)
        assert.equal((await readCounts()).reactions_count, baseline + Number(desired) - Number(initial))
      }
    } finally {
      if (await liked() !== initial) await b.feedService.toggleLike(publicPost.id)
    }
  }, noPublic)
  await verify('B saves and retrieves the actual post; A cannot see B’s bookmark', async () => {
    const post = await getPost(b, publicPost.id, 'id,author_id,text')
    const initial = (await b.feedService.listSaved()).some(({ id }) => id === post.id)
    const ownerInitial = (await a.feedService.listSaved()).some(({ id }) => id === post.id)
    try {
      assert.equal(await b.feedService.toggleSaved(post.id, { desired: true }), true)
      const saved = (await b.feedService.listSaved()).find(({ id }) => id === post.id)
      assert.ok(saved?.text === post.text && saved.userId === a.userId && saved.author?.id === a.userId,
        'Saved-post retrieval did not return the persisted post and author.')
      assert.equal((await a.feedService.listSaved()).some(({ id }) => id === post.id), ownerInitial)
      assert.equal(await b.feedService.toggleSaved(post.id, { desired: false }), false)
      assert.ok(!(await b.feedService.listSaved()).some(({ id }) => id === post.id))
    } finally {
      await b.feedService.toggleSaved(post.id, { desired: initial })
    }
  }, noPublic)
  await verify('B comments; A reads the persisted comment and its author', async () => {
    const body = `PasiHai comment verification ${tag}`
    const baseline = (await readCounts()).comments_count
    const comment = await b.feedService.addComment(publicPost.id, body, { skipOffline: true })
    assert.ok(comment?.id && !comment.queued && !comment._optimistic)
    assert.equal(comment.userId, b.userId)
    const received = (await a.feedService.listComments(publicPost.id)).find(({ id }) => id === comment.id)
    assert.ok(received?.text === body && received.userId === b.userId && received.author, 'Persisted comment or author missing.')
    assert.equal((await readCounts()).comments_count, baseline + 1)
  }, noPublic)
  let newFollow = false
  let previousNotices = null
  await verify('B follows A and Supabase persists the relationship', async () => {
    const relationship = () => b.client.from('follows').select('status')
      .eq('follower_id', b.userId).eq('followee_id', a.userId).maybeSingle()
    const before = await relationship()
    noError('Read pre-existing follow', before.error)
    if (!before.data) {
      const prior = await a.notificationService.list().catch(() => null)
      if (prior) previousNotices = new Set(prior.map(({ id }) => id))
    }
    const result = await b.feedService.toggleFollow(a.userId, true)
    const { data, error } = await relationship()
    noError('Read B’s follow', error)
    assert.ok(['accepted', 'pending'].includes(data?.status), 'No persisted follow or follow request.')
    assert.equal(result?.state, data.status === 'accepted' ? 'following' : 'requested')
    newFollow = !before.data
  }, noPair)
  await verify('A reads its own notification inbox and unread count', async () => {
    const unread = await a.notificationService.countUnread()
    const list = await a.notificationService.list({ scope: 'mpya' })
    assert.ok(Number.isInteger(unread) && unread >= 0 && list.every((n) => n.unread))
    assert.ok(unread >= list.length, 'The total unread count was lower than the unread page.')
  }, !a && 'Account A is unavailable.')
  if (newFollow) {
    await verify('A reads the new in-app follow notification and marks it read.', async () => {
      assert.ok(previousNotices, 'Could not load the pre-test notifications.')
      const list = await a.notificationService.list({ scope: 'mpya' })
      const notice = list.find((n) => ['follow', 'follow_request'].includes(n.type) && n.userId === b.userId && !previousNotices.has(n.id))
      assert.ok(notice?.text && notice.unread, 'A did not receive a new notification.')
      await a.notificationService.markRead(notice.id)
      assert.ok(!(await a.notificationService.list({ scope: 'mpya' })).some(({ id }) => id === notice.id))
    })
  } else {
    record('SKIP', 'Follow notification', 'Requires a newly created follow relationship.')
  }
  const conversationId = await verify('A opens the direct conversation', async () => {
    const direct = await a.chatService.startDirect(b.userId)
    if (!direct?.conversationId) {
      throw Object.assign(new Error(`${direct?.operation || 'create_direct_conversation'}: ${direct?.error || 'Conversation was not created.'}`), { code: direct?.errorCode })
    }
    return direct.conversationId
  }, noPair)
  const reverseId = await verify('B opens the direct conversation', async () => {
    const direct = await b.chatService.startDirect(a.userId)
    if (!direct?.conversationId) {
      throw Object.assign(new Error(`${direct?.operation || 'create_direct_conversation'}: ${direct?.error || 'Conversation was not created.'}`), { code: direct?.errorCode })
    }
    return direct.conversationId
  }, noPair)
  await verify('Both sessions resolve the same direct conversation', () => {
    assert.ok(conversationId === reverseId, 'The two sessions resolved different conversation IDs.')
  }, (!conversationId || !reverseId) && 'Both session lookups must succeed.')
  for (const [sender, recipient, label, id] of [[a, b, 'A', conversationId], [b, a, 'B', reverseId]]) {
    const message = await verify(`${label} sends a server-confirmed message`, async () => {
      const text = `PasiHai direct message verification ${label} ${tag}`
      const clientId = randomUUID()
      const result = await sender.chatService.sendMessage(id, { text, clientId })
      assert.ok(result.message?.id && !result.message.queued, 'Message was not confirmed by the server.')
      return { id: result.message.id, text, clientId }
    }, noPair || (!id && 'This session did not open a conversation.'))
    await verify(`${label === 'A' ? 'B' : 'A'} reads ${label}’s message from server history`, async () => {
      const received = (await recipient.repos.chatRepository.listMessages(id)).find((row) => row.id === message.id)
      assert.ok(received?.text === message.text && received.from === 'them', 'Message missing from the recipient’s history.')
    }, !message && 'The send stage did not confirm a message.')
    await verify(`${label} replays the same request without duplicating the message`, async () => {
      const replay = await sender.chatService.sendMessage(id, { text: message.text, clientId: message.clientId })
      assert.ok(replay.message?.id === message.id && replay.message.deduplicated === true && !replay.message.queued,
        'The server did not confirm the existing message on replay.')
      const history = await recipient.repos.chatRepository.listMessages(id)
      assert.equal(history.filter((row) => row.clientId === message.clientId).length, 1)
    }, !message && 'The send stage did not confirm a message.')
  }

  await verify('Offline comment survives IndexedDB reopen and replays once to hosted Supabase', async () => {
    const { localDb, metadata } = await b.load('/src/utils/localDatabase.js')
    const { outboxManager } = await b.load('/src/utils/outboxManager.js')
    const { syncEngine } = await b.load('/src/utils/syncEngine.js')
    // Populate only the test fixture from real hosted data. No repeat Home feed test.
    await metadata.put({ key: `home-feed:${b.userId}`, value: { joined: [{ ...publicPost, source: 'post' }] } })
    await b.repos.contentRepository.listComments(publicPost.id)
    const text = `PasiHai offline comment verification ${tag}`
    let pending
    testOnline = false
    try {
      pending = await b.feedService.addComment(publicPost.id, text)
      assert.ok(pending?.queued && pending.clientKey, 'Offline write was not queued.')
      localDb.close()
      const reopened = await b.repos.contentRepository.listComments(publicPost.id)
      assert.ok(reopened.some((row) => row.clientKey === pending.clientKey && row.queued), 'Pending comment did not survive IndexedDB reopening.')
    } finally {
      testOnline = true
    }
    await syncEngine.processQueue()
    assert.equal(await outboxManager.getAction(pending.clientKey), null, 'Server acknowledgement was not recorded; inspect the outbox.')
    await syncEngine.processQueue()
    const comments = await a.repos.contentRepository.listComments(publicPost.id)
    assert.equal(comments.filter((row) => row.text === text && row.userId === b.userId && !row.queued).length, 1,
      'Exactly one hosted comment should be visible to A after replay.')
    record('INFO', 'Offline test scope', 'Controlled offline flag and IndexedDB implementation under Node; real Supabase replay, not physical-device verification.')
  }, noPublic)
} catch (error) {
  record('FAIL', 'Hosted runner', error?.message || 'Unknown error')
} finally {
  await Promise.allSettled(clients.map((client) => client.auth.signOut({ scope: 'local' })))
  await Promise.allSettled(environments.map((vite) => vite.close()))
  const count = (status) => results.filter((entry) => entry.status === status).length
  const totals = { passed: count('PASS'), failed: count('FAIL'), skipped: count('SKIP') }
  if (totals.failed) process.exitCode = 1
  else if (totals.skipped) process.exitCode = 2
  record('END', 'Hosted verification', `${totals.passed} passed, ${totals.failed} failed, ${totals.skipped} skipped`)
  const summary = join(reportDir, `${runId}.summary.json`)
  writeFileSync(summary, `${JSON.stringify({ runId, finishedAt: new Date().toISOString(), totals, results }, null, 2)}\n`, {
    flag: 'wx', mode: 0o600,
  })
  console.log(`Stage log: ${report}\nFinal report: ${summary}`)
}
