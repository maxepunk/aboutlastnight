/**
 * Quick test: the landing page photo files
 *
 * Each photo meets its size rule and carries no camera data. The weight test
 * holds the page's photo budget. No page is opened.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { jpegInfo } = require('../utils/jpeg-info');
const { LANDING_PHOTOS } = require('../utils/landing-photos');
const IMAGES = path.join(__dirname, '..', '..', 'images');
const img = (file) => path.join(IMAGES, file);
const withRule = (rules) => LANDING_PHOTOS.filter((p) => rules.includes(p.rule));

test('every landing photo exists', () => {
  for (const { file } of LANDING_PHOTOS) expect(fs.existsSync(img(file)), file).toBe(true);
});
test('1600 wide and 1200 wide photos are exactly that wide', () => {
  for (const { file, rule } of withRule(['1600 wide', '1200 wide'])) {
    expect(jpegInfo(img(file)).width, file).toBe(parseInt(rule, 10));
  }
});
test('short side 640 photos have a short side of 640', () => {
  for (const { file } of withRule(['short side 640'])) {
    const { width, height } = jpegInfo(img(file));
    expect(Math.min(width, height), file).toBe(640);
  }
});
test('object photos are 600 by 600', () => {
  for (const { file } of withRule(['600 by 600'])) {
    const { width, height } = jpegInfo(img(file));
    expect([width, height], file).toEqual([600, 600]);
  }
});
test('no landing photo carries camera data or a profile other than sRGB', () => {
  for (const { file } of LANDING_PHOTOS) {
    const i = jpegInfo(img(file));
    expect(i.exif, file).toBe(false);
    if (i.icc !== null) expect(i.icc, file).toMatch(/sRGB/);
  }
});
test('the landing photos and the four older ones stay under 2,700 KB', () => {
  const files = [...LANDING_PHOTOS.map((p) => p.file),
    'aln-01-arrival.jpg', 'aln-05-intergenerational.jpg', 'aln-06-joy-bar.jpg', 'aln-07-flashlights.jpg'];
  const kb = files.reduce((sum, f) => sum + fs.statSync(img(f)).size, 0) / 1024;
  expect(kb).toBeLessThanOrEqual(2700);
});
test('the flashlights photo is still 1600 by 1200 because the JSON-LD points at it', () => {
  const { width, height } = jpegInfo(img('aln-07-flashlights.jpg'));
  expect([width, height]).toEqual([1600, 1200]);
});
