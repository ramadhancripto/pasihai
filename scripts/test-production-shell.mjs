// Run against `npm run preview` after a live-configured production build.
// This does not sign up or sign in, and sends no test writes to Supabase.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = process.env.PASIHAI_PREVIEW_URL || 'http://127.0.0.1:4173/'
const channel = process.env.PASIHAI_BROWSER_CHANNEL
const browser = await chromium.launch(channel ? { channel } : {})
try {
  const context = await browser.newContext()
  const errors = []
  const registration = async (page) => {
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Jiandikishe', exact: true }).click()
    await page.locator('input[type=email]').waitFor()
  }
  const page = await context.newPage()
  await registration(page)
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  const files = await page.evaluate(async () => {
    const key = (await caches.keys()).find((name) => name.startsWith('pasihai-shell-v2-'))
    return key ? (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname) : []
  })
  assert.ok(files.includes('/index.html'))
  assert.ok(files.some((f) => f.includes('supabaseChatRepository')), 'lazy repository chunk must be offered offline')
  await context.setOffline(true)
  await page.close()
  await registration(await context.newPage())
  assert.deepEqual(errors, [])
  console.log(`PASS: production shell and signup navigation after offline tab reopen (${files.length} precached assets)`)
} finally {
  await browser.close()
}
