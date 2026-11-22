#!/usr/bin/env node
/**
 * audit-ui-states.cjs — hali za mwingiliano
 *
 * Kila hali hupigwa kwenye ukurasa MPYA (fresh load) ili hali ya awali
 * isiingilie — somo lililopatikana kwenye capture ya awali.
 *
 * Matokeo → docs/audit/states/
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'http://127.0.0.1:5180/preview/';
const OUT = 'docs/audit/states';
const V = { width: 390, height: 844 };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const timing = [];

  async function fresh(hash = '#/home') {
    const ctx = await browser.newContext({
      viewport: V, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    });
    await ctx.addInitScript(() => localStorage.setItem('pasihai-theme', 'light'));
    const page = await ctx.newPage();
    await page.goto(BASE + hash, { waitUntil: 'networkidle' });
    await page.waitForTimeout(5000); // splash 1.5s + fade + settle
    return { ctx, page };
  }

  async function capture(name, hash, action) {
    const { ctx, page } = await fresh(hash);
    const t0 = Date.now();
    try {
      await action(page);
      const ms = Date.now() - t0;
      await page.screenshot({ path: path.join(OUT, `${name}.png`) });
      timing.push({ name, ms });
      console.log(`  ✓ ${name}.png (${ms}ms)`);
    } catch (e) {
      console.log(`  ✗ ${name}: ${e.message.slice(0, 70)}`);
    }
    await ctx.close();
  }

  console.log('states:');

  await capture('01-create-panel', '#/home', async (p) => {
    await p.locator('.psh-createbar__plus').click({ timeout: 10000 });
    await p.waitForTimeout(1100);
  });

  await capture('02-create-sheet', '#/home', async (p) => {
    const b = p.locator('[aria-label="Fungua menyu ya kuunda"]');
    if (await b.count()) await b.first().click({ timeout: 10000 });
    await p.waitForTimeout(1100);
  });

  await capture('03-more-menu', '#/home', async (p) => {
    await p.locator('[aria-label="Menyu"]').click({ timeout: 10000 });
    await p.waitForTimeout(1100);
  });

  await capture('04-comments', '#/home', async (p) => {
    await p.locator('[aria-label*="Maoni"]').first().click({ timeout: 10000 });
    await p.waitForTimeout(1400);
  });

  await capture('05-profile', '#/home', async (p) => {
    await p.locator('[aria-label="Akaunti"]').click({ timeout: 10000 });
    await p.waitForTimeout(1600);
  });

  await capture('06-notifications', '#/home', async (p) => {
    await p.locator('[aria-label="Taarifa"]').click({ timeout: 10000 });
    await p.waitForTimeout(1400);
  });

  await capture('07-chat-thread', '#/chat', async (p) => {
    await p.locator('.psh-chat__row').first().click({ timeout: 10000 });
    await p.waitForTimeout(1400);
  });

  await capture('08-empty-search', '#/spaces', async (p) => {
    const s = p.locator('.psh-spaces__input, input[type="search"]').first();
    await s.fill('zzzzqqqxxx', { timeout: 10000 });
    await s.press('Enter');          // form onSubmit ndio una-apply query
    await p.waitForTimeout(1500);
  });

  await capture('09-focus-visible', '#/home', async (p) => {
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');
    await p.waitForTimeout(400);
    const info = await p.evaluate(() => {
      const a = document.activeElement;
      if (!a) return null;
      const cs = getComputedStyle(a);
      return {
        tag: a.tagName.toLowerCase(),
        label: a.getAttribute('aria-label'),
        outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
        boxShadow: cs.boxShadow.slice(0, 70),
      };
    });
    timing.push({ name: 'focus-ring', detail: info });
    console.log('     focus:', JSON.stringify(info));
  });

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'timing.json'), JSON.stringify(timing, null, 2));
  console.log('\nfile →', OUT);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
