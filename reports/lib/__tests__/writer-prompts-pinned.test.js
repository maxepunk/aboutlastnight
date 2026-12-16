/**
 * The writers' prompts are pinned byte for byte (phase 2, brief 2.3).
 *
 * 2.3 split each writer's builder into section builders so its reworker could be
 * built from the same functions: buildOutlinePrompt into buildOutlineSystemPrompt +
 * buildOutlineUserSections + its tail, buildArticlePrompt likewise, buildCoreArcPrompt
 * into buildCoreArcSections + its tail, and the nodes' inputs into
 * outlineWriterInputs / articleWriterInputs / selectHeroImage. None of that may
 * change a byte of what a writer is sent.
 *
 * Each hash below is of "system\n=====\nuser" as the writer NODE sends it to the
 * model (generateOutline, generateContentBundle, generateWeave), for the fixture
 * state in fixtures/rework-state.js with every tail input set (arc-stop guidance,
 * standing notes, the previous stage's advisories; the arc writer's revision hook).
 * The rule files are stubs (fixtures/render-writers.js), so the pin covers the
 * builders' assembly, not the files' contents.
 *
 * The hashes were taken from df51bc0, the tree before the split, and the split
 * reproduces them. A deliberate change to a writer updates its hash here, in the
 * same commit, with the reason; a change that was not meant to touch a writer
 * fails here.
 */

const path = require('path');
const crypto = require('crypto');
const { renderWriters } = require('./fixtures/render-writers');

const REPO = path.join(__dirname, '..', '..');

/**
 * sha256 and length of each render at df51bc0, then each deliberate change since:
 *
 * - Final fix wave item 1: <QUOTE_BANK> opens with the machine-made label
 *   (DERIVED_LABELS.directorNotesIndex). One added line in every writer that carries
 *   the director's notes; the detective outline and article writers carry none.
 * - Final fix wave item 5: the article writer's evidenceCards lines and the schema
 *   description it embeds say a sidebar entry is a headline and a summary, and only
 *   the inline evidence-card block carries content. Both article writers.
 * - Final fix wave item 6: the journalist voiceQuestion's "events Nova observed"
 *   defers to the reporting mode. The journalist article writer only.
 * - Phase 3, task 3.1: the journalist's reporting-mode block is the rule set's mode
 *   file, read here from the stub root (fixtures/rules/mode-remote.md, "STUB
 *   mode-remote"), in place of the one-line remote string. One line changes in each
 *   journalist writer's system prompt; the detective keeps its block.
 * - Phase 3, task 3.1 fix batch item 4: the mode block comes in one tag named after
 *   its file (<mode-remote> ... </mode-remote>), as loadRuleSet wraps each file, so
 *   the text after it is not read as part of T8. Two lines added around the block in
 *   each journalist writer's system prompt; the detective is unchanged.
 * - Phase 3 brief 3.5: the record view's <buried-transactions> list becomes the
 *   <morning-timeline> (its intro line, and the fixture's 07:50 PM sale on the evening
 *   clock as 07:50 AM), in the outline and article writers of both themes; and the
 *   whiteboard section is relabelled "The Whiteboard (a model's reading of the photo)"
 *   with its regions, in every writer that prints it (both arc writers, both outline
 *   writers through SESSION_FACTS, the journalist article writer).
 * - Integration of 3.1 and 3.5: the journalist pins compose both changes; each length
 *   is the base plus 3.1's change plus 3.5's (outline 14628 - 292 + 602; article
 *   43537 - 292 + 602; arcs 14301 - 292 + 262). The detective pins are 3.5's.
 * - Phase 3 (3.6), the narrative tensions: their label drops the account-name
 *   matching the code no longer does (T4). Every writer that carries the tensions:
 *   both arc writers (the detective one too, since the arc writer is shared) and
 *   the journalist article writer.
 * - Phase 3 (3.6), the director's notes indexes: <QUOTE_BANK>'s intro drops "prefer
 *   these" and its em-dash, and a quote line drops the enricher's [confidence]; the
 *   renamed <EPILOGUE> block prints an item's director's sentence alone. Every
 *   writer that carries the director's notes: both arc writers (the detective one
 *   too) and the journalist outline and article writers.
 * - Phase 3 (3.6 fix batch, item 4), the narrative tensions' label: a printed tension
 *   is the director's own sentences naming Blake or the Valet, gathered by code, and
 *   the label says they are record.
 * - Phase 3 (3.6 fix batch, item 10), the fixture's epilogue item carries a `detail`
 *   its notes hold word for word, so every writer that carries the director's notes
 *   prints an <EPILOGUE> block.
 * - Integration of 3.6 onto 3.1 and 3.5: each length is the base plus both sides'
 *   changes (outline-journalist 14628 + 310 + 195; article-journalist 43537 + 310 +
 *   221; arcs-journalist 14301 - 30 + 221; arcs-detective 14247 + 262 + 221); the
 *   detective outline and article pins are 3.5's.
 * - Phase 3 (3.2), the content-bundle schema's descriptions are shape only (the
 *   content rules and implementation notes went): the journalist article writer
 *   embeds the schema, so its pin moves. The detective prints a frozen copy of the
 *   schema as it was (lib/schemas/content-bundle.detective-prompt.json), so its pin
 *   does not.
 * - Phase 3 (3.2), the canon lines (theme-config.js, T15, M26): Marcus is the man
 *   whose death the room investigates, Nova has no pronoun, Blake carries D7's line.
 *   The journalist article writer prints the roster block; the detective's NPC lines
 *   are its own and unchanged.
 * - Phase 3 (3.2), the journalist outline and article writers read the rule set: the
 *   world and the truth rules (stubs here) in the system prompt after the mode block,
 *   the craft files (stubs) last in the user prompt; the retired craft files' stubs,
 *   the hard constraints, <TEMPORAL_DISCIPLINE>, <arc-interweaving>, <visual-rules>,
 *   <visual-principles>, <arc-section-flow>, <ARC_FLOW>, <VISUAL_DISTRIBUTION>,
 *   <VISUAL_COMPONENT_TYPES>, <ANTI_PATTERNS>, <VOICE_CHECKPOINT>, the temporal context
 *   key, the outline's JSON shape and the article's second roster (M20) go; the notes
 *   header, FINANCIAL_SUMMARY, SESSION_FACTS's agency rule, the arc packages' excerpt
 *   label, the narrative tensions (only the director's Blake sentences print, so the
 *   fixture's other tension prints nothing) and the generation instruction are
 *   rewritten. The journalist pins only; the detective and arc pins are unchanged.
 * - Phase 3 (3.3), the journalist arc writer reads the rule set: its system prompt is
 *   the new identity, the mode block, <world> and <truth-rules> (the stubs), then its
 *   role, its honest-uncertainty lines and its output list, without the game context,
 *   the drug line, the evidence boundaries, the anti-patterns and the timelines;
 *   SECTION 3 is the whole record view with its morning timeline (no Buried
 *   Transactions list); the director's notes are labelled record for the room (T1);
 *   the old SECTION 4 and 4.5 give way to the stages line; the lenses are written in
 *   C16's terms; the six arc craft files (stubs) come last; the fixture's
 *   `public-vs-private` tension is not printed (only a blake-proximity tension's
 *   sentences are); and the writer's revision hook is gone. arcs-journalist only;
 *   arcs-detective is unchanged (the detective keeps today's text).
 * - Phase 3 (3.3 fix round 1), each rule once (spec section 8): the arc writer's
 *   inline text stops restating what its rule files say. The director's notes label
 *   names the notes T1's record for the room and keeps only the mapping T1 does not
 *   state (backstory in the notes is Nova's reading); SECTION 5 and the analysisNotes
 *   placeholders point at <craft-arcs> for the lenses and map them onto the three
 *   fields, without C16's reason or its supports-and-cuts-against wording.
 *   arcs-journalist only (10881 -> 10347).
 * - Integration of 3.3 onto 3.2: arcs-journalist is 3.3’s own render (10347); 3.2 leaves the
 *   arc writer unchanged, and the other five pins are 3.2’s.
 * - Phase 3 (fix 3.2b, finding 7), SESSION_FACTS's agency line: "Every other character
 *   except Blake appears only through the memories and documents", and the head count
 *   in T10's words, "When the article counts the people at the investigation, it
 *   counts these N players." The journalist outline and article writers (8712 -> 8718,
 *   27149 -> 27155); the detective keeps its own lines.
 * - Phase 3 (fix 3.2b, finding 10), the journalist outline writer embeds
 *   outline.schema.json as a <SCHEMA> block (one line saying the outline is JSON in
 *   that shape, then the file printed), after SESSION_FACTS and before the craft
 *   files, as the article writer embeds the content-bundle schema. outline-journalist
 *   only (8718 -> 19876); the detective outline keeps its own JSON shape.
 * - Phase 3 (3.7), the writers' questions for the director (C15): outline.schema.json
 *   and content-bundle.schema.json gain the optional top-level `writerQuestions`, so
 *   the journalist outline and article writers' <SCHEMA> blocks print it (19876 ->
 *   20471, 27155 -> 27750). The journalist arc writer's OUTPUT FORMAT lists the field,
 *   and its three roster lines (the output list in the system prompt, the Session
 *   Roster heading, the ROSTER PCs label) count a player covered by a placement the
 *   record shows or by a question about them (10347 -> 10614). The detective pins do
 *   not move: its arc schemas and roster lines are unchanged, and its <SCHEMA> prints
 *   the frozen copy without the field.
 * - Phase 3 (fix 3.7b, finding 2): the journalist arc writer's OUTPUT FORMAT shows
 *   `writerQuestions` as an empty list, then a line saying it stays empty unless the
 *   record leaves something only the director can settle (C15) and one entry's shape,
 *   its `about` in the schema's wording. arcs-journalist only (10614 -> 10735).
 * - Phase 3 (fix 3.7b, finding 1): each question carries `kind` (player, pronoun or
 *   ledger), and `about` and the field's description are reworded to match. The
 *   journalist outline and article <SCHEMA> blocks print the new item shape (20471 ->
 *   20722, 27750 -> 28001). The journalist arc writer's OUTPUT FORMAT entry lists the
 *   kinds, and its two roster lines (the system prompt's output list, the ROSTER PCs
 *   label) say a question covers a player only when its kind is "player" (10735 ->
 *   10799). The detective pins do not move.
 * - Phase 3 (3.8), the craft regrouped by the writer's job (spec round 7): the craft
 *   stubs each journalist writer reads at the end of its user prompt are the new
 *   files, in spec section 8's order (story, form, material, voice, judgement,
 *   telling, cards, questions). The outline writer's nine stub blocks become seven
 *   (20722 -> 20622), the article writer's ten become eight (28001 -> 27901) and the
 *   arc writer's six become five (10799 -> 10755); nothing else in the renders moves.
 *   The detective pins do not move.
 * - Phase 3 (task 3.11), a stored quote's speaker: <QUOTE_BANK> prints a stored
 *   speaker only when a verified context or correction names them. The fixture's quote
 *   (Riley, "I only kept the books") stores neither, so its line reads "(speaker not
 *   recorded)" for "Riley", 17 characters more, and nothing else moves. Every writer
 *   that carries the director's notes: the journalist outline, article and arc writers
 *   and the detective arc writer, which shares the renderer (20722 -> 20739, 28001 ->
 *   28018, 10799 -> 10816, 14730 -> 14747).
 * - Integration of 3.11 onto 3.8: the journalist pins carry both changes, the new
 *   craft stubs and the quote-bank line (20622 -> 20639, 27901 -> 27918, 10755 ->
 *   10772); arcs-detective is 3.11’s (14747), and the other detective pins do not move.
 * - Phase 3 (task 3.9), the money line. FINANCIAL_SUMMARY's last sentence says the
 *   total is what the buyer paid out this morning, where it said NeurAI's board (T5,
 *   R11): the journalist outline and article writers. The outline writer's <SCHEMA>
 *   describes an account's inference as "What the section infers from the account", no
 *   longer "the section's reading" (spec section 7). outline-journalist 20639 -> 20638,
 *   article-journalist 27918 -> 27913; the detective and arc pins do not move.
 * - Phase 3 (task 3.9), every photo the director kept. The article writer lists them
 *   under PHOTOS, the hero first, each entry once (T13, the integrator's ruling); the
 *   HERO IMAGE line points at the list, the packages' header says they name their photos
 *   by filename, and ARC PHOTOS gives filenames only (article-journalist 27913 ->
 *   28269). The other pins do not move.
 * - Phase 3 (task 3.10), the arc writer's notes label and lenses line: the label's
 *   backstory sentence names T1's third point in place of "Nova's reading under T1",
 *   and SECTION 5 points at C16 in <craft-story> in place of the retired <craft-arcs>
 *   (10772 -> 10816). arcs-journalist only.
 * - Phase 3 (task 3.10), the roster with pronouns (T9): the journalist outline writer
 *   prints the article writer's roster section (_rosterSection, without the character
 *   context) after SESSION_FACTS, and the journalist arc writer prints it under a
 *   "### Names and Pronouns" heading after its character categories (20639 -> 21198,
 *   10816 -> 11398). The article writer and the detective pins do not move.
 * - Integration of 3.10 onto 3.9: outline-journalist carries both, 3.9’s money sentence and
 *   schema description and 3.10’s roster section (20638 -> 21197); article-journalist is
 *   3.9’s (28269) and arcs-journalist 3.10’s (11398). The detective pins do not move.
 * - The 4b fix batch (item 8), one builder for the roster without the character context
 *   (rosterWithPronounsSection): the journalist outline writer's roster section prints
 *   under the "### Names and Pronouns" heading the arc writer and the interweaving call
 *   give it (21197 -> 21220), outline-journalist only. The arc writer's roster lines do
 *   not move. (Item 7: the article writer's PHOTOS entries come from one builder shared
 *   with its judge, renderPhotoListEntry, and do not move a byte.)
 * - The 4b fix batch (item 10): the journalist outline writer's <arc-metadata> line says
 *   what an arc is in C16's words, "one thread of the story, as the arc writer found it",
 *   where it said "the arc writer's reading of one thread" ("reading" is retired, spec
 *   section 7). 21220 -> 21233, outline-journalist only. No detective pin moves.
 * - The final fix (final review rules-writers[0]; R11, T5, T14): SESSION_FACTS's agency
 *   line says Blake "was in the room too, making deals", as world.md words Blake, where it
 *   said "working it for NeurAI", a fact about whom the deals were for, which is Nova's
 *   suspicion. The journalist outline and article writers (21233 -> 21224, 28269 ->
 *   28260); restoring the phrase gives back the previous hashes. The arc and detective
 *   pins do not move: the fixture's one correction quotes no line, so the shared quote
 *   rule (lib/grounding.js groundQuote) prints its quote bank as before.
 * - Phase 4 (brief 4.4), the weave: the arc writer (generateWeave, in place of
 *   generateCoreArcs) writes one weave of about 400 words in one call. Its system prompt
 *   is the weave's identity and role, with the mode block and the rule set's core where
 *   they were, and without the every-player line and the output list; its user prompt
 *   opens on the weave's OUTPUT FORMAT, keeps what the room concluded (the ROSTER PCs
 *   line without the every-player clause, the character categories without the
 *   placements), the record and its morning timeline, the receipts in place of the valid
 *   evidence ids, then the weave's task in place of the stages line and the three lenses
 *   (11398 -> 9831). arcs-journalist only. arcs-detective goes: the arc stage's detective
 *   branch went with R1, so the detective renders no arc writer. The outline and article
 *   pins do not move.
 * - Phase 4 (brief 4.5, the integrator's rulings 10 and 11): the weave's task names which
 *   field holds what and points at C1 and C16 for the rest, keeping the field mappings
 *   ("from your notes" only when the story starts from the director's read, the verdict
 *   flag, the receipt from the Receipts list, the stronger main thread's shape); and the
 *   sentence a verdict naming no culprit adds to the accusation is worded for the weave
 *   ("the thread that tells the verdict holds no one as the accused, and never the
 *   victim", where it said "the accusation arc"). arcs-journalist only (9831 -> 9892).
 * - Phase 4 (brief 4.6; R5), the arc packages go, whole: each render loses its package
 *   section and nothing else, the record being whole in every one. The journalist outline
 *   writer's <arc-evidence> (21224 -> 20492) and the detective's <evidence-context>
 *   (8828 -> 8471); the journalist article writer's ARC EVIDENCE PACKAGES (28260 -> 27631)
 *   and the detective's (29436 -> 28610). arcs-journalist does not move.
 * - Phase 4 (brief 4.6), the outline judge leaves the graph: the article writer's
 *   <SHOULD_CONSIDER>, the outline evaluation's advisories, goes with it, and nothing else
 *   moves. article-journalist 27631 -> 27446, article-detective 28610 -> 28425; the
 *   outline and arc pins do not move.
 * - Phase 4 (brief 4.6), the map: the outline writer is the map writer. Its system prompt's
 *   identity line names the story map; its user prompt opens on the settled weave
 *   (<SETTLED_WEAVE>, settled-weave.js) and the map's task, then the theme's slots, the
 *   director's notes, every kept photo with code's pick for the top photo marked first,
 *   the record, the money, SESSION_FACTS, the roster, the map's <SCHEMA> with the theme's
 *   slots, and the craft files without craft-questions. Gone with the arcs (R4): SELECTED
 *   ARCS, HERO IMAGE, <arc-metadata> and <arc-analysis>; with the arc selection: the arc
 *   stage's <SHOULD_CONSIDER> and the arc-stop guidance. outline-journalist 20492 -> 18299.
 *   outline-detective goes: the outline stage's detective branch went with R1, so the
 *   detective renders no map writer. The article pins move only because the fixture's
 *   outline is now a map, which the article writer prints whole under APPROVED OUTLINE
 *   (article-journalist 27446 -> 28708, article-detective 28425 -> 29687); the article
 *   writer is 4.7's. arcs-journalist does not move.
 * - Phase 4 (brief 4.6b), the map writer's task names the meeting's note as "the approval
 *   note marked arc-selection", the one note the map checks take as the source "note"
 *   (lib/map.js meetingNoteOf), where it said "the standing note". The two words are the
 *   same length, so outline-journalist moves by hash alone (18299). Its line on the top
 *   photo prints only when a photo is marked [hero image]; the fixture's hero is marked, so
 *   the line stays. No other pin moves.
 * - Phase 4 (brief 4.7b; R1): article-detective goes. The article stage's detective branch
 *   went with the old stages it wrote from, so the detective renders no article writer, as
 *   it renders no map writer or arc writer. The journalist pins do not move.
 * - Phase 4 (brief 4.7b), the writers’ questions leave the content bundle: the article
 *   writer’s <SCHEMA> loses the writerQuestions property (article-journalist 28708 ->
 *   27862). The other pins do not move.
 * - Phase 4 (brief 4.7b), the article writer reads the settled weave first, then the map as
 *   the director left it in <STORY_MAP>, where APPROVED OUTLINE printed, then its task
 *   (ARTICLE_TASK); the HERO IMAGE line goes, and the instruction takes the sections, the
 *   headline, the deck and the top photo from the map. The arc selection's guidance goes
 *   with its last readers (R4), so the fixture's tail is the standing notes alone
 *   (article-journalist 27862 -> 30762). The outline and arc pins do not move.
 * - Phase 4 (brief 4.7c), the headline and the deck hold the director's words: the task's
 *   line names the director's own headline and deck first and the map's otherwise, and the
 *   instruction's headline line defers to the task, so a rework, which carries both word
 *   for word, never asks for the map's over a desk edit (article-journalist 30762 -> 30883,
 *   the two lines' own +74 and +47). The hero is the map's top photo, read through
 *   topPhotoOf; the fixture's stored hero is that photo, so PHOTOS and the hero line do not
 *   move. The guidance parameter went from <DIRECTOR_GUIDANCE>, whose every caller passed
 *   none, so the outline and arc pins do not move. The instruction's headline line then
 *   drops its "and your own kicker", which a rework would read beside a kicker the director
 *   edited at the desk (article-journalist 30883 -> 30862, the clause's -21).
 * - Phase 4 (brief 4.6c), the map writer's task points at the meeting's note, and offers
 *   "note" as a change's source, only when the prompt's standing notes hold the director's
 *   approval note from the meeting (lib/map.js meetingNoteOf). The fixture's note at the
 *   meeting is a rejection (render-writers.js TAIL_NOTES), so both clauses go: the 138
 *   characters of MAP_TASK_NOTE_CHANGE and MAP_TASK_NOTE_SOURCE (outline-journalist 18299 ->
 *   18161). The article and arc pins do not move.
 * - Phase 4 (brief 4.7d), a section's heading and a photo's place hold the director's desk
 *   edits as the headline does: the task's section line leaves the heading to a line of its
 *   own, which names the director's heading first and the map's otherwise (-19, +113); the
 *   photo line names the director's place first, where they moved the photo, and the map's
 *   otherwise (+60); and the instruction's heading line defers to the task (the same length).
 *   A rework carries all three word for word (article-journalist 30862 -> 31016). The outline
 *   and arc pins do not move.
 * - Phase 4 (brief 4.6d), the map's schema says what "note" means: a change's source is the
 *   id of the director's change, or "note" for a change the director's note from the meeting
 *   asks for, when the prompt holds that note, the approval note marked arc-selection in
 *   <DIRECTOR_GUIDANCE> (lib/schemas/outline.schema.json, weaveChanges[].source). The map
 *   writer prints the schema in <SCHEMA>, so its render grows by the description's own 114
 *   characters (outline-journalist 18161 -> 18275). The article and arc pins do not move.
 * - Phase 4 (brief 4.7e), the beats and the words hold the director's desk edits as the
 *   heading, photo and headline lines do. The map keeps the beat of a card the director deleted
 *   at the desk and lists in leftOut the material a paragraph they insert may use, and code
 *   does not restore a send-back's rework. So the beats line names first that a block the
 *   director cut stays out and a block they added stays, whatever its material, then the map's
 *   beats and no other (+130); and the words line names first that the text the director wrote
 *   into the article stays as written and a block they moved stays where they put it, then the
 *   map's beats per section and the writer's words (+160). A rework carries both word for word
 *   (article-journalist 31016 -> 31306). The outline and arc pins do not move.
 * - Phase 4 (brief 4.6e), "no note" means no approval note: the map's schema says
 *   weaveChanges is empty when the director changed nothing and left no approval note at the
 *   meeting, where it said "left no note" (lib/schemas/outline.schema.json, weaveChanges), as
 *   lib/map.js meetingNoteOf decides; the fixture's note at the meeting is a rejection. The map
 *   writer prints the schema in <SCHEMA>, so its render grows by the 24 characters of
 *   "approval " and " at the meeting" (outline-journalist 18275 -> 18299). The line for a
 *   change's source prints as before: mapSchemaFor fills in its pointer at the note from the
 *   one constant the task's note clause reads (lib/map.js MEETING_NOTE_POINTER). The article
 *   and arc pins do not move.
 * - Phase 4 (brief 4.7f), the director's desk edits are stated once: the rule for them, with
 *   its send-back exception, lives in the rework's <HAND_EDITS>, and the task's beats and words
 *   lines give them precedence without restating it. Each line's restated clauses become "the
 *   director's edits first, as HAND_EDITS gives them" (the beats line -51, the words line -83;
 *   article-journalist 31306 -> 31172). The outline and arc pins do not move.
 * - Phase 4 (brief 4.14a), the meeting's changes have an id form of their own wherever a later
 *   prompt shows them, M and the edit's number, so no prompt holds a meeting change and a map's
 *   or a desk's edit under one id: the map's schema gives "such as M3" as a change's source
 *   where it gave "such as E3" (lib/schemas/outline.schema.json, weaveChanges[].source). The map
 *   writer prints the schema in <SCHEMA>, so outline-journalist moves by hash alone (18299;
 *   reverting the one id gives back the previous hash). The fixture's weave carries no change of
 *   the director's and no connection to a left-out thread, so its settled weave prints as before,
 *   and the article and arc pins do not move.
 * - Phase 4b (brief 1B; spec 2026-10-05 sections 4.1, 5 and 7; R1, R5, R7), the weave at the level
 *   of the story, with its evidence underneath. The weave writer's OUTPUT FORMAT gives each thread
 *   a name and a line in place of a claim and a receipt, and each thread and connection its
 *   evidence, each piece its sources, what it shows and its stance (1516 -> 2289); its task asks
 *   for a page of at most 300 words, the level of the story C16 sets out, the evidence, the
 *   connections the story turns on and the left-out threads by name (1251 -> 1827); and the
 *   Receipts list becomes the Sources list, the record's ids beside the ledger, the evidence log
 *   and the director's notes (136 -> 370). arcs-journalist 9892 -> 11475. The settled weave the
 *   map writer and the article writer read prints each thread by its role, its name and its line
 *   with its evidence under it, one piece a line, and each connection by the names of the threads
 *   it joins, with a sentence on the evidence in its opening (the fixture's settled weave 1709 ->
 *   2208): outline-journalist 18299 -> 18798 and article-journalist 31172 -> 31671, each by the
 *   settled weave alone.
 * - Phase 4b (fix round on brief 1B, fix 5), the settled weave prints a left-out thread by its
 *   name and its reason only: the map writer adds no thread, so a left-out thread's id, line and
 *   evidence were noise in its prompt. The fixture's left-out thread loses its id, its line and
 *   its one piece of evidence (-125), and the opening says the evidence is under each thread in
 *   the story and that a thread left out comes last, by its name and why (+78): the fixture's
 *   settled weave 2208 -> 2161, outline-journalist 18798 -> 18751 and article-journalist
 *   31671 -> 31624, each by the settled weave alone. The arc pin does not move.
 * - Phase 4b (brief 1D; spec 2026-10-05 sections 4.2, 5 and 7; R1, R4, R5), the map at the level
 *   of the story, with its evidence underneath. A beat is a move, {id, move, players, threads,
 *   connection?, card?, kind?, evidence}: its material goes, its card is a marker with the card's
 *   document flagged on a piece, and each piece is lib/evidence.js EVIDENCE_PIECE_SCHEMA, which
 *   mapSchemaFor fills into the beat and the left-out beat. The map writer prints the schema in
 *   <SCHEMA> (8540 -> 12671), and its task asks for a page of at most 450 words aiming for 300,
 *   each beat a move in story terms with its people, threads and evidence, every thread in the
 *   story in a beat, the card's document flagged on a piece, and a change of the director's the
 *   record cannot carry in the gap note (1333 -> 1925): outline-journalist 18751 -> 23474. The
 *   fixture's map (fixtures/rework-state.js MAP) is in the new shape, each beat with its move,
 *   threads and evidence, so the article writer's <STORY_MAP> grows (3033 -> 5206):
 *   article-journalist 31624 -> 33797. The arc pin does not move.
 * - Phase 4b (brief 1E; spec 2026-10-05 sections 5.2 and 7; R4), the article writer reads the
 *   evidence. The label over <STORY_MAP> reads a beat as a move with its people, its threads and
 *   its evidence, each piece's sources, what it shows and its stance, and the card as the piece a
 *   marked beat flags, where it read a beat's material and its card as a document id (460 -> 1002);
 *   the task's beats line has the writer tell each beat from the evidence it carries, or from the
 *   record where it carries none, and cite it as T1 and C9 set out (212 -> 390); and the
 *   instruction's evidence-card line names the map's cards after the director's edits, each
 *   flagged piece's document beside its beat as beatCardOf reads it (330 -> 555). A rework carries
 *   all three word for word. article-journalist 33797 -> 34742. The outline and arc pins do not
 *   move.
 * - Phase 4b (fix round 3, fix 1), one gloss for the named sources: the map's label prints
 *   lib/evidence.js SOURCES_GLOSS, the gloss the weave writer's Sources line prints, so its
 *   "notes" now names the director's words as the evidence check reads them, the notes, the
 *   corrections, the accusation and the answers at the story meeting (+81):
 *   article-journalist 34742 -> 34823. The arc pin does not move: its wording is the gloss's.
 * - Phase 4b (fix round 3, fix 2), each rule stated once (spec section 8): C16 has the article
 *   writer write each beat from the evidence it carries and cite it, so the task's beats line
 *   drops its restatement and keeps what C16 lacks, a beat with no evidence told from the record
 *   and the pointers to T1 and C9 on citing (-45): article-journalist 34823 -> 34778.
 * - Phase 4b (fix round 4, fix 1), one length rule for both stops (lib/word-count.js
 *   pageLengthOf): the check holds the meeting's writer to its own words, as the map's is, so
 *   the weave writer's task says what the director reads, the page with the labels code prints
 *   beside its lines (each thread's role, the names of the threads each connection joins, the
 *   verdict) at most 300 words in all, and so about 225 words of its own, where it said its
 *   lines came to 300 (+176): arcs-journalist 11475 -> 11651. The outline and article pins do
 *   not move.
 * - Phase 4b (fix round 4, fix 3), the map's outlet for a thread the record cannot carry: the
 *   map writer's task says a change the director made at the meeting goes in the gap note "such
 *   as a thread they added or brought into the story, named by its name without quotation
 *   marks" (+98), since the check matches the name loosely and leaves the director's thread
 *   names out of the story-terms scan: outline-journalist 23474 -> 23572. The article and arc
 *   pins do not move.
 * - Phase 4b, piece 3 (brief 3B; spec 2026-10-06 sections 4, 8 and 17; R4, R5, R10, R11), the
 *   weave as angles. The arc writer pitches two or three angles over one shared set of threads:
 *   its identity line (lib/theme-config.js `arc`, +7) and its system prompt's own text
 *   (WEAVE_SYSTEM_PROMPT, +67) say it pitches the angles; its OUTPUT FORMAT gives each angle its
 *   headline, card line, story, question, why it lands, where it ends up and its threads, a
 *   thread no role and no reason, and a question the thread it sits beside, and drops the single
 *   story, the convergence and the stronger main thread (+34); and its task asks for the page
 *   within 450 words with any angle open, about 325 of the writer's own, each field as C1, C15 and
 *   C16 name it, and a question within 40 words (+164): arcs-journalist 11651 -> 11923. The
 *   settled weave the map writer and the article writer read prints the angle the director
 *   picked (its headline, story, question, why it lands and where it ends up, and "from your
 *   notes" for angle 1), its threads in its order with their evidence, the threads it leaves out
 *   by name on one line, the connections between its threads, and each question with the thread
 *   it sits beside. The fixture's weave (fixtures/rework-state.js WEAVE) holds three angles and a
 *   second question, beside a thread (its settled weave 2161 -> 2405): outline-journalist
 *   23572 -> 23816 and article-journalist 34778 -> 35022, each by the settled weave alone.
 * - Phase 4b, piece 3 (brief 3B, fix round 1, finding 1), the page the task describes is the page
 *   code builds: the open angle's card says only that it is open below, so only the other
 *   angles' headlines and card lines print beside it; a connection prints its line alone, with no
 *   names of the threads it joins; and code prints the verdict, the line marking the open angle,
 *   the verdict thread's lock line, the labels and the thin-notes line (+156): arcs-journalist
 *   11923 -> 12079. The outline and article pins do not move.
 * - Phase 4b, piece 4 (brief 4B; spec 2026-10-07 sections 3, 8, 9 and 11; R1, R2, R5, R6), the
 *   move's summary and the map's order. The map writer's <SCHEMA> gives each beat, in a section
 *   and in left out, its required synopsis with its description, and a section's beats "in the
 *   order the article tells them"; its task asks for both pages (at most 450 words as the board
 *   opens, aiming for 300, and at most 750 with every synopsis open, the synopses about 250), each
 *   section's beats in the order the article will tell them as C6 sets out, each beat's synopsis
 *   of about 20 words, a beat in a section carrying only the story's threads, and the length
 *   checked on both counts (+984): outline-journalist 23816 -> 24800. The article writer's map
 *   label names "synopsis", where the beat has one, as the sentence saying what the article tells
 *   there; its task's words line gives the beats in the map's order and no longer gives the writer
 *   the order of the beats within a section; and the fixture map (fixtures/rework-state.js MAP)
 *   carries a synopsis on every beat, printed in <STORY_MAP> (+813): article-journalist
 *   35022 -> 35835. The arc pin does not move.
 *   Then the map's page leaves out the Everyone list (spec 2026-10-07 sections 4 and 14), so the
 *   map writer's task says code reads who is placed from each beat's players, where it said code
 *   builds Everyone from them (+1): outline-journalist 24800 -> 24801.
 *   Then the run 1 follow-ups to 4B: the map writer's task says the moves under leftOut print on
 *   the page by their titles (F1, +47), since the tray is always open and its titles count toward
 *   the page's words: outline-journalist 24801 -> 24848. Its line that a beat in a section
 *   carries only threads of the story gives R5's reason, which no rule file states: the director
 *   settled the other threads out of it at the meeting (F3, +71): 24848 -> 24919.
 * - Phases 14 and 15, brief B (spec 2026-10-09 section 3; R1, R10), the director's words at every
 *   stop. The gloss on "notes" (lib/evidence.js SOURCES_GLOSS), which the weave writer's Sources
 *   line and the article writer's map label print, says the director's own words include the
 *   standing notes from the stops, since a piece of evidence may now quote one (+35):
 *   arcs-journalist 12079 -> 12114 and article-journalist 35835 -> 35870. The outline pin does
 *   not move.
 * - Phases 14 and 15, brief E (spec 2026-10-09 sections 5 and 10; R4, R7, R8, R10), the authors
 *   and the time of day, both seats re-pinned once. The fixture is remote, has no guest reporter
 *   and an evening clock with one sale, so the guest line, its turn-in mark and Nova in the photos
 *   print nothing here. In every writer: Nova's roster line gains the name Nova signs the article
 *   with, ". Nova signs it Cass Nova, and the director's notes may call Nova Cass." (R4, +71); the
 *   time-of-day line, "The investigation ran this morning, at 7:50 AM.", opens SESSION_FACTS in
 *   the map and article writers (+49) and follows the session roster in the weave writer's SECTION
 *   1 (+48) (R7); the timeline's tag is <investigation-timeline>, open and close (+12); its
 *   introduction opens "The investigation in time order" and says each logged time prints at the
 *   hour the investigation ran (T7) (+24); and the record view's introduction says each document
 *   prints in full except a player's character sheet, marked and trimmed (T1), and names the new
 *   tag (+93) (R8). The money summary's total is what the buyer paid out "during the
 *   investigation", where it said "this morning" (+12): outline-journalist 24919 -> 25180 (+261).
 *   The Sources gloss puts the ledger on "the investigation's timeline" (+8) and names the
 *   director's words by lib/director-words.js's labels, "the input-review corrections" and "the
 *   notes at the stops" (+2), in the article writer's map label and the weave writer's Sources
 *   line: article-journalist 35870 -> 36141 (+271). The weave writer's SECTION 2 line says each
 *   document is whole except a character sheet, marked and trimmed (T1), then the investigation's
 *   timeline, with no "morning clock" (+63): arcs-journalist 12114 -> 12435 (+321).
 * - 2026-10-10, the director's ruling that a character sheet is never in the record: the record
 *   view's introduction says again that each document is complete, "then its full text", and
 *   names no sheet (-87 in every writer): outline-journalist 25180 -> 25093 and
 *   article-journalist 36141 -> 36054; the weave writer's SECTION 2 line says the paper
 *   documents print "in full" (-76): arcs-journalist 12435 -> 12272 (-163).
 * - Phase 17, brief B (spec 2026-10-18 sections 3 and 4; R2, R3, R6), what the writers are told
 *   and read. Every writer reads its craft files in one order, story, form, material,
 *   judgement, cards, questions, telling, voice (R2): the arc writer gains the voice stub, last
 *   (+47): arcs-journalist 12272 -> 12319. The map writer gains the voice stub and reads its
 *   cards before its telling (+47); its task's "It writes no prose." becomes the read's
 *   addendum a sentence, the deck under the settled angle's headline and each heading as its
 *   only prose, in the voice (+284); and its <SCHEMA> prints the schema's new description, the
 *   evidence "it can be told from" and the deck and headings as its only prose (+89), and the
 *   evidence field's "can tell the move from", twice (+6): outline-journalist 25093 -> 25519
 *   (+426). The article writer's craft files are reordered, telling and voice last (0); its
 *   identity line names one story for its players, each of whom saw only part of it (+88); its map
 *   label says the move "can be told from" its evidence (+4); and its task opens on one
 *   cohesive story built on the headline and the deck, with the map as its plan (+81), and
 *   ends on the prose as C4 and C12 set it out (+97): article-journalist 36054 -> 36324 (+270).
 * - Phase 17, fix wave 2 (the director's calls after the final review, 2026-10-20). The article
 *   writer's identity line says its players were "in the room", since in the fiction the
 *   investigation runs the day after the party (-5): article-journalist 36324 -> 36319. The
 *   byline's guestReporter description in its <SCHEMA> names the " || " join of two or more
 *   credits, as the byline instruction gives them (+58): article-journalist 36319 -> 36377.
 * - Phase 18, slice A (R1, R2; the brief-and-the-limits spec, section 1), the rule files and the
 *   loader. The stubs are the eight new files (fixtures/rules/), and each writer reads them in the
 *   old files' places. The mode block's tag is <this-session> in place of <mode-remote> (+2); the
 *   core's second file is <limits> in place of <truth-rules> (-15); and each writer's craft files
 *   give way to the brief and its own part: the weave writer's six to <brief> and <job-weave>
 *   (-242), the map writer's seven to <brief> and <job-map> (-289), the article writer's eight to
 *   <brief> and <job-article> (-336). arcs-journalist 12319 -> 12064 (-255), outline-journalist
 *   25519 -> 25217 (-302), article-journalist 36377 -> 36028 (-349). Nothing else in a render moves.
 * - Phase 18, slice B (the read, parts 2, 5a and 5b; R17), the weave writer's prompt. The task
 *   points at <job-weave> in place of C1, C15 and C16 and says "the verdict" for "the room's
 *   verdict"; the heading of section 1 says "the players", the heading of section 4 "the brief and
 *   your part"; the label over the director's notes says what the notes are and where backstory
 *   falls; the record's opening line says "memories that were made public" and "memory turned in";
 *   the roster's line and the role line lose "the room"; the questions' format line and the
 *   field descriptions lose their rule numbers; and the format's question, where it ends up and
 *   connection's line take the read's wording. arcs-journalist 12064 -> 12135 (+71), a79ae324.
 *   outline-journalist and article-journalist do not move.
 * - Phase 18, slice C (R10; the rule-text read's parts 2 and 5b), the map writer's task and the map
 *   schema it embeds. The task is the read's, word for word: it points at <job-map> in place of nine
 *   rules by number, drops the paragraph's "in story terms" and the lines that restated rules, asks
 *   for each section's step (the job, one sentence of about 25 words at most), and prints the page's
 *   bounds from the constants at their new values, 550, 400 and 850 (same width as 450, 300 and 750).
 *   In <SCHEMA>, a section's job is described as its step (+72), a beat's synopsis in plain words in
 *   both copies of the beat (-23 each) and the line at the top as a connection the weave lacks (+6):
 *   +32 in all, so the task itself is -364. outline-journalist 25217 -> 24885 (-332). No other pin moves.
 * - Phase 18, slice D (R7, R13; the phase 18 read's parts 2 and 5b), the article writer's prompt.
 *   Its task points at <brief> and <job-article> by their tags, cites no rule by number, and ends
 *   on the length; its lines on the headings, the photos' places, and the headline and the deck
 *   are unchanged (-452). Its map label says a section's job is its step (+78). Its generation
 *   instruction's closing paragraph keeps its first sentence and loses the list of fields to
 *   leave out (-258), and the schema printed in <SCHEMA> loses those fields
 *   (printedBundleSchemaOf; -5603): article-journalist 36028 -> 29793 (-6235). The outline and
 *   arc pins do not move.
 * - Phase 18, slice E (the read's parts 3 and 5), the record and the shared labels. The record's
 *   opening line says each document is a memory made public or a paper document the players
 *   unlocked and gives no layer, the "layer" label is gone from every document, and sales are of
 *   "sold" memories; the timeline's opening line gives "a memory turned in" and drops its "(T7)";
 *   the timeline's turn-in line reads "memory turned in | document: <id> | name given: <name>" or
 *   "no name given"; the verdict's accused line and the sentence after it, the whiteboard's
 *   label, Marcus's role and the gloss on "evidence-log" use the limits' words, and the story-terms
 *   fix and the card field's description drop their rule numbers. The fixture's record, whiteboard
 *   and accusation print these: outline-journalist 25217 -> 25277 (+60), article-journalist
 *   36028 -> 36105 (+77), arcs-journalist 12064 -> 12130 (+66).
 * - Phase 18, run 2b, slice I (R25, R26), what the weave writer is handed. The "Primary
 *   Investigation Focus" heading and its line go, since they printed the charge a third time
 *   (-55); the game's own characters list Blake without the Valet alias (-7); and FINANCIAL_SUMMARY,
 *   from the builder the map writer's prompt uses, prints after the record (+494):
 *   arcs-journalist 12201 -> 12633 (+432). The fixture's quote has no context and its notes pair no
 *   sale, so the quote bank and the transaction links change no byte here; outline-journalist and
 *   article-journalist do not move.
 * - Phase 18, run 2b, slice J (R21), the map writer is not asked for a beat's kind. The schema it
 *   prints in <SCHEMA> loses a beat's `kind` in a section's beats (-353) and in the left-out beats
 *   (-293), and its top description is cut to its first sentence (-213): outline-journalist
 *   24945 -> 24086 (-859). The article and arc pins do not move.

 * - Phase 18, run 2b, slice H (R19, R20, R22, R23, R24), what the article writer is handed. The
 *   settled weave prints no evidence under its threads, and its intro's sentence on the threads
 *   ends at their order (-436); <STORY_MAP> prints no beat's kind and each left-out beat by its id
 *   and title alone (mapAsShown; -540); the system prompt's roster drops the character context
 *   (-262); the schema printed in <SCHEMA>, the one the SDK is given, also loses the revision
 *   history, the metadata's version and story date and the byline's location and date
 *   (WRITER_BUNDLE_SCHEMA; -935); the task's two tags take backticks (+4); and <job-article> comes
 *   before <brief> (0): article-journalist 29870 -> 27701 (-2169). The outline and arc pins do not
 *   move.
 * - Phase 18, run 2c, slice N (R29, R33), the weave and map writers' lines as the director
 *   approved them on 2026-11-24 (the wording doc, parts 2 and 4). <SLOTS> lists the sections the
 *   map can use, each by its key with its description from the theme's config, and no stock
 *   heading (+109); a beat's players in the printed schema are the played characters who do
 *   something there that bears on the question, in a section's beats and in the left-out beats
 *   (+45 twice): outline-journalist 24086 -> 24285 (+199). The weave writer's task opens on what
 *   is counted with an angle open and what to leave out first, without the page's bound (-125),
 *   and a connection's evidence shows what the two threads share (+5): arcs-journalist
 *   12633 -> 12513 (-120). The rule files are stubs here, so their copy moves no pin. The article
 *   pin does not move.
 * - Phase 18, run 2c, slice O (R31, R34; the wording doc's parts 3 to 6), the article writer and the
 *   blocks every prompt shares. The list of names opens on the approved heading, with the two
 *   sentences on who played (+151), and the game's own characters take their approved heading
 *   (-24); the label over the quote bank and the line over the quoted lines take the approved
 *   lines (+64); the epilogue's label too (-16); and the summary of the characters' label, which
 *   the weave writer prints (+80). The settled weave's intro ends on the two sentences every
 *   reader reads (+166), and the article writer's form on the four for the article after them
 *   (+222). The article writer's generation instruction no longer offers the caption naming a
 *   document or the list (-289), and their shapes leave the schema printed in <SCHEMA>
 *   (UNOFFERED_BLOCK_TYPES; -1320). The fixture prints no sentences about Blake to the article
 *   writer, so their removal moves nothing here. outline-journalist 24086 -> 24427 (+341),
 *   arcs-journalist 12633 -> 12888 (+255), article-journalist 27701 -> 26655 (-1046).
 * - Phase 18, run 2d, slice R (R38), the line above the headline is the theme's, and code prints
 *   it. The generation instruction's fourth item no longer names the headline's kicker (-17), and
 *   the kicker joins UNSHOWN_BUNDLE_FIELDS, so it leaves the schema printed in <SCHEMA> (-145):
 *   article-journalist 26655 -> 26493 (-162). The outline and arc pins do not move.
 * - Phase 18, run 2e, slice T, the four rewordings the director approved on 2026-11-24 (the
 *   wording doc's part 9). The list of names' line on who played says the pronoun is the one the
 *   director's roster gives (+56, every writer); the summary of the characters' label sends
 *   pronouns to the list of names (+7, the weave writer); the article writer's sentences on the
 *   settled angle's lines say the other lines, the director's own among them, say what the article
 *   argues (-58). The fixture prints no paired sales and no sentences about Blake to these writers,
 *   so those two labels move nothing here: outline-journalist 24626 -> 24682 (+56),
 *   article-journalist 26493 -> 26491 (-2), arcs-journalist 12768 -> 12831 (+63).
 * - Phase 18, run 2h, slice W (R46, R52; the wording doc's part 10, "The settled angle, by who
 *   reads it"), one renderer of the settled weave and three readers. The map writer's form prints
 *   each connection's evidence under it (+190), says so in the intro right after the threads left
 *   out (+53), and ends the intro on the three sentences the article writer read until now (+164):
 *   outline-journalist 24682 -> 25089 (+407). The article writer's form prints no HEADLINE line
 *   (-60), and its intro ends on the two approved sentences (-44): article-journalist
 *   26491 -> 26387 (-104). The arc pin does not move.
 * - Phase 18, run 2h, slice W (R45), the article writer reads <brief>, then <job-article>, as the
 *   other two writers do: article-journalist moves by hash alone (26387). The rule files are stubs
 *   here, so their copy moves no pin.
 * - Phase 18, run 2h, slice W (R47, R48, R50; the wording doc's part 10), the writers' lines. The
 *   director's notes from the stops open on the approved paragraph, and each note names its stop
 *   and its action as the judges' block does, with a round only when it was sent back (+23, every
 *   writer). The label over the director's notes is the approved one: the weave writer's heading
 *   (+202), and at the top of <INVESTIGATION_OBSERVATIONS> in place of the old line for the map and
 *   the article writers (+469). The weave writer's three lists take their approved labels (-25).
 *   The map's schema says each connection, not each live one, lands in one beat (-10, printed
 *   twice). The line over the map takes its approved sentences (+318), the names of the sections
 *   follow it (+261), and the map as shown holds no dropped (-198; the fixture's map has no
 *   gapNote): arcs-journalist 12831 -> 13031 (+200), outline-journalist 25089 -> 25571 (+482),
 *   article-journalist 26387 -> 27260 (+873).
 * - Phase 18, run 2h, slice W (R51), Blake's full name in the journalist theme is Blake Manley, so
 *   the list of names every writer reads prints it (+7): arcs-journalist 13031 -> 13038,
 *   outline-journalist 25571 -> 25578, article-journalist 27260 -> 27267.
 * - Phase 18, run 2h, slice W, fix round (R57), the map's pointer at the meeting's note names the
 *   mark <DIRECTOR_GUIDANCE> prints on it since R48: "the note marked [the story meeting,
 *   approved] in <DIRECTOR_GUIDANCE>", where it said "the approval note marked arc-selection in
 *   <DIRECTOR_GUIDANCE>" (lib/map.js MEETING_NOTE_POINTER, built from director-words-renderer.js
 *   stopNotePlaceOf and stopNoteActionOf). The fixture's note at the meeting is a rejection, so the
 *   task's clause does not print; the schema's line for a change's source in <SCHEMA> carries the
 *   pointer (+7): outline-journalist 25578 -> 25585. The article and arc pins do not move.
 * - Phase 18, the final review's item 1, the map as shown (mapAsShown) holds no weaveChanges, the
 *   map writer's list of what it changed to fit in the director's changes at the meeting, a note to
 *   the director like gapNote and dropped (R50). The fixture's map lists none, so its empty list
 *   leaves <STORY_MAP> (-22): article-journalist 27267 -> 27245. The outline and arc pins do not
 *   move.
 * - The endings pass, the weave writer's two lines the ending rests on, as the director approved
 *   them on 2026-12-03 (docs/superpowers/specs/2026-12-03-weave-endings-wording.md). In the
 *   OUTPUT FORMAT, "why it lands" says what the players find of themselves in the article, and
 *   what it says about the real world when this session gives it something to say (+96), and
 *   "where it ends up" is what Nova concludes, who is better off and what they can do now, in a
 *   sentence or two (+43). The task asks for about 375 words of the writer's own with any one
 *   angle open, where it asked for 325 (0): arcs-journalist 13038 -> 13177 (+139). The rule files
 *   are stubs here, so the new paragraphs of the weave writer's own part move no pin
 *   (lib/__tests__/rule-set.test.js RULE_FILE_PINS holds that file). The outline and article pins
 *   do not move.
 * - The argument pass, as the director approved it on 2026-12-15
 *   (docs/superpowers/specs/2026-12-15-the-argument-wording.md). Every writer: the paragraph over
 *   the notes from the stops says that what a note says about what the article argues, or about what
 *   something in the session meant, holds for all the work after it, and that the later of two notes
 *   stands (+178); the timeline's intro gives a memory's source when that person chose to be known
 *   (-14), and a turn-in with no name prints as "anonymous tip" where it printed "no name given"
 *   (0). The map and article writers: the settled weave says WHERE IT ENDS UP is what the article
 *   argues (+33) and the other lines are how the story gets there (+10 and +26). The weave writer:
 *   the card line, the story, the question, where it ends up and the director's read in the OUTPUT
 *   FORMAT (+117), the task's two bullets that name the card line's argument, the ending's and the whole read (+35), and its
 *   role, which opens on working out what was going on (+87). outline-journalist 25585 -> 25792
 *   (+207), article-journalist 27245 -> 27468 (+223), arcs-journalist 13177 -> 13580 (+403). The
 *   rule files are stubs here, so their copy moves no pin.
 */
const PINNED = {
  'outline-journalist': ['0e31197ab25c684f5c77c11e7c64be5022f4315f06be065d41048b0d3f02f24b', 25792],
  'article-journalist': ['b6168450a0628e298e33e18dda1ae36da27d3b3e1ff1f5e5bc78f9bfe3df3224', 27468],
  'arcs-journalist': ['0ae22d910e7e72571c7ce83e224db0e93bb8fd9d231bc221015df57c4cedb8ba', 13580]
};

describe('the writers send exactly what they sent before the reworkers were built from them', () => {
  let rendered;
  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    rendered = await renderWriters((p) => require(path.join(REPO, p)));
  });
  afterAll(() => jest.restoreAllMocks());

  it('renders every pinned writer, and nothing unpinned', () => {
    expect(Object.keys(rendered).sort()).toEqual(Object.keys(PINNED).sort());
  });

  it.each(Object.keys(PINNED))('%s', (name) => {
    const text = rendered[name];
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    // Length first: when it differs, the size of the change says where to look.
    expect(`${name} length ${text.length}`).toBe(`${name} length ${PINNED[name][1]}`);
    expect(`${name} sha256 ${hash}`).toBe(`${name} sha256 ${PINNED[name][0]}`);
  });
});
