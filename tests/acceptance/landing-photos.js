/**
 * Acceptance data: the photos of the landing photo upgrade approved on
 * 2026-11-29, and the size rule each file was exported to. Used by
 * acceptance/landing-files.spec.js. When a photo is replaced on purpose,
 * update its line or delete it.
 */
const LANDING_PHOTOS = [
  { file: 'aln-10-marcus-wall.jpg', rule: '1600 wide' },
  { file: 'aln-12-strangers.jpg', rule: '1600 wide' },
  { file: 'aln-17-evidence-wall.jpg', rule: '1600 wide' },
  { file: 'aln-25-doorway.jpg', rule: '1600 wide' },
  { file: 'aln-11-laugh.jpg', rule: '1200 wide' },
  { file: 'aln-16-side-talk.jpg', rule: '1200 wide' },
  { file: 'aln-23-two-players.jpg', rule: '1200 wide' },
  { file: 'aln-24-document.jpg', rule: '1200 wide' },
  { file: 'aln-26-the-room.jpg', rule: '1200 wide' },
  { file: 'aln-18-lockbox.jpg', rule: 'short side 640' },
  { file: 'aln-19-scan.jpg', rule: 'short side 640' },
  { file: 'aln-20-whisper.jpg', rule: 'short side 640' },
  { file: 'aln-21-board.jpg', rule: 'short side 640' },
  { file: 'aln-22-group.jpg', rule: 'short side 640' },
  { file: 'aln-13-scanner.jpg', rule: '600 by 600' },
  { file: 'aln-14-tokens.jpg', rule: '600 by 600' },
  { file: 'aln-15-terminal.jpg', rule: '600 by 600' },
  { file: 'aln-08-couch-laughing.jpg', rule: 'short side 640' },
];

module.exports = { LANDING_PHOTOS };
