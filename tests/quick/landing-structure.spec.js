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

// "What exactly is 'About Last Night...'?": six steps in photos, then the
// section's own sentences. The sentences that say what you do moved into
// steps 2, 3 and 4 word for word; the rest follow the row in their order.
const STEPS = [
  ['Meet your character', 'Your identity, your relationships, your personal stakes.', 'aln-08-couch-laughing.jpg', '62% 30%'],
  ['Unlock', 'Every puzzle unlocks a piece of the past.', 'aln-18-lockbox.jpg', '50% 32%'],
  ['Scan', 'Read what it holds. Backstory. Relationships. What actually happened at that party.', 'aln-19-scan.jpg', '85% 50%'],
  ['Decide', 'Bury a memory for profit. Expose it as evidence. Trade it for leverage.', 'aln-20-whisper.jpg', '56% 50%'],
  ['The group statement', 'One story the whole room agrees on, before the police arrive.', 'aln-21-board.jpg', '64% 50%'],
  ['The morning after', 'A report on your night arrives by email.', 'aln-22-group.jpg', '50% 40%'],
];
const AFTER_ROW = [
  "Call it narrative archeology. You're digging up secrets that belong to everyone in the room.",
  "But here's the thing: you get to CHOOSE whether or not you share what you've found.",
  `The "truth" that emerges isn't always the objective truth. Instead, as you discover more about yourself and others, you are piecing together a 'truth' convincing enough to the authorities to clear YOUR name.`,
];
const ONCE = ['Every puzzle unlocks a piece of the past.', 'Backstory. Relationships. What actually happened at that party.',
              'Bury a memory for profit. Expose it as evidence. Trade it for leverage.', 'Call it narrative archeology.'];

// The served markup, parsed: the page's script writes inline styles onto
// elements once it runs, so the live page is not the file as written
const served = (page, fn, arg) => page.evaluate(async ({ src, arg }) => {
  const html = await (await fetch('/index.html')).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return new Function('doc', 'arg', `return (${src})(doc, arg);`)(doc, arg);
}, { src: fn.toString(), arg });

test('What exactly: heading, first line, the row, the three paragraphs, then the rest', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => {
    const squash = (s) => s.replace(/\s+/g, ' ').trim();
    return [...doc.querySelector('#what-exactly-is-about-last-night .content-container').children].map((el) => ({
      tag: el.tagName.toLowerCase(), classes: [...el.classList], text: squash(el.textContent),
    }));
  });
  expect(got.map((c) => c.tag)).toEqual(['h2', 'p', 'div', 'p', 'p', 'p', 'p', 'div', 'p', 'div']);
  expect(got[1].text).toMatch(/^Think escape room meets murder mystery/);
  expect(got[2].classes).toContain('night');
  expect(got.slice(3, 6).map((c) => c.text)).toEqual(AFTER_ROW);
  expect(got[6].text).toMatch(/^You don't need to be an actor/);
  expect(got[7].classes).toContain('inline-banner');
  expect(got[8].text).toBe('You just need to decide: what kind of story do you want to tell tonight?');
  expect(got[9].classes).toContain('cta-wrapper');
  expect(got[9].text).toBe('Learn more about how the game is played →');
});

test('the six-step row: titles, lines, photos and the loop over steps 2 to 4', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => {
    const squash = (s) => s.replace(/\s+/g, ' ').trim();
    const night = doc.querySelector('.night');
    const row = night.querySelector('.night__row');
    return {
      title: squash(night.querySelector('.night__title').textContent),
      row: { tabindex: row.getAttribute('tabindex'), role: row.getAttribute('role'), label: row.getAttribute('aria-label') },
      hint: squash(night.querySelector('.night__hint').textContent),
      repeats: doc.body.textContent.split('Repeat until time runs out').length - 1,
      figures: [...row.children].map((f) => {
        const img = f.querySelector('img'), cap = f.querySelector('figcaption'), b = cap && cap.querySelector('b');
        const line = cap && [...cap.childNodes].filter((n) => n !== b).map((n) => n.textContent).join('');
        return {
          tag: f.tagName.toLowerCase(), loop: f.classList.contains('loop'),
          number: b && b.querySelector('i') && squash(b.querySelector('i').textContent),
          title: b && squash([...b.childNodes].filter((n) => n.nodeName !== 'I').map((n) => n.textContent).join('')),
          line: line && squash(line), ps: cap ? cap.querySelectorAll('p').length : -1,
          kicker: squash((f.querySelector('.night__kicker') || { textContent: '' }).textContent),
          hidden: [...f.querySelectorAll('.visually-hidden')].map((h) => squash(h.textContent)),
          src: img && img.getAttribute('src'), alt: img && img.getAttribute('alt'), style: img && img.getAttribute('style'),
          loading: img && img.getAttribute('loading'), width: img && img.getAttribute('width'), height: img && img.getAttribute('height'),
        };
      }),
    };
  });
  expect(got.title).toBe('How the night goes');
  expect(got.row).toEqual({ tabindex: '0', role: 'group', label: 'How the night goes, six steps' });
  expect(got.hint).toBe('Swipe →');
  expect(got.repeats).toBe(1);
  expect(got.figures).toHaveLength(6);
  got.figures.forEach((f, i) => {
    const [title, line, file, crop] = STEPS[i], n = i + 1;
    expect(f.tag, `step ${n}`).toBe('figure');
    expect(f.number, `step ${n} number`).toBe(String(n));
    expect(f.title, `step ${n} title`).toBe(title);
    expect(f.line, `step ${n} line`).toBe(line);
    expect(f.ps, `step ${n} has a figcaption with no <p>`).toBe(0);
    expect(f.loop, `step ${n} loop`).toBe([2, 3, 4].includes(n));
    expect(f.kicker, `step ${n} kicker`).toBe(n === 2 ? 'Repeat until time runs out' : '');
    expect(f.hidden, `step ${n} hidden text`).toEqual(n === 2 ? ['Steps 2 to 4 repeat until time runs out.'] : []);
    expect(f.src, `step ${n}`).toBe(`images/${file}`);
    expect((f.alt || '').trim(), `step ${n} alt`).not.toBe('');
    expect(f.style, `step ${n} crop`).toContain(`object-position: ${crop}`);
    expect(f.loading, `step ${n}`).toBe('lazy');
    const { width, height } = jpegInfo(path.join(ROOT, 'images', file));
    expect([Number(f.width), Number(f.height)], `step ${n} size`).toEqual([width, height]);
  });
});

test('each sentence that moved into the row is on the page once, and CHOOSE and YOUR keep their styling', async ({ page }) => {
  await page.goto('/index.html');
  const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  for (const s of ONCE) expect(text.split(s).length - 1, s).toBe(1);
  const corrupt = await page.evaluate(() => [...document.querySelectorAll('#what-exactly-is-about-last-night span.corrupt')]
    .map((s) => s.textContent));
  expect(corrupt).toEqual(['CHOOSE', 'YOUR ']);
});

test('the banner is the two-players photo at 2:1', async ({ page }) => {
  await page.goto('/index.html');
  const img = await served(page, (doc) => {
    const i = doc.querySelector('#what-exactly-is-about-last-night .inline-banner img');
    return { src: i.getAttribute('src'), alt: i.getAttribute('alt'), style: i.getAttribute('style'),
      loading: i.getAttribute('loading'), width: i.getAttribute('width'), height: i.getAttribute('height') };
  });
  expect(img.src).toBe('images/aln-23-two-players.jpg');
  expect(img.alt).toBe('Two players deep in conversation, one holding a document');
  expect(img.style).toContain('aspect-ratio: 2/1');
  expect(img.style).toContain('object-position: 50% 22%');
  expect(img.loading).toBe('lazy');
  const { width, height } = jpegInfo(path.join(ROOT, 'images', 'aln-23-two-players.jpg'));
  expect([Number(img.width), Number(img.height)]).toEqual([width, height]);
});

test('three object close-ups follow the memory block that ends "secure your alibi."', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => {
    const row = doc.querySelector('.object-row');
    const prev = row && row.previousElementSibling;
    return {
      parent: row && row.parentElement.className,
      prev: prev && [prev.className, prev.textContent.replace(/\s+/g, ' ').trim()],
      children: row && [...row.children].map((f) => f.tagName.toLowerCase() + '>' + [...f.children].map((c) => c.tagName.toLowerCase()).join(',')),
      imgs: row && [...row.querySelectorAll('img')].map((i) => ({ src: i.getAttribute('src'), alt: i.getAttribute('alt'),
        loading: i.getAttribute('loading'), width: i.getAttribute('width'), height: i.getAttribute('height'), style: i.getAttribute('style') })),
    };
  });
  expect(got.parent).toBe('narrative-content');
  expect(got.prev[0]).toBe('memory-block');
  expect(got.prev[1]).toMatch(/secure your alibi\.$/);
  expect(got.children).toEqual(['figure>img', 'figure>img', 'figure>img']);
  const want = [['aln-13-scanner.jpg', 'A hand holding one of the memory scanners'],
    ['aln-14-tokens.jpg', 'A player sorting memory tokens beside a scanner'],
    ['aln-15-terminal.jpg', 'A terminal screen glowing in the dark']];
  got.imgs.forEach((img, i) => {
    const [file, alt] = want[i];
    expect(img.src).toBe(`images/${file}`);
    expect(img.alt).toBe(alt);
    expect(img.loading).toBe('lazy');
    expect(img.style).toBeNull();
    const { width, height } = jpegInfo(path.join(ROOT, 'images', file));
    expect([Number(img.width), Number(img.height)]).toEqual([width, height]);
  });
});

test('the newspaper photo and its side-by-side are gone; the new blocks have markers', async () => {
  const raw = RAW();
  for (const gone of ['aln-02-newspaper', 'WHAT EXACTLY SIDE-BY-SIDE']) expect(raw, gone).not.toContain(gone);
  for (const marker of ['EDITABLE CONTENT: HOW THE NIGHT GOES', 'EDITABLE IMAGE: THREE OBJECTS']) expect(raw, marker).toContain(marker);
  expect(fs.existsSync(path.join(ROOT, 'images', 'aln-02-newspaper.jpg'))).toBe(false);
});

test('the two old section backgrounds are gone from the stylesheet and the images folder', async () => {
  const layout = fs.readFileSync(path.join(ROOT, 'css', 'layout.css'), 'utf8');
  for (const file of ['ALN-seatingarea', 'ALN-partyentry']) {
    expect(layout, file).not.toContain(file);
    expect(fs.existsSync(path.join(ROOT, 'images', `${file}.jpg`)), file).toBe(false);
  }
});
