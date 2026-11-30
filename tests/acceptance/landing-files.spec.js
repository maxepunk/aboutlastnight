/**
 * ACCEPTANCE RECORD of the landing photo upgrade approved on 2026-11-29.
 * It pins words, file names, crops and page lengths as they were approved.
 * When the page's content changes on purpose, update the values here or
 * delete the test. A failure here does not by itself mean the page is
 * broken: it means the page is no longer the build that was approved.
 *
 * This file: each approved photo file meets the size rule it was exported
 * to, and the flashlights photo stays 1600 by 1200 (the JSON-LD points at
 * it). No page is opened.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { jpegInfo } = require('../utils/jpeg-info');
const { LANDING_PHOTOS } = require('./landing-photos');
const IMAGES = path.join(__dirname, '..', '..', 'images');
const img = (file) => path.join(IMAGES, file);
const withRule = (rules) => LANDING_PHOTOS.filter((p) => rules.includes(p.rule));

test('every approved landing photo exists', () => {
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
test('the flashlights photo is still 1600 by 1200 because the JSON-LD points at it', () => {
  const { width, height } = jpegInfo(img('aln-07-flashlights.jpg'));
  expect([width, height]).toEqual([1600, 1200]);
});
