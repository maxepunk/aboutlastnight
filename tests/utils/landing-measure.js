/**
 * Page measurements for the landing page layout gates.
 *
 * Ported from the image mock-up (.superpowers/brainstorm/image-upgrade/):
 * measure() is measureInFlow from mockup.html, contrast() is
 * window.__contrast from build.py. They are kept as close to the originals
 * as they can be, so the site and the mock-up are measured the same way.
 *
 * Every function takes a Playwright page that has been through open().
 */

const crypto = require('crypto');

// [width, height] of every screen the layout gates check
const WIDTHS = [[375, 812], [834, 1112], [1024, 768], [1150, 800], [1280, 800], [1440, 900], [1920, 1080], [2560, 1300]];
// Further phone sizes, recorded for the phone gates (not iterated by WIDTHS users)
const PHONE_WIDTHS = [[360, 740], [390, 844], [414, 896], [430, 932]];
// The landing page's photo budget: every file its <img> tags name, together
const PHOTO_BUDGET_KB = 2700;
// The page's two web fonts, from Google Fonts (css/base.css). The measured
// suites need them: without them every length and line break is different.
const WEB_FONTS = ['Bebas Neue', 'Barlow'];

/** Set the viewport, load the page, then prepare it. */
async function open(page, path, [w, h]) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(path);
  await prepare(page);
}

/**
 * Put the page in a state that measures the same every time: no smooth
 * scrolling, every scroll-reveal element shown with no transition, every
 * image loaded, fonts in, and the booking bar back in the page flow.
 * Throws "web fonts did not load" when either web font is missing (they
 * come from Google Fonts, so the measured suites need the network).
 */
async function prepare(page) {
  await page.evaluate(async (fonts) => {
    document.documentElement.style.scrollBehavior = 'auto';
    // js/interactions.js hides these with inline opacity and transform until
    // they scroll into view; the visible class alone does not override that
    document.querySelectorAll('.fade-in-section, .memory-block, .testimonial, .personnel-file').forEach((e) => {
      e.classList.add('visible');
      e.style.transition = 'none';
      e.style.opacity = '';
      e.style.transform = '';
    });
    await Promise.all([...document.images].map((img) => {
      img.loading = 'eager';
      return img.complete ? null : new Promise((done) => { img.addEventListener('load', done); img.addEventListener('error', done); });
    }));
    await document.fonts.ready;
    // check() alone says true for a family with no font face at all, so the
    // family must also have a face that loaded
    const missing = fonts.filter((family) => !document.fonts.check(`16px "${family}"`)
      || ![...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded'));
    if (missing.length) throw new Error(`web fonts did not load: ${missing.join(', ')} (they come from Google Fonts, so the measured suites need the network)`);
    const bar = document.querySelector('.booking-bar');
    if (bar) bar.classList.remove('sticky');
  }, WEB_FONTS);
}

/**
 * Page length, where the first photo starts, the share of the page covered
 * by photos, and where the booking widget starts. Pixel values, with the
 * page length also in screens of this viewport's height.
 */
async function measure(page) {
  return page.evaluate(() => {
    const doc = document, win = window;
    // Past the hero the booking bar pins and leaves the page flow, which makes
    // the page shorter by the bar's height. Put it back in the flow while
    // measuring, so the numbers are the same wherever the page is scrolled.
    const bar = doc.querySelector('.booking-bar'), pinned = bar && bar.classList.contains('sticky');
    if (pinned) bar.classList.remove('sticky');
    try {
      // measureInFlow, from mockup.html
      const H = doc.documentElement.scrollHeight;
      const top = (el) => el.getBoundingClientRect().top + win.scrollY;
      const spans = [...doc.querySelectorAll('img')].filter((i) => !i.closest('footer')).map((i) => {
        const box = i.closest('.photo-head, .object-row figure') || i, r = box.getBoundingClientRect();
        return [r.top + win.scrollY, r.top + win.scrollY + r.height];
      }).sort((a, b) => a[0] - b[0]);
      let covered = 0, end = -1;
      spans.forEach(([a, b]) => { if (b > end) { covered += b - Math.max(a, end); end = b; } });
      return {
        px: H,
        screens: H / win.innerHeight,
        firstPx: spans.length ? spans[0][0] : 0,
        share: covered / H,
        widgetPx: top(doc.getElementById('otcContainer')),
      };
    } finally { if (pinned) bar.classList.add('sticky'); }
  });
}

/**
 * WCAG contrast of every text block that overlaps a photo header, against
 * the brightest and the average pixel under it. `head` is the id (or first
 * class) of the section the header belongs to. The fade is read from the
 * computed background-image of the header's .photo-head__fade.
 */
async function contrast(page) {
  return page.evaluate(async () => {
    function lum(r, g, b) {
      return [r, g, b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (a, v, i) { return a + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    // Split at commas that are not inside brackets
    function topLevel(s) {
      const parts = []; let depth = 0, from = 0;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') depth--;
        else if (s[i] === ',' && depth === 0) { parts.push(s.slice(from, i).trim()); from = i + 1; }
      }
      parts.push(s.slice(from).trim());
      return parts;
    }
    // A stop position as a fraction of the header's height H
    function offset(pos, H) {
      let m;
      if ((m = pos.match(/^(-?[\d.]+)%$/))) return Number(m[1]) / 100;
      if ((m = pos.match(/^(-?[\d.]+)px$/))) return Number(m[1]) / H;
      if ((m = pos.match(/^calc\(100% - (-?[\d.]+)px\)$/))) return 1 - Number(m[1]) / H;
      throw new Error('contrast: cannot read fade stop position "' + pos + '"');
    }
    // The fade's colour stops, read from its computed background-image
    function fadeStops(fade, H) {
      const bg = getComputedStyle(fade).backgroundImage;
      const m = bg.match(/^linear-gradient\((.*)\)$/);
      if (!m) throw new Error('contrast: the fade is not a single linear-gradient: ' + bg);
      const parts = topLevel(m[1]);
      if (!/^(rgb|hsl|#|transparent)/.test(parts[0])) {
        if (parts[0] !== 'to bottom' && parts[0] !== '180deg') throw new Error('contrast: the fade does not run top to bottom: ' + parts[0]);
        parts.shift();
      }
      const stops = [];
      parts.forEach(function (part) {
        const c = part.match(/^((?:rgba?|hsla?)\([^)]*\)|#[\da-f]+|transparent)\s*(.*)$/i);
        if (!c || !c[2]) throw new Error('contrast: fade stop without a position: ' + part);
        topLevelSpace(c[2]).forEach(function (pos) {
          const at = offset(pos, H);
          if (at < 0 || at > 1) throw new Error('contrast: fade stop "' + pos + '" is outside the header');
          stops.push([at, c[1]]);
        });
      });
      return stops;
    }
    // Split "0% 10%" or "calc(100% - 62px)" into its positions
    function topLevelSpace(s) {
      const parts = []; let depth = 0, cur = '';
      for (const ch of s) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ' ' && depth === 0) { if (cur) parts.push(cur); cur = ''; } else cur += ch;
      }
      if (cur) parts.push(cur);
      return parts;
    }

    // window.__contrast, from build.py
    const out = [];
    document.querySelectorAll('.fade-in-section').forEach(function (e) { e.classList.add('visible'); e.style.transition = 'none'; });
    await new Promise(function (r) { setTimeout(r, 100); });
    const heads = document.querySelectorAll('.photo-head');
    for (let h = 0; h < heads.length; h++) {
      const head = heads[h], img = head.querySelector('img');
      await img.decode();
      const W = head.clientWidth, H = head.clientHeight, c = document.createElement('canvas');
      c.width = W; c.height = H; const x = c.getContext('2d');
      const pos = getComputedStyle(img).objectPosition.split(' ').map(function (v) { return parseFloat(v) / 100; });
      const s = Math.max(W / img.naturalWidth, H / img.naturalHeight), dw = img.naturalWidth * s, dh = img.naturalHeight * s;
      x.drawImage(img, (W - dw) * pos[0], (H - dh) * pos[1], dw, dh);
      const g = x.createLinearGradient(0, 0, 0, H);
      fadeStops(head.querySelector('.photo-head__fade'), H).forEach(function (st) { g.addColorStop(st[0], st[1]); });
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      const hr = head.getBoundingClientRect();
      const section = head.closest('section') || head.parentElement;
      const texts = head.parentElement.querySelectorAll('h2, .story-beat, .memory-block, p, .section-intro');
      for (let t = 0; t < texts.length; t++) {
        const el = texts[t], range = document.createRange(); range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        if (r.height === 0 || r.top >= hr.bottom || r.bottom <= hr.top) continue;
        const x0 = Math.max(0, Math.floor(r.left - hr.left)), x1 = Math.min(W, Math.ceil(r.right - hr.left));
        const y0 = Math.max(0, Math.floor(r.top - hr.top)), y1 = Math.min(H, Math.ceil(r.bottom - hr.top));
        if (x1 <= x0 || y1 <= y0) continue;
        const d = x.getImageData(x0, y0, x1 - x0, y1 - y0).data;
        let maxL = 0, sum = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { const L = lum(d[i], d[i + 1], d[i + 2]); if (L > maxL) maxL = L; sum += L; n++; }
        const m = getComputedStyle(el).color.match(/[\d.]+/g).map(Number), a = m.length > 3 ? m[3] : 1;
        const ratio = function (bg) {
          const bv = Math.pow(bg, 1 / 2.2) * 255;  // close enough to blend a translucent text colour
          const tl = lum(m[0] * a + bv * (1 - a), m[1] * a + bv * (1 - a), m[2] * a + bv * (1 - a));
          return +((Math.max(tl, bg) + 0.05) / (Math.min(tl, bg) + 0.05)).toFixed(2);
        };
        out.push({ head: section.id || section.classList[0], text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 28),
          px: parseFloat(getComputedStyle(el).fontSize), overlap: Math.round(y1 - y0),
          worst: ratio(maxL), average: ratio(sum / n) });
      }
    }
    return out;
  });
}

/**
 * The smallest gap, in pixels, between the text of an FAQ question or a
 * maker card's name and subtitle and the arrow at the item's right edge.
 */
async function arrowGaps(page) {
  return page.evaluate(() => {
    const textRight = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; };
    const gap = (item, textSelectors) => {
      const box = item.getBoundingClientRect(), cs = getComputedStyle(item);
      const arrowWidth = parseFloat(getComputedStyle(item, '::after').width);
      if (!(arrowWidth > 0)) throw new Error('arrowGaps: no arrow on ' + item.className);
      const arrowLeft = box.right - parseFloat(cs.borderRightWidth) - arrowWidth;
      const texts = [...item.querySelectorAll(textSelectors)];
      if (!texts.length) throw new Error('arrowGaps: no ' + textSelectors + ' in ' + item.className);
      return arrowLeft - Math.max(...texts.map(textRight));
    };
    const smallest = (selector, textSelectors) => {
      const items = [...document.querySelectorAll(selector)];
      if (!items.length) throw new Error('arrowGaps: no ' + selector + ' on the page');
      return Math.min(...items.map((item) => gap(item, textSelectors)));
    };
    return { faq: smallest('.faq-item', '.faq-question'), makers: smallest('.personnel-file', 'h3, .subtitle') };
  });
}

/**
 * Every element in <body> but script and style: tag, class, box rounded to
 * whole pixels (page coordinates) and key computed styles. fingerprint()
 * is the SHA-1 of this list; the list itself names what moved.
 */
async function fingerprintRecord(page) {
  return page.evaluate(() => [...document.body.querySelectorAll('*')]
    .filter((el) => el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE')
    .map((el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        class: el.getAttribute('class') || '',
        box: [r.left + window.scrollX, r.top + window.scrollY, r.width, r.height].map(Math.round),
        padding: cs.padding, margin: cs.margin, backgroundImage: cs.backgroundImage,
        fontSize: cs.fontSize, color: cs.color, display: cs.display,
      };
    }));
}

async function fingerprint(page) {
  return sha1(await fingerprintRecord(page));
}

function sha1(record) {
  return crypto.createHash('sha1').update(JSON.stringify(record)).digest('hex');
}

/**
 * The section reach events the landing page logs at 1440 by 900, sorted.
 * Each top-level section, the booking widget and the footer is scrolled to
 * the middle of the screen in turn and held there past the 1-second dwell.
 */
async function reachNames(page) {
  const reach = [];
  const onConsole = (msg) => {
    const [tag, name] = msg.text().split(' ');
    if (tag === '[analytics]' && name.startsWith('reach_')) reach.push(name);
  };
  page.on('console', onConsole);
  await open(page, '/index.html', [1440, 900]);
  const stops = await page.evaluate(() => {
    const sections = [...document.querySelectorAll('section')].filter((s) => !s.parentElement.closest('section'));
    return [...sections, document.getElementById('otcContainer'), document.querySelector('footer')].map((el, i) => {
      el.dataset.reachStop = String(i);
      return i;
    });
  });
  for (const i of stops) {
    await page.evaluate((n) => document.querySelector(`[data-reach-stop="${n}"]`).scrollIntoView({ block: 'center', behavior: 'instant' }), i);
    await page.waitForTimeout(1300);
  }
  page.off('console', onConsole);
  return reach.sort();
}

const ANCHORS = ['#book', '#faq', '#submit-evidence'];

/**
 * Where the in-page links land, below the booking bar: for each width, the
 * gap in pixels between the bar's bottom and each target's top, after a
 * fresh load of the page on that link.
 */
async function anchorLandings(page, sizes = [[375, 812], [1440, 900]]) {
  const anchors = {};
  for (const [w, h] of sizes) {
    anchors[w] = {};
    await page.setViewportSize({ width: w, height: h });
    for (const hash of ANCHORS) {
      await page.goto('about:blank');   // a fresh load each time, not a jump within the page
      await page.goto('/index.html' + hash);
      await page.waitForTimeout(2500);
      anchors[w][hash] = await page.evaluate((sel) => {
        const gap = document.querySelector(sel).getBoundingClientRect().top - document.querySelector('.booking-bar').getBoundingClientRect().bottom;
        return Math.round(gap * 10) / 10;
      }, hash);
    }
  }
  return anchors;
}

module.exports = { WIDTHS, PHONE_WIDTHS, PHOTO_BUDGET_KB, WEB_FONTS, ANCHORS, open, prepare, measure, contrast, arrowGaps, fingerprint, fingerprintRecord, sha1, reachNames, anchorLandings };
