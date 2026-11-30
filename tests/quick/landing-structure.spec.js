/**
 * Quick test: the landing page's photo headers and section structure
 *
 * Four sections open with a photo header: the photo at the top, its fade
 * and the section's heading over the fade. Each header's <img> carries the
 * file's real size, loads lazily and sits under its comment marker. The
 * dimmed photos that sat behind the sections are gone, and the page's
 * top-level sections are the same and in the same order.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { jpegInfo } = require('../utils/jpeg-info');
const { checkStructure } = require('../utils/html-structure');

const ROOT = path.join(__dirname, '..', '..');
const RAW = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const HEADS = [
  { section: 'section.party-scene', file: 'aln-10-marcus-wall.jpg', marker: 'EDITABLE IMAGE: WHAT HAPPENED HEADER', mod: null },
  { section: '#narrative', file: 'aln-12-strangers.jpg', marker: 'EDITABLE IMAGE: FRAGMENTED MEMORIES HEADER', mod: null },
  { section: '#what-exactly-is-about-last-night', file: 'aln-17-evidence-wall.jpg', marker: 'EDITABLE IMAGE: WHAT EXACTLY HEADER', mod: 'photo-head--dim' },
  { section: '#faq', file: 'aln-25-doorway.jpg', marker: 'EDITABLE IMAGE: FAQ HEADER', mod: 'photo-head--early' },
];

for (const { section, file, marker, mod } of HEADS) {
  test(`${section} opens with the ${file} photo header`, async ({ page }) => {
    await page.goto('/index.html');
    const head = await page.evaluate((sel) => {
      const first = document.querySelector(sel).firstElementChild;
      const img = first.querySelector('img');
      return {
        classes: [...first.classList],
        src: img && img.getAttribute('src'),
        alt: img && img.getAttribute('alt'),
        loading: img && img.getAttribute('loading'),
        width: img && img.getAttribute('width'),
        height: img && img.getAttribute('height'),
      };
    }, section);
    expect(head.classes).toContain('photo-head');
    if (mod) expect(head.classes).toContain(mod);
    expect(head.src).toBe(`images/${file}`);
    expect(head.alt.trim()).not.toBe('');
    expect(head.loading).toBe('lazy');
    const { width, height } = jpegInfo(path.join(ROOT, 'images', file));
    expect([Number(head.width), Number(head.height)]).toEqual([width, height]);
    expect(RAW()).toContain(marker);
  });
}

test('the party overlay and the inline section backgrounds are gone', async ({ page }) => {
  await page.goto('/index.html');
  expect(await page.locator('.party-overlay').count()).toBe(0);
  // Read the markup as served: js/interactions.js gives every
  // .fade-in-section an inline style once the page runs
  const sections = await page.evaluate(async () => {
    const html = await (await fetch('/index.html')).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return [...doc.querySelectorAll('.explanation-section')].map((s) => [s.id, s.getAttribute('style')]);
  });
  expect(sections).toEqual([['what-exactly-is-about-last-night', null], ['why-we-made-this', null]]);
});

test('index.html is structurally sound', async () => {
  expect(checkStructure(RAW())).toEqual([]);
});

test('the top-level sections are the same and in the same order', async ({ page }) => {
  await page.goto('/index.html');
  const names = await page.evaluate(() => [...document.querySelectorAll('section')]
    .filter((s) => !s.parentElement.closest('section'))
    .map((s) => s.id || s.classList[0]));
  expect(names).toEqual(['hero', 'party-scene', 'narrative', 'what-exactly-is-about-last-night',
    'creators', 'why-we-made-this', 'faq', 'submit-evidence']);
});
