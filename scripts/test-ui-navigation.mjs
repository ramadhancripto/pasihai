#!/usr/bin/env node
// Layout/navigation smoke test only. Run only against a dev server launched
// explicitly with VITE_SUPABASE_MODE=mock; it performs no content mutations
// and makes no claim about Supabase, RLS, persistence, or account workflows.
import assert from 'node:assert/strict'
import { resolveLoopbackHttpUrl } from './offline-browser-target.mjs'

const base = process.env.PASIHAI_UI_TEST_URL
if (!base || process.env.PASIHAI_UI_TEST_MODE !== 'mock') {
  console.error('BLOCKED: provide PASIHAI_UI_TEST_URL and PASIHAI_UI_TEST_MODE=mock for layout/navigation checks.')
  process.exit(2)
}
try {
  resolveLoopbackHttpUrl(base, 'PASIHAI_UI_TEST_URL')
} catch (error) {
  console.error(`BLOCKED: ${error.message}`)
  process.exit(2)
}

const { chromium } = await import('playwright')
const browser = await chromium.launch({ headless: true })
const errors = []
const routes = ['Home', 'Chat', 'Gundua', 'Spaces', 'Business']
try {
  for (const viewport of [
    { width: 390, height: 844, label: 'mobile 390×844' },
    { width: 1440, height: 900, label: 'desktop 1440×900' },
  ]) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, locale: 'sw-TZ', serviceWorkers: 'block' })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(`${viewport.label}: ${error.message}`))
    const response = await page.goto(base, { waitUntil: 'commit', timeout: 60000 })
    assert.equal(response?.status(), 200, `${viewport.label}: app returns HTTP 200`)
    await page.locator('.psh-nav__btn').first().waitFor({ state: 'visible', timeout: 45000 })
    if (viewport.label.startsWith('mobile')) {
      const chatChunkPattern = /\/(?:src\/pages\/Chat\.jsx|assets\/Chat-[^/]+\.js)(?:[?#]|$)/
      await page.route(chatChunkPattern, (route) => route.abort('connectionreset'), { times: 1 })
      await page.locator('.psh-nav__btn').filter({ hasText: 'Chat' }).click()
      const chunkError = page.getByRole('alert').filter({ hasText: 'Sehemu hii haikupakiwa' })
      await chunkError.waitFor({ state: 'visible', timeout: 20000 })
      await page.unroute(chatChunkPattern)
      await chunkError.getByRole('button', { name: 'Jaribu tena' }).click()
      await page.locator('.psh-nav__btn.is-active .psh-nav__label').getByText('Chat', { exact: true }).waitFor({ timeout: 30000 })
      await page.locator('.psh-lazy-loading').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
      assert.ok(!(await page.locator('main').innerText()).includes('Inapakia ukurasa'), 'retry after failed page chunk loads the actual page')
    }
    for (const route of routes) {
      await page.locator('.psh-nav__btn').filter({ hasText: route }).click()
      await page.locator('.psh-nav__btn.is-active .psh-nav__label').getByText(route, { exact: true }).waitFor({ timeout: 15000 })
      assert.equal(await page.locator('main').count(), 1, `${route}: one main landmark`)
      const hasContent = await page.locator('main').innerText()
      assert.ok(hasContent.trim().length > 0, `${route}: visible main content`)
    }
    await page.locator('.psh-nav__btn').filter({ hasText: 'Spaces' }).click()
    const community = page.locator('.psh-spc[data-kind="community"]').first()
    await community.waitFor({ state: 'visible', timeout: 20000 })
    await community.locator('.psh-spc__main').click()
    const detail = page.locator('.psh-sp--detail')
    await detail.waitFor({ state: 'visible', timeout: 20000 })
    const groupsTab = page.getByRole('tab', { name: 'Vikundi', exact: true })
    await groupsTab.click()
    await page.locator('[data-community-groups]').waitFor({ state: 'visible', timeout: 15000 })
    assert.equal(await groupsTab.getAttribute('aria-selected'), 'true', `${viewport.label}: nested community Groups tab selected`)
    const width = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
    assert.ok(width.scroll <= width.client + 1, `${viewport.label}: no horizontal overflow (${width.scroll}/${width.client})`)
    await context.close()
  }
  assert.deepEqual(errors, [], 'no uncaught page errors')
  console.log('UI navigation/layout passed: five main tabs at mobile and desktop; no backend operations performed.')
} finally {
  await browser.close()
}
