/**
 * Layout gate: the quotes that come with a photo
 *
 * Holds whatever the content is: every .quote-pair on the page is checked,
 * and each one's photo goes on the side its own class names.
 *
 * Phone (up to 768 wide): the photo is the full page width at 16:9, and the
 * quote's box tucks 1.2rem up under the photo's bottom edge.
 * Wide (769 and up): photo and quote sit side by side, the photo on the
 * side its class names, 16:10, level with the quote's centre. The pair is
 * centred and at most 1080 wide, with a gap of 24 (tablet) or 40 (desktop).
 */

const { test, expect } = require('../utils/fixtures');
const { open } = require('../utils/landing-measure');

const rects = (page) => page.evaluate(() => [...document.querySelectorAll('.quote-pair')].map((pair) => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  return {
    sides: ['quote-pair--left', 'quote-pair--right'].filter((c) => pair.classList.contains(c)),
    right: pair.classList.contains('quote-pair--right'),
    pair: box(pair), photo: box(pair.querySelector('.quote-photo img')), quote: box(pair.querySelector('.testimonial')),
    page: document.documentElement.clientWidth,
  };
}));

test('quote pairs on a phone', async ({ page }) => {
  await open(page, '/index.html', [375, 812]);
  const all = await rects(page);
  expect(all.length, 'quote pairs on the page').toBeGreaterThan(0);
  for (const r of all) {
    expect(Math.abs(r.photo.width - 375)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.photo.height - 375 * 9 / 16)).toBeLessThanOrEqual(1);
    expect(Math.abs((r.photo.bottom - r.quote.top) - 19.2)).toBeLessThanOrEqual(1);
  }
});

for (const [w, h, gap] of [[834, 1112, 24], [1440, 900, 40]]) {
  test(`quote pairs side by side at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);
    const all = await rects(page);
    expect(all.length, 'quote pairs on the page').toBeGreaterThan(0);
    for (const r of all) {
      expect(r.sides, 'each pair names one side for its photo').toHaveLength(1);
      const [first, second] = r.right ? [r.quote, r.photo] : [r.photo, r.quote];
      expect(first.right, 'no sideways overlap').toBeLessThanOrEqual(second.left + 0.5);
      expect(Math.abs((second.left - first.right) - gap), 'gap').toBeLessThanOrEqual(1);
      expect(Math.abs(r.photo.width - r.photo.height * 1.6), '16:10').toBeLessThanOrEqual(1);
      expect(r.pair.width).toBeLessThanOrEqual(1080);
      expect(Math.abs((r.pair.left + r.pair.right) / 2 - r.page / 2), 'centred').toBeLessThanOrEqual(1);
      const mid = (b) => (b.top + b.bottom) / 2;
      expect(Math.abs(mid(r.photo) - mid(r.quote)), 'centres level').toBeLessThanOrEqual(1);
    }
  });
}
