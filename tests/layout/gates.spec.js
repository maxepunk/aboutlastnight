/**
 * Layout gate: the whole landing page, before it ships
 *
 * The checks from the design's "Checks before it ships", measured on the
 * built page and judged against tests/layout/targets.json (`today` is the
 * page before this work, `mockup` the design's mock-up):
 *
 * - Phone: no longer than today and the booking widget starts no lower, at
 *   375 by 812 and at every further phone size. At 375 the first photo is
 *   no more than 1.3 screens down and photos cover 20% of the page or more.
 * - Every width: page length within 1% of the mock-up; no sideways scroll.
 * - FAQ questions and Who We Are names stay 12 pixels clear of the arrow.
 * - The photos total no more than 2,700 KB and every one loads lazily.
 * - The ten reach_ events, the analytics tag, the JSON-LD block and where
 *   the in-page links land are as they were.
 * - Photos fade in on scroll, show with reduced motion, and a photo that
 *   fails to load leaves the page the same length.
 * - Layout shift at load is no more than before this work, and scrolling
 *   adds none once the booking bar's pin is held in the page flow; the
 *   whole scroll-through, bar pinning, is recorded, not judged.
 */

const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { test, expect } = require('../utils/fixtures');
const { WIDTHS, PHONE_WIDTHS, ANCHORS, open, measure, arrowGaps, reachNames, anchorLandings } = require('../utils/landing-measure');
const { GTAG_BLOCK } = require('../utils/strip');

const ROOT = path.join(__dirname, '..', '..');
const T = require('./targets.json');
const key = ([w, h]) => `${w}x${h}`;

// ─── Page length ───

for (const size of [[375, 812], ...PHONE_WIDTHS]) {
  test(`phone page no longer than today at ${key(size)}`, async ({ page }) => {
    const today = T.widths[key(size)].today;
    await open(page, '/index.html', size);
    const m = await measure(page);
    expect(m.px, 'page length').toBeLessThanOrEqual(today.px);
    expect(m.widgetPx, 'booking widget start').toBeLessThanOrEqual(today.widgetPx);
    if (size[0] === 375) {
      expect(m.firstPx / size[1], 'first photo, in screens').toBeLessThanOrEqual(1.3);
      expect(m.share, 'photo share of the page').toBeGreaterThanOrEqual(0.20);
    }
  });
}

for (const size of WIDTHS) {
  test(`page length within 1% of the mock-up at ${key(size)}, no sideways scroll`, async ({ page }) => {
    const mockup = T.widths[key(size)].mockup;
    await open(page, '/index.html', size);
    const m = await measure(page);
    expect(Math.abs(m.px - mockup.px) / mockup.px, `page length ${m.px}px, mock-up ${mockup.px}px`).toBeLessThanOrEqual(0.01);
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(scroll[0], 'page scroll width').toBeLessThanOrEqual(scroll[1]);
  });
}

// ─── Arrows ───

for (const size of [[360, 740], [375, 812], [390, 844], [414, 896]]) {
  test(`text stays 12px clear of the arrows at ${key(size)}`, async ({ page }) => {
    await open(page, '/index.html', size);
    const gaps = await arrowGaps(page);
    expect(gaps.faq, 'FAQ questions').toBeGreaterThanOrEqual(12);
    expect(gaps.makers, 'Who We Are names and subtitles').toBeGreaterThanOrEqual(12);
  });
}

// ─── Photo weight ───

test('the photos total no more than 2,700 KB and all load lazily', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0])
    .map((tag) => ({ tag, src: (tag.match(/\ssrc="([^"]*)"/) || [])[1] }))
    .filter((img) => img.src && img.src.startsWith('images/'));
  expect(imgs.length, 'photos on the page').toBeGreaterThan(0);
  for (const { tag, src } of imgs) expect(tag, src).toMatch(/\sloading="lazy"/);
  const files = [...new Set(imgs.map((img) => img.src))];
  const bytes = files.reduce((sum, src) => sum + fs.statSync(path.join(ROOT, src)).size, 0);
  expect(bytes / 1024, `${files.length} files`).toBeLessThanOrEqual(2700);
});

// ─── Analytics ───

test('the ten reach_ events are the same as before', async ({ page }) => {
  expect(await reachNames(page)).toEqual(T.reach);
});

test('the analytics tag and the JSON-LD block are as they were', async () => {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  const base = git('merge-base', 'HEAD', 'main').trim();
  const before = git('show', `${base}:index.html`);
  const now = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const JSON_LD = /<script type="application\/ld\+json">[\s\S]*?<\/script>/g;
  for (const [name, re] of [['analytics tag', GTAG_BLOCK], ['JSON-LD block', JSON_LD]]) {
    const was = before.match(re), is = now.match(re);
    expect(was, `${name} at ${base}`).toHaveLength(1);
    expect(is, `${name} now`).toHaveLength(1);
    expect(is[0], name).toBe(was[0]);
  }
});

// ─── Anchors ───

// #faq lands anywhere in a 10-pixel range from one load of today's page to
// the next, so its tolerance is wider than the other two links'
const ANCHOR_TOLERANCE = { '#book': 3, '#faq': 12, '#submit-evidence': 3 };

test('in-page links land where they do today', async ({ page }) => {
  const got = await anchorLandings(page);
  for (const w of ['375', '1440']) {
    for (const hash of ANCHORS) {
      const want = T.anchors[w][hash];
      expect(Math.abs(got[w][hash] - want), `${hash} at ${w}: ${got[w][hash]}px, was ${want}px`).toBeLessThanOrEqual(ANCHOR_TOLERANCE[hash]);
    }
  }
});

// ─── Motion ───

const opacityOf = (page, el) => page.evaluate((e) => getComputedStyle(e).opacity, el);
const scrollTo = (page, el) => page.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }), el);

test('a photo beside a quote fades in when it scrolls into view', async ({ page }) => {
  // No prepare(): the page as a visitor gets it
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/index.html');
  await page.waitForLoadState('load');
  const photo = await page.evaluateHandle(() => [...document.querySelectorAll('.quote-photo')]
    .find((el) => el.getBoundingClientRect().top > window.innerHeight));
  expect(await photo.evaluate((el) => !!el), 'a quote photo below the screen').toBe(true);
  expect(await opacityOf(page, photo), 'before it scrolls in').toBe('0');
  await scrollTo(page, photo);
  await page.waitForTimeout(1200);
  expect(await opacityOf(page, photo), 'after it scrolls in').toBe('1');
});

test('with reduced motion every new photo block shows once scrolled to', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForLoadState('load');
  const blocks = await page.$$('.quote-photo, .object-row, .night');
  expect(blocks.length, 'five quote photos, the object row and the six-step row').toBe(7);
  for (const block of blocks) {
    await scrollTo(page, block);
    await page.waitForTimeout(1200);
    const name = await block.evaluate((el) => el.className);
    expect(await opacityOf(page, block), name).toBe('1');
  }
});

// Layout shift at 375 by 812. The page before this work already shifts at
// load (the hero heading), and the booking bar leaving the page flow when it
// pins moves whatever is on screen; neither is this work's. So the gates are:
// no more load-time shift than before, and no shift added while scrolling
// once the bar's pin is held in the flow and the photos arrive late.

// Load-time shift of the page before this work: 0.116, measured 2026-11-29
// at merge-base 2b39e351 (Task 6), mostly the hero heading as its font swaps in
const LOAD_SHIFT_BEFORE = 0.116;

/** Count layout shifts from the first paint; open the page at 375 by 812 and let it settle. */
async function loadWithShiftLog(page) {
  await page.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__shifts.push({ value: entry.value, scrollY: window.scrollY, sources: entry.sources.map((s) => {
          const n = s.node, name = n ? (n.id ? '#' + n.id : n.className ? '.' + String(n.className).split(' ').join('.') : n.nodeName) : '(gone)';
          return `${name} y ${Math.round(s.previousRect.y)} -> ${Math.round(s.currentRect.y)}`;
        }) });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
}

const shiftsSoFar = (page) => page.evaluate(() => window.__shifts.slice());
const total = (shifts) => shifts.reduce((sum, s) => sum + s.value, 0);

async function scrollToBottom(page) {
  for (let y = 600; ; y += 600) {
    const end = await page.evaluate((top) => {
      window.scrollTo({ top, behavior: 'instant' });
      return top >= document.documentElement.scrollHeight - window.innerHeight;
    }, y);
    await page.waitForTimeout(150);
    if (end) break;
  }
  await page.waitForTimeout(500);
}

test('layout shift at load is no more than before this work', async ({ page }) => {
  await loadWithShiftLog(page);
  const shift = total(await shiftsSoFar(page));
  test.info().annotations.push({ type: 'load shift', description: shift.toFixed(4) });
  expect(shift, 'layout shift at load').toBeLessThanOrEqual(LOAD_SHIFT_BEFORE + 0.01);
});

test('scrolling adds no layout shift when the bar stays in the flow and photos arrive late', async ({ page }) => {
  await page.route('**/images/aln-*', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.fallback();
  });
  await loadWithShiftLog(page);
  // In this test only: the pinned bar keeps its place in the page flow
  await page.addStyleTag({ content: '.booking-bar.sticky { position: relative !important; animation: none !important; }' });
  const atLoad = (await shiftsSoFar(page)).length;
  await scrollToBottom(page);
  const added = (await shiftsSoFar(page)).slice(atLoad);
  const shift = total(added);
  test.info().annotations.push({ type: 'shift added while scrolling', description: shift.toFixed(4) });
  const moved = added.map((s) => `${s.value.toFixed(4)} at scroll ${Math.round(s.scrollY)}: ${s.sources.join(', ')}`).join('\n  ');
  expect(shift, `layout shift added while scrolling:\n  ${moved}`).toBeLessThanOrEqual(0.01);
});

test('whole scroll-through layout shift, with the bar pinning, is recorded', async ({ page }) => {
  await loadWithShiftLog(page);
  await scrollToBottom(page);
  const shift = total(await shiftsSoFar(page));
  test.info().annotations.push({ type: 'whole scroll-through shift', description: shift.toFixed(4) });
  console.log(`[gates] whole scroll-through layout shift at 375x812, bar pinning: ${shift.toFixed(4)}`);
  expect(Number.isFinite(shift), 'a measured number').toBe(true);
});

// ─── Photos that fail to load ───

for (const size of [[375, 812], [1440, 900]]) {
  test(`the page is the same length when the photos fail at ${key(size)}`, async ({ page }) => {
    await open(page, '/index.html', size);
    const normal = await measure(page);
    await page.route('**/images/aln-*', (route) => route.abort('aborted'));
    await open(page, '/index.html', size);
    const broken = await page.evaluate(() => [...document.images].filter((i) => /\/aln-/.test(i.src) && i.naturalWidth === 0).length);
    expect(broken, 'photos that failed').toBeGreaterThan(0);
    const failed = await measure(page);
    expect(failed.px, 'page length with no photos').toBe(normal.px);
  });
}
