# Director Console

The pipeline that turns one game session's record into a published report, and the places where the director steers it. This file is the glossary for that work: what the words mean, not how anything is built.

## Language

**Director**:
The person running the session who steers the pipeline and signs off the report.
_Avoid_: user, human, human reviewer, operator

**Stop**:
A point where the pipeline waits for the director before it continues.
_Avoid_: gate, checkpoint (reserved for LangGraph persistence), interrupt

**Round**:
One look the director takes at a stop. A stop can have many rounds.
_Avoid_: attempt, revision N of M

**Note**:
Anything the director writes with an action at a stop. Every note counts as the director's words for every later writer, judge and check: what it says happened, or rules about the record, is record; a direction it gives is written as Nova's reading.
_Avoid_: feedback, guidance, corrections, comment

**Edit**:
A direct change the director makes to the writer's output. It is the final word on that text.
_Avoid_: hand edit, inline edit, override

**Check**:
A programmatic test of an output, free to run, with a definite answer.
_Avoid_: validation, fact check (one particular check)

**Record**:
The session's source of truth that every claim the writer makes must agree with: the evidence bundle, the ledger and the evidence log, the director's own notes (those given at intake and any note written at a stop) and accusation text, the epilogue, the roster and pronouns, the photos and the director's descriptions of them, and the director's edits. Backstory the director knows but the session does not show is not record: it reaches print only as Nova's own suspicion, an allegation, a question or an opinion said plainly as Nova's own, unless the director writes it into the article.
_Avoid_: session data, ground truth, context

**Character sheet**:
A player's private instructions for their character, handed out before the game: background on the character, a suspected motive, goals and the character's secrets. It is not an in-world document, so it is never in the record, never cited and never printed.
_Avoid_: file, brief, dossier

**Investigation**:
The game itself, in the warehouse, the day after the party, ending in the group statement as the police come. It cannot begin before 5 AM, since Marcus died around 4 AM: a session played from 5 PM on runs in the morning in the story, and one played earlier runs in the afternoon, at the hours it was played.
_Avoid_: the session (for the fiction), the game night

**Epilogue**:
What happened after the investigation, as the director writes it into the notes: a successor named, someone fled, a warrant, a leak, a call that went unanswered. It is record and the only source of the article's follow-up news. All of that news is Nova's own reporting; a channel the director names (a leaked email, an anonymous tip) is Nova's source for that item.
_Avoid_: post-investigation news, aftermath facts

**Owner**:
The character whose memory it is: the point of view the memory records. The article names an exposed memory's owner. A buried memory's owner reaches print only as talk in the room that the director's notes record, with the speaker named.
_Avoid_: author, source

**Exposer**:
The player who turned a memory in to Nova. The code's word; the rule files and the writers say "the source" or "the person who turned it in". Anonymous unless the evidence log carries a name or the director's own words (the notes, a correction at the input review, the accusation as written, an answer at the story meeting, or a note sent at a stop) record who turned it in. Nova keeps a source anonymous, to protect them, unless that person chose to be known. For a guest reporter the memory is their reporting for the article. Anyone else who chose to be known, which is rare, had an in-world reason, and the article tells it when the reason bears on the thesis. Never assumed to be the owner.
_Avoid_: source, submitter

**Ledger**:
Nova's record of every transaction in the investigation's market: each sale into an account, the first-burial bonus and each transfer, with its time and amount. It never shows which memory was sold. The live display in the room shows only running balances.
_Avoid_: scoreboard, Blake's display

**Account**:
Where a sale's money goes. A player can give it any name, including another character's, so a name identifies no one.
_Avoid_: shell account or personal account as proof of who holds it

**Buyer**:
Whoever pays for a buried memory, into the account the seller names. The players know who buys: the game tells them NeurAI's board wants the memories gone. Nova does not, so in print the buyer is Nova's suspicion, NeurAI and its board, and never a fact: stated as fact, it would accuse a company in print.
_Avoid_: the Black Market (the market is the deals made with Blake, with no proper name)

**Intake**:
The start-of-session collection of everything only the director holds.
_Avoid_: session start, input collection, full context

**Automated budget**:
The cap on how many reworks the machine may trigger on its own before it hands over to the director. It never counts the director's own send-backs.
_Avoid_: revision cap, revision limit, max revisions

**Send back**:
The director's act of returning an output for another writer pass. It is never limited.
_Avoid_: reject, request changes, rejection

**Rework**:
One writer pass on an existing output. A send-back, a failed check or a failed evaluation each produce a rework.
_Avoid_: revision, regeneration (a rework starts from the existing output; a rebuild does not)

**Evaluation**:
A judge's check of an output against the limits, scored by criterion, produced before the director sees it. Each finding is a place where a limit is broken, and it opens with the code of the limit it breaks, as the judges' list of the limits gives each code beside its name. A rework reads the limit's name in place of the code.
_Avoid_: review, verdict, validation, evaluator feedback

**Review**:
The batch the director submits at a stop in one go: anchored notes, a cover note, edits and the action (approve or send back). Nothing in it reaches the writer before the submit.
_Avoid_: approval, feedback, submission

**Nova**:
The NovaNews reporter who writes the article, in the first person. An independent journalist who had been investigating Marcus. Fremont PD required Nova to monitor the investigation as an uninterested third party: the condition of Blake's deal to delay sending officers while the room investigates, agrees its statement and leaves. Exposed memories are turned in to Nova. On site, Nova is a character in the room, working it for the story, and may be in the photos; remote, Nova monitors from outside and takes no part in the room beyond the memories turned in. In both, Nova takes no side in the verdict and is never referred to with gendered pronouns.
_Avoid_: the writer (the model pass), the narrator

**Guest reporter**:
A journalist working the room who shares Nova's byline for what they contributed, named when the session starts. Each memory the evidence log gives them as the source of is reporting they filed to Nova for the article, and so is what they found out by talking to people. A session may have more than one, each held apart; many have none.
_Avoid_: co-author, second reporter

**Writer**:
The model pass that produces the weave, the story map or the article. Each reads the world and the limits, then the brief and its own part.
_Avoid_: generator, agent, model, Nova (the reporter persona, not the pass)

**Brief**:
How a reporter approaches this article, with the reasons: what the article is, the one question it asks and answers, the steps between, what a section is, the threads and a place for everyone. The three writers read it, the same text, before their own part. `brief.md` in the rules folder.
_Avoid_: craft rules, guidance, style guide

**Limits**:
The fifteen limits on what the article may claim, each named by its lead-in: what can be stated as fact, the verdict, sold memories, whose account it is, the money, who made a memory public, three stretches of time, Nova takes no side, pronouns, how many people, characters never the players, quotes are exact, photos, nothing from outside the story, and the fixed facts. Every writer and both judges read them, after the world. The judges score them and nothing else. `limits.md` in the rules folder.
_Avoid_: truth rules, rule numbers in anything a writer reads

**Own part**:
The short text on one writer's work, read right after the brief by that writer alone: the weave writer's (`job-weave.md`), the map writer's (`job-map.md`) and the article writer's (`job-article.md`). It says what that writer's part of the work is, what was settled before it, and who works from it after.
_Avoid_: job description, craft file

**Exposed, buried**:
The code's words for what became of a memory: exposed, turned in to Nova and its summary put up on the Evidence Board; buried, sold to be erased. The rule files and the writers say "made public" and "sold", and print no code word.
_Avoid_: exposed and buried in anything a writer reads

**Beat**:
One move of the story on the story map: a few plain words, the people in it, the threads it carries, one sentence on what the article tells there, and the evidence under it. On the map's page it is a move, and its words are its title. The article writer tells every beat in the map's order, as its sentence says, where it has one, drawing on its evidence for what the beat needs, and adds none.
_Avoid_: point, item, paragraph plan

**Photo description**:
What the director says a photo shows, given at the character-IDs stop: who is in it and what moment it catches. The caption keeps its subject and action, and may add context from the article or the record.
_Avoid_: beat (a map item), narrative moment, story relevance

**Angle**:
One story the article could tell, pitched at the story meeting: a headline, the story in two or three sentences, the question that carries it, why it lands with the players (what they find of themselves in it and, when the session gives it something to say, what the article says about the real world), and where it ends up, told through the threads it uses, in its own order. The arc writer pitches two or three; when the director's notes end with their own read, angle 1 is that read. The director picks one and settles it, and the settled angle is the story every later writer works from.
_Avoid_: option, variant, draft

**Arc**:
One thread of the session's story, a line of it: an idea about what happened or what it means, said in plain words with its people, and named for what happened. The writers tell it through its evidence, usually several pieces, and some threads appear only when sources are set side by side. The angles draw on one shared set of threads, each using the ones its story needs.
_Avoid_: storyline

**Weave**:
What the arc writer brings to the story meeting: the angles, the threads they draw on, and the connections where the threads touch, each said in plain words with its evidence underneath. The settled weave is the angle the director settled, with its threads, the threads it leaves out by name, and the connections between its threads.
_Avoid_: interweaving plan, structure

**Connection**:
A point where two threads touch, said in plain words: a shared person, a moment, a document or a line, with the evidence that shows it underneath. A cause is stated as fact only when the record shows it. When the evidence points to one, it is said as what Nova believes.
_Avoid_: bridge, link, callback

**Verdict**:
The official story: the group statement the room agrees on when the recovery window closes, before the police arrive. It is negotiated under the clock, can cite only what is on the Evidence Board, leaves out whatever the room chooses, and is a version every character can live with, so it is shaped by everything the players exposed, sold and argued. The director enters it as the accusation. The article reports it as the official story and shows how the players' choices made it, never claiming to know what really happened to Marcus.
_Avoid_: the answer, the solution, the truth

**Thesis**:
The answer Nova argues by the end. When the director gives one, in the notes or at a stop, that is the thesis; otherwise it is the most interesting journalistic angle on what happened in the session. Usually it lies in the gap between the verdict and what happened leading up to it, and in what that gap shows about the biases the group brought to what it decided to tell the world. When the verdict agrees with everything the room found, it is what the players' own path to the verdict shows. Pitched at the story meeting as angles and settled by the director's pick; the map is built to it, and it lands at the convergence.
_Avoid_: key tension, hook, primary arc

**Throughline**:
The question that carries the thesis. Its answer has to be worked out: one thing everyone saw, or one piece of the epilogue, never answers it. It opens early and runs through every section, each section carrying it forward from its own angle and leaving it sharper, until the thesis lands at the convergence.
_Avoid_: thread (an arc), theme

**Convergence**:
The point near the end where the threads meet and the thesis lands. Each angle says where it ends up in a sentence or two of plain words: Nova's answer to the question, which is what the article argues. Who is better off belongs in it when that shows why things went as they did. The article says it once and sharply, in this session's names and sums.
_Avoid_: climax, resolution, payoff (a detail planted early coming back)

**Whiteboard**:
The working notes the game master and the players keep during the investigation and before the deliberation. It is context for how the room reached its verdict, not record: the article never cites it or prints it.
_Avoid_: evidence board (the Evidence Board is where exposed memories' summaries go up), source

**Story meeting**:
The arc stop, where the director picks one of the angles the arc writer pitches and settles it, before anything is planned. What the director leaves there is the task every later writer works from.
_Avoid_: story memo, arc cards, arc analysis

**Story map**:
The outline: the settled angle laid across the article's sections, in plain words, with each beat's evidence underneath. Under the headline, the deck and the settled story, each section has its step, its beats in the order the article tells them, and its photos; sections the story does not need are dropped, and the beats left out are listed. On screen it is a corkboard: a column for each section and a card for each beat. Length comes from what is on the map, not from a budget per section.
_Avoid_: outline structure, allocation, section plan, script

**Step**:
A section's step in the argument: one plain sentence saying what the reader learns there about the question, and what that leaves them wanting to know. Read in order, the steps are the article's argument from the question to the answer. The map holds it as the section's `job`, and the map's page labels it "Step".
_Avoid_: topic, section summary, job (the field's name, not the word for it)

**Director's lines**:
The lines that count as the director's own, which no automatic pass changes: every edit the director makes at a stop, and, from the approval of the map, the map's headline, the line under it and each section's heading, whoever wrote them. A judge's finding in one is a concern for the director, never a rework. Only a send-back's rework may change one, and it says why.
_Avoid_: locked lines, protected text

**Reweave**:
The rework of the story meeting after the director changes the angle they have open: its pitch, which threads are in, a thread's words, or a thread they added. The writer fits the changes into that angle, keeps every line the director wrote, and leaves the other angles as they were.
_Avoid_: rebuild, regenerate

**Evidence**:
What gets cited. A piece of evidence is a memory, a paper document, a ledger line, an exposure in the evidence log, or something the director's own words record from the room (their notes, their corrections and their answers at the story meeting, as the limit on what can be stated as fact sets out). Each piece names its source or sources, says in a short line what it shows, with the words or figures that matter, and is marked as supporting its line or cutting against it; a piece that sets two sources side by side names both. One thread draws on many pieces, and one piece can serve several threads. The evidence travels under each thread, connection and beat to the article writer, which draws on it and cites what it prints. The writers choose it; the director sees it only by opening a line, and never edits it.
_Avoid_: sources (what a piece names), citation (the line on an evidence card)

**Evidence card**:
A printed card that quotes one memory, or one passage of a document, from the record word for word. Memories are the main cited evidence: a memory card prints the whole memory, and a document card prints only the passage that matters. The writer chooses the memory or the document and passage; the text itself is copied from the record.
_Avoid_: token card, quote card, sidebar card

**Evidence reference**:
A one-line mention of a document inside the body text, printed as a caption. It shows none of the document's text.
_Avoid_: evidence link, inline card

**Citation**:
The line on an evidence card that names the document being quoted, built from the record, never written by the writer, and never naming who exposed it.
_Avoid_: source, attribution

**Claim check**:
The check that reads every factual claim in writer-authored text against the record. Director-authored text is exempt and counts as record.
_Avoid_: fact check (the older card-fidelity check), accuracy pass

**Trace**:
What a stop shows about the automated reworks that ran before the director arrived: each finding, what changed for it, and a place to comment.
_Avoid_: revision history, log
