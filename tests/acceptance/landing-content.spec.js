/**
 * ACCEPTANCE RECORD of the landing photo upgrade approved on 2026-11-29.
 * It pins words, file names, crops and page lengths as they were approved.
 * When the page's content changes on purpose, update the values here or
 * delete the test. A failure here does not by itself mean the page is
 * broken: it means the page is no longer the build that was approved.
 *
 * This file: the words and photos of the approved build, read from the
 * markup as written. The four photo headers, the five quote pairs, the
 * six-step row, the banner and the three object close-ups: file names, alt
 * texts, crops and comment marker names; the order of "What exactly is
 * 'About Last Night...'?"; the things this work removed; and the JSON-LD
 * block, unchanged from the branch's merge-base with main.
 */

const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { test, expect } = require('../utils/fixtures');
const { served } = require('../utils/served-markup');

const ROOT = path.join(__dirname, '..', '..');
const RAW = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// ─── Photo headers ───

const HEADS = [
  { section: 'section.party-scene', file: 'aln-10-marcus-wall.jpg', marker: 'WHAT HAPPENED HEADER', mod: null,
    style: '--h: 270px; --pos: 35% 50%; --h-wide: 480px; --pos-wide: 50% 7%;',
    alt: 'Three players react in front of a graffiti wall that reads "Marcus always wins"' },
  { section: '#narrative', file: 'aln-12-strangers.jpg', marker: 'FRAGMENTED MEMORIES HEADER', mod: null,
    style: '--h: 280px; --pos: 50% 30%; --h-wide: 430px; --pos-wide: 50% 12%;',
    alt: 'A row of players sizing each other up under blue light' },
  { section: '#what-exactly-is-about-last-night', file: 'aln-17-evidence-wall.jpg', marker: 'WHAT EXACTLY HEADER', mod: 'photo-head--dim',
    style: '--h: 260px; --pos: 40% 50%; --h-wide: 410px; --pos-wide: 50% 12%;',
    alt: 'Two players study a glowing wall of evidence bags' },
  { section: '#faq', file: 'aln-25-doorway.jpg', marker: 'FAQ HEADER', mod: 'photo-head--early',
    style: '--h: 220px; --pos: 50% 45%; --h-wide: 300px; --pos-wide: 50% 45%;',
    alt: 'A dark doorway opening onto the neon-lit game room' },
];

for (const want of HEADS) {
  test(`${want.section} opens with the ${want.file} photo header`, async ({ page }) => {
    await page.goto('/index.html');
    const got = await served(page, (doc, sel) => {
      const first = doc.querySelector(sel).firstElementChild, img = first.querySelector('img');
      return { classes: [...first.classList], style: first.getAttribute('style'), src: img.getAttribute('src'), alt: img.getAttribute('alt') };
    }, want.section);
    expect(got.classes).toContain('photo-head');
    if (want.mod) expect(got.classes).toContain(want.mod);
    expect(got.src).toBe(`images/${want.file}`);
    expect(got.alt, 'alt text').toBe(want.alt);
    expect(got.style, 'height and crop values').toBe(want.style);
    expect(RAW(), 'marker').toContain(`EDITABLE IMAGE: ${want.marker}`);
  });
}

// ─── Quote pairs ───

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

test('five quote pairs, in page order, left, right, left, right, left, each a photo then its quote', async ({ page }) => {
  await page.goto('/index.html');
  const pairs = await served(page, (doc) => [...doc.querySelectorAll('.quote-pair')].map((el) => {
    const img = el.querySelector('img');
    return {
      parent: el.parentElement.tagName,
      classes: [...el.classList],
      children: [...el.children].map((c) => [...c.classList].join(' ')),
      text: el.querySelector('.testimonial p').textContent,
      src: img.getAttribute('src'), alt: img.getAttribute('alt'), style: img.getAttribute('style'),
    };
  }));
  expect(pairs).toHaveLength(PAIRS.length);
  expect(pairs.map((p) => p.classes.includes('quote-pair--right') ? 'right' : 'left')).toEqual(PAIRS.map((p) => p.side));
  PAIRS.forEach((want, i) => {
    const got = pairs[i];
    expect(got.parent, want.file).toBe('BODY');
    expect(got.classes, want.file).toContain(`quote-pair--${want.side}`);
    expect(got.children.length, want.file).toBe(2);
    expect(got.children[0].split(' '), want.file).toEqual(expect.arrayContaining(['quote-photo', 'fade-in-section']));
    expect(got.children[1].split(' '), want.file).toContain('testimonial');
    expect(got.text, `pair ${i + 1} quote`).toContain(want.quote);
    expect(got.src, `pair ${i + 1} photo`).toBe(`images/${want.file}`);
    expect(got.alt, `${want.file} alt text`).toBe(want.alt);
    expect(got.style, `${want.file} crop`).toContain(`object-position: ${want.crop}`);
  });
});

test('each quote pair has its comment marker', async () => {
  const raw = RAW();
  for (const { marker } of PAIRS) expect(raw, marker).toContain(`EDITABLE IMAGE: ${marker}`);
  expect(raw.split('EDITABLE IMAGE: PHOTO WITH THE').length - 1).toBe(5);
});

test('the quote that has no photo is outside every quote pair', async ({ page }) => {
  await page.goto('/index.html');
  const lone = page.locator('.testimonial', { hasText: 'Overall it was a lot of fun' });
  expect(await lone.count()).toBe(1);
  expect(await lone.evaluate((el) => !!el.closest('.quote-pair'))).toBe(false);
});

// ─── What exactly is 'About Last Night...'? ───

// Six steps in photos, then the section's own sentences. The sentences that
// say what you do moved into steps 2, 3 and 4 word for word; the rest
// follow the row in their order.
const STEPS = [
  ['Meet your character', 'Your identity, your relationships, your personal stakes.', 'aln-08-couch-laughing.jpg', '62% 30%',
    'Two players laughing comfortably on a couch while reading character briefs'],
  ['Unlock', 'Every puzzle unlocks a piece of the past.', 'aln-18-lockbox.jpg', '50% 32%',
    'A player holding a padlocked wooden box'],
  ['Scan', 'Read what it holds. Backstory. Relationships. What actually happened at that party.', 'aln-19-scan.jpg', '85% 50%',
    'Three players lean in to read a scanner screen'],
  ['Decide', 'Bury a memory for profit. Expose it as evidence. Trade it for leverage.', 'aln-20-whisper.jpg', '56% 50%',
    'One player whispers to another over their character sheets'],
  ['The group statement', 'One story the whole room agrees on, before the police arrive.', 'aln-21-board.jpg', '64% 50%',
    'A player points at the evidence board while others look on'],
  ['The morning after', 'A report on your night arrives by email.', 'aln-22-group.jpg', '50% 40%',
    'A whole group posing after the game in front of a graffiti wall'],
];
const AFTER_ROW = [
  "Call it narrative archeology. You're digging up secrets that belong to everyone in the room.",
  "But here's the thing: you get to CHOOSE whether or not you share what you've found.",
  `The "truth" that emerges isn't always the objective truth. Instead, as you discover more about yourself and others, you are piecing together a 'truth' convincing enough to the authorities to clear YOUR name.`,
];
const ONCE = ['Every puzzle unlocks a piece of the past.', 'Backstory. Relationships. What actually happened at that party.',
              'Bury a memory for profit. Expose it as evidence. Trade it for leverage.', 'Call it narrative archeology.'];

test('What exactly: heading, first line, the row, the three paragraphs, then the rest', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => [...doc.querySelector('#what-exactly-is-about-last-night .content-container').children]
    .map((el) => ({ tag: el.tagName.toLowerCase(), classes: [...el.classList], text: el.textContent.replace(/\s+/g, ' ').trim() })));
  expect(got.map((c) => c.tag), 'the elements in order').toEqual(['h2', 'p', 'div', 'p', 'p', 'p', 'p', 'div', 'p', 'div']);
  expect(got[1].text).toMatch(/^Think escape room meets murder mystery/);
  expect(got[2].classes).toContain('night');
  expect(got.slice(3, 6).map((c) => c.text), 'the three paragraphs after the row').toEqual(AFTER_ROW);
  expect(got[6].text).toMatch(/^You don't need to be an actor/);
  expect(got[7].classes).toContain('inline-banner');
  expect(got[8].text, 'the closing question').toBe('You just need to decide: what kind of story do you want to tell tonight?');
  expect(got[9].classes).toContain('cta-wrapper');
  expect(got[9].text, 'the link text').toBe('Learn more about how the game is played →');
});

test('the six-step row: title, step titles, lines, photos and the loop over steps 2 to 4', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => {
    const squash = (s) => s.replace(/\s+/g, ' ').trim();
    const night = doc.querySelector('.night');
    const row = night.querySelector('.night__row');
    return {
      title: squash(night.querySelector('.night__title').textContent),
      hint: squash(night.querySelector('.night__hint').textContent),
      repeats: doc.body.textContent.toLowerCase().split('repeat until time runs out').length - 1,
      figures: [...row.children].map((f) => {
        const img = f.querySelector('img'), cap = f.querySelector('figcaption'), b = cap && cap.querySelector('b');
        const line = cap && [...cap.childNodes].filter((n) => n !== b).map((n) => n.textContent).join('');
        return {
          loop: f.classList.contains('loop'),
          title: b && squash([...b.childNodes].filter((n) => n.nodeName !== 'I').map((n) => n.textContent).join('')),
          line: line && squash(line),
          kicker: squash((f.querySelector('.night__kicker') || { textContent: '' }).textContent),
          hidden: [...f.querySelectorAll('.visually-hidden')].map((h) => squash(h.textContent)),
          src: img && img.getAttribute('src'), alt: img && img.getAttribute('alt'), style: img && img.getAttribute('style'),
        };
      }),
    };
  });
  expect(got.title, 'the row title').toBe('How the night goes');
  expect(got.hint, 'the hint').toBe('Swipe →');
  expect(got.repeats, '"repeat until time runs out", any case: the kicker and the screen-reader sentence only').toBe(2);
  expect(got.figures).toHaveLength(6);
  got.figures.forEach((f, i) => {
    const [title, line, file, crop, alt] = STEPS[i], n = i + 1;
    expect(f.title, `step ${n} title`).toBe(title);
    expect(f.line, `step ${n} line`).toBe(line);
    expect(f.loop, `step ${n} loop`).toBe([2, 3, 4].includes(n));
    expect(f.kicker, `step ${n} kicker`).toBe(n === 2 ? 'Repeat until time runs out' : '');
    expect(f.hidden, `step ${n} hidden text`).toEqual(n === 2 ? ['Steps 2 to 4 repeat until time runs out.'] : []);
    expect(f.src, `step ${n} photo`).toBe(`images/${file}`);
    expect(f.alt, `step ${n} alt text`).toBe(alt);
    expect(f.style, `step ${n} crop`).toContain(`object-position: ${crop}`);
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
    return { src: i.getAttribute('src'), alt: i.getAttribute('alt'), style: i.getAttribute('style') };
  });
  expect(img.src).toBe('images/aln-23-two-players.jpg');
  expect(img.alt, 'alt text').toBe('Two players deep in conversation, one holding a document');
  expect(img.style).toContain('aspect-ratio: 2/1');
  expect(img.style).toContain('object-position: 50% 22%');
});

// ─── Fragmented Memories ───

test('three object close-ups follow the memory block that ends "secure your alibi."', async ({ page }) => {
  await page.goto('/index.html');
  const got = await served(page, (doc) => {
    const row = doc.querySelector('.object-row');
    const prev = row && row.previousElementSibling;
    return {
      parent: row && row.parentElement.className,
      prev: prev && [prev.className, prev.textContent.replace(/\s+/g, ' ').trim()],
      children: row && [...row.children].map((f) => f.tagName.toLowerCase() + '>' + [...f.children].map((c) => c.tagName.toLowerCase()).join(',')),
      imgs: row && [...row.querySelectorAll('img')].map((i) => ({ src: i.getAttribute('src'), alt: i.getAttribute('alt'), style: i.getAttribute('style') })),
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
    expect(img.alt, `${file} alt text`).toBe(alt);
    expect(img.style, `${file} needs no crop`).toBeNull();
  });
});

// ─── Markers, and what this work removed ───

test('the new blocks have their markers; the newspaper photo and its side-by-side are gone', async () => {
  const raw = RAW();
  for (const gone of ['aln-02-newspaper', 'WHAT EXACTLY SIDE-BY-SIDE']) expect(raw, gone).not.toContain(gone);
  for (const marker of ['EDITABLE CONTENT: HOW THE NIGHT GOES', 'EDITABLE IMAGE: THREE OBJECTS']) expect(raw, marker).toContain(marker);
  expect(fs.existsSync(path.join(ROOT, 'images', 'aln-02-newspaper.jpg'))).toBe(false);
});

test('the accusation strip and the Fragmented Memories closer are gone', async ({ page }) => {
  const raw = RAW();
  for (const gone of ['section-interlude-image', 'aln-09-accusation', 'ACCUSATION INTERLUDE', 'FRAGMENTED MEMORIES FULL-BLEED']) {
    expect(raw, gone).not.toContain(gone);
  }
  await page.goto('/index.html');
  expect(await page.locator('#narrative .section-closer-image').count()).toBe(0);
});

test('the party overlay and the inline section backgrounds are gone', async ({ page }) => {
  await page.goto('/index.html');
  expect(await page.locator('.party-overlay').count()).toBe(0);
  const sections = await served(page, (doc) => [...doc.querySelectorAll('.explanation-section')].map((s) => [s.id, s.getAttribute('style')]));
  expect(sections).toEqual([['what-exactly-is-about-last-night', null], ['why-we-made-this', null]]);
});

test('the two old section backgrounds are gone from the stylesheet and the images folder', async () => {
  const layout = fs.readFileSync(path.join(ROOT, 'css', 'layout.css'), 'utf8');
  for (const file of ['ALN-seatingarea', 'ALN-partyentry']) {
    expect(layout, file).not.toContain(file);
    expect(fs.existsSync(path.join(ROOT, 'images', `${file}.jpg`)), file).toBe(false);
  }
});

// ─── JSON-LD ───

test('the JSON-LD block is as it was at the merge-base with main', async () => {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  const base = git('merge-base', 'HEAD', 'main').trim();
  const before = git('show', `${base}:index.html`);
  const JSON_LD = /<script type="application\/ld\+json">[\s\S]*?<\/script>/g;
  const was = before.match(JSON_LD), is = RAW().match(JSON_LD);
  expect(was, `JSON-LD block at ${base}`).toHaveLength(1);
  expect(is, 'JSON-LD block now').toHaveLength(1);
  expect(is[0], `JSON-LD block, against ${base}`).toBe(was[0]);
});
