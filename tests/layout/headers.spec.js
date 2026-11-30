/**
 * Layout gate: the photo headers on the landing page
 *
 * Holds whatever the content is. At every screen size: each header is as
 * tall as its own markup says (its --h up to 768 wide, its --h-wide from
 * 769), runs the full width of the page from its left edge, and leaves its
 * heading readable (worst-case contrast 3.3 or more). The page never
 * scrolls sideways, and the sections that had a dimmed photo behind them
 * sit on the plain page colour.
 *
 * The approved heights themselves are in tests/acceptance/landing-lengths.spec.js.
 */

const { test, expect } = require('../utils/fixtures');
const { WIDTHS, open, contrast } = require('../utils/landing-measure');

const SIZES = [...WIDTHS, [360, 740], [414, 896], [768, 1024], [769, 1024]];
const PLAIN = ['.party-scene', '.narrative', '#what-exactly-is-about-last-night', '#why-we-made-this',
  '.creators', '.faq-section', '.interest-form'];

for (const [w, h] of SIZES) {
  test(`photo headers at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);

    // --h and --h-wide come from each header's own style attribute; the page's
    // script does not write onto .photo-head, so the live element has them as written
    const heads = await page.evaluate(() => [...document.querySelectorAll('.photo-head')].map((el) => {
      const r = el.getBoundingClientRect(), section = el.closest('section');
      return { head: section.id || section.classList[0], left: r.left, width: r.width, height: r.height,
        h: el.style.getPropertyValue('--h').trim(), hWide: el.style.getPropertyValue('--h-wide').trim() };
    }));
    expect(heads.length, 'photo headers on the page').toBeGreaterThan(0);

    const pageWidth = await page.evaluate(() => document.documentElement.clientWidth);
    for (const x of heads) {
      const want = w <= 768 ? x.h : x.hWide;
      expect(want, `${x.head} ${w <= 768 ? '--h' : '--h-wide'} in its markup`).toMatch(/^\d+(\.\d+)?px$/);
      expect(x.height, `${x.head} height, its ${w <= 768 ? '--h' : '--h-wide'} of ${want}`).toBe(parseFloat(want));
      expect(x.left, `${x.head} left edge`).toBe(0);
      expect(x.width, `${x.head} width`).toBe(pageWidth);
    }

    const texts = await contrast(page);
    for (const { head } of heads) {
      const over = texts.filter((t) => t.head === head);
      expect(over.length, `text over the ${head} header`).toBeGreaterThan(0);
      const worst = Math.min(...over.map((t) => t.worst));
      expect(worst, `worst contrast over the ${head} header`).toBeGreaterThanOrEqual(3.3);
    }

    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sideways, 'page wider than the screen').toBeLessThanOrEqual(0);

    const backgrounds = await page.evaluate((sels) => sels.map((sel) => {
      const cs = getComputedStyle(document.querySelector(sel));
      return [sel, cs.backgroundImage, cs.backgroundColor];
    }), PLAIN);
    expect(backgrounds).toEqual(PLAIN.map((sel) => [sel, 'none', 'rgb(10, 10, 10)']));
  });
}
