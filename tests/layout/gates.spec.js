/**
 * Layout gate: the whole landing page, before it ships
 *
 * Holds whatever the content is. Page lengths are not judged here: they
 * move with every FAQ item and paragraph, and the approved build's lengths
 * are in tests/acceptance/landing-lengths.spec.js.
 *
 * - Every width: no sideways scroll.
 * - FAQ questions and Who We Are names stay 12 pixels clear of the arrow.
 * - The photos total no more than PHOTO_BUDGET_KB and every one loads lazily.
 * - The ten reach_ events and where the in-page links land are as they
 *   were (tests/layout/targets.json).
 * - Photos fade in on scroll, show with reduced motion, and a photo that
 *   fails to load leaves the page the same length.
 * - Every layout shift at load comes from the hero or the booking bar under
 *   it (LOAD_SHIFT_ALLOWED), and scrolling
 *   adds none once the booking bar's pin is held in the page flow (a
 *   control proves a late photo with no size would be caught); the whole
 *   scroll-through, bar pinning, is recorded, not judged.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { WIDTHS, PHOTO_BUDGET_KB, ANCHORS, open, measure, arrowGaps, reachNames, anchorLandings } = require('../utils/landing-measure');

const ROOT = path.join(__dirname, '..', '..');
const T = require('./targets.json');
const key = ([w, h]) => `${w}x${h}`;

// ─── Sideways scroll ───

for (const size of WIDTHS) {
  test(`no sideways scroll at ${key(size)}`, async ({ page }) => {
    await open(page, '/index.html', size);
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

test(`the photos total no more than ${PHOTO_BUDGET_KB} KB and all load lazily`, async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0])
    .map((tag) => ({ tag, src: (tag.match(/\ssrc="([^"]*)"/) || [])[1] }))
    .filter((img) => img.src && img.src.startsWith('images/'));
  expect(imgs.length, 'photos on the page').toBeGreaterThan(0);
  for (const { tag, src } of imgs) expect(tag, src).toMatch(/\sloading="lazy"/);
  const files = [...new Set(imgs.map((img) => img.src))];
  const bytes = files.reduce((sum, src) => sum + fs.statSync(path.join(ROOT, src)).size, 0);
  expect(bytes / 1024, `${files.length} files`).toBeLessThanOrEqual(PHOTO_BUDGET_KB);
});

// ─── Analytics ───
// The analytics tag itself is checked in quick mode (landing-structure.spec.js)

test('the ten reach_ events are the same as before', async ({ page }) => {
  expect(await reachNames(page)).toEqual(T.reach);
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
  for (const sel of ['.quote-photo', '.object-row', '.night']) expect(await page.locator(sel).count(), sel).toBeGreaterThan(0);
  const blocks = await page.$$('.quote-photo, .object-row, .night');
  for (const block of blocks) {
    await scrollTo(page, block);
    await page.waitForTimeout(1200);
    const name = await block.evaluate((el) => el.className);
    expect(await opacityOf(page, block), name).toBe('1');
  }
});

// Layout shift at 375 by 812. The page before this work already shifts at
// load (the hero heading reflows as its web font swaps in), and the booking
// bar leaving the page flow when it pins moves whatever is on screen;
// neither is this work's. So the gates are: every shift at load, before any
// scrolling, has its sources inside LOAD_SHIFT_ALLOWED, and no shift is added
// while scrolling once the bar's pin is held in the flow and the photos arrive late.

// Where a load-time shift may come from. The hero reflows as its web font
// swaps in. The booking bar sits directly under the hero, so that reflow
// pushes it 4 pixels. Both are outside the photo upgrade's scope. Anything
// this work added that moves at load is outside both, and still fails.
const LOAD_SHIFT_ALLOWED = ['.hero', '#booking-bar'];

/** Count layout shifts from the first paint; open the page at 375 by 812 and let it settle. */
async function loadWithShiftLog(page) {
  await page.addInitScript((allowed) => {
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__shifts.push({ value: entry.value, scrollY: window.scrollY, sources: entry.sources.map((s) => {
          const n = s.node, el = n && (n.nodeType === 1 ? n : n.parentElement);
          const name = n ? (n.id ? '#' + n.id : n.className ? '.' + String(n.className).split(' ').join('.') : n.nodeName) : '(gone)';
          return { allowed: !!(el && el.closest(allowed.join(', '))),
            text: `${name} y ${Math.round(s.previousRect.y)} -> ${Math.round(s.currentRect.y)}` };
        }) });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  }, LOAD_SHIFT_ALLOWED);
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

const describe = (shifts) => shifts.map((s) => `${s.value.toFixed(4)} at scroll ${Math.round(s.scrollY)}: ${s.sources.map((x) => x.text).join(', ')}`).join('\n  ');

test('every layout shift at load comes from the hero or the booking bar', async ({ page }) => {
  await loadWithShiftLog(page);
  const shifts = await shiftsSoFar(page);
  const shift = total(shifts);
  test.info().annotations.push({ type: 'load shift', description: shift.toFixed(4) });
  console.log(`[gates] layout shift at load at 375x812: ${shift.toFixed(4)}`);
  expect(shifts.every((s) => s.scrollY === 0), `shifts before any scrolling:\n  ${describe(shifts)}`).toBe(true);
  // Each source outside the allowed places, with where it moved from and to
  const outside = shifts.flatMap((s) => s.sources.filter((x) => !x.allowed).map((x) => `${x.text} (in a shift of ${s.value.toFixed(4)})`));
  expect(outside, `sources of a load-time shift outside ${LOAD_SHIFT_ALLOWED.join(' and ')}:\n  ${outside.join('\n  ')}`).toEqual([]);
});

/**
 * The layout shift added while scrolling to the bottom at 375 by 812, with
 * every photo 400ms late and the pinned bar held in the page flow.
 * `beforeScroll` runs once the page has loaded, before the first scroll.
 */
async function shiftAddedWhileScrolling(page, beforeScroll = async () => {}) {
  await page.route('**/images/aln-*', async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.fallback();
  });
  await loadWithShiftLog(page);
  // In this test only: the pinned bar keeps its place in the page flow
  await page.addStyleTag({ content: '.booking-bar.sticky { position: relative !important; animation: none !important; }' });
  await beforeScroll();
  const atLoad = (await shiftsSoFar(page)).length;
  await scrollToBottom(page);
  const added = (await shiftsSoFar(page)).slice(atLoad);
  return { shift: total(added), moved: describe(added) };
}

test('scrolling adds no layout shift when the bar stays in the flow and photos arrive late', async ({ page }) => {
  const { shift, moved } = await shiftAddedWhileScrolling(page);
  test.info().annotations.push({ type: 'shift added while scrolling', description: shift.toFixed(4) });
  expect(shift, `layout shift added while scrolling:\n  ${moved}`).toBeLessThanOrEqual(0.01);
});

test('control: the same measurement catches a late photo that has no width and height', async ({ page }) => {
  const { shift, moved } = await shiftAddedWhileScrolling(page, async () => {
    // A photo with no width or height, added in this test only, held back
    // until its place is on screen, so it arrives while a visitor looks
    await page.route((url) => url.search === '?late-probe', async (route) => {
      for (let tries = 0; ; tries++) {
        if (tries > 600) return route.abort('aborted');
        const onScreen = await page.evaluate(() => {
          const top = document.getElementById('late-probe').getBoundingClientRect().top;
          return top > 50 && top < window.innerHeight - 50;
        });
        if (onScreen) break;
        await new Promise((done) => setTimeout(done, 25));
      }
      await route.fallback();
    });
    await page.evaluate(() => {
      const img = document.createElement('img');
      img.id = 'late-probe';
      img.src = 'images/aln-13-scanner.jpg?late-probe';
      img.alt = '';
      img.style.cssText = 'display: block; max-width: 100%;';
      const faq = document.querySelector('#faq .cta-wrapper');
      faq.parentElement.insertBefore(img, faq);
    });
  });
  test.info().annotations.push({ type: 'control shift', description: shift.toFixed(4) });
  console.log(`[gates] control, a late photo with no size: ${shift.toFixed(4)}`);
  expect(shift, `layout shift the late photo caused:\n  ${moved}`).toBeGreaterThan(0.01);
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
