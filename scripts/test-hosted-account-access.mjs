// Read-only hosted verification with the app's configured publishable key.
// Set PASIHAI_TEST_EMAIL and PASIHAI_TEST_PASSWORD locally for a confirmed test account.
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom',
})
const probes = [['posts', 'id'], ['profiles', 'user_id'], ['spaces', 'id']]
async function probe(client, role) {
  let ok = true
  for (const [table, column] of probes) {
    const { error, status } = await client.from(table).select(column).limit(0)
    console.log(`${role}: GET /rest/v1/${table}?select=${column}&limit=0 -> ${status}${error ? ` ${error.code}: ${error.message}` : ''}`)
    ok &&= !error
  }
  return ok
}

try {
  const { supabaseConfig } = await vite.ssrLoadModule('/src/lib/supabaseConfig.js')
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  assert.ok(supabaseConfig.isLive, 'Configure the app for Supabase live mode first.')
  const anon = createClient(supabaseConfig.url, supabaseConfig.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  await probe(anon, 'anon')

  const email = process.env.PASIHAI_TEST_EMAIL
  const password = process.env.PASIHAI_TEST_PASSWORD
  if (!email || !password) {
    console.error('BLOCKED: set PASIHAI_TEST_EMAIL and PASIHAI_TEST_PASSWORD locally for a confirmed test account.')
    process.exitCode = 2
  } else {
    const client = getSupabaseClient()
    const { data, error } = await client.auth.signInWithPassword({ email, password })
    if (error) throw new Error(`Supabase Auth login failed: ${error.code || error.name}`)
    assert.ok(data.session?.access_token && data.user?.id, 'Authentication did not issue a user session.')
    try {
      const { data: verified, error: verifyError } = await client.auth.getUser()
      if (verifyError) throw new Error(`Supabase could not validate the user session: ${verifyError.code || verifyError.name}`)
      assert.equal(verified.user?.id, data.user.id)
      console.log('PASS: signed in and verified user with Supabase Auth.')
      assert.ok(await probe(client, 'authenticated'), 'Signed-in table access failed; inspect the named privileges and policies.')
      const { supabaseIdentityRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseIdentityRepository.js')
      const { supabaseContentRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseContentRepository.js')
      const profile = await supabaseIdentityRepository.getUser(data.user.id)
      assert.equal(profile?.id, data.user.id, 'The signed-in account has no readable real profile row.')
      console.log('PASS: repository read returned the actual signed-in profile.')
      assert.ok(Array.isArray(await supabaseContentRepository.listFeed()))
      console.log('PASS: live feed repository read succeeded.')
    } finally {
      await client.auth.signOut({ scope: 'local' })
    }
  }
} finally {
  await vite.close()
}
