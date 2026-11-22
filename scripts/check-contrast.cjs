#!/usr/bin/env node
/**
 * check-contrast.cjs — kipimo cha contrast cha WCAG 2.1 AA
 *
 * Inahitaji preview server inayotumia fixtures:
 *   npm run dev:preview        # port 5180
 *   node scripts/check-contrast.cjs
 *
 * Exit code 1 kama kuna hitilafu yoyote < 4.5:1 (au 3:1 kwa maandishi makubwa).
 * Bila --all inaonyesha tu 8 mbaya zaidi kwa kila skrini.
 *
 * Siyo unit test — hii ni chombo cha kupima UI halisi.
 * Haihitaji .env.local; preview server inatumia fixtures.
 */
const { chromium } = require('playwright');

const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:5180/preview/';
const ROUTES = [
  ['home', '#home'],
  ['chat', '#chat'],
  ['gundua', '#gundua'],
  ['spaces', '#spaces'],
  ['business', '#business'],
];
const THEMES = (process.env.THEMES || 'light,dark').split(',');
const SHOW_ALL = process.argv.includes('--all');

// Aina moja ya hitilafu (rangi + ukubwa sawa) inaripotiwa mara moja,
// ikionyesha ni mara ngapi imetokea kwenye skrini.

function contrastScript() {
  const toRGBA = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const a = m[1].split(',').map(Number);
    return { r: a[0], g: a[1], b: a[2], a: a[3] === undefined ? 1 : a[3] };
  };
  const lum = (c) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const blend = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });
  // Background halisi: panda juu hadi upate rangi isiyo wazi kabisa
  const bgOf = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const c = toRGBA(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.55) return c;
      n = n.parentElement;
    }
    return toRGBA(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
  };

  const out = [];
  for (const el of document.querySelectorAll('*')) {
    const txt = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join('');
    if (!txt) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.35) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    // Kipengele chini ya fold haliwezi kuonekana kwenye screenshot — kipime pia
    let fg = toRGBA(cs.color);
    if (!fg) continue;
    const bg = bgOf(el);
    if (fg.a < 1) fg = blend(fg, bg);
    const L1 = lum(fg), L2 = lum(bg);
    const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize);
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    if (cr >= need) continue;

    out.push({
      text: txt.slice(0, 40),
      ratio: +cr.toFixed(2),
      need,
      size: +size.toFixed(1),
      fg: cs.color,
      bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
    });
  }
  // Chuja marudio (rangi moja + ukubwa mmoja = aina moja ya hitilafu),
  // kisha panga kwa ubaya
  const byKey = new Map();
  for (const x of out) {
    const k = `${x.fg}|${x.bg}|${x.size}`;
    const prev = byKey.get(k);
    if (!prev) byKey.set(k, { ...x, count: 1 });
    else prev.count += 1;
  }
  return [...byKey.values()].sort((a, b) => a.ratio - b.ratio);
}

(async () => {
  const browser = await chromium.launch();
  let total = 0;
  let worst = { ratio: 99 };

  for (const theme of THEMES) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      colorScheme: theme,
    });
    // useTheme inasoma localStorage — prefs za device hazitoshi
    await ctx.addInitScript((t) => localStorage.setItem('pasihai-theme', t), theme);

    for (const [name, hash] of ROUTES) {
      const page = await ctx.newPage();
      await page.goto(BASE + hash, { waitUntil: 'networkidle' });
      // Splash: 1.5s + fade 0.4s → subiri 4s
      await page.waitForTimeout(4200);
      const issues = await page.evaluate(`(${contrastScript.toString()})()`);
      if (issues.length) {
        console.log(`\n[${theme}/${name}]  ${issues.length} aina za hitilafu`);
        const shown = SHOW_ALL ? issues : issues.slice(0, 8);
        for (const x of shown) {
          console.log(
            `  ${String(x.ratio).padStart(5)}:1 (inahitaji ${x.need}) ${x.size}px` +
            ` "${x.text}" fg=${x.fg} bg=${x.bg}` +
            (x.count > 1 ? `  ×${x.count}` : '')
          );
        }
        if (!SHOW_ALL && issues.length > 8) console.log(`  … na ${issues.length - 8} zaidi (--all)`);
      }
      total += issues.length;
      if (issues.length && issues[0].ratio < worst.ratio) worst = { ...issues[0], theme, name };
      await page.close();
    }
    await ctx.close();
  }

  await browser.close();

  console.log('\n' + '─'.repeat(60));
  if (!total) {
    console.log('✓ Hakuna hitilafu za contrast.');
    process.exit(0);
  }
  console.log(`✗ ${total} aina za hitilafu za contrast.`);
  if (worst.ratio < 99) {
    console.log(`  Mbaya zaidi: ${worst.ratio}:1 kwenye ${worst.theme}/${worst.name}` +
                ` — "${worst.text}" (${worst.fg} juu ya ${worst.bg})`);
  }
  console.log('  Maelezo: docs/A11Y-CONTRAST-FINDINGS.md');
  process.exit(1);
})().catch((e) => {
  console.error('Kipimo kimeshindikana:', e.message);
  process.exit(2);
});
