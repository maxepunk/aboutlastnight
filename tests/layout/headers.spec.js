/**
 * Layout gate: the four photo headers on the landing page
 *
 * At every screen size: each header has its height for the layout (phone up
 * to 768 wide, wide from 769), runs the full width of the page from its left
 * edge, and leaves its heading readable (worst-case contrast 3.3 or more).
 * The page never scrolls sideways, and the sections that had a dimmed photo
 * behind them now sit on the plain page colour.
 */

const { test, expect } = require('../utils/fixtures');
const { WIDTHS, open, contrast } = require('../utils/landing-measure');

const SIZES = [...WIDTHS, [360, 740], [414, 896], [768, 1024], [769, 1024]];
// In page order: What Happened, Fragmented Memories, What Exactly, FAQ
const HEADS = ['party-scene', 'narrative', 'what-exactly-is-about-last-night', 'faq'];
const HEIGHTS = { phone: [270, 280, 260, 220], wide: [480, 430, 410, 300] };
const PLAIN = ['.party-scene', '.narrative', '#what-exactly-is-about-last-night', '#why-we-made-this',
  '.creators', '.faq-section', '.interest-form'];

for (const [w, h] of SIZES) {
  test(`photo headers at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);

    const heads = await page.evaluate(() => [...document.querySelectorAll('.photo-head')].map((el) => {
      const r = el.getBoundingClientRect(), section = el.closest('section');
      return { head: section.id || section.classList[0], left: r.left, width: r.width, height: r.height };
    }));
    expect(heads.map((x) => x.head)).toEqual(HEADS);
    expect(heads.map((x) => x.height)).toEqual(w <= 768 ? HEIGHTS.phone : HEIGHTS.wide);

    const pageWidth = await page.evaluate(() => document.documentElement.clientWidth);
    for (const x of heads) {
      expect(x.left, `${x.head} left edge`).toBe(0);
      expect(x.width, `${x.head} width`).toBe(pageWidth);
    }

    const texts = await contrast(page);
    for (const head of HEADS) {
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
