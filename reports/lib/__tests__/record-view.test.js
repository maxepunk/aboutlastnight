/**
 * The record view (phase 2, brief 2.1; wave-1 ruling R1).
 *
 * One renderer turns the evidence bundle into the <RECORD> section every writer
 * reads: each exposed document in its own labelled tag with its full text, and the
 * buried memories as sales only, on the morning timeline (phase 3, brief 3.5).
 */

const {
  renderRecordView,
  renderRecordDocuments,
  renderMorningTimeline,
  recordIdOf,
  DOCUMENT_POINTER
} = require('../prompt-renderers/record-view');
// Phase 4b (brief 1B; R10): the fact check's source map is lib/evidence.js documentTextsOf.
const { documentTextsOf: buildSourceMap } = require('../evidence');

const ALEX_TEXT = 'ALEX.3 - 11:32PM - MARCUS brags about the BizAI sale. Again. Worth it. Finally worth it.';
const TEST_TEXT = 'DDC - DNA Diagnostics Center\nCertainty Non-Invasive Prenatal Paternity Test\nResult: 99.9% & "conclusive"';

/** An exposed memory as curation builds it (routeTokensByDisposition). */
function bundleToken(overrides = {}) {
  return {
    id: 'ale003',
    sourceType: 'memory-token',
    owner: 'Riley',                       // the preprocessor's ownerLogline guess: never rendered
    summary: 'Alex memory: fight with Marcus',
    fullContent: ALEX_TEXT,
    content: ALEX_TEXT,
    characterRefs: ['Marcus'],
    temporalContext: 'PARTY',
    rawData: {
      notionId: 'n-ale003',
      tokenId: 'ale003',
      name: 'ALE003 - Alex’s fight with Marcus',
      fullDescription: ALEX_TEXT,
      summary: 'Notion one-liner',
      basicType: 'Memory Token Video',
      owners: ['Alex Reeves']
    },
    ...overrides
  };
}

/** A paper document as curation builds it: the raw Notion record spread, plus id. */
function bundlePaper(overrides = {}) {
  return {
    notionId: 'p-test-1',
    name: 'Paternity test',
    basicType: 'Document',
    description: TEST_TEXT,
    narrativeThreads: ['Marriage Troubles'],
    owners: ['Sarah Blackwood'],
    id: 'p-test-1',
    fullContent: TEST_TEXT,
    sourceType: 'paper-evidence',
    temporalContext: 'BACKGROUND',
    ...overrides
  };
}

/** A rescued paper item (processRescuedItems): the raw record, no id, no fullContent. */
function rescuedPaper() {
  return {
    notionId: 'p-rescued-9',
    name: 'Rescued letter',
    basicType: 'Prop',
    description: 'Dear Marcus, I know what you did.',
    owners: [],
    rescuedByHuman: true
  };
}

function bundle({ tokens = [bundleToken()], paper = [bundlePaper()], transactions = [] } = {}) {
  return {
    exposed: { tokens, paperEvidence: paper },
    buried: { transactions, relationships: [] }
  };
}

describe('record view: document tags', () => {
  it('renders an exposed memory as one labelled tag with its full text as the body', () => {
    const out = renderRecordDocuments(bundle({ paper: [] }));
    expect(out).toBe(
      '<document id="ale003" kind="memory" name="ALE003 - Alex’s fight with Marcus" owner="Alex Reeves">\n' +
      ALEX_TEXT + '\n' +
      '</document>'
    );
  });

  it('takes the owner from the record\'s own owners[], never the bundle\'s derived owner', () => {
    const out = renderRecordDocuments(bundle({ paper: [] }));
    expect(out).toContain('owner="Alex Reeves"');
    expect(out).not.toContain('Riley');
  });

  it('gives a paper document its basicType as kind, and joins several owners', () => {
    const out = renderRecordDocuments(bundle({
      tokens: [],
      paper: [bundlePaper({ owners: ['Sarah Blackwood', 'Alex Reeves'] })]
    }));
    expect(out).toContain('<document id="p-test-1" kind="Document" name="Paternity test" owner="Sarah Blackwood, Alex Reeves">');
  });

  it('leaves out an attribute the record has no value for, never guessing one', () => {
    const out = renderRecordDocuments(bundle({
      tokens: [],
      paper: [bundlePaper({ owners: [], basicType: undefined })]
    }));
    expect(out).toContain('<document id="p-test-1" name="Paternity test">');
    expect(out).not.toMatch(/owner=/);
    expect(out).not.toMatch(/kind=/);
  });

  it('drops the relation layer\'s "Unknown" placeholder rather than printing it as an owner', () => {
    const out = renderRecordDocuments(bundle({
      tokens: [bundleToken({ rawData: { ...bundleToken().rawData, owners: ['Unknown'] } })],
      paper: []
    }));
    expect(out).not.toMatch(/owner=/);
  });

  it('escapes " and & in attribute values, and leaves the body text as the record has it', () => {
    const out = renderRecordDocuments(bundle({
      tokens: [],
      paper: [bundlePaper({ name: 'Lab "B" & C' })]
    }));
    expect(out).toContain('name="Lab &quot;B&quot; &amp; C"');
    // The body is what a card copies word for word; escaping it would break the copy.
    expect(out).toContain('Result: 99.9% & "conclusive"');
  });

  it('never truncates the text', () => {
    const long = 'A'.repeat(5000) + ' the end.';
    const out = renderRecordDocuments(bundle({
      tokens: [bundleToken({ rawData: { ...bundleToken().rawData, fullDescription: long } })],
      paper: []
    }));
    expect(out).toContain(long);
  });

  it('never lets a summary stand in for the text', () => {
    const out = renderRecordDocuments(bundle());
    expect(out).not.toContain('Alex memory: fight with Marcus');
    expect(out).not.toContain('Notion one-liner');
  });

  it('says so when the record holds no text for a document', () => {
    const out = renderRecordDocuments(bundle({ tokens: [], paper: [bundlePaper({ description: '', fullContent: 'Paternity test' })] }));
    expect(out).toContain('<document id="p-test-1"');
    expect(out).toContain('(The record holds no text for this document.)');
  });

  it('renders a rescued paper item with its Notion id and its description as text', () => {
    const out = renderRecordDocuments(bundle({ tokens: [], paper: [rescuedPaper()] }));
    expect(out).toBe(
      '<document id="p-rescued-9" kind="Prop" name="Rescued letter">\n' +
      'Dear Marcus, I know what you did.\n' +
      '</document>'
    );
  });

  it('lists memories first, then paper documents, each once', () => {
    const out = renderRecordDocuments(bundle({ paper: [bundlePaper(), rescuedPaper()] }));
    const ids = [...out.matchAll(/<document id="([^"]+)"/g)].map(m => m[1]);
    expect(ids).toEqual(['ale003', 'p-test-1', 'p-rescued-9']);
  });
});

describe('record view: the id rule', () => {
  it('is id, else tokenId, else notionId', () => {
    expect(recordIdOf({ id: 'a', tokenId: 'b', notionId: 'c' })).toBe('a');
    expect(recordIdOf({ tokenId: 'b', notionId: 'c' })).toBe('b');
    expect(recordIdOf({ notionId: 'c', name: 'n' })).toBe('c');
    expect(recordIdOf({ name: 'n' })).toBeNull();
  });

  it('names every document by a key the fact check\'s source map uses, with the same text', () => {
    // A card's tokenId must name a document the writer can see (brief 2.1 invariant).
    const b = bundle({ paper: [bundlePaper(), rescuedPaper()] });
    const out = renderRecordDocuments(b);
    const sourceMap = buildSourceMap(b);
    const docs = [...out.matchAll(/<document id="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/document>/g)];
    expect(docs).toHaveLength(3);
    for (const [, id, body] of docs) {
      expect(sourceMap.has(id)).toBe(true);
      expect(sourceMap.get(id)).toBe(body);
    }
  });
});

describe('record view: buried memories reach the timeline as sales only', () => {
  const transactions = [
    { sourceType: 'memory-token', shellAccount: 'Melanie', amount: 75000, time: '07:50 PM', temporalContext: 'INVESTIGATION' },
    { sourceType: 'memory-token', shellAccount: 'Deez', amount: '$225,000', time: '08:00 PM', temporalContext: 'INVESTIGATION' }
  ];

  it('prints each sale on one line: time, account, amount (phase 3: the timeline replaced <buried-transactions>)', () => {
    const out = renderMorningTimeline(bundle({ transactions }), {});
    expect(out).toContain(
      '- 07:50 AM | sale | account: Melanie | amount: $75,000\n' +
      '- 08:00 AM | sale | account: Deez | amount: $225,000\n' +
      '</investigation-timeline>'
    );
  });

  it('carries no id, owner or text, even when a malformed item holds them', () => {
    const leaky = {
      id: 'ril001', tokenId: 'ril001', owner: 'Riley Chen', owners: ['Riley Chen'],
      name: 'RIL001 - Riley knows about the paternity test',
      fullDescription: 'Riley saw the test result.', summary: 'Riley knows',
      shellAccount: 'Melanie', amount: 75000, time: '07:50 PM'
    };
    const out = renderRecordView(bundle({ tokens: [], paper: [], transactions: [leaky] }));
    expect(out).toContain('- 07:50 AM | sale | account: Melanie | amount: $75,000');
    for (const secret of ['ril001', 'Riley', 'RIL001', 'paternity', 'saw the test']) {
      expect(out).not.toContain(secret);
    }
  });

  it('marks a missing field, and skips a row with no account, amount or time (a memory never sold)', () => {
    const out = renderMorningTimeline(bundle({
      transactions: [
        { shellAccount: 'Jinin', amount: null, time: '09:10 PM' },
        { shellAccount: null, amount: null, time: null }
      ]
    }), {});
    expect(out.split('\n').slice(2)).toEqual([
      '- 09:10 AM | sale | account: Jinin | amount: (not recorded)',
      '</investigation-timeline>'
    ]);
  });

  it('says (none) when nothing was sold or exposed', () => {
    expect(renderMorningTimeline(bundle(), {})).toMatch(/\n\(none\)\n<\/investigation-timeline>$/);
  });
});

describe('record view: the whole view', () => {
  it('is one <RECORD> section holding the documents, then the morning timeline', () => {
    const out = renderRecordView(bundle({
      transactions: [{ shellAccount: 'Melanie', amount: 75000, time: '07:50 PM' }]
    }));
    expect(out.startsWith('<RECORD>\n')).toBe(true);
    expect(out.endsWith('\n</RECORD>')).toBe(true);
    expect(out.match(/<RECORD>/g)).toHaveLength(1);
    expect(out.indexOf('<document id="ale003"')).toBeLessThan(out.indexOf('<document id="p-test-1"'));
    expect(out.indexOf('<document id="p-test-1"')).toBeLessThan(out.indexOf('<investigation-timeline>\n'));
    expect(out).toContain(renderRecordDocuments(bundle()));
  });

  it('takes the documents alone when the prompt lists the buried transactions itself (R2; the arc writer and judge until 3.3 and 3.4)', () => {
    const out = renderRecordView(bundle({
      transactions: [{ shellAccount: 'Melanie', amount: 75000, time: '07:50 PM' }]
    }), { buried: false });
    expect(out).toContain('<document id="ale003"');
    expect(out).not.toContain('investigation-timeline');
    expect(out).not.toContain('Melanie');
  });

  it('renders an empty bundle as an empty record, not as nothing', () => {
    for (const empty of [{}, null, undefined, { exposed: {}, buried: {} }]) {
      const out = renderRecordView(empty);
      expect(out).toContain('<RECORD>');
      expect(out).toContain('(The record holds no documents.)');
      expect(out).toMatch(/<investigation-timeline>\n[^\n]+\n\(none\)\n<\/investigation-timeline>/);
      expect(out).not.toContain('<document');
    }
  });

  it('exports the one pointer wording every instruction uses (R1)', () => {
    expect(DOCUMENT_POINTER).toBe('the document with that id in <RECORD>');
  });
});

// A player's character sheet is the player's private instructions, handed out before the game,
// never an in-world document, so it is never in the record (the director's ruling, 2026-10-10).
// The paper fetch leaves sheets out; the view skips one a thread fetched before still holds.
// Invented text with the real headings (lib/__tests__/fixtures/character-sheet.js).
describe('record view: a character sheet is never in the record', () => {
  const {
    characterSheet, headinglessSheet, SHEET_BACKSTORY, SHEET_MOTIVE, SHEET_START, HEADINGLESS_TEXT
  } = require('./fixtures/character-sheet');
  const sheetLines = [...SHEET_BACKSTORY, ...SHEET_MOTIVE, ...SHEET_START].filter((line) => line.trim());

  it('leaves out a sheet in the stored shape, every block of it', () => {
    const out = renderRecordDocuments(bundle({ tokens: [], paper: [characterSheet()] }));
    expect(out).not.toContain('sheet-0001');
    sheetLines.forEach((line) => expect(out).not.toContain(line));
  });

  it('leaves out a sheet stored with none of the headings', () => {
    const out = renderRecordDocuments(bundle({ tokens: [], paper: [headinglessSheet()] }));
    expect(out).not.toContain('sheet-0002');
    expect(out).not.toContain(HEADINGLESS_TEXT);
  });

  it('reads a name ending "Character Sheet" in any case as a sheet, and one holding it elsewhere as a document printed whole', () => {
    expect(renderRecordDocuments(bundle({ tokens: [], paper: [characterSheet({ name: 'Dana Vire CHARACTER SHEET' })] })))
      .not.toContain(SHEET_BACKSTORY[3]);
    const notSheet = renderRecordDocuments(bundle({ tokens: [], paper: [characterSheet({ name: 'Character Sheet Template Notes' })] }));
    expect(notSheet).toContain('kind="Document"');
    expect(notSheet).toContain(SHEET_MOTIVE[0]);
    expect(notSheet).toContain(SHEET_START[0]);
  });

  it('prints every other document exactly as it would with no sheet beside it', () => {
    const alone = renderRecordDocuments(bundle());
    const beside = renderRecordDocuments(bundle({ paper: [bundlePaper(), characterSheet()] }));
    expect(beside).toBe(alone);
  });

  it('gives character extraction, which takes the documents alone, no sheet either', () => {
    const out = renderRecordView({ exposed: { tokens: [], paperEvidence: [characterSheet()] } }, { buried: false });
    sheetLines.forEach((line) => expect(out).not.toContain(line));
  });
});

// Phase 18, slice E: the record takes the limits' words. Each line below is the read's wording
// (part 3), word for word.
describe('record view: the limits\' words (phase 18)', () => {
  const memory = (id) => bundleToken({ id, rawData: { ...bundleToken().rawData, tokenId: id } });
  const timelineBundle = () => bundle({
    tokens: [memory('ale003'), memory('ash003'), memory('tay001')],
    paper: [],
    transactions: [{ shellAccount: 'Melanie', amount: 75000, time: '07:50 PM' }]
  });
  const config = {
    guestReporters: [{ name: 'Taylor Chase', role: 'Contributing Reporter' }],
    exposures: [
      { tokenId: 'ale003', exposer: 'Ashe', time: '07:30 PM' },
      { tokenId: 'ash003', exposer: 'Anonymous', time: '07:35 PM' },
      { tokenId: 'tay001', exposer: 'Taylor', time: '07:40 PM' }
    ]
  };

  it('opens the record with the read\'s line, and its last sentence prints only with the timeline', () => {
    const first = 'The session\'s record. Each document below is complete: a memory that was made public, ' +
      'or a paper document the players unlocked. Each gives its id, its kind ' +
      '(memory, or the paper document\'s type), its name, and its owner when the record names one, then its full text.';
    const last = ' Sold memories appear only as sales on the <investigation-timeline> that follows the documents.';
    expect(renderRecordView(timelineBundle(), { sessionConfig: config }).split('\n')[1]).toBe(first + last);
    expect(renderRecordView(timelineBundle(), { buried: false }).split('\n')[1]).toBe(first);
  });

  it('opens the timeline with the read\'s line', () => {
    const out = renderMorningTimeline(timelineBundle(), config);
    expect(out.split('\n')[1]).toBe(
      'The investigation in time order: the ledger and the evidence log merged, each logged time at the hour the investigation ran. ' +
      'A sale is a sold memory\'s ledger line: the account paid, the amount and the time. ' +
      'A memory turned in gives the memory\'s document id, and its source when that person chose to be known. ' +
      'Events logged in the same minute sit under that minute, in no known order.'
    );
  });

  // Review focus 5: a guest reporter's memory on the timeline.
  it('prints a memory turned in with its source when that person chose to be known, the guest reporter\'s mark after it, and as an anonymous tip otherwise', () => {
    const lines = renderMorningTimeline(timelineBundle(), config).split('\n').filter((l) => l.startsWith('- '));
    expect(lines).toContain('- 07:30 AM | memory turned in | document: ale003 | source who chose to be known: Ashe');
    expect(lines).toContain('- 07:35 AM | memory turned in | document: ash003 | anonymous tip');
    expect(lines).toContain('- 07:40 AM | memory turned in | document: tay001 | source who chose to be known: Taylor (the guest reporter, Taylor Chase)');
  });

  // Phase 18, run 2b (brief I; the ledger's ruling after run 2): two of three recent sessions log
  // most turn-ins as "Nova (anon tip)". Nova made no memory public and a name is one the person
  // gave, so a logged name that says "anon", in any case, is an anonymous tip (the director, 2026-12-15:
  // every tip is anonymous unless its source chose to be known). No game character's
  // name holds those letters.
  it('prints a logged name that says "anon", in any case, as an anonymous tip', () => {
    const anonConfig = {
      exposures: [
        { tokenId: 'ale003', exposer: 'Nova (anon tip)', time: '07:30 PM' },
        { tokenId: 'ash003', exposer: 'ANON', time: '07:35 PM' },
        { tokenId: 'tay001', exposer: 'Anon.', time: '07:40 PM' }
      ]
    };
    const lines = renderMorningTimeline(timelineBundle(), anonConfig).split('\n').filter((l) => l.startsWith('- '));
    expect(lines).toContain('- 07:30 AM | memory turned in | document: ale003 | anonymous tip');
    expect(lines).toContain('- 07:35 AM | memory turned in | document: ash003 | anonymous tip');
    expect(lines).toContain('- 07:40 AM | memory turned in | document: tay001 | anonymous tip');
    expect(lines.join('\n')).not.toMatch(/chose to be known|Nova \(anon|ANON\b|Anon\./);
  });

  it('keeps sale, first-burial bonus and transfer as they were, and prints none of the old words', () => {
    const out = renderRecordView(timelineBundle(), { sessionConfig: config });
    expect(out).toContain('| sale | account: Melanie | amount: $75,000');
    // The director, 2026-12-15: a memory turned in is an anonymous tip unless its source chose to be
    // known, so the log says so. "Anonymous" is the one word the view takes back from the old ones.
    expect(out).not.toMatch(/exposure|exposed|buried|named:|layer=/i);
    expect(out.match(/anonymous/gi)).toEqual(['anonymous']);
  });
});
