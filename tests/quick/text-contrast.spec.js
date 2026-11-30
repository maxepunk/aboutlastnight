/**
 * Small text must be readable on the dark page. WCAG AA asks for a contrast
 * of 4.5 to 1 between text and what is behind it.
 *
 * This holds the three colours Google's Lighthouse flagged on the landing
 * page on 2026-11-29: the red prompt lines, the red links inside sentences
 * and the footer's links. The same rules colour one link on how-to-play.html.
 */

const { test, expect } = require('../utils/fixtures');

const AA_SMALL_TEXT = 4.5;

// Which of the three rules each page uses
const PAGES = {
  '/index.html': ['.cta-prompt', '.link-inline', '.footer-links a'],
  '/how-to-play.html': ['.link-inline'],
};

/**
 * The contrast of every element the selector matches: its text colour, laid
 * over the nearest background colours behind it, against that background.
 * A background photo cannot be read this way, so it is passed over and the
 * colour behind it is used.
 */
function contrastOf(page, selector) {
  return page.evaluate((sel) => {
    const parse = (css) => {
      const m = css.match(/[\d.]+/g).map(Number);
      return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 };
    };
    const over = (top, under) => ({
      r: top.r * top.a + under.r * (1 - top.a),
      g: top.g * top.a + under.g * (1 - top.a),
      b: top.b * top.a + under.b * (1 - top.a),
      a: 1,
    });
    const luminance = ({ r, g, b }) => {
      const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };
    const backgroundBehind = (el) => {
      const layers = [];
      for (let node = el; node; node = node.parentElement) {
        const bg = parse(getComputedStyle(node).backgroundColor);
        if (bg.a > 0) layers.push(bg);
        if (bg.a === 1) break;
      }
      // The browser's own canvas is white when nothing opaque is found
      let colour = { r: 255, g: 255, b: 255, a: 1 };
      if (layers.length && layers[layers.length - 1].a === 1) colour = layers.pop();
      while (layers.length) colour = over(layers.pop(), colour);
      return colour;
    };
    return [...document.querySelectorAll(sel)].map((el) => {
      const behind = backgroundBehind(el);
      const text = over(parse(getComputedStyle(el).color), behind);
      const a = luminance(text), b = luminance(behind);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return { text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), ratio: Math.round(ratio * 100) / 100 };
    });
  }, selector);
}

for (const [path, selectors] of Object.entries(PAGES)) {
  for (const selector of selectors) {
    test(`${selector} on ${path} is readable on the dark page`, async ({ page }) => {
      await page.goto(path);
      const found = await contrastOf(page, selector);
      expect(found.length, `elements matching ${selector}`).toBeGreaterThan(0);
      const tooDim = found.filter((el) => el.ratio < AA_SMALL_TEXT).map((el) => `"${el.text}" ${el.ratio} to 1`);
      expect(tooDim, `text under ${AA_SMALL_TEXT} to 1:\n  ${tooDim.join('\n  ')}`).toEqual([]);
    });
  }
}
