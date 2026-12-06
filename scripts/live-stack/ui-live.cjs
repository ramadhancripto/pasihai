const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const res = []; const ok = (c, l, d='') => { res.push(c); console.log(`${c ? 'PASS' : 'FAIL'}  [ui-live] ${l}${d ? ' — ' + d : ''}`) };
  const email = `ui.${Date.now()}@e2e.local`, pw = 'Test-Pass-12345';
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500);
  ok(await p.locator('input[type="email"]').count() > 0, 'bila session: ukurasa wa kuingia unaonekana (AuthGate)');
  await p.getByRole('button', { name: 'Jiandikishe' }).first().click();
  await p.fill('input[type="email"]', email);
  const name = p.locator('input[placeholder="Jina lako"]'); if (await name.count()) await name.fill('UI Tester');
  const pws = p.locator('input[type="password"]'); for (let i = 0; i < await pws.count(); i++) await pws.nth(i).fill(pw);
  await p.locator('button[type="submit"]').click(); await p.waitForTimeout(4000);
  let inApp = await p.locator('nav, [class*="BottomNav"], [class*="bottomnav"], [class*="psh-nav"]').count() > 0 && await p.locator('input[type="email"]').count() === 0;
  if (!inApp) { // baadhi ya mipangilio hurudisha kwenye "Ingia" baada ya usajili
    if (await p.getByRole('button', { name: 'Ingia' }).count()) await p.getByRole('button', { name: 'Ingia' }).first().click();
    await p.fill('input[type="email"]', email); await p.locator('input[type="password"]').first().fill(pw);
    await p.locator('button[type="submit"]').click(); await p.waitForTimeout(4000);
    inApp = await p.locator('input[type="email"]').count() === 0;
  }
  ok(inApp, 'usajili + kuingia kupitia UI (GoTrue halisi ya ndani)');
  await p.screenshot({ path: '/tmp/ui-live-home.png' });
  await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3000);
  ok(await p.locator('input[type="email"]').count() === 0, 'session inadumu baada ya reload');
  const stored = await p.evaluate(() => Object.keys(localStorage).filter(k => k.includes('auth-token')).length);
  ok(stored > 0, 'token ya session imehifadhiwa na supabase-js', `keys=${stored}`);
  ok(errs.length === 0, 'hakuna page errors', errs.slice(0, 2).join(' | '));
  console.log(`\nUI LIVE: ${res.filter(Boolean).length}/${res.length} zimepita`);
  await b.close();
})();
