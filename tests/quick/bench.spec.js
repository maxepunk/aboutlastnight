/**
 * Quick test: the test bench itself
 *
 * The page stripper and the structure check run in Node and open no page.
 * Every later layout gate depends on these being right.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { stripAnalytics, replaceWidget } = require('../utils/strip');
const { checkStructure } = require('../utils/html-structure');
const { jpegInfo } = require('../utils/jpeg-info');
const ROOT = path.join(__dirname, '..', '..');
const page = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

test('strip removes the analytics tag from every page', () => {
  for (const name of ['index.html', 'how-to-play.html', 'press.html', 'playtest.html', 'feedback.html']) {
    const out = stripAnalytics(page(name));
    expect(out).not.toContain('googletagmanager');
    expect(out).not.toContain('gtag(');
  }
});
test('strip throws when the tag is not where it expects', () => {
  expect(() => stripAnalytics('<html><script src="https://www.googletagmanager.com/gtag/js"></script></html>')).toThrow();
});
test('replaceWidget leaves an 800px box with the same id and the #book anchor', () => {
  const out = replaceWidget(page('index.html'));
  expect(out).toContain('<div id="book"></div>');
  expect(out).toMatch(/<div id="otcContainer" style="height:800px;max-width:800px;margin:0 auto"><\/div>/);
  expect(out).not.toContain('scroll guard');
  expect(out).not.toContain('scrollToTop');   // the embed script and its guard both handle that message
});
test('replaceWidget returns other pages unchanged', () => {
  expect(replaceWidget(page('press.html'))).toBe(page('press.html'));
});
test('structure check passes today\'s pages', () => {
  for (const name of ['index.html', 'how-to-play.html', 'press.html']) expect(checkStructure(page(name))).toEqual([]);
});
test('structure check catches bad nesting, a stray close and a repeated id', () => {
  expect(checkStructure('<div><p>a</div>')).toHaveLength(1);
  expect(checkStructure('<div></div></section>')).toHaveLength(1);
  expect(checkStructure('<div id="a"></div><span id="a"></span>')).toHaveLength(1);
  expect(checkStructure('<p>a<br><img src="x"><!-- <div> --></p><script>if (a < b) {}</script>')).toEqual([]);
});
test('jpegInfo reads a file already on the site', () => {
  const i = jpegInfo(path.join(ROOT, 'images', 'aln-01-arrival.jpg'));
  expect([i.width, i.height]).toEqual([1600, 900]);
  expect(i.exif).toBe(false);
  expect(i.metadata).toEqual([]);
  expect(i.icc).toMatch(/sRGB/);
});

// A JPEG's header with one segment before its size: enough for jpegInfo
const segment = (marker, body) => {
  const b = Buffer.from(body, 'latin1');
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(b.length + 2, 2);
  return Buffer.concat([head, b]);
};
const jpegWith = (...segments) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments,
  segment(0xc0, '\x08\x00\x02\x00\x03\x01\x01\x11\x00'), Buffer.from([0xff, 0xd9])]);

test('jpegInfo reports XMP and IPTC as well as EXIF', () => {
  const xmp = jpegInfo(jpegWith(segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')));
  expect([xmp.width, xmp.height]).toEqual([3, 2]);
  expect(xmp.exif).toBe(false);
  expect(xmp.metadata).toEqual(['APP1 http://ns.adobe.com/xap/1.0/']);
  const iptc = jpegInfo(jpegWith(segment(0xed, 'Photoshop 3.0\x008BIM')));
  expect(iptc.metadata).toEqual(['APP13 Photoshop 3.0']);
  const exif = jpegInfo(jpegWith(segment(0xe1, 'Exif\0\0MM')));
  expect(exif.exif).toBe(true);
  expect(exif.metadata).toEqual(['APP1 Exif']);
  expect(jpegInfo(jpegWith()).metadata).toEqual([]);
});
