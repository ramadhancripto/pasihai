// Signed Cloudinary uploads: signer (shared with the Edge Function) + client signed mode.
// The "server" here is a local simulation that verifies signatures the way Cloudinary
// documents it. It is NOT the real Cloudinary API (that needs account credentials).
import { createHash } from 'node:crypto'
import { stringToSign, buildUploadParams, signParams } from '../supabase/functions/_shared/cloudinarySign.js'
import { readCloudinaryConfig, uploadMediaToCloudinary } from '../src/utils/cloudinary.js'

let pass = 0, fail = 0
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const sha1 = async (t) => createHash('sha1').update(t).digest('hex')
const UID = '8f7c1e2a-3b4d-4c5e-9f60-718293a4b5c6'
const SECRET = 'local-test-secret'

// 1. Known-answer test from Cloudinary's documentation example
const doc = { eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: 1315060510 }
check('stringToSign sorts and joins like the docs', stringToSign(doc) === 'eager=w_400,h_300,c_pad|w_260,h_200,c_crop&public_id=sample_image&timestamp=1315060510')
const docSig = await signParams(doc, 'abcd', sha1)
check('signature equals the documented example', docSig === 'bfd09f95f331f558cbd1320e67aa8d488770583e', docSig)
check('file / cloud_name / resource_type / api_key are not signed', stringToSign({ ...doc, file: 'x', cloud_name: 'c', resource_type: 'image', api_key: 'k' }) === stringToSign(doc))

// 2. Request validation and server-chosen folder
const now = 1795800000
const ok = buildUploadParams({ userId: UID, purpose: 'post', resourceType: 'image', nowSeconds: now })
check('valid request → folder is pasihai/post/<user id>', ok.ok && ok.params.folder === `pasihai/post/${UID}`)
check('valid request → allowed_formats limited to images', ok.ok && ok.params.allowed_formats === 'jpg,jpeg,png,webp,gif')
check('no user → 401', buildUploadParams({ userId: null, purpose: 'post', resourceType: 'image', nowSeconds: now }).status === 401)
check('forged user id (not a uuid, path trick) → 401', buildUploadParams({ userId: '../admin', purpose: 'post', resourceType: 'image', nowSeconds: now }).status === 401)
check('unknown purpose → 400', buildUploadParams({ userId: UID, purpose: 'anything', resourceType: 'image', nowSeconds: now }).status === 400)
check('video for avatar → 400', buildUploadParams({ userId: UID, purpose: 'avatar', resourceType: 'video', nowSeconds: now }).status === 400)
check('raw resource type → 400', buildUploadParams({ userId: UID, purpose: 'post', resourceType: 'raw', nowSeconds: now }).status === 400)

// 3. Config modes
check('signing=edge + cloud name → mode signed, no preset needed', readCloudinaryConfig({ VITE_CLOUDINARY_CLOUD_NAME: 'demo', VITE_CLOUDINARY_SIGNING: 'edge' }).mode === 'signed')
check('signed mode ignores a leftover unsigned preset', readCloudinaryConfig({ VITE_CLOUDINARY_CLOUD_NAME: 'demo', VITE_CLOUDINARY_UPLOAD_PRESET: 'p', VITE_CLOUDINARY_SIGNING: 'edge' }).uploadPreset === '')
check('unsigned preset mode is flagged insecure', readCloudinaryConfig({ VITE_CLOUDINARY_CLOUD_NAME: 'demo', VITE_CLOUDINARY_UPLOAD_PRESET: 'p' }).insecure === true)

// 4. Client signed upload against a simulated Cloudinary endpoint that verifies the signature
const cfg = readCloudinaryConfig({ VITE_CLOUDINARY_CLOUD_NAME: 'demo', VITE_CLOUDINARY_SIGNING: 'edge' })
const signer = async ({ purpose, resourceType }) => {
  const b = buildUploadParams({ userId: UID, purpose, resourceType, nowSeconds: Math.floor(Date.now() / 1000) })
  return { cloudName: 'demo', apiKey: 'key123', timestamp: b.params.timestamp, signature: await signParams(b.params, SECRET, sha1), folder: b.params.folder, allowedFormats: b.params.allowed_formats }
}
let lastForm = null
const fakeCloudinary = (tamper) => async (url, { body }) => {
  const f = Object.fromEntries([...body.entries()].filter(([k]) => k !== 'file'))
  if (tamper) Object.assign(f, tamper)
  lastForm = f
  const { signature, ...rest } = f
  const expected = await signParams(rest, SECRET, sha1)
  const fresh = Math.abs(Date.now() / 1000 - Number(f.timestamp)) < 3600
  if (signature !== expected || !fresh || f.upload_preset) return { status: 401, ok: false, json: async () => ({ error: { message: 'Invalid Signature' } }) }
  return { status: 200, ok: true, json: async () => ({ secure_url: `https://res.cloudinary.com/demo/image/upload/v1/${f.folder}/abc.jpg`, public_id: `${f.folder}/abc`, resource_type: 'image', format: 'jpg', bytes: 3 }) }
}
const file = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })
const r = await uploadMediaToCloudinary(file, { mediaType: 'image', config: cfg, fetchImpl: fakeCloudinary(), getSignature: signer, purpose: 'post' })
  .then((v) => ({ v }), (e) => ({ e }))
check('signed upload accepted by signature-verifying endpoint', !!r.v && r.v.publicId.startsWith(`pasihai/post/${UID}/`), r.e?.message)
check('request carried api_key + timestamp + signature, no upload_preset', !!lastForm?.signature && !!lastForm?.api_key && !lastForm?.upload_preset)
const t1 = await uploadMediaToCloudinary(file, { mediaType: 'image', config: cfg, fetchImpl: fakeCloudinary({ folder: `pasihai/post/someone-else` }), getSignature: signer }).then(() => null, (e) => e)
check('changing the folder after signing is rejected (signature mismatch)', !!t1 && /401|Signature/i.test(t1.message), t1?.message)
let called = false
const t2 = await uploadMediaToCloudinary(file, { mediaType: 'image', config: cfg, fetchImpl: async () => { called = true }, getSignature: async () => { throw new Error('401') } }).then(() => null, (e) => e)
check('signer failure (e.g. signed out) → honest error and NO upload request', !!t2 && !called, t2?.message)
const t3 = await uploadMediaToCloudinary(file, { mediaType: 'image', config: cfg, fetchImpl: fakeCloudinary(), getSignature: async (a) => ({ ...(await signer(a)), cloudName: 'attacker' }) }).then(() => null, (e) => e)
check('signature for another cloud is refused before upload', !!t3, t3?.message)
const t4 = await uploadMediaToCloudinary(file, { mediaType: 'image', config: cfg, fetchImpl: fakeCloudinary(), getSignature: async (a) => ({ ...(await signer(a)), folder: 'other/folder' }) }).then(() => null, (e) => e)
check('signature with a folder outside pasihai/ is refused', !!t4, t4?.message)

console.log(`\nCLOUDINARY SIGNING: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
