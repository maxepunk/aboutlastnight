/**
 * Quick test: the landing page's structure and its four photo patterns
 *
 * Holds whatever the content is. Content editors may reword alt text,
 * quotes, step titles and step lines, and may swap a photo for a file of
 * the same pixel size; none of that fails here. What is checked is what
 * must hold for any words and photos:
 *
 * - the top-level sections are the same and in the same order (the
 *   analytics reach_ event names are numbered from that order);
 * - the file is structurally sound;
 * - every photo header, quote pair, object row and six-step row sits
 *   directly under its comment marker;
 * - every photo in those four patterns has alt text, loads lazily and
 *   carries its file's real width and height; headers carry their four
 *   size and crop values; quote and step photos carry a crop;
 * - the six-step row has six numbered steps and its accessibility wiring;
 * - the booking bar does not stick in print;
 * - the head asks for the same fonts as css/base.css, before it;
 * - the analytics tag is the stored one, byte for byte.
 *
 * The words, file names and crops approved on 2026-11-29 are pinned in
 * tests/acceptance/, not here.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { jpegInfo } = require('../utils/jpeg-info');
const { checkStructure } = require('../utils/html-structure');
const { GTAG_BLOCK } = require('../utils/strip');
const { served } = require('../utils/served-markup');

const ROOT = path.join(__dirname, '..', '..');
const RAW = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const PATTERNS = ['photo-head', 'quote-pair', 'object-row', 'night'];

test('the top-level sections are the same and in the same order', async ({ page }) => {
  await page.goto('/index.html');
  const names = await page.evaluate(() => [...document.querySelectorAll('section')]
    .filter((s) => !s.parentElement.closest('section'))
    .map((s) => s.id || s.classList[0]));
  expect(names).toEqual(['hero', 'party-scene', 'narrative', 'what-exactly-is-about-last-night',
    'creators', 'why-we-made-this', 'faq', 'submit-evidence']);
});

test('index.html is structurally sound', async () => {
  expect(checkStructure(RAW())).toEqual([]);
});

test('every photo pattern sits directly under its comment marker', async () => {
  const raw = RAW();
  const lineAt = (i) => raw.slice(0, i).split('\n').length;
  const found = Object.fromEntries(PATTERNS.map((p) => [p, 0]));
  for (const m of raw.matchAll(/<[a-z]+\b[^>]*\bclass="([^"]*)"[^>]*>/g)) {
    const pattern = PATTERNS.find((p) => m[1].split(/\s+/).includes(p));
    if (!pattern) continue;
    found[pattern]++;
    // The comments directly above the element: only whitespace between them and it
    let before = raw.slice(0, m.index).trimEnd();
    const comments = [];
    while (before.endsWith('-->')) {
      const start = before.lastIndexOf('<!--');
      comments.unshift(before.slice(start));
      before = before.slice(0, start).trimEnd();
    }
    expect(comments.join('\n'), `.${pattern} on line ${lineAt(m.index)}: no EDITABLE IMAGE: or EDITABLE CONTENT: marker directly above it`)
      .toMatch(/EDITABLE (IMAGE|CONTENT):/);
  }
  for (const p of PATTERNS) expect(found[p], `.${p} elements in the file`).toBeGreaterThan(0);
});

test('every photo in the four patterns has alt text, loads lazily and carries its real size', async ({ page }) => {
  await page.goto('/index.html');
  const imgs = await served(page, (doc, patterns) => [...doc.querySelectorAll(patterns.map((p) => '.' + p).join(', '))]
    .flatMap((block) => [...block.querySelectorAll('img')].map((img) => {
      const head = img.closest('.photo-head');
      return {
        pattern: patterns.find((p) => block.classList.contains(p)),
        src: img.getAttribute('src'), alt: img.getAttribute('alt'), loading: img.getAttribute('loading'),
        width: img.getAttribute('width'), height: img.getAttribute('height'), style: img.getAttribute('style') || '',
        headStyle: head && (head.getAttribute('style') || ''),
      };
    })), PATTERNS);
  for (const p of PATTERNS) expect(imgs.filter((i) => i.pattern === p).length, `photos in .${p}`).toBeGreaterThan(0);
  const has = (style, prop) => new RegExp(`(^|;)\\s*${prop}\\s*:\\s*[^;\\s]`).test(style);
  for (const img of imgs) {
    const name = `${img.src} in .${img.pattern}`;
    expect((img.alt || '').trim(), `${name}: alt text`).not.toBe('');
    expect(img.loading, `${name}: loading`).toBe('lazy');
    const file = path.join(ROOT, img.src);
    expect(fs.existsSync(file), `${name}: the file exists`).toBe(true);
    const { width, height } = jpegInfo(file);
    expect([Number(img.width), Number(img.height)], `${name}: width and height are the file's ${width} by ${height}`).toEqual([width, height]);
    if (img.pattern === 'photo-head') {
      for (const prop of ['--h', '--pos', '--h-wide', '--pos-wide']) expect(has(img.headStyle, prop), `${name}: its .photo-head sets ${prop}`).toBe(true);
    }
    if (img.pattern === 'quote-pair' || img.pattern === 'night') {
      expect(has(img.style, 'object-position'), `${name}: an object-position crop`).toBe(true);
    }
  }
});

test('the six-step row: six numbered steps, captions without <p>, and its accessibility wiring', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => {
    const night = doc.querySelector('.night'), row = night.querySelector('.night__row'), title = night.querySelector('.night__title');
    return {
      row: { tabindex: row.getAttribute('tabindex'), role: row.getAttribute('role'),
        labelledby: row.getAttribute('aria-labelledby'), label: row.getAttribute('aria-label') },
      titleId: title && title.id,
      figures: [...row.children].map((f) => {
        const cap = f.querySelector('figcaption'), i = cap && cap.querySelector('b > i');
        return {
          tag: f.tagName.toLowerCase(), number: i && i.textContent.trim(), ps: cap ? cap.querySelectorAll('p').length : -1,
          kickers: [...f.querySelectorAll('.night__kicker')].map((k) => k.getAttribute('aria-hidden')),
        };
      }),
    };
  });
  expect(got.row.tabindex, 'the row is a keyboard stop').toBe('0');
  expect(got.row.role).toBe('group');
  expect(got.titleId, 'the row title has an id').toBeTruthy();
  expect(got.row.labelledby, 'the row is labelled by its title').toBe(got.titleId);
  expect(got.row.label, 'no aria-label repeating the title').toBeNull();
  expect(got.figures.map((f) => f.tag)).toEqual(Array(6).fill('figure'));
  got.figures.forEach((f, i) => {
    expect(f.number, `step ${i + 1} number`).toBe(String(i + 1));
    expect(f.ps, `step ${i + 1} has a figcaption with no <p>`).toBe(0);
    expect(f.kickers, `step ${i + 1} kicker hidden from screen readers`).toEqual(['true']);
  });
});

test('the booking bar does not stick in print', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  await page.goto('/index.html');
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('booking-bar')).position)).toBe('static');
});

// The head asks for the fonts one step sooner than the @import in
// css/base.css, at the same address, so the browser downloads them once
test('the page head asks for the same fonts as css/base.css', async () => {
  const html = RAW(), css = fs.readFileSync(path.join(ROOT, 'css', 'base.css'), 'utf8');
  const imported = (css.match(/@import\s+url\(\s*['"]?([^'")]+)['"]?\s*\)/) || [])[1];
  expect(imported, 'the @import address in css/base.css').toMatch(/^https:\/\/fonts\.googleapis\.com\//);
  const links = [...html.matchAll(/<link\b[^>]*>/g)].map((m) => m[0])
    .filter((tag) => /\srel="stylesheet"/.test(tag))
    .map((tag) => (tag.match(/\shref="([^"]*)"/) || [null, ''])[1].replace(/&amp;/g, '&'));
  const fonts = links.findIndex((href) => href.startsWith('https://fonts.googleapis.com/'));
  expect(fonts, 'a stylesheet link to fonts.googleapis.com in index.html').toBeGreaterThanOrEqual(0);
  expect(links[fonts], 'the link\'s address, against the @import in css/base.css').toBe(imported);
  expect(fonts, 'the fonts link comes before css/base.css').toBeLessThan(links.indexOf('css/base.css'));
});

test('the analytics tag is the stored one', async () => {
  const lf = (s) => s.replace(/\r\n/g, '\n');
  const want = lf(fs.readFileSync(path.join(__dirname, 'landing-analytics-tag.txt'), 'utf8')).replace(/\n$/, '');
  const is = lf(RAW()).match(GTAG_BLOCK);
  expect(is, 'analytics tag blocks in index.html').toHaveLength(1);
  expect(is[0], 'the analytics tag, against tests/quick/landing-analytics-tag.txt').toBe(want);
});
