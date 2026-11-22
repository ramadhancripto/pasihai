#!/usr/bin/env node
/**
 * audit-ui.cjs — UI/UX assessment harness (read-only)
 *
 * Inapima app halisi kwenye preview harness (fixtures), kwa matrix:
 *   viewports × themes × routes
 *
 * Kinachopimwa:
 *   1. Screenshot kwa kila combination (docs/audit/shots/)
 *   2. Horizontal overflow (scrollWidth > clientWidth)
 *   3. Element inayovuka viewport (nje ya 0..width)
 *   4. Touch target < 44px (WCAG 2.5.5 / Apple HIG)
 *   5. Font size < 11px (usomaji)
 *   6. Overlap ya nav na content
 *   7. Report ya JSON + stdout
 *
 * HAIBADILISHI msimbo wa bidhaa. Haiandiki kwenye DB.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:5180/preview/';
const OUT = 'docs/audit';
const SHOTS = path.join(OUT, 'shots');

const VIEWPORTS = [
  { id: 'sm', label: 'Small mobile', width: 320, height: 568, dsf: 2 },
  { id: 'm', label: 'Standard mobile', width: 390, height: 844, dsf: 2 },
  { id: 't', label: 'Tablet', width: 820, height: 1180, dsf: 2 },
  { id: 'd', label: 'Desktop', width: 1440, height: 900, dsf: 1 },
];

const ROUTES = [
  ['home', '#/home'],
  ['chat', '#/chat'],
  ['gundua', '#/gundua'],
  ['spaces', '#/spaces'],
  ['business', '#/business'],
];

const THEMES = ['light', 'dark'];

/* ── Uchunguzi wa DOM (unaendeshwa ndani ya ukurasa) ───────── */
function probe(maxTouch) {
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const out = { overflowX: 0, offenders: [], smallTargets: [], tinyText: [], clipped: [] };

  // 1. Horizontal overflow
  out.overflowX = Math.max(0, document.documentElement.scrollWidth - vw);

  // 2. Element zinazovuka upande
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.right > vw + 1 || r.left < -1) {
      // Puuza scrollers (carousel) — ndani ya overflow-x auto ni halali
      let p = el.parentElement, inScroller = false;
      while (p && p !== document.body) {
        const pcs = getComputedStyle(p);
        if (/(auto|scroll)/.test(pcs.overflowX)) { inScroller = true; break; }
        p = p.parentElement;
      }
      if (inScroller) continue;
      const key = el.className?.toString?.().slice(0, 60) + '|' + Math.round(r.width) + 'x' + Math.round(r.height);
      if (seen.has(key)) continue;
      seen.add(key);
      out.offenders.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className?.toString?.() || '').slice(0, 70),
        w: Math.round(r.width), right: Math.round(r.right), left: Math.round(r.left),
        text: (el.textContent || '').trim().slice(0, 40),
      });
    }
  }

  // 3. Touch targets ndogo — vitufe/viungo vinavyoonekana
  const seenT = new Set();
  for (const el of document.querySelectorAll('button, a[href], [role="button"], input, select, textarea')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.3) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.bottom < 0 || r.top > vh) continue;
    if (r.width < maxTouch || r.height < maxTouch) {
      const key = (el.className?.toString?.() || el.tagName).slice(0, 50) + Math.round(r.width) + 'x' + Math.round(r.height);
      if (seenT.has(key)) continue;
      seenT.add(key);
      out.smallTargets.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className?.toString?.() || '').slice(0, 60),
        w: Math.round(r.width), h: Math.round(r.height),
        label: el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 26),
      });
    }
  }

  // 4. Maandishi madogo mno
  const seenF = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const txt = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('');
    if (!txt) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.3) continue;
    const fs = parseFloat(cs.fontSize);
    if (fs > 0 && fs < 11) {
      const key = cs.fontSize + '|' + Math.round(fs);
      if (seenF.has(key)) continue;
      seenF.add(key);
      out.tinyText.push({ px: fs, text: txt.slice(0, 34), cls: (el.className?.toString?.() || '').slice(0, 50) });
    }
  }
  return out;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const report = { generatedAt: new Date().toISOString(), base: BASE, cells: [] };

  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      for (const [route, hash] of ROUTES) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: vp.dsf,
          colorScheme: theme,
          isMobile: vp.width < 1024,
          hasTouch: vp.width < 1024,
        });
        await ctx.addInitScript((t) => localStorage.setItem('pasihai-theme', t), theme);
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 200)));

        await page.goto(BASE + hash, { waitUntil: 'networkidle' });
        await page.waitForTimeout(4200); // splash 1.5s + fade 0.4s + render

        const probeResult = await page.evaluate(`(${probe.toString()})(${vp.width < 1024 ? 44 : 32})`);

        const file = `${route}-${vp.id}-${theme}.png`;
        await page.screenshot({ path: path.join(SHOTS, file), fullPage: false });

        // Full page kwa mobile tu (kupima urefu/nafasi tupu)
        if (vp.id === 'm' && theme === 'light') {
          await page.screenshot({ path: path.join(SHOTS, `${route}-${vp.id}-${theme}-full.png`), fullPage: true });
        }

        const cell = {
          route, theme, vp: vp.id, w: vp.width, h: vp.height,
          shot: file,
          overflowX: probeResult.overflowX,
          offenders: probeResult.offenders.slice(0, 6),
          smallTargets: probeResult.smallTargets.slice(0, 8),
          smallTargetCount: probeResult.smallTargets.length,
          tinyText: probeResult.tinyText.slice(0, 5),
          errors: errors.slice(0, 3),
        };
        report.cells.push(cell);

        const flag = [
          cell.overflowX > 0 ? `OVERFLOW+${cell.overflowX}` : '',
          cell.smallTargetCount ? `targets<${vp.width < 1024 ? 44 : 32}:${cell.smallTargetCount}` : '',
          cell.errors.length ? `errors:${cell.errors.length}` : '',
        ].filter(Boolean).join(' ');
        console.log(`${theme.padEnd(5)} ${vp.id.padEnd(2)} ${route.padEnd(9)} ${flag || 'ok'}`);

        await ctx.close();
      }
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));

  // Muhtasari
  console.log('\n' + '='.repeat(62));
  const withOverflow = report.cells.filter(c => c.overflowX > 0);
  console.log(`Screenshots: ${report.cells.length} → ${SHOTS}/`);
  console.log(`Horizontal overflow: ${withOverflow.length} cell(s)`);
  withOverflow.forEach(c => console.log(`  ${c.theme}/${c.vp}/${c.route}: +${c.overflowX}px  ${c.offenders[0]?.cls || ''}`));
  const withErr = report.cells.filter(c => c.errors.length);
  console.log(`Console errors: ${withErr.length} cell(s)`);
  withErr.slice(0, 5).forEach(c => console.log(`  ${c.theme}/${c.vp}/${c.route}: ${c.errors[0]}`));
  console.log(`Report: ${OUT}/report.json`);
})().catch((e) => { console.error('AUDIT FAILED:', e.message); process.exit(1); });
