// Universal Group Creation — browser journey (hatua 1–10).
import { chromium } from 'playwright'

const BASE = process.env.SMOKE_BASE || 'http://localhost:5173'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|Download the React DevTools/i.test(m.text())) errors.push(m.text())
})

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) {
    pass += 1
    console.log(`✓ ${label}`)
  } else {
    fail += 1
    console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`)
  }
}

await page.goto(`${BASE}/#/chat`, { waitUntil: 'networkidle' })
await page.waitForSelector('.psh-chat__fab', { timeout: 15000 })
await page.locator('.psh-chat__filters button', { hasText: 'Vikundi' }).first().click().catch(() => {})
await page.locator('[aria-label="Kikundi Kipya"]:visible').first().click()
await page.waitForSelector('.psh-swz[data-stage="group-wizard"]', { timeout: 10000 })

const step = () => page.locator('.psh-swz[data-stage="group-wizard"]').getAttribute('data-step')
ok((await step()) === '1', 'UI: stage 1')
ok((await page.locator('text=Optional details can be added or updated later in Group Settings.').count()) >= 1, 'UI: skip helper')
await page.locator('#gw-name').fill('  Umoja wa Dar  ')
await page.locator('textarea[aria-label="Group Description"]').fill('Mazungumzo ya jiji')
await page.getByRole('button', { name: /Continue/ }).click()
ok((await step()) === '2', 'UI: stage 2')
await page.locator('textarea[aria-label="Purpose"]').fill('Kusaidiana')
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '3', 'UI: stage 3')
await page.getByRole('radio', { name: 'Public Group' }).click()
await page.getByRole('radio', { name: 'Discoverable' }).click()
await page.getByRole('radio', { name: 'Request to Join' }).click()
const summary = await page.locator('[data-testid="access-summary"]').innerText()
ok(/Public/.test(summary) && /Discoverable/.test(summary) && /Request to Join/.test(summary), 'UI: access summary live', summary.slice(0, 80))
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '4', 'UI: stage 4 membership')
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '5', 'UI: stage 5 roles')
ok((await page.locator('text=Recommended Permissions').count()) >= 1, 'UI: recommended permissions')
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '6', 'UI: stage 6 chat')
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '7', 'UI: stage 7 safety')
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '8', 'UI: stage 8 notifications')
await page.getByRole('button', { name: /Next/ }).click()
ok((await step()) === '9', 'UI: stage 9 review')
ok((await page.locator('text=Umoja wa Dar').count()) >= 1, 'UI: review shows real name')
ok((await page.getByRole('button', { name: 'Edit Identity' }).count()) >= 1, 'UI: edit identity')
await page.getByRole('button', { name: 'Edit Identity' }).click()
ok((await step()) === '1', 'UI: edit returns to stage 1')
ok((await page.locator('#gw-name').inputValue()).includes('Umoja wa Dar'), 'UI: name preserved on edit')
for (let i = 0; i < 8; i++) {
  const btn = page.getByRole('button', { name: i === 0 ? /Continue/ : /Next/ })
  await btn.click()
  await page.waitForTimeout(150)
}
ok((await step()) === '9', 'UI: forward returns to review')
const add = page.getByRole('button', { name: /^Ongeza —/ }).first()
await add.click()
await page.getByRole('button', { name: 'Create Group' }).click()
await page.waitForSelector('[data-stage="group-success"]', { timeout: 8000 })
const success = await page.locator('[data-stage="group-success"]').innerText()
ok(/Group Created Successfully!/.test(success), 'UI: success heading')
ok(/Hongera! Group yako imeundwa kwa mafanikio/.test(success), 'UI: Swahili success copy')
ok((await page.getByRole('button', { name: 'Open Group Home' }).count()) === 1, 'UI: Open Group Home is present')
await page.getByRole('button', { name: 'Open Group Home' }).click()
await page.waitForTimeout(600)
const thread = await page.locator('.psh-thread, .psh-chat-thread, [data-thread]').count()
const titleVisible = await page.locator('text=Umoja wa Dar').count()
ok(titleVisible >= 1, 'UI: Open Group Home shows the created group', `thread=${thread} title=${titleVisible}`)
ok(errors.length === 0, 'UI: no console errors', errors.slice(0, 2).join(' | '))

console.log(`\n${pass}/${pass + fail} zimepita`)
await browser.close()
if (fail) process.exit(1)
