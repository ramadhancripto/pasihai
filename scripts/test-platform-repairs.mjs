#!/usr/bin/env node
// Regression suite for 2026-12-16 PasiHai full-stack & Android/iOS hardening pass.
// Offline-only: zero hosted Supabase/network calls.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import 'fake-indexeddb/auto'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

let passed = 0
let failed = 0
async function check(name, fn) {
  try {
    await fn()
    console.log(`  PASS ${name}`)
    passed++
  } catch (err) {
    console.error(`  FAIL ${name}: ${err.message}`)
    failed++
  }
}

console.log('=== Platform Repairs Regression Suite ===')

// 1. No broken relative imports across src/
await check('1. All relative static & dynamic imports in src/ resolve', () => {
  const files = []
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e)
      if (statSync(p).isDirectory()) walk(p)
      else if (['.js', '.jsx', '.mjs'].includes(extname(p))) files.push(p)
    }
  }
  walk(join(root, 'src'))
  const broken = []
  const re = /(?:import\s+(?:[\s\S]*?\s+from\s+)?|export\s+[\s\S]*?\s+from\s+|import\s*\()\s*['"](\.[^'"]+)['"]/g
  for (const f of files) {
    const txt = readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    let m
    while ((m = re.exec(txt))) {
      const spec = m[1]
      const base = resolve(dirname(f), spec)
      const cands = [base, base + '.js', base + '.jsx', join(base, 'index.js'), join(base, 'index.jsx')]
      if (!cands.some((c) => { try { return statSync(c).isFile() } catch { return false } })) {
        broken.push(`${f.replace(root + '/', '')} -> ${spec}`)
      }
    }
  }
  assert.deepEqual(broken, [], `Broken imports:\n${broken.join('\n')}`)
})

// 2. contentDeliveryEngine: initialized, no dup methods, single media +0.1, valid relative import
await check('2. contentDeliveryEngine.js fixes (init, dedup, quality, supabaseClient path)', async () => {
  const src = read('src/utils/contentDeliveryEngine.js')
  assert.ok(!src.includes('../../lib/supabaseClient'), 'stale ../../lib/supabaseClient path remains')
  assert.ok(!src.includes("from('user_content_preferences')"), 'still queries missing user_content_preferences table')
  assert.ok(!/from\('profiles'\)[\s\S]{0,80}select\('last_seen'\)/.test(src), 'still queries missing profiles.last_seen column')
  assert.ok(src.includes("from('device_discovery')"), 'isUserOnline should read device_discovery.last_seen')
  assert.equal((src.match(/^\s*async isUserOnline\(/gm) || []).length, 1, 'duplicate isUserOnline')
  assert.equal((src.match(/^\s*async getContentTypePreference\(/gm) || []).length, 1, 'duplicate getContentTypePreference')
  assert.equal((src.match(/^\s*async getRelationshipStrength\(/gm) || []).length, 1, 'duplicate getRelationshipStrength')

  const { createContentDeliveryEngine } = await import('../src/utils/contentDeliveryEngine.js')
  const contentDeliveryEngine = createContentDeliveryEngine()
  assert.equal(contentDeliveryEngine.calculateContentQuality({ text: 'hi', mediaUrl: 'https://x/1.jpg' }), 0.6)
  assert.equal(contentDeliveryEngine.calculateContentQuality({ text: 'hi' }), 0.5)
  assert.equal(await contentDeliveryEngine.isUserOnline(null), false)
  assert.equal(await contentDeliveryEngine.getContentTypePreference(null, 'text'), 0.5)
})

// 3. outboxManager.retryAction exists and resets failed item to pending
await check('3. outboxManager.retryAction resets failed action & removes non-existent cleanly', async () => {
  const { outboxManager } = await import('../src/utils/outboxManager.js')
  assert.equal(typeof outboxManager.retryAction, 'function')
  await assert.rejects(() => outboxManager.retryAction('nonexistent-id'), /haipatikani/i)
  const item = await outboxManager.enqueue({
    type: 'addPost',
    ownerId: 'repair-test-owner',
    payload: { draft: { kind: 'text', text: 'retry check', visibility: 'public' } },
    idempotencyKey: 'repair-retry-1',
  })
  await outboxManager.updateStatus(item.id, 'failed', 'offline')
  const reset = await outboxManager.retryAction(item.id)
  assert.equal(reset.status, 'pending')
  assert.equal(reset.retries, 0)
  await outboxManager.remove(item.id)
})

// 4. wifiDirectTransport fails closed & has no duplicate CHUNK_ACK
await check('4. wifiDirectTransport.js fails closed & resolves CHUNK_ACK collision', async () => {
  const src = read('src/utils/wifiDirectTransport.js')
  assert.equal((src.match(/CHUNK_ACK:/g) || []).length, 2, 'expected CHUNK_ACK + FILE_CHUNK_ACK')
  assert.ok(src.includes('FILE_CHUNK_ACK:'), 'missing FILE_CHUNK_ACK rename')
  assert.ok(src.includes('UNSUPPORTED_TRANSPORT'), 'missing UNSUPPORTED_TRANSPORT code')
  const { createWiFiDirectTransport } = await import('../src/utils/wifiDirectTransport.js')
  const wd = createWiFiDirectTransport()
  assert.equal(wd.isSupported(), false)
  await assert.rejects(() => wd.initialize(), (e) => e.code === 'UNSUPPORTED_TRANSPORT')
})

// 5. offlineEngine supports off() and guards navigator
await check('5. offlineEngine.js exposes off() and removes listeners', async () => {
  const { createOfflineEngine } = await import('../src/utils/offlineEngine.js')
  const offlineEngine = createOfflineEngine()
  assert.equal(typeof offlineEngine.off, 'function')
  let calls = 0
  const fn = () => { calls++ }
  offlineEngine.on('testEvt', fn)
  offlineEngine.emit('testEvt', {})
  assert.equal(calls, 1)
  offlineEngine.off('testEvt', fn)
  offlineEngine.emit('testEvt', {})
  assert.equal(calls, 1)
})

// 6. chatMedia.js strips MIME codec parameters (e.g. audio/webm;codecs=opus)
await check('6. chatMedia.js strips MIME codec parameters in validation', async () => {
  const { validateChatMediaFile } = await import('../src/utils/chatMedia.js')
  const res = validateChatMediaFile({ name: 'voice.webm', type: 'audio/webm;codecs=opus', size: 1024 })
  assert.equal(res.mimeType, 'audio/webm')
  assert.equal(res.mediaType, 'audio')
  assert.equal(res.extension, 'weba')
  const vid = validateChatMediaFile({ name: 'clip.mp4', type: 'video/mp4; codecs="avc1.42E01E"', size: 2048 })
  assert.equal(vid.mimeType, 'video/mp4')
  assert.equal(vid.mediaType, 'video')
})

// 7. Repository & service contract checks
await check('7. supabaseSpacesRepository uses joined_at (not created_at) on space_members', () => {
  const src = read('src/data/repositories/supabaseSpacesRepository.js')
  const reqIdx = src.indexOf('async listMyRequests')
  const endIdx = src.indexOf('async approveRequest') > reqIdx ? src.indexOf('async approveRequest') : src.length
  const block = src.slice(reqIdx, endIdx)
  assert.ok(!block.includes('created_at'), 'space_members.created_at still referenced in request queries')
  assert.ok(block.includes('joined_at'), 'joined_at missing in space_members request queries')
})

await check('8. supabaseIdentityRepository uses entity_type, maps avatarUrl/coverUrl, 5MB cover cap', () => {
  const src = read('src/data/repositories/supabaseIdentityRepository.js')
  assert.ok(!src.includes('user_type'), 'stale profiles.user_type column still referenced')
  assert.ok(src.includes('avatarUrl: row.avatar_url'), 'avatarUrl missing in mapProfileToEntity')
  assert.ok(src.includes('coverUrl: row.cover_url'), 'coverUrl missing in mapProfileToEntity')
  assert.ok((src.match(/5 \* 1024 \* 1024/g) || []).length >= 2, 'avatar & cover max size not aligned to 5 MB bucket limit')
})

await check('9. supabaseFriendshipRepository avoids raw string .or() interpolation in findPairRows', () => {
  const src = read('src/data/repositories/supabaseFriendshipRepository.js')
  const idx = src.indexOf('async function findPairRows')
  const block = src.slice(idx, idx + 700)
  assert.ok(!block.includes('.or(`and('), 'raw template .or() interpolation still present')
})

await check('10. supabaseSystemRepository provides impact, avoids * 0.3 fake cache, uses q.id & listDownloaded', () => {
  const src = read('src/data/repositories/supabaseSystemRepository.js')
  assert.ok(!src.includes('* 0.3'), 'fabricated * 0.3 cache split remains')
  assert.ok(src.includes('offlineResourceRepository.listDownloaded()'), 'getCache missing listDownloaded()')
  assert.ok(src.includes('id: q.id ||'), 'getActivity still uses duplicate q.state id')
})

await check('11. supabaseChatRepository createMediaMessage inserts directly when file absent', () => {
  const src = read('src/data/repositories/supabaseChatRepository.js')
  assert.ok(src.includes('attachMedia'), 'attachMedia missing')
  const idx = src.indexOf('async createMediaMessage')
  const block = src.slice(idx, idx + 2000)
  assert.ok(block.includes('media?.file') && /\.from\('chat_messages'\)\s*\.insert\(/.test(block), 'createMediaMessage missing file/row branch')
})

await check('12. transportInterfaces uses static import literals (no import(modulePath))', () => {
  const src = read('src/utils/transportInterfaces.js')
  assert.ok(!src.includes('import(modulePath)'), 'variable dynamic import(modulePath) remains')
})

await check('13. UI/App fixes: SW skipped on native, unread badge, Avatar image, 6 reactions, prefs merge, ChunkLoadBoundary resetKey', () => {
  assert.ok(read('src/main.jsx').includes('isNativePlatform()'), 'SW not skipped on native platform')
  assert.ok(read('src/components/Header.jsx').includes('99+'), 'unread badge 99+ cap missing')
  assert.ok(read('src/components/ui.jsx').includes('psh-avatar__photo'), 'Avatar photo rendering missing')
  assert.ok(read('src/components/panels.jsx').includes('uploadAvatar') && read('src/components/panels.jsx').includes('uploadCover'), 'ProfilePanel upload wiring missing')
  const thread = read('src/components/chat/Thread.jsx')
  for (const k of ['heart', 'like', 'laugh', 'fire', 'clap', 'sad']) {
    assert.ok(thread.includes(`key: '${k}'`), `Thread reaction ${k} missing`)
  }
  const app = read('src/App.jsx')
  assert.ok(app.includes('resetKey={route}'), 'App main ChunkLoadBoundary resetKey missing')
  assert.ok(app.includes('pasihai-back'), 'App pasihai-back handler missing')
  assert.ok(!app.includes('Huo mtandaoni'), 'Swahili typo Huo mtandaoni remains')
})

// 14. Android native hardening checks
await check('14. AndroidManifest.xml: allowBackup=false, media/camera/notif perms, pasihai:// deep link', () => {
  const m = read('android/app/src/main/AndroidManifest.xml')
  assert.ok(m.includes('android:allowBackup="false"'), 'allowBackup should be false')
  for (const p of ['CAMERA', 'RECORD_AUDIO', 'POST_NOTIFICATIONS', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_AUDIO']) {
    assert.ok(m.includes(p), `Missing permission ${p}`)
  }
  assert.ok(m.includes('android:maxSdkVersion="32"'), 'READ_EXTERNAL_STORAGE maxSdkVersion=32 missing')
  assert.ok(m.includes('android:scheme="pasihai"'), 'pasihai:// deep link missing')
})

await check('15. MainActivity.java: OnBackPressedCallback + pasihai:// deep link + 3 plugins registered', () => {
  const j = read('android/app/src/main/java/com/pasihai/app/MainActivity.java')
  assert.ok(j.includes('OnBackPressedCallback'), 'OnBackPressedCallback missing')
  assert.ok(j.includes('pasihai-back'), 'pasihai-back event dispatch missing')
  assert.ok(j.includes('onNewIntent'), 'onNewIntent deep link handler missing')
  assert.ok(j.includes('registerPlugin(PasihaiBluetoothPlugin.class)'))
  assert.ok(j.includes('registerPlugin(PasihaiWifiDirectPlugin.class)'))
  assert.ok(j.includes('registerPlugin(PasihaiSecurityPlugin.class)'))
})

await check('16. PasihaiBluetoothPlugin.java + Identity: ACTION_REQUEST_ENABLE, no silent enable(), JSArray, ConcurrentHashMap, persisted device_id, setKeepAlive', () => {
  const j = read('android/plugins/bluetooth/src/main/java/com/pasihai/bluetooth/PasihaiBluetoothPlugin.java')
  const id = read('android/plugins/bluetooth/src/main/java/com/pasihai/bluetooth/PasihaiBluetoothIdentity.java')
  assert.ok(j.includes('ACTION_REQUEST_ENABLE'), 'requestEnable missing ACTION_REQUEST_ENABLE')
  assert.ok(!/\.enable\s*\(\s*\)/.test(j), 'silent BluetoothAdapter.enable() must never be called')
  assert.ok(j.includes('JSArray deviceArray'), 'scanForDevices must return JSArray')
  assert.ok(j.includes('new ConcurrentHashMap<>()'), 'foundDevices must be ConcurrentHashMap')
  assert.ok(j.includes('ScanRecord'), 'ScanRecord fallback name missing')
  assert.ok(j.includes('PasihaiBluetoothIdentity.loadOrCreate'), 'identity store not wired')
  assert.ok(id.includes('KEY_DEVICE_ID = "device_id"') && id.includes('putString(KEY_DEVICE_ID,'), 'device_id not persisted in PasihaiBluetoothIdentity')
  assert.ok(j.includes('call.setKeepAlive(true)'), 'callback keepAlive missing')
  assert.ok(j.includes('PendingMessage removed = pendingMessages.remove(messageId)'), 'pendingMessages remove ordering fix missing')
  assert.ok(!j.includes('currentState == STATE_'), 'string == comparison remains')
  assert.ok(!j.includes('currentState != STATE_'), 'string != comparison remains')
})

await check('17. PasihaiWifiDirectPlugin.java: peerListListener uses JSArray', () => {
  const j = read('android/plugins/wifidirect/src/main/java/com/pasihai/wifidirect/PasihaiWifiDirectPlugin.java')
  assert.ok(j.includes('import com.getcapacitor.JSArray;'), 'JSArray import missing')
  assert.ok(j.includes('JSArray deviceList = new JSArray();'), 'peerListListener must use JSArray')
})

await check('18. Proposed SQL 084 is marked REVIEW-ONLY and ends with ROLLBACK', () => {
  const s = read('supabase/fixes/084_security_and_contract_hardening_PROPOSED.sql')
  assert.ok(s.includes('REVIEW-ONLY'), 'missing REVIEW-ONLY marker')
  assert.ok(s.trim().endsWith('ROLLBACK;'), 'must end with ROLLBACK; for safe dry-run')
  assert.ok(s.includes('v_actor <> p_user_id'), 'missing get_mutual_friends actor guard')
  assert.ok(s.includes('trg_guard_profile_relay_fields'), 'missing relay column update guard trigger')
})

await check('19. feedService merges explicitly saved/pending local prefs in loadFeedState without injecting unsaved defaults', () => {
  const f = read('src/services/feedService.js')
  assert.ok(f.includes("storage.get('userPrefs', null)"), 'mock userPrefs not read in loadFeedState')
  assert.ok(f.includes('userPrefs:${currentUser.id}:pending'), 'live pending prefs not read in loadFeedState')
})

await check('20. supabaseGunduaRepository getJoinedConversation avoids invalid spaces.type = group', () => {
  const g = read('src/data/repositories/supabaseGunduaRepository.js')
  const idx = g.indexOf('async getJoinedConversation')
  const block = g.slice(idx, idx + 1500)
  assert.ok(!block.includes(".eq('type', 'group')"), 'invalid spaces.type = group query remains')
  assert.ok(block.includes('throw handleError('), 'getJoinedConversation must throw via handleError')
})

await check('21. PasihaiBluetoothPlugin.swift defers BLE manager init & has no duplicate @objc plugin methods', () => {
  const sw = read('ios/plugins/Bluetooth/src/PasihaiBluetoothPlugin.swift')
  const loadBlock = sw.slice(sw.indexOf('public override func load()'), sw.indexOf('private func ensureManagers()'))
  assert.ok(!loadBlock.includes('CBCentralManager('), 'CBCentralManager still eagerly created in load()')
  assert.ok(!loadBlock.includes('CBPeripheralManager('), 'CBPeripheralManager still eagerly created in load()')
  assert.equal((sw.match(/@objc func setMessageHandler\(/g) || []).length, 1, 'duplicate setMessageHandler')
  assert.equal((sw.match(/@objc func getConnectionInfo\(/g) || []).length, 1, 'duplicate getConnectionInfo')
  assert.ok(!sw.includes('UUID(uuidString: deviceId)!'), 'force-unwrap UUID remains')
})

await check('22. PasihaiSecurityPlugin encodes Base64 with NO_WRAP & AndroidManifest includes Android 12+/14+ permission flags', () => {
  const sec = read('android/plugins/security/src/main/java/com/pasihai/security/PasihaiSecurityPlugin.java')
  assert.ok(!/Base64\.encodeToString\([^)]*Base64\.DEFAULT/.test(sec), 'PasihaiSecurityPlugin still uses Base64.DEFAULT for encoding')
  const m = read('android/app/src/main/AndroidManifest.xml')
  assert.ok(m.includes('neverForLocation'), 'AndroidManifest missing neverForLocation flag on nearby scan permissions')
  assert.ok(m.includes('READ_MEDIA_VISUAL_USER_SELECTED'), 'AndroidManifest missing Android 14+ READ_MEDIA_VISUAL_USER_SELECTED')
})

await check('23. Zero mock.js imports in supabase* repositories, scroll-chrome has no negative margin, Business wired', () => {
  for (const f of readdirSync(join(root, 'src/data/repositories')).filter((x) => x.startsWith('supabase') && x.endsWith('.js'))) {
    assert.ok(!/from\s+['"].*\/mock(\.js)?['"]/.test(read(`src/data/repositories/${f}`)), `${f} imports mock.js`)
  }
  const v7 = read('src/styles/visual-v7-mobile.css')
  const chromeBlock = v7.slice(v7.indexOf("html[data-chrome='hidden'] .psh-header"), v7.indexOf("html[data-chrome='hidden'] .psh-nav"))
  assert.ok(!chromeBlock.includes('margin-bottom'), 'data-chrome hidden header must not toggle margin-bottom (causes scroll vibration)')
  assert.ok(read('src/App.jsx').includes('./pages/Business.jsx'), 'App.jsx missing Business page import')
  assert.ok(!read('src/App.jsx').includes('pageKey="business"'), 'App.jsx still uses PlaceholderPage for Business')
})

await check('24. Reconciliation preflight covers 082/083 & live RPC names; multi-user harness rejects secret keys', () => {
  const pre = read('supabase/verify/reconcile-preflight.sql')
  for (const token of ["'082'", "'083'", "'check_and_update_relay_quota'", "'place_business_order'", "'adjust_business_stock'", "'private_channel_create_poll'", "'businesses'"]) {
    assert.ok(pre.includes(token), `reconcile-preflight.sql missing ${token}`)
  }
  assert.ok(!pre.includes("'check_relay_quota'"), 'reconcile-preflight.sql still references stale check_relay_quota name')
  const e2e = read('scripts/test-multiuser-live-e2e.mjs')
  assert.ok(e2e.includes('PASIHAI_ALLOW_LIVE_MUTATIONS'), 'multi-user E2E harness missing explicit mutation guard')
  assert.ok(e2e.includes('sb_secret_') && e2e.includes("payload.role !== 'anon'"), 'multi-user E2E harness must reject privileged keys')
})

await check('25. Android BLE MTU negotiation/chunk reassembly, release signing env hook, and APK build script', () => {
  const bt = read('android/plugins/bluetooth/src/main/java/com/pasihai/bluetooth/PasihaiBluetoothPlugin.java')
  assert.ok(bt.includes('gatt.requestMtu(MTU)'), 'PasihaiBluetoothPlugin missing gatt.requestMtu(MTU)')
  assert.ok(bt.includes('public void onMtuChanged('), 'PasihaiBluetoothPlugin missing onMtuChanged callback')
  assert.ok(bt.includes('inboundChunkBuffer'), 'PasihaiBluetoothPlugin missing bounded inbound chunk reassembly')
  assert.ok(bt.includes('negotiatedMtu - 3'), 'sendMessage must size chunks from negotiatedMtu')
  const gradle = read('android/app/build.gradle')
  assert.ok(gradle.includes('PASIHAI_KEYSTORE_PATH') && !gradle.includes('storePassword "'), 'android/app/build.gradle must read signing credentials from env vars only')
  const apkScript = read('scripts/build-android-live-apk.sh')
  assert.ok(apkScript.includes('sb_secret_') && apkScript.includes('VITE_SUPABASE_MODE=live'), 'APK build script missing live mode & secret-key guard')
})

console.log(`\n=== RESULTS: ${passed}/${passed + failed} passed, ${failed} failed ===`)
process.exit(failed > 0 ? 1 : 0)
