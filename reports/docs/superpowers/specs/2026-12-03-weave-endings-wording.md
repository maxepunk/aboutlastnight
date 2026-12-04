# The weave's endings: the approved wording

The director approved this wording on 2026-12-03 ("yes, wording seems ok"). Each entry gives the text as it was and the text as approved. Nothing on this page that is not inside a quotation block goes into a file a model reads.

## What an ending is for

The director, 2026-11-20, while the brief was written:

> The BEST endings (and this is not always possible and somewhat depends on player choices and playstyle for any given session) also do two things kinda like how the whole article is two things. ONE: They bring that central narrative question that the fictional journalistic article is centered around to its natural and satisfying conclusion and TWO: They explore a theme from the players' real world through the fiction of the game and that central question at the heart of the article.

The same day the director ruled out telling a writer what the players' world is. So no rule text holds a list of themes.

## Why this pass

Session 112026 was the first on phase 18. The director's steering had moved to the story meeting, and most of it went into how the picked angle ends. The weave writer's first pitch asked "If Blake was a robot, who was giving him his orders?", said it lands because "The eight who voted for Blake see where their theory points.", and ended on "Nova can't name the hand; those who gain, Vic and NeurAI's two picks, are nowhere in the statement." The director rewrote all three lines. Their question asks who should be held responsible for Blake's actions and who gained from the night. Their "why it lands" says the article explores "who to hold responsible for actions of ai agents, and the human cost of technological progress". Their ending names Sarah and Alex as the winners and says how they may have earned it. The article's first draft then closed on that meaning, and the director kept the close at the desk.

Seven sessions, read for who supplied what the ending means:

| Session | Who supplied it | What happened to the close |
|---|---|---|
| 100926 | The director, at the meeting: picked the second angle and rewrote its ending | Left almost as drafted |
| 101026 | The writer: its pitch was approved as written | Left almost as drafted |
| 101126 | The director, at the meeting: question, why it lands, ending | Left almost as drafted |
| 101726 | Nobody at the meeting | The director added the payoff at the desk |
| 101826 | Nobody at the meeting | The director added the payoff at the desk |
| 111326 | Nobody at the meeting | The director added the payoff at the desk |
| 112026 | The director, at the meeting: question, why it lands, ending | Kept at the desk |

In the 21 first pitches of those sessions, the writer's "why it lands" line never says what the article speaks to in the real world. It names which players will see themselves.

So the weave writer does three things the director then fixes by hand. It picks questions the game cannot settle, such as who killed Marcus, so the ending can only say Nova doesn't know. It gestures at who is better off without working it out from the record. And it never tells the director what the angle says about the real world.

## A first wording that was withdrawn

A first proposal said that when the question asks who, the answer says who Nova believes it was, made "who is better off" an optional extra, ruled out ending on a question, and changed the brief's sentence about asking who gained. The director, 2026-12-03:

> I think you're using some shorthand that's causing us to lose the nuance of what the ending is intended to try to accomplish if possible, which is that connection to a real-world thematic payoff that we discussed earlier.

That proposal was withdrawn whole. "Who gained" is the road to the real-world part, the director's own endings often close on a pointed question, and a line saying what Nova could not find is fine when the absence is news. `brief.md` does not change in this pass.

## Part 1. The weave writer's own part (`job-weave.md`)

### "The question."

Now:

> **The question.** Choose each angle's question so that a reader who knows what happened in this session would want it answered, and so that this session's evidence lets Nova give an answer, even when the answer is only what Nova believes. The brief says what the best endings do. Whether this article can end that way is decided mostly here. An answer that is true of these people and this company, and also true of something the players live with, comes from a question about what the players themselves chose to do. If the session offers a question like that, pitch it. If it doesn't, pitch the best question it does offer. A question chosen to deliver a lesson makes an article about the lesson, and the players can tell it isn't about them.

Approved, four paragraphs:

> **The question.** The question is the most important thing you choose, because the ending can only do what the question lets it do. The brief says what an ending is for. It brings the article's question to a conclusion the reader is satisfied by. In the best articles the same conclusion also says something true about the world the players live in, said through the story and never outside it. Both are decided here.
>
> A question can be concluded when this session's record can settle it. Nobody knows how Marcus died or who was behind it, so a question that needs that fact ends with Nova saying so. Nova can still hold a belief about it where the record supports one. What the record can settle is what the people in the warehouse did with what they found, and what came of it: whom they blamed and whom that spared, what they sold and what they made public, who is better off tonight and what that lets them do next. Choose a question about those, and one that a reader who knows what happened would want answered.
>
> The second thing comes from the same place. The players made their choices in a story, but people and companies make the same choices in the real world. When this session turns on a choice like that, an answer that is exactly about these people is also true of something the players know from their own lives. You don't pick a theme and fit the session to it. You find the question in what these players did, and the theme comes with it. Not every session offers one. It depends on what the players chose to do. When this one doesn't, pitch the best question it does offer. A question chosen to deliver a lesson makes an article about the lesson, and the players can tell it isn't about them.
>
> When the first angle is the director's read, the read tells you what the director wants the article to be about. It is Nova's thinking, and it is often said as something Nova wonders. Working it up as a pitch means finding the question in it that this session can conclude.

### "Where it ends up." (new, after "The question.")

> **Where it ends up.** Say where the article concludes, in a sentence or two. It holds what Nova has come to believe about the question, and what that means for the people in the story: who is better off, how what happened in the warehouse helped put them there, and what they can do now. Work each part out from the record, and name the people. A line that says someone gains without saying who, or what they gained, has not been worked out yet. Nova can believe more than the record proves, and says it as a belief. The limits say what can't be stated as fact. They don't ask Nova to keep back a belief the evidence supports. Put the pieces the conclusion rests on in the angle's threads, so the director can see what it stands on. The real-world part of an ending works only when the conclusion is exact about these people. Said in general, it reads as a lesson. An ending can leave a question open when the article has earned it: a sharper question than the one it began with, put to the person or the company who could answer it. An ending that only says what Nova couldn't find out leaves the reader where they started.

### "Why it lands." (new, after "Where it ends up.")

> **Why it lands.** This line tells the director what the article gives the players. Like the article, it has two parts. The first is what the players find of themselves in it: whose choices it turns on, and what they will learn that they didn't know. The second is what it says about the real world, when this session gives it something to say. Say that part plainly: which choice of the players carries it, and what in their own world it is true of. This line is never printed. The director reads it, and so do the writers after you, who are told that Nova never points at the real world. When the angle has no second part, leave it out. The director needs to know that too.

The file is pinned whole in `lib/__tests__/rule-set.test.js` (`RULE_FILE_PINS`). `docs/superpowers/specs/2026-11-20-phase-18-approved-text/job-weave.md` holds the same text.

## Part 2. What the two fields hold

These two lines print in the weave writer's output format and are the fields' descriptions in its schema (`lib/workflow/nodes/arc-specialist-nodes.js` `weaveOutputFormat`, `lib/sdk-client/subagents.js` `ANGLE_FIELD_SCHEMAS`). The standalone skill's `references/schemas.md` carries them too.

"Why it lands":

Now: `Why it lands with the players, in one line`

Approved: `Why it lands: what the players find of themselves in it, and what it says about the real world when this session gives it something to say`

"Where it ends up":

Now: `Where it ends up: Nova's answer to the question, in one line`

Approved: `Where it ends up: what Nova concludes, who is better off and what they can do now, in a sentence or two`

## Part 3. Room on the meeting's page

The two lines are longer than before, by about 50 words for the angle that is open. On 112026 the writer's two lines ran to 11 and 18 words, and the director's own to 42 and 34. So three figures each rise by 50:

| Figure | Before | Now |
|---|---|---|
| The words the writer's task asks for with any one angle open | about 325 | about 375 |
| The words of its own the writer may always use (`MEETING_WORD_FLOOR`) | 350 | 400 |
| The page's bound (`MEETING_WORD_BOUND`) | 450 | 500 |

The page the director reads holds more than the writer's lines: the verdict with its vote, the director's own "from your notes", and the labels. In the seven sessions above it first opened at 504 to 565 words, so the floor was the figure that held the writer. The page will now open about 50 words longer.

## What does not change, and what was checked

- `brief.md` and `limits.md`. The map and article writers already read the settled angle's "why it lands" and "where it ends up", and the brief already tells them Nova never points at the real world.
- The judges. The story meeting's fact check reads the weave as the writer's notes to the director and holds a line only to what the article it leads to would state as fact. In the seven sessions its replies never objected to a "why it lands" line, the director's real-world line on 112026 among them. That line was marked as the director's, so a real-world line the writer wrote has not been through a judge yet.
- The code checks on the weave hold a line to plain words (no quotations, sums, clock times or ids). None of them reads the real world, and none bounds a single line's length.

## What has not been tested

No model call was made for this pass, and no prompt was rendered against a real session's state. The test is the next new session: whether the first pitch's questions are ones the record can settle, whether "where it ends up" names who is better off and what they can do, and whether "why it lands" says the real-world part plainly or says nothing where the session has none.
