/**
 * ACCEPTANCE RECORD of the landing photo upgrade approved on 2026-11-29.
 * It pins words, file names, crops and page lengths as they were approved.
 * When the page's content changes on purpose, update the values here or
 * delete the test. A failure here does not by itself mean the page is
 * broken: it means the page is no longer the build that was approved.
 *
 * This file: the numbers of the approved build, from the design's "Checks
 * before it ships", judged against tests/layout/targets.json (`today` is
 * the page before this work, `mockup` the design's mock-up):
 *
 * - each photo header's height, phone and wide, as approved;
 * - phone: no longer than today and the booking widget starts no lower, at
 *   375 by 812 and the four further phone sizes; at 375 the first photo is
 *   no more than 1.3 screens down and photos cover 20% of the page or more;
 * - every width: page length within 1% of the mock-up.
 *
 * One more FAQ item, a longer paragraph or a new photo moves these numbers.
 * That is expected: update or retire this file, never re-record `today`
 * (see tests/layout/record.spec.js).
 */

const { test, expect } = require('../utils/fixtures');
const { WIDTHS, PHONE_WIDTHS, open, measure } = require('../utils/landing-measure');

const T = require('../layout/targets.json');
const key = ([w, h]) => `${w}x${h}`;

// ─── Photo header heights ───

const HEADER_SIZES = [...WIDTHS, [360, 740], [414, 896], [768, 1024], [769, 1024]];
// In page order: What Happened, Fragmented Memories, What Exactly, FAQ
const HEIGHTS = { phone: [270, 280, 260, 220], wide: [480, 430, 410, 300] };

for (const [w, h] of HEADER_SIZES) {
  test(`photo header heights as approved at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);
    const heights = await page.evaluate(() => [...document.querySelectorAll('.photo-head')].map((el) => el.getBoundingClientRect().height));
    expect(heights).toEqual(w <= 768 ? HEIGHTS.phone : HEIGHTS.wide);
  });
}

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
  test(`page length within 1% of the mock-up at ${key(size)}`, async ({ page }) => {
    const mockup = T.widths[key(size)].mockup;
    await open(page, '/index.html', size);
    const m = await measure(page);
    expect(Math.abs(m.px - mockup.px) / mockup.px, `page length ${m.px}px, mock-up ${mockup.px}px`).toBeLessThanOrEqual(0.01);
  });
}
