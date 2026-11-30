/**
 * Quick test: the photo files the landing page uses
 *
 * Holds whatever the content is: every <img src="images/..."> in
 * index.html names a file that exists, carries no camera data (no EXIF,
 * XMP or IPTC: no APP1 or APP13 segment) and has no colour profile but
 * sRGB. No page is opened.
 *
 * Each approved photo's own size rule is in tests/acceptance/; the photo
 * budget is a layout gate (tests/layout/gates.spec.js).
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { jpegInfo } = require('../utils/jpeg-info');
const ROOT = path.join(__dirname, '..', '..');

const pagePhotos = () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const srcs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => (m[0].match(/\ssrc="([^"]*)"/) || [])[1]);
  return [...new Set(srcs.filter((src) => src && src.startsWith('images/')))];
};

test('every photo on the landing page exists', () => {
  const photos = pagePhotos();
  expect(photos.length, 'photos on the page').toBeGreaterThan(0);
  for (const src of photos) expect(fs.existsSync(path.join(ROOT, src)), src).toBe(true);
});

test('no photo on the landing page carries camera data or a profile other than sRGB', () => {
  for (const src of pagePhotos()) {
    const i = jpegInfo(path.join(ROOT, src));
    expect(i.metadata, `${src}: APP1 (EXIF, XMP) and APP13 (IPTC) segments`).toEqual([]);
    if (i.icc !== null) expect(i.icc, src).toMatch(/sRGB/);
  }
});
