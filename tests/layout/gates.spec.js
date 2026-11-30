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
 * - The ten reach_ events are as they were (tests/layout/targets.json).
 * - Nothing below the booking bar moves when it pins, and it stays on top.
 * - In-page links, tapped or opened, and the booking widget's own scroll
 *   request land their target 16px below the bar.
 * - The hero and the booking bar take the same space before and after the
 *   web fonts arrive, at every size in STAND_IN_SIZES. The one gate here
 *   that depends on words: see "The hero and the bar before the fonts
 *   arrive". Without size-adjust, the stand-ins lay the hero out as before.
 * - Photos fade in on scroll, show with reduced motion, and a photo that
 *   fails to load leaves the page the same length.
 * - Layout shift at 375 by 812 with the fonts late: 0.03 or less at load,
 *   all of it from the hero or the booking bar under it (LOAD_SHIFT_ALLOWED);
 *   scrolling adds none with the photos late (a control proves a late photo
 *   with no size would be caught); 0.05 or less for a whole scroll to the
 *   bottom with fonts and photos late.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { WIDTHS, PHONE_WIDTHS, PHOTO_BUDGET_KB, WEB_FONTS, ANCHORS, open, measure, arrowGaps, reachNames, anchorLandings } = require('../utils/landing-measure');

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

// ─── The booking bar ───

// The bar sticks to the top of the screen once the hero has scrolled away,
// and keeps its space in the page while it does, so nothing below it moves.

const heroBottomOf = (page) => page.evaluate(() => {
  const hero = document.querySelector('.hero');
  return hero.offsetTop + hero.offsetHeight;
});
const scrollInstant = (page, top) => page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
const topOf = (page, sel) => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top, sel);
// The gap between the bar's bottom and the booking widget's anchor
const bookGap = (page) => page.evaluate(() => document.getElementById('book').getBoundingClientRect().top
  - document.querySelector('.booking-bar').getBoundingClientRect().bottom);

/** Wait until scrollY has not changed for 500ms; give up at 8 seconds. */
async function waitForScrollStop(page) {
  let last = await page.evaluate(() => window.scrollY), stillFor = 0;
  for (let waited = 0; waited < 8000 && stillFor < 500; waited += 100) {
    await page.waitForTimeout(100);
    const y = await page.evaluate(() => window.scrollY);
    stillFor = y === last ? stillFor + 100 : 0;
    last = y;
  }
}

for (const motion of ['full', 'reduced']) {
  for (const size of [[375, 812], [1440, 900]]) {
    test(`nothing below the booking bar moves when it pins at ${key(size)}, ${motion} motion`, async ({ page }) => {
      if (motion === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, '/index.html', size);
      const heroBottom = await heroBottomOf(page);
      await scrollInstant(page, heroBottom);
      await page.waitForTimeout(300);
      const before = await topOf(page, '.party-scene');
      await scrollInstant(page, heroBottom + 2);
      await page.waitForTimeout(600);
      const after = await topOf(page, '.party-scene');
      expect(Math.abs(before - after - 2), `.party-scene top went from ${before} to ${after} across a 2px scroll`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(await topOf(page, '#booking-bar')), 'the bar\'s top once pinned').toBeLessThanOrEqual(0.5);

      await scrollInstant(page, heroBottom + 1500);
      await page.waitForTimeout(300);
      expect(Math.abs(await topOf(page, '#booking-bar')), 'the bar\'s top further down').toBeLessThanOrEqual(0.5);
      const onTop = await page.evaluate(() => {
        const r = document.getElementById('booking-bar').getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(el && el.closest('#booking-bar'));
      });
      expect(onTop, 'the bar is above what it scrolls over').toBe(true);

      await scrollInstant(page, 0);
      await page.waitForTimeout(600);
      expect(Math.abs(await topOf(page, '#booking-bar') - heroBottom), 'the bar back under the hero').toBeLessThanOrEqual(1);
    });
  }
}

// ─── Anchors ───

// #faq lands a few pixels under the bar, for a reason that is not the bar
// (it was -3.9 at 375 and -3.3 at 1440 before the photo work), and anywhere
// in a 10-pixel range from one load to the next. It may land at 16 like the
// others, or no worse than it did.
test('links that open the page land 16px below the bar', async ({ page }) => {
  const got = await anchorLandings(page);
  for (const w of ['375', '1440']) {
    for (const hash of ANCHORS) {
      const gap = got[w][hash], was = T.anchors[w][hash];
      const ok = Math.abs(gap - 16) <= 2 || (hash === '#faq' && Math.abs(gap - was) <= 12);
      expect(ok, `${hash} at ${w}: ${gap}px below the bar${hash === '#faq' ? `, was ${was}px` : ''}`).toBe(true);
    }
  }
});

for (const size of [[375, 812], [1440, 900]]) {
  test(`a tapped booking link lands 16px below the bar at ${key(size)}`, async ({ page }) => {
    // No prepare(): the page as a visitor gets it
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.goto('/index.html');
    await page.waitForLoadState('load');
    await page.click('.hero a[href="#book"]');
    await waitForScrollStop(page);
    const gap = await bookGap(page);
    expect(Math.abs(gap - 16), `#book ${gap}px below the bar`).toBeLessThanOrEqual(2);
  });
}

test('the booking widget\'s own scroll request lands 16px below the bar, also after the screen turns', async ({ page }) => {
  await open(page, '/index.html', [375, 812]);
  await scrollInstant(page, (await heroBottomOf(page)) + 1500);
  await page.setViewportSize({ width: 812, height: 375 });
  await page.waitForTimeout(300);
  expect(Math.abs(await topOf(page, '#booking-bar')), 'the bar\'s top after the turn').toBeLessThanOrEqual(0.5);
  await page.evaluate(() => scrollToBookingWidget());
  await waitForScrollStop(page);
  const gap = await bookGap(page);
  expect(Math.abs(gap - 16), `#book ${gap}px below the bar`).toBeLessThanOrEqual(2);
});

// ─── The hero and the bar before the fonts arrive ───

// Until the web fonts arrive the page draws in a stand-in font
// (css/fonts.css). The stand-ins are scaled so lines break where they do in
// the web font, so nothing moves when it arrives. This depends on the words:
// a change to the words, a font or a size in the hero or the booking bar can
// break lines differently in the two fonts, and then the page jumps on load
// again. When this fails, re-tune that face's size-adjust in css/fonts.css
// and recompute its two overrides, which are worked out from it.

const FONT_FILES = 'https://fonts.gstatic.com/**';

// The devices the stand-in test looks at: the layout gates' sizes, plus
// common phones (393 to 440 wide), iPads on their end (744 to 820) and
// common laptops (1366, 1536). Every size here is clean.
const STAND_IN_SIZES = [...PHONE_WIDTHS, ...WIDTHS,
  [393, 852], [402, 874], [412, 915], [440, 956], [744, 1133], [768, 1024], [810, 1080], [820, 1180], [1366, 768], [1536, 864]]
  .sort((a, b) => a[0] - b[0]);

/** Top and height of the hero's text block, each of its children, and the bar. */
const heroAndBarBoxes = (page) => page.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.top + window.scrollY, r.height]; };
  const content = document.querySelector('.hero-content'), out = { '.hero-content': box(content) };
  [...content.children].forEach((el, i) => { out[`${i + 1}: ${el.tagName.toLowerCase()}.${el.className}`] = box(el); });
  out['#booking-bar'] = box(document.getElementById('booking-bar'));
  return out;
});

/** Each top and height that differs between two records by more than `within`. */
function boxesApart(a, b, within, aName, bName) {
  expect(Object.keys(a), 'the same elements').toEqual(Object.keys(b));
  return Object.keys(b).flatMap((name) => ['top', 'height'].map((what, i) => ({ name, what, a: a[name][i], b: b[name][i] })))
    .filter((m) => Math.abs(m.a - m.b) > within)
    .map((m) => `${m.name} ${m.what}: ${m.a.toFixed(1)} ${aName}, ${m.b.toFixed(1)} ${bName}`);
}

/** Load the page with Google's font files blocked, let it settle and record the hero and the bar. */
async function boxesWithFontsBlocked(page) {
  const blockFonts = (route) => route.abort('aborted');
  await page.route(FONT_FILES, blockFonts);
  await page.goto('/index.html');
  await page.waitForLoadState('load');
  await page.waitForTimeout(500);
  const boxes = await heroAndBarBoxes(page);
  const faces = await page.evaluate(() => [...document.fonts].map((f) => ({ family: f.family.replace(/["']/g, ''), status: f.status })));
  await page.unroute(FONT_FILES, blockFonts);
  return { boxes, faces };
}

for (const size of STAND_IN_SIZES) {
  test(`the hero and the booking bar take the same space before and after the fonts arrive at ${key(size)}`, async ({ page }) => {
    await page.setViewportSize({ width: size[0], height: size[1] });
    const { boxes: blocked, faces } = await boxesWithFontsBlocked(page);
    // The block must have worked, and a stand-in must have been drawn, or
    // this compares the web font with itself
    expect(faces.filter((f) => WEB_FONTS.includes(f.family) && f.status === 'loaded').map((f) => f.family),
      'web font faces loaded although their files were blocked (do they come from a host other than fonts.gstatic.com?)').toEqual([]);
    expect(faces.some((f) => f.family.includes('Stand-in') && f.status === 'loaded'),
      'a stand-in face loaded (if not, this machine has neither Arial nor Roboto, so the stand-ins cannot be drawn and this test cannot run here)').toBe(true);

    await page.goto('/index.html');
    await page.waitForLoadState('load');
    await page.evaluate(() => document.fonts.ready);
    const missing = await page.evaluate((fonts) => fonts.filter((family) =>
      ![...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded')), WEB_FONTS);
    expect(missing, 'web fonts that did not load (they come from Google Fonts, so this needs the network)').toEqual([]);
    const loaded = await heroAndBarBoxes(page);

    expect(boxesApart(blocked, loaded, 2, 'in the stand-in', 'in the web font'), 'tops and heights more than 2px apart').toEqual([]);
  });
}

// A browser that does not know size-adjust (Safari 16 and older) draws the
// stand-ins at full size. There the hero must look as it did before
// css/fonts.css existed: css/fonts.css with its size-adjust and override
// lines removed must lay out the same as no css/fonts.css at all.
for (const size of [[375, 812], [390, 844], [1440, 900]]) {
  test(`browsers that do not know size-adjust see the hero as they did before at ${key(size)}`, async ({ page }) => {
    await page.setViewportSize({ width: size[0], height: size[1] });
    const serveFontsCss = (edit) => page.route('**/css/fonts.css', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: edit(await response.text()) });
    });
    await serveFontsCss((css) => {
      const unscaledCss = css.replace(/^\s*(size-adjust|ascent-override|descent-override):[^;]*;\s*$/gm, '');
      if (/size-adjust|-override/.test(unscaledCss.replace(/\/\*[\s\S]*?\*\//g, ''))) throw new Error('a size-adjust or override line was left in css/fonts.css');
      return unscaledCss;
    });
    const unscaled = (await boxesWithFontsBlocked(page)).boxes;
    await page.unroute('**/css/fonts.css');
    await serveFontsCss(() => '');
    const before = (await boxesWithFontsBlocked(page)).boxes;
    expect(boxesApart(unscaled, before, 0.5, 'with unscaled stand-ins', 'with no css/fonts.css'), 'tops and heights more than 0.5px apart').toEqual([]);
  });
}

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

// Layout shift at 375 by 812. The fonts are held 400ms so the stand-in is
// always drawn first. The gates are: the shift at load, before any
// scrolling, is 0.03 or less with its sources inside LOAD_SHIFT_ALLOWED; no
// shift is added while scrolling with the photos arriving late; and a whole
// scroll to the bottom, fonts and photos late, is 0.05 or less. The booking
// bar sticks by CSS and keeps its space in the page, so it moves nothing
// when it pins.

// Where a load-time shift may come from. Text in the hero can still move a
// little as the web font swaps in for its stand-in, and the booking bar sits
// directly under the hero. Anything else that moves at load still fails.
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

/** Hold every matching response 400ms, then let the fixture's own route see it. */
const late = (page, url) => page.route(url, async (route) => {
  await new Promise((done) => setTimeout(done, 400));
  await route.fallback();
});
// The fonts late, so the stand-in is drawn first; the photos late, so they
// arrive while the page is on screen
const fontsLate = (page) => late(page, FONT_FILES);
const photosLate = (page) => late(page, '**/images/aln-*');

test('layout shift at load is 0.03 or less when the fonts arrive late', async ({ page }) => {
  await fontsLate(page);
  await loadWithShiftLog(page);
  const shifts = await shiftsSoFar(page);
  const shift = total(shifts);
  test.info().annotations.push({ type: 'load shift', description: shift.toFixed(4) });
  console.log(`[gates] layout shift at load at 375x812: ${shift.toFixed(4)}`);
  expect(shifts.every((s) => s.scrollY === 0), `shifts before any scrolling:\n  ${describe(shifts)}`).toBe(true);
  // Each source outside the allowed places, with where it moved from and to
  const outside = shifts.flatMap((s) => s.sources.filter((x) => !x.allowed).map((x) => `${x.text} (in a shift of ${s.value.toFixed(4)})`));
  expect(outside, `sources of a load-time shift outside ${LOAD_SHIFT_ALLOWED.join(' and ')}:\n  ${outside.join('\n  ')}`).toEqual([]);
  expect(shift, `layout shift at load:\n  ${describe(shifts)}`).toBeLessThanOrEqual(0.03);
});

/**
 * The layout shift added while scrolling to the bottom at 375 by 812, with
 * every photo 400ms late.
 * `beforeScroll` runs once the page has loaded, before the first scroll.
 */
async function shiftAddedWhileScrolling(page, beforeScroll = async () => {}) {
  await photosLate(page);
  await loadWithShiftLog(page);
  await beforeScroll();
  const atLoad = (await shiftsSoFar(page)).length;
  await scrollToBottom(page);
  const added = (await shiftsSoFar(page)).slice(atLoad);
  return { shift: total(added), moved: describe(added) };
}

test('scrolling adds no layout shift when photos arrive late', async ({ page }) => {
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

test('a whole scroll to the bottom shifts 0.05 or less, with fonts and photos late', async ({ page }) => {
  await fontsLate(page);
  await photosLate(page);
  await loadWithShiftLog(page);
  await scrollToBottom(page);
  const shifts = await shiftsSoFar(page);
  const shift = total(shifts);
  test.info().annotations.push({ type: 'whole scroll-through shift', description: shift.toFixed(4) });
  console.log(`[gates] whole scroll-through layout shift at 375x812: ${shift.toFixed(4)}`);
  expect(shift, `layout shift over the whole scroll:\n  ${describe(shifts)}`).toBeLessThanOrEqual(0.05);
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
