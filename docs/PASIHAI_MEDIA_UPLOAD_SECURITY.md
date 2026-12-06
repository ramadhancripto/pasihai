# PasiHai — Media upload security: signed Cloudinary vs Supabase Storage (2026-11-28)

## 1. The problem (S-09)

`src/utils/cloudinary.js` uploads directly from the browser with an **unsigned upload preset** (`VITE_CLOUDINARY_UPLOAD_PRESET`, line ~119 before this change). Preset names ship in the client bundle, so anyone can extract it and upload any amount of content to the PasiHai Cloudinary account, without a PasiHai login. Consequences: storage and bandwidth cost, abuse hosting, and content in the `pasihai/` folder that no PasiHai user posted. (An earlier draft claimed unsigned presets cannot limit file size; I could not confirm that in Cloudinary's documentation, so it is not used as an argument here.)

Used by: posts (`supabaseContentRepository.js` addPost), statuses (addStatus), private-channel/group identity images (`spacesService.js`).

## 2. Options compared

| | A. Cloudinary, signed via Edge Function | B. Supabase Storage (all media) |
| --- | --- | --- |
| Who can upload | Only a signed-in user. Cloudinary accepts a signature for **one hour** from its timestamp; every upload parameter except `file`, `cloud_name`, `resource_type` and `api_key` is signed, so the server-chosen folder `pasihai/<purpose>/<user id>` and allowed formats cannot be changed by the client | Only a signed-in user; RLS on `storage.objects` per folder |
| Secret handling | API secret only in Supabase secrets | No third-party secret |
| Video | Transcoding, adaptive delivery, thumbnails | **No video processing**; files served as uploaded |
| Image resizing | Included (URL transformations) | Pro plan and above only; Pro/Team include 100 origin images per billing cycle, then billed per 1,000 |
| Max file size | Account plan limits | Free plan: 50 MB per file (global limit); Pro/Team: up to 500 GB; per-bucket limits can only be lower |
| Private media (chat, private channels) | `upload` delivery URLs are public to anyone holding the URL; private/authenticated delivery needs extra signed-URL work | Private buckets + short-lived signed URLs, same RLS as the tables |
| Existing data | All existing post/status media is on Cloudinary | Migration of existing assets needed |
| Work needed | Done locally (see §3); owner deploys function, sets secrets, deletes unsigned preset | Rewrite upload paths, image sizing, video fallback, migrate assets |
| Testability here | Signer + real Edge Function + the app's own signing call tested locally; real Cloudinary upload not tested (no credentials) | Real Supabase Storage API tested locally (chat attachments, private bucket, signed URLs, cross-conversation denial) |

## 3. Recommendation (no provider change)

**Hybrid, keeping current providers:**

1. **Public post/status media: keep Cloudinary, switch to signed uploads.** This closes S-09 without migrating data and keeps video processing. Implemented locally:
   - `supabase/functions/_shared/cloudinarySign.js`: pure signer (Cloudinary algorithm; folder derived from the user id; purpose and format whitelists)
   - `supabase/functions/cloudinary-sign/index.ts`: Edge Function; requires the user's JWT; returns `{cloudName, apiKey, timestamp, signature, folder, allowedFormats}`; never returns the secret
   - `src/utils/cloudinary.js`: new mode `signed` (`VITE_CLOUDINARY_SIGNING=edge`); no preset is sent; refuses signatures for another cloud or folder; on signer failure no upload is attempted. Callers pass `purpose`.
2. **Private media (chat attachments): Supabase Storage private bucket**, as already designed on the fix branch (migration 046, `pasihai-chat-media`, participant-scoped RLS, signed URLs). Public Cloudinary URLs are the wrong fit for private conversations.

## 4. Evidence

| Test | Result | What it proves |
| --- | --- | --- |
| `scripts/test-cloudinary-signing.mjs` | 19/19 | Signer reproduces Cloudinary's documented example signature (`bfd09f95…`). Folder cannot be chosen or changed by the client (a tampered folder fails signature verification). Bad user/purpose/type rejected. Client sends no preset in signed mode |
| `scripts/test-edge-cloudinary-sign.mjs` (real function under Deno 2.1.4 + local GoTrue) | 9/9 | Real session → 200 and valid signature; no token / forged token → 401; bad input → 400; GET → 405; secret never in the response |
| `scripts/test-cloudinary.mjs` (existing) | 81/81 | Unsigned mode unchanged until the owner switches |

| `scripts/e2e-live-stack.mjs` §7e (app path: `supabase.functions.invoke` → Edge Function, live GoTrue) | 2/2 | The app obtains a signature as a signed-in user, sends folder `pasihai/post/<own id>`, no preset, and the signature verifies with the server secret; signed out → no signature and **no upload is sent** |
| `scripts/e2e-live-stack.mjs` §7c (real Storage API) | 4 media + 3 security | Chat attachments in a private bucket: upload, byte-exact download by both participants, wrong type refused before upload, outsider cannot sign/download/upload |

**Not verified:** an upload to the real Cloudinary API (needs account credentials), the deployed Edge Function on the hosted project, and the 1-hour reuse window: a signed-in user can reuse one signature for more uploads to **their own folder** within that hour (Cloudinary's documentation does not say otherwise). Rate limiting per user is not implemented.

**Sources (checked 2026-11-28):** [Cloudinary: authentication signatures](https://cloudinary.com/documentation/authentication_signatures) · [Supabase: file limits](https://supabase.com/docs/guides/storage/uploads/file-limits) · [Supabase: image transformations](https://supabase.com/docs/guides/storage/serving/image-transformations)

## 5. Owner steps to close S-09 (need your credentials and approval)

1. `supabase secrets set CLOUDINARY_CLOUD_NAME=… CLOUDINARY_API_KEY=… CLOUDINARY_API_SECRET=…`
2. `supabase functions deploy cloudinary-sign`
3. Build the app with `VITE_CLOUDINARY_SIGNING=edge` (and remove `VITE_CLOUDINARY_UPLOAD_PRESET`).
4. Test one post upload and one status upload.
5. **Delete the unsigned preset in the Cloudinary console.** Until this step, the hole stays open whatever the app does.
