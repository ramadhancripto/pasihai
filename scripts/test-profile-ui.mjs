import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const baseUrl = process.env.PASIHAI_UI_TEST_URL
if (!baseUrl) {
  console.error('BLOCKED: set PASIHAI_UI_TEST_URL to an explicitly configured mock-mode app.')
  process.exit(2)
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
const pageErrors = []
page.on('pageerror', (error) => pageErrors.push(error.message))
try {
  const response = await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  assert.equal(response?.status(), 200)
  await page.getByRole('button', { name: 'Akaunti', exact: true }).click()
  const dialog = page.locator('[role="dialog"]').first()
  await dialog.waitFor()
  await dialog.getByText(/Data ya majaribio \(mock\)/).waitFor({ state: 'visible', timeout: 20000 })
  assert.match(await dialog.innerText(), /Data ya majaribio \(mock\)/, 'Refusing to run the write-style UI flow unless the app identifies its data as mock.')
  await dialog.getByRole('button', { name: 'Hariri wasifu' }).click()
  const fields = dialog.locator('input[type="text"]')
  assert.equal(await fields.count(), 3)
  await fields.nth(0).fill('Asha UI regression')
  await fields.nth(1).fill('Profile form saves and reports its result.')
  await fields.nth(2).fill('Dar es Salaam')
  await dialog.getByRole('button', { name: 'Hifadhi mabadiliko' }).click()
  await page.getByRole('status').filter({ hasText: 'Wasifu wako umesasishwa' }).waitFor()
  assert.match(await dialog.innerText(), /Asha UI regression/)
  assert.match(await dialog.innerText(), /Profile form saves and reports its result\./)
  assert.deepEqual(pageErrors, [])
  console.log('Profile UI regression passed in explicit mock mode (390×844).')
} finally {
  await browser.close()
}
