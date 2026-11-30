/**
 * Layout gate: "How the night goes", the six-step row, and the three
 * object close-ups in Fragmented Memories
 *
 * Phone (up to 768 wide): one row that scrolls sideways. Steps 1, 3 and 6
 * take 84% of the row's content width, the others 64%; photos are 212 tall;
 * "Swipe →" shows under the row.
 * 769 to 1199: two rows of three; nothing scrolls; no hint.
 * 1200 and up: one row of six, min(1400px, 100vw - 4rem) wide, centred;
 * no step title wraps to a second line.
 * At every size the red rule over steps 2 to 4 runs unbroken: each loop
 * kicker ends where the next one on the same row starts, and the rule ends
 * at step 4's right edge.
 * The object row is three equal squares, at most 720 wide and centred.
 * On a phone the row can be reached and scrolled by keyboard, and its
 * focus ring shows on all four sides.
 *
 * Holds whatever the content is: the words of the steps and the hint are
 * not checked here (tests/acceptance/ pins them), only how the row lays out.
 */

const { test, expect } = require('../utils/fixtures');
const { open } = require('../utils/landing-measure');

const SIZES = [[375, 812], [1024, 768], [1199, 800], [1200, 800], [1280, 800], [1440, 900]];

const read = (page) => page.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const night = document.querySelector('.night'), row = night.querySelector('.night__row');
  const cs = getComputedStyle(row), hint = night.querySelector('.night__hint');
  const before = getComputedStyle(hint, '::before');
  return {
    page: document.documentElement.clientWidth,
    pageScroll: document.documentElement.scrollWidth,
    night: box(night),
    row: { ...box(row), scrollWidth: row.scrollWidth, clientWidth: row.clientWidth,
      content: row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) },
    figures: [...row.children].map((f) => {
      const title = f.querySelector('figcaption b');
      return { ...box(f), loop: f.classList.contains('loop'), last: f.classList.contains('loop--last'),
        img: box(f.querySelector('img')), kicker: box(f.querySelector('.night__kicker')),
        titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)) };
    }),
    hint: { display: getComputedStyle(hint).display, visible: hint.getClientRects().length > 0,
      before: before.content, borderLeft: getComputedStyle(hint).borderLeftWidth },
    objects: [...document.querySelectorAll('.object-row figure')].map(box),
    objectRow: box(document.querySelector('.object-row')),
  };
});

const near = (a, b, tol) => Math.abs(a - b) <= tol;

for (const [w, h] of SIZES) {
  test(`the six-step row at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);
    const r = await read(page);
    const tops = r.figures.map((f) => f.top);
    expect(r.figures).toHaveLength(6);

    if (w <= 768) {
      expect(r.row.scrollWidth, 'the row scrolls sideways').toBeGreaterThan(r.row.clientWidth);
      r.figures.forEach((f, i) => {
        const share = [0, 2, 5].includes(i) ? 0.84 : 0.64;
        expect(Math.abs(f.width - r.row.content * share), `step ${i + 1} width`).toBeLessThanOrEqual(2);
        expect(Math.abs(f.img.height - 212), `step ${i + 1} photo height`).toBeLessThanOrEqual(0.5);
      });
      expect(r.hint.visible, 'hint visible').toBe(true);
    } else if (w < 1200) {
      for (const i of [1, 2]) expect(Math.abs(tops[i] - tops[0]), `step ${i + 1} on the first row`).toBeLessThanOrEqual(0.5);
      for (const i of [4, 5]) expect(Math.abs(tops[i] - tops[3]), `step ${i + 1} on the second row`).toBeLessThanOrEqual(0.5);
      expect(tops[3], 'the second row is lower').toBeGreaterThan(tops[0] + 1);
      expect(r.row.scrollWidth, 'the row does not scroll').toBeLessThanOrEqual(r.row.clientWidth);
      expect(r.hint.visible, 'hint hidden').toBe(false);
    } else {
      for (const i of [1, 2, 3, 4, 5]) expect(Math.abs(tops[i] - tops[0]), `step ${i + 1} on the one row`).toBeLessThanOrEqual(0.5);
      expect(r.row.scrollWidth, 'the row does not scroll').toBeLessThanOrEqual(r.row.clientWidth);
      expect(r.hint.visible, 'hint hidden').toBe(false);
      r.figures.forEach((f, i) => expect(f.titleLines, `step ${i + 1} title on one line`).toBe(1));
      if (w === 1440) {
        expect(Math.abs(r.night.width - 1376), 'block width').toBeLessThanOrEqual(0.5);
        expect(Math.abs((r.night.left + r.night.right) / 2 - r.page / 2), 'block centred').toBeLessThanOrEqual(1);
      }
    }

    // The red rule over steps 2 to 4: each loop kicker meets the next on its row
    const loops = r.figures.filter((f) => f.loop);
    expect(loops).toHaveLength(3);
    for (let i = 0; i < loops.length - 1; i++) {
      const a = loops[i].kicker, b = loops[i + 1].kicker;
      if (!near(a.top, b.top, 0.5)) continue;  // the next one is on the next row
      expect(Math.abs(a.right - b.left), `rule from step ${i + 2} to step ${i + 3}`).toBeLessThanOrEqual(0.5);
    }
    // ...and ends at the right edge of the last step it covers, step 4
    const last = r.figures.filter((f) => f.last);
    expect(last, 'one step ends the loop').toHaveLength(1);
    expect(Math.abs(last[0].kicker.right - last[0].right), `the rule ends at step 4's right edge (${last[0].kicker.right} vs ${last[0].right})`).toBeLessThanOrEqual(0.5);

    expect(r.hint.before).toBe('none');
    expect(r.hint.borderLeft).toBe('0px');

    expect(r.pageScroll, 'page wider than the screen').toBeLessThanOrEqual(r.page);
  });
}

for (const [w, h] of [[375, 812], [1440, 900]]) {
  test(`the object close-ups at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);
    const { objects, objectRow, page: pageWidth } = await read(page);
    expect(objects).toHaveLength(3);
    for (const o of objects) {
      expect(Math.abs(o.width - o.height), 'square').toBeLessThanOrEqual(0.5);
      expect(Math.abs(o.width - objects[0].width), 'equal').toBeLessThanOrEqual(0.5);
      expect(Math.abs(o.top - objects[0].top), 'one row').toBeLessThanOrEqual(0.5);
    }
    if (w === 1440) {
      expect(Math.abs(objectRow.width - 720), 'row width').toBeLessThanOrEqual(0.5);
      expect(Math.abs((objectRow.left + objectRow.right) / 2 - pageWidth / 2), 'row centred').toBeLessThanOrEqual(1);
    }
  });
}

// Review Focus 3: a longer line must not push the page sideways or move a photo
for (const [w, h] of [[375, 812], [1440, 900]]) {
  test(`a long step line at ${w}x${h}`, async ({ page }) => {
    await open(page, '/index.html', [w, h]);
    const imgTops = () => page.evaluate(() => [...document.querySelectorAll('.night__row img')]
      .map((i) => i.getBoundingClientRect().top + window.scrollY));
    const before = await imgTops();
    await page.evaluate(() => {
      const cap = document.querySelectorAll('.night__row figcaption')[4], b = cap.querySelector('b');
      const line = [...cap.childNodes].filter((n) => n !== b);
      const text = line.map((n) => n.textContent).join('');
      line.forEach((n) => n.remove());
      cap.appendChild(document.createTextNode(text + ' ' + text));
    });
    const after = await imgTops();
    expect(after.map(Math.round)).toEqual(before.map(Math.round));
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways, 'page wider than the screen').toBeLessThanOrEqual(0);
  });
}

// Review Focus 4: on a phone the row can be reached and scrolled by keyboard
test('the row scrolls by keyboard at 375x812', async ({ page }) => {
  await open(page, '/index.html', [375, 812]);
  const focused = () => page.evaluate(() => document.activeElement && document.activeElement.classList.contains('night__row'));
  let presses = 0;
  while (!(await focused())) {
    if (++presses > 60) throw new Error('the row was not reached in 60 Tab presses');
    await page.keyboard.press('Tab');
  }
  const outline = await page.evaluate(() => {
    const el = document.activeElement, cs = getComputedStyle(el), r = el.getBoundingClientRect();
    const width = parseFloat(cs.outlineWidth), out = parseFloat(cs.outlineOffset) + width;   // how far the ring reaches past the border box
    return { style: cs.outlineStyle, width, left: r.left - out, right: r.right + out, page: document.documentElement.clientWidth };
  });
  expect(outline.style, 'focus outline').not.toBe('none');
  expect(outline.width, 'focus outline width').toBeGreaterThan(0);
  // The row runs to both screen edges, so a ring outside it would be cut off at the sides
  expect(outline.left, 'focus ring left side on screen').toBeGreaterThanOrEqual(0);
  expect(outline.right, 'focus ring right side on screen').toBeLessThanOrEqual(outline.page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.evaluate(() => document.querySelector('.night__row').scrollLeft), { timeout: 3000 }).toBeGreaterThan(0);
});
