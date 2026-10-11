const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

// Uses the development gallery and the actual mobile SVG components, not copies.
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${process.env.QA_EXPO_URL || 'http://localhost:8082'}/dev/icons`, { timeout: 180000 });
    await page.getByText('Icon rendering check', { exact: true }).waitFor({ timeout: 180000 });
    const report = { scope: 'Expo web SVG rendering; physical Android is not covered', widths: [] };
    for (const width of [320, 393, 430]) {
      await page.setViewportSize({ width, height: 852 });
      const result = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-testid^="icon-check-"]')];
        const failures = [];
        for (const card of cards) {
          const svgs = [...card.querySelectorAll('svg')];
          if (svgs.length !== 2) failures.push(`${card.dataset.testid}: missing pair`);
          for (const svg of svgs) {
            const rect = svg.getBoundingClientRect();
            const box = svg.getBBox();
            const visible = [...svg.querySelectorAll('path')].some(p => {
              const style = getComputedStyle(p);
              return Number(style.opacity) > 0 && (style.fill !== 'none' || (style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0));
            });
            // Horizontal/vertical strokes legitimately have a zero-height/width geometric box.
            if (rect.width !== 24 || rect.height !== 24 || Math.max(box.width, box.height) <= 0 || !visible)
              failures.push(`${card.dataset.testid}: empty or collapsed SVG`);
          }
        }
        return { cards: cards.length, svgs: cards.length * 2, failures, overflow: document.documentElement.scrollWidth > innerWidth };
      });
      assert.ok(result.cards > 80, 'All three registries should be present');
      assert.deepEqual(result.failures, []);
      assert.equal(result.overflow, false, 'Gallery must fit the viewport');
      report.widths.push({ width, ...result });
    }
    assert.deepEqual(errors, [], 'No runtime errors');
    const out = path.resolve(__dirname, '../../.local/icon-pass');
    fs.mkdirSync(out, { recursive: true });
    await page.screenshot({ path: path.join(out, 'gallery.png'), fullPage: true });
    fs.writeFileSync(path.join(out, 'gallery-report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
