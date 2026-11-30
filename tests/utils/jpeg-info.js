/**
 * Read a JPEG's size and metadata by walking its segments. No dependencies.
 *
 * jpegInfo(fileOrBuffer) returns { width, height, exif, metadata, icc, progressive }:
 *   exif        true when an APP1 segment starts with "Exif\0\0"
 *   metadata    one entry per APP1 or APP13 segment, such as "APP1 Exif",
 *               "APP1 http://ns.adobe.com/xap/1.0/" (XMP) or
 *               "APP13 Photoshop 3.0" (IPTC). Lightroom writes camera, lens
 *               and creator into all three, so a photo for the site has none.
 *   icc         printable text of the first ICC_PROFILE APP2 segment, or null
 *   progressive true when the size comes from a SOF2 segment
 */
const fs = require('fs');

// The segment's identifier: the printable text up to its first zero byte
const identifier = (body) => {
  const end = body.indexOf(0);
  return body.subarray(0, end < 0 ? Math.min(body.length, 40) : Math.min(end, 40)).toString('latin1')
    .replace(/[^\x20-\x7e]+/g, ' ').trim();
};

function jpegInfo(file) {
  const name = Buffer.isBuffer(file) ? 'buffer' : file;
  const buf = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error(`${name}: not a JPEG`);
  const info = { width: 0, height: 0, exif: false, metadata: [], icc: null, progressive: false };
  let sized = false;
  let pos = 2;
  while (pos + 4 <= buf.length) {
    if (buf[pos] !== 0xff) throw new Error(`${name}: bad segment marker at byte ${pos}`);
    const marker = buf[pos + 1];
    if (marker === 0xff) { pos++; continue; }                       // fill byte
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { pos += 2; continue; } // no length
    if (marker === 0xd9 || marker === 0xda) break;                  // end of image, start of scan
    const length = buf.readUInt16BE(pos + 2);
    const body = buf.subarray(pos + 4, pos + 2 + length);
    if (!sized && (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)) {
      info.height = body.readUInt16BE(1);
      info.width = body.readUInt16BE(3);
      info.progressive = marker === 0xc2;
      sized = true;
    } else if (marker === 0xe1 || marker === 0xed) {
      if (marker === 0xe1 && body.subarray(0, 6).toString('latin1') === 'Exif\0\0') info.exif = true;
      info.metadata.push(`${marker === 0xe1 ? 'APP1' : 'APP13'} ${identifier(body)}`.trim());
    } else if (marker === 0xe2 && info.icc === null && body.subarray(0, 12).toString('latin1') === 'ICC_PROFILE\0') {
      info.icc = body.subarray(12).toString('latin1').replace(/[^\x20-\x7e]+/g, ' ').trim();
    }
    pos += 2 + length;
  }
  if (!sized) throw new Error(`${name}: no size segment found`);
  return info;
}

module.exports = { jpegInfo };
