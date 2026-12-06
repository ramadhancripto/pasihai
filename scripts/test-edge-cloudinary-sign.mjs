// Calls the REAL Edge Function code (deno run supabase/functions/cloudinary-sign/index.ts on :8000)
// with sessions from the local GoTrue. Requires the live stack + the function running locally.
import { createClient } from '@supabase/supabase-js'
import { createHash, randomUUID } from 'node:crypto'
import { stringToSign } from '../supabase/functions/_shared/cloudinarySign.js'
const FN = process.env.EDGE_URL || 'http://127.0.0.1:8000/'
const SECRET = process.env.CLOUDINARY_API_SECRET || 'local-test-secret'
const sb = createClient(process.env.SUPABASE_URL || 'http://127.0.0.1:54321', process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } })
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const call = async (token, body) => { const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) } }
const email = `edge.${randomUUID().slice(0, 8)}@e2e.local`
const { data: su, error } = await sb.auth.signUp({ email, password: 'Test-Pass-12345' })
if (error) throw error
const token = su.session.access_token, uid = su.user.id
const good = await call(token, { purpose: 'status', resourceType: 'video' })
check('signed-in user gets 200 + signature', good.status === 200 && !!good.json?.signature, JSON.stringify(good.json).slice(0, 80))
check('folder is pasihai/status/<own user id>', good.json?.folder === `pasihai/status/${uid}`)
const { signature, apiKey, cloudName, resourceType, allowedFormats, ...rest } = good.json || {}
const expected = createHash('sha1').update(stringToSign({ timestamp: rest.timestamp, folder: rest.folder, allowed_formats: allowedFormats }) + SECRET).digest('hex')
check('signature verifies with the server secret (Cloudinary algorithm)', signature === expected)
check('response never contains the API secret', !JSON.stringify(good.json).includes(SECRET))
check('no token → 401', (await call(null, { purpose: 'post', resourceType: 'image' })).status === 401)
const forged = token.split('.').slice(0, 2).join('.') + '.' + 'x'.repeat(43)
check('forged token (bad signature) → 401', (await call(forged, { purpose: 'post', resourceType: 'image' })).status === 401)
check('bad purpose → 400', (await call(token, { purpose: 'admin', resourceType: 'image' })).status === 400)
check('raw/other resource type → 400', (await call(token, { purpose: 'post', resourceType: 'raw' })).status === 400)
const r405 = await fetch(FN, { method: 'GET' })
check('GET → 405', r405.status === 405)
console.log(`\nEDGE cloudinary-sign: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
