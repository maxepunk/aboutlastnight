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

// Five of the six quotes sit beside or under a photo. In page order.
const PAIRS = [
  { quote: 'Solving a murder', side: 'left', file: 'aln-11-laugh.jpg', crop: '60% 30%',
    alt: 'Two players lean over a scanner and a clue sheet, one of them laughing', marker: 'PHOTO WITH THE FIRST TRI-CITY QUOTE' },
  { quote: "The experience isn't just", side: 'right', file: 'aln-16-side-talk.jpg', crop: '50% 20%',
    alt: 'Two players talking quietly, face to face', marker: 'PHOTO WITH THE SF CHRONICLE QUOTE' },
  { quote: 'The setup is unique', side: 'left', file: 'aln-07-flashlights.jpg', crop: '50% 10%',
    alt: 'Four players examining evidence under flashlights in dramatic cross-lighting', marker: 'PHOTO WITH THE FIRST PLAYER QUOTE' },
  { quote: 'A way to not only recover', side: 'right', file: 'aln-24-document.jpg', crop: '50% 0%',
    alt: 'Two players showing off a document they found', marker: 'PHOTO WITH THE SECOND TRI-CITY QUOTE' },
  { quote: 'My group and I were amazed', side: 'left', file: 'aln-26-the-room.jpg', crop: '50% 45%',
    alt: 'The empty game room, lit purple and green, graffiti across the walls', marker: 'PHOTO WITH THE LAST PLAYER QUOTE' },
];

test('five quote pairs, in page order, each a photo then its quote', async ({ page }) => {
  await page.goto('/index.html');
  // Read the markup as served: the page's script writes inline styles onto
  // .fade-in-section elements, so the live page is not the file as written
  const pairs = await page.evaluate(async () => {
    const html = await (await fetch('/index.html')).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return [...doc.querySelectorAll('.quote-pair')].map((el) => {
      const img = el.querySelector('img');
      return {
        parent: el.parentElement.tagName,
        classes: [...el.classList],
        children: [...el.children].map((c) => [...c.classList].join(' ')),
        text: el.querySelector('.testimonial p').textContent,
        src: img.getAttribute('src'), alt: img.getAttribute('alt'), style: img.getAttribute('style'),
        loading: img.getAttribute('loading'), width: img.getAttribute('width'), height: img.getAttribute('height'),
      };
    });
  });
  expect(pairs).toHaveLength(PAIRS.length);
  PAIRS.forEach((want, i) => {
    const got = pairs[i];
    expect(got.parent, want.file).toBe('BODY');
    expect(got.classes, want.file).toContain(`quote-pair--${want.side}`);
    expect(got.children.length, want.file).toBe(2);
    expect(got.children[0].split(' '), want.file).toEqual(expect.arrayContaining(['quote-photo', 'fade-in-section']));
    expect(got.children[1].split(' '), want.file).toContain('testimonial');
    expect(got.text, want.file).toContain(want.quote);
    expect(got.src).toBe(`images/${want.file}`);
    expect(got.alt).toBe(want.alt);
    expect(got.style).toContain(`object-position: ${want.crop}`);
    expect(got.loading).toBe('lazy');
    const { width, height } = jpegInfo(path.join(ROOT, 'images', want.file));
    expect([Number(got.width), Number(got.height)]).toEqual([width, height]);
  });
});

test('each quote pair has its comment marker', async () => {
  const raw = RAW();
  for (const { marker } of PAIRS) expect(raw, marker).toContain(`EDITABLE IMAGE: ${marker}`);
  expect(raw.split('EDITABLE IMAGE: PHOTO WITH THE').length - 1).toBe(5);
});

test('the accusation strip and the Fragmented Memories closer are gone', async ({ page }) => {
  const raw = RAW();
  for (const gone of ['section-interlude-image', 'aln-09-accusation', 'ACCUSATION INTERLUDE', 'FRAGMENTED MEMORIES FULL-BLEED']) {
    expect(raw, gone).not.toContain(gone);
  }
  await page.goto('/index.html');
  expect(await page.locator('#narrative .section-closer-image').count()).toBe(0);
});

test('the quote that has no photo is outside every quote pair', async ({ page }) => {
  await page.goto('/index.html');
  const lone = page.locator('.testimonial', { hasText: 'Overall it was a lot of fun' });
  expect(await lone.count()).toBe(1);
  expect(await lone.evaluate((el) => !!el.closest('.quote-pair'))).toBe(false);
});
