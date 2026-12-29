# The Flow: dashboard → workspace as one continuous interaction

> **December round.** The Flow now ends in the Doc, the Canvas or the Editor. The Playground view is gone (its prompt
> box lives in the Media Panel and what it makes lands on the Canvas), so everything below that describes the
> Playground's arrival is history. Two things are new: the **Doc** arrival (`src/flow/arrive/doc.ts`: the page's title
> and its lines come up from the top down, each rising a few pixels into place, a sheet laid where the field was), and
> **plain starts**: Doc, Canvas or Editor under the field open a project in that view with the same motion but without
> AVA (no thread, no storyboard, no reply), because the person asked for a place, not for help. The caret is left
> where the writing goes on.

> **The structure (December, fourth pass).** The Line is gone: the conversation lives in the side panel and the
> navigation is back on the left (DESIGN.md, "The structure"). What is true now, and wins over the note below:
>
> - **Home to a project**: a plain cross-fade, 200 ms (`T.reduced`); phones rise 8 px over 240 ms. Nothing travels,
>   because there is no field at the foot of a project to travel to. The chat opens in the side panel with what
>   was typed.
> - **Between a project's three views**: unchanged, they slide (`src/app/slide.ts`).
> - **The navigation over a project**: fades in over 160 ms and settles over 320 ms (`.sb.over.is-open`), leaves
>   in 140 ms.
> - **The timeline**: rises 8 px as it opens (`tl-in`). The side panel opens and closes without motion.
> - Every one of these is skipped under `prefers-reduced-motion: reduce`.

> **The room (December, third pass).** The interface was redrawn as one dark room with one Line (DESIGN.md, "The
> room"), and the Flow became much quieter with it. What is true now:
>
> - **Home to a project** (`buildSimple` in `src/flow/flow.ts`, `T.room` in `timing.ts`): Home lets go in 220 ms, the
>   project fades in from 120 ms over 380 ms, and the Line glides from the middle of Home to the foot of the project
>   in 620 ms (`--ease-out`). The Line is the only thing that travels, so the eye follows what the person just
>   wrote. Phones cross-fade. The long choreography below (travelers, the chip that becomes a tab, the sidebar's
>   hairline) is history: there is no sidebar and no chip, and its code path (`mode: 'full'`) is no longer reached.
> - **The conversation stays folded.** Nothing opens on arrival. While AVA works, one line above the Line names the
>   step; when she is done her answer rises 8 px into place above the Line in 420 ms (`ln-peek-in`) and leaves on
>   the first click on the work or after 30 s.
> - **Between a project's three frames** (`src/app/slide.ts`): they stand side by side, so the room slides that
>   way in 520 ms on `cubic-bezier(.16, 1, .3, 1)` using the browser's view transitions; the strip and the Line
>   stay still. Without view transitions, or with reduced motion, the view simply changes.
> - **Arriving on Home** (`room-home.css`): greeting, Line, the three starts and the cards rise 12 px, 640 ms each,
>   70 ms apart at the top and 50 ms apart along the cards. Once, on arrival, never on later updates.
> - Every one of these is skipped under `prefers-reduced-motion: reduce`.

A motion design experiment on UI v2. The user types a prompt in the dashboard's input and presses Enter. The system
reads what they want, picks the view that suits it (Editor, Canvas or Playground), creates the project and takes them
there. **The user should be in the right view before they notice the page has changed.** No reload, no hard cut, no
whole view sliding in from a side. This file is the single source of truth for the choreography; if you change the
motion, change this file too.

## The idea in one paragraph

Nothing "navigates". The dashboard lets go of everything except what the user just made (their prompt), and the
workspace assembles itself around that. Three things persist from the first frame to the last and carry the eye:

1. **The input.** The dashboard's input pill never disappears. It travels and reshapes into the input of the
   destination: AVA's composer (Editor, Canvas) or the Playground's console. The words the user typed become the
   first message of the AVA conversation (Editor, Canvas) or stay in the console as the prompt (Playground).
2. **The decision.** A small chip appears under the input where the idea dots were ("Editor", with its icon). It
   is the system's answer to "where does this go?". It then lifts and becomes the active tab of the project
   header's Editor / Playground / Canvas switch. The answer *is* the tab, so the user learns where they are and
   where the switch lives.
3. **The left edge.** The sidebar's right hairline never blinks out. It glides left and becomes the Editor's tool
   rail edge (or leaves the screen on Canvas and Playground while the island / toolbar fade in).

Everything else changes by overlap, never by cut. It is a **cross-dissolve, never a dip**: the dashboard does not
leave and then the workspace arrive. The dashboard goes quiet and stays on screen as a ghost of itself (its sections
and the left menu at 30%), the workspace comes up through that ghost, and only then does the ghost go. At no instant
are both faint. All on the same background colour.

## Reading the prompt (simulated)

`src/flow/intent.ts` — `analyze(prompt, { hasFootage, heroIntent })` returns
`{ view: 'editor' | 'canvas' | 'playground', title, matches: Array<[start, end]>, reason }`. Deterministic keyword
scoring, no network:

- **Editor**: footage, clip(s), cut, edit, trim, timeline, captions, voiceover, "using this footage / these clips",
  commercial/ad/video + a source ("from", "using", "with my"), any attached video file (`hasFootage`).
- **Canvas**: storyboard, brainstorm, ideas, concept(s), directions, moodboard, outline, plan, script beats,
  "what should it be about", "it should be about".
- **Playground**: generate, image(s), picture, shot(s), b-roll, variations, looks, style frames, render, "show me".
- Ties and no signal: fall back to the hero idea showing when they pressed Enter (the ideas that open on the board,
  story and pitch, → Canvas; the others → Editor).

`matches` are the character ranges that drove the decision (shown as a brief soft underline in the pill).
`title` is a short project name derived from the prompt (strip "I want to / let's / create / make", ≤ 6 words,
sentence case). The two reference prompts must resolve as:

- "I want to create a commercial for my product using this footage" → **Editor**
- "Let's create a storyboard for my next ad. It should be about…" → **Canvas**
- "Generate six product shots on a marble counter in soft morning light" → **Playground**

## Timeline (ms at 1×; one global clock that starts at Enter)

Easings: `EXIT cubic-bezier(.3,0,.8,.15)`, `ENTER cubic-bezier(.05,.7,.1,1)`, `TRAVEL cubic-bezier(.32,.72,0,1)`,
`FOLLOW cubic-bezier(.5,.04,.12,1)`, `SOFT cubic-bezier(.4,0,.2,1)`, and the input's arc: `ARC_X
cubic-bezier(.3,0,.15,1)` (x + width: eases out of rest, leads) and `ARC_Y cubic-bezier(.45,0,.15,1)` (y + height:
holds back, lands). The numbers live in `src/flow/timing.ts` (`T`). Tune within the spirit; keep the overlaps.

**Opacity and position never share a curve.** ENTER and EXIT are for positions (transform, blur) only. Every fade
is its own track on SOFT: on ENTER a piece is half there within a frame or two (a pop), on EXIT a fifth of it is
still there one frame before the end (a blink). So an arrival is two tracks on the element: `opacity` SOFT (300–360)
and `transform` ENTER.

### Phase A — let go (0–520). The user is still "on the dashboard"; it is just getting quiet.

| at | what | motion |
|---|---|---|
| 0 | input locks (read-only, its focus ring pinned); send arrow becomes AVA's sparkle, one slow swell until 520 (1 → .9 → 1) | 160 SOFT crossfade |
| 0–200 | "Would you like to" + idea dots | opacity → 0 (SOFT), y −6 (EXIT) |
| 40–320 | brand headline | opacity → 0 (SOFT), blur 0→6px, scale 1→.985 (EXIT) |
| 60–380 | sections below (projects, banners, course), staggered 30 | go **quiet**: opacity → .3, y +6 (SOFT), and hold there |
| 0–300 | sidebar contents (not its edge, not the logo) | go **quiet**: opacity → .3 (SOFT), and hold; the toggle beside the logo goes fully |
| 140–500 | matched words in the prompt | soft underline sweeps in, AVA colour, 40% (a transform per word, so it stays smooth while the project mounts) |
| 240–440 | decision chip grows out of the active dot | scale .6→1 (ENTER), opacity 0→1 (SOFT) |
| 400–520 | the logo steps aside (the project's title takes its place from 520) | opacity → 0 |

At 520 the screen still holds the dashboard's ghost (the sections and the left menu at 30%), the pill, the chip, the
dot field and the edge. Nothing is blank, and Esc plays all of it back from the quiet state.

The project is created and its screen is mounted **underneath, invisible**, at ~80ms (after the first frames of
Phase A are running on the compositor), so mounting cost is paid before anything of it must show. It is laid out by
the app grid exactly as it will be after the flow; the dashboard (same Sidebar and Home instances, frozen on the
address and state they had at Enter) is pinned above it until settle. If the project is not measured by 520 (a slow
machine), the clock waits at 520. Esc before 520 cancels: everything plays back (1.5×) to the dashboard, the project
that was being made is deleted (with its conversation, its takes and what its view kept in the browser), AVA closes
if it was opened for it, the prompt is intact and focused. The browser's Back at any time during the flow ends the
same way, at once (the address has already changed, so there is nothing to play back over). Both endings commit
twice on purpose: first what changes the app grid (AVA closing) while `flow-on` still holds transitions off, then
the flow lets go; in one commit the grid's own 260ms transition would run and jolt the hero.

While the flow runs the keyboard is the flow's: Esc cancels, and every other key waits (a second Enter or a key
repeat must not reach the field that already holds the caret; ⌘J, ⌘K and ⌘\ must not pull a panel out from under a
traveler). The browser keeps its own shortcuts.

### Phase B — assemble (520–1300). Travelers move; the workspace arrives through the dashboard's ghost.

| at | what | motion |
|---|---|---|
| 520–1240 | **input → destination input** | container transform on one arc: x + width lead (ARC_X, done by 1120), y + height follow (ARC_Y). It leaves rest gently (no launch at full speed) and has a single speed peak |
| 560–880 | the pill's own content (words, +) inside the traveler (Editor, Canvas) | opacity → 0, blur 2px; in the Playground the words never leave (see per view) |
| 520–1000 | the pink send button (Editor, Canvas) | lifted out of the pill's copy and pinned to the traveler's bottom-right corner, so the narrowing pill never wipes it; it rides onto the composer's own send button and dissolves into it 700–1000 |
| 700–1000 | the destination input's own content (Editor, Canvas) | fades into the traveler as the pill's goes (they cross: the traveler is never an empty box), pinned to the corner it ends in |
| 580–920 | the prompt as the first message bubble in AVA (Editor, Canvas) | opacity (SOFT), y +8→0 and blur 3→0 (TRAVEL). It crosses with the words fading in the pill: both are half there around 700 |
| 580–1180 | **chip → active tab** | one slow lift (about 28px a frame at its fastest), both axes home together. It sits *above* the input in the travelers' layer: where their paths cross it passes over the pill and is never lost |
| 520–1000 | **left edge** 248 → rail edge (Editor) / off (Canvas, Playground) | x translate, SOFT; in the Editor it also shortens to the rail's height. Its top end retracts under the header's line 520–600, so the hairline never crosses the title. It **closes the left menu**: the menu's ghost is clipped by it (paint only), so nothing of the menu is ever right of the line |
| 600–900 | **the dashboard's ghost** (sections below, left menu) | opacity .3 → 0, SOFT. By the time it is under .25 (about 660) the header and the stage are over .4 |
| 520–920 | header hairline; back + title (in the logo's place) | hairline scaleX 0→1 from left; title opacity (SOFT, 340), y +4→0 (ENTER) |
| 640–1020 | More, Share and AVA buttons | opacity, stagger 40 |
| 880–1300 | the switch's pill (880), then the other two tabs (960, 1000) | opacity; the decision is the first tab to exist, the others appear once the chip is within a few px of its slot, so it never sits on a visible neighbour |
| 540–1200 | the view's own stage (see per view) | opacity (SOFT, 300–360) + scale .975→1 (ENTER), stagger 60 |
| 1180 | swap: the real active tab shows, the chip goes | — |
| 1240 | swap: real destination input shows, traveler goes (pixel-identical); the caret has been in the right input since the project was measured | — |
| 1300 | settle: the dashboard unmounts, every track is removed, nothing on screen changes | — |
| 1300+ | the view responds (below) | post-arrival, not on the clock |

Why the workspace starts at 520–540 and the ghost only goes from 600: the first version let the dashboard leave by
about 380 and brought the workspace in from about 580. For 200ms only the pill and the chip were on screen: a dip to
black, which reads as fade out, fade in, exactly the page change this flow exists to avoid. The lab check for it
(every 40ms from 0 to settle, `__flow.state().opacity`): `max(below, sidebar) >= .25` or `max(stage, header) >= .4`.

**The first response is on the clock.** The largest area of the screen must not be empty while the dashboard
dissolves, so what the view answers with is made when the project mounts (undrawn) and arrives during Phase B: the
Canvas's six scenes from 620, the Playground's four pending takes from 760 (see per view). Only AVA's typed reply
and the takes resolving wait for settle.

### Per view

- **Editor** (`src/flow/arrive/editor.ts`; its own numbers are the `ED` table at the top of that file):
  - **The stage assembles from its centre outward, 540–1100.** Every piece arrives with opacity (SOFT, 360; the
    frame 300) and a .975→1 scale (ENTER), and the scale is taken about the centre of the whole composition, not
    about the piece: each one starts a few pixels nearer the middle and settles outward, so the stage is one object
    coming into focus where the input used to be. Nothing comes in from a side. Order: the frame at 540 (half there
    by 650, while the dashboard's ghost is still on screen; its two ghost frames start squarely behind it and fan
    out to where they rest, 580–1060, TRAVEL); the label and the title at 600, the line under them at 630; the
    three ways in at 660 (the middle one) and 720 (the two around it; in the one-column layout of a narrow stage,
    the ones above and below).
  - **Their footage.** If a video file was attached on the dashboard it is made the project's first cut
    (`actions.firstCut`, an object URL and the length read when it was attached) in the same task that mounts the
    project, so the stage that fades in is the normal player showing their footage as v1, with `v1` beside the title
    in the header. The player comes up 540–1060 with the same scale but on TRAVEL: a picture that large and bright
    on ENTER would be two thirds there in 60ms, a flash. Its transport follows at 660. Other attached media
    (pictures, sound, more clips) go onto the timeline 700ms after settle, the way a drop on the stage puts them
    there. A video whose length is not known in time goes that way too, and the stage makes it v1 itself.
  - **The edge uncovers the stage, 520–1000.** Left of the travelling edge is still the panel it belongs to (the
    left menu, becoming the tool rail); the stage lives to its right. A cover in the page's colour rides exactly
    with the edge (same distance, same curve, transform only), between the rail and the line, so a piece that
    reaches under the edge (the frame on a narrow window, a wide player) is uncovered as the edge retreats instead
    of the hairline crossing it. At 1440 with the blank stage nothing is under it. The left menu's ghost is drawn
    over this cover (a z-index step on the clock), so the cover never cuts the ghost off at 520.
  - **The tool rail's icons** fade in where they live, top to bottom, 720–1100 (200ms each, stagger 30), inside the
    panel the edge is closing; the edge lands on the rail's border at 1000.
  - **The timeline strip rises 8px last, 860–1300** (opacity SOFT 860–1220; with the timeline under it, should it
    ever be open at mount).
  - AVA's dock: its left hairline draws top→bottom 540–960, its header fades 560–840 (shared, `arrive/ava.ts`).
  - **After settle AVA says why and what next, in the prompt's own words**, in two short lines: "I opened the
    **Editor** because there’s footage to cut into a commercial. / Drop it on the stage and I’ll cut a first
    version." With their footage on the stage: "…because your footage is here: it’s on the stage as **v1**, ready
    to cut into a commercial. / Tell me the length and the feel, and I’ll cut a first version." With no footage
    word in the prompt the reason is the reader's (`analysis.reason`). Two chips, "Start from timeline" and
    "Describe the commercial" (the noun is the prompt's: reel, ad, promo…). The scripted engine does not know them
    (it reads "Start from timeline" as a request for a new project), so while the project is open a click on one
    is answered by the Editor's file: the first opens the timeline with the media panel beside it, the second puts
    the caret in AVA's composer; AVA says so in one line.
- **Canvas** (`src/flow/arrive/canvas.ts`; its own numbers are the `FIELD`, `CHROME` and `BOARD` tables at the top
  of that file):
  - **The dots never move.** The hero's dotted table (`.hm-bg`, a dot every 24px, soft at the edges) and the
    board's grid are the same kind of thing, so one becomes the other. When the project is measured (well before
    520) the board's camera is placed at 100%, with room for the storyboard that is about to be laid, and shifted
    by at most half a tile so its grid sits on the hero's lattice: every dot of the board is exactly where a dot of
    the hero is, or would be (`setCamera` on the kit's stage: no glide, in the DOM at once). It holds when the
    dashboard was scrolled.
  - **520–1000: the field grows to full bleed.** A copy of the board's grid (the same gradient, size and position)
    lies over the board in the travelers' layer, under every other traveler, cut into rings around the hero's
    centre along the hero's own soft ellipse. The rings' masks add up to 1 everywhere and they blend by addition
    (`plus-lighter`), so with every ring shown the copy is the grid, exactly. 520–800 the core ring comes in while
    `.hm-bg` goes out on the same curve (their opacities add up to 1 at every instant): where both have dots, a dot
    only changes from the hero's colour to the board's. 580–880 the ring along the hero's own edge follows, 700–1000
    the one beyond it, and the field spreads to the corners. Only opacity animates, and no dot is ever drawn twice
    or moved.
  - **The left edge uncovers what was behind the menu.** Left of the travelling edge nothing of the board shows
    before the edge has passed. The copy sits in a window that travels with the edge while the dots inside travel
    the other way (two transforms that cancel, so the dots stay put). The island carries a clip that follows the
    edge on the same window and curve. The island is not wiped in by the edge: it arrives after the edge has
    passed it (below).
  - **Dots and chrome.** The copy lies over the board, so where the island, the zoom pill, the search and Present
    will float it is cut out and kept as a patch of its own, and each patch fades out on exactly the curve its
    piece fades in on (the two opacities add up to 1). That is what the real grid looks like under a piece that is
    still arriving, so a dot is never drawn over chrome, and never missing before the chrome is there. The six
    scenes are patched the same way; a frame's fill lets 45% of the grid through, so its patch ends at .45, which is
    what the real grid shows under it. A patch is a layer the size of its piece (its grid and masks offset by its
    corner), not of the board.
  - **1000: the hand-over.** The board's real grid switches on (a step on `background-image`) and the copy goes.
    Same dots, same places, in dark and in light.
  - **The chrome.** The island fades up at its place, 860–1160, once the edge has passed it (opacity SOFT, scale
    .97→1 about its own centre on ENTER; no clip, it is never wiped in by the hairline). The zoom pill 800–1100, the
    search 840–1120, Present 880–1160. AVA's dock as in the Editor.
  - **The board's own content comes up with the field.** The title block 780–1180 (opacity SOFT, y +6→0 TRAVEL):
    the largest words of the view are not the last thing to appear. It prints the project's name only: the brief
    line is left empty when it would be the bare prompt, which is already AVA's first bubble beside it. The empty
    board's "Start this board" cards do not arrive at all: `CanvasView` holds them back while the flow is bringing
    the project in. They are back whenever the board is empty again.
  - **AVA lays out six scenes, on the clock (620–1270).** Frames named Scene 1…6, three across (a strip of six for
    9:16 work), in the project's aspect and sized so a row fits the board at 100%, each with a caption inside drawn
    from the prompt: Hook, The problem, Meet the *subject*, Proof it works, The offer, Call to action for an ad;
    Opening image … Closing image for a story; The question … What to do next for an explainer. The subject is
    what "it should be about". They are real board objects, added through the kit's stage in one undoable step
    when the project mounts (undrawn): kept in the browser, movable (a frame carries its caption), renamable,
    deletable, and made once (never again after settle, never on a reload). They land one every 70ms from 620,
    each from .96 (ENTER, about the frame's centre, the caption with it) with opacity over 300ms (SOFT), where the
    hero was, while the dashboard's ghost is still dissolving. The camera is already where it will stay: it does
    not move during the flow, and after it only when the scenes do not fit the board at 100% (then the kit's own
    Fit, 560ms in, over 720ms). Reduced motion and phones: the scenes are laid after settle and are simply there;
    on a phone the canvas is a list, the scenes go into the kit's storage and the list shows their captions.
  - **AVA says what it did.** "I opened this on the **Canvas** because you want to plan a storyboard. I’ve laid
    out six scenes to start, from the hook to the call to action. Rename a scene, ask me to draft images for a
    frame, or drag media in." (Without the word storyboard the reason is the reader's, `analysis.reason`.) Two
    chips: "Draft images for Scene 1", "Write a line for each scene"; they go to the scripted engine as typed.
- **Playground** (`src/flow/arrive/playground.ts`; its own numbers are the `P` and `A` tables at the top of that
  file). The pill and the console are the same object, so nothing inside the travelling shell is a crossfade of two
  pictures. Each piece is pinned to the corner of the shell it belongs to, and the shell's own growth does the rest:
  as it gets taller the words stay on its top edge and the controls on its bottom edge, so **the pill's one row
  opens into the console's two**.
  - **The words (top-left), 520–1120.** They are the console's own text from the first frame: its font, its size,
    its line, laid out where they will rest and carried back (a transform, SOFT) to exactly where the pill had
    them, 16/15 the size. At 520 they sit on the pill's glyphs (the face scales linearly, 0.002px over the line);
    at the end the transform is none and they *are* the console's text, so there is no hand-over, no second copy
    and nothing to re-wrap. Relative to the shell they only slide 43px left, into the place the + leaves as it
    drops. The underlines that explained the decision fade 520–720.
  - **A prompt the console wraps differently.** The text is cut into runs that share a line in the pill and a line
    in the console. Runs whose glyphs coincide once the pill's block is lined up on the console's first character
    (the whole first line; later lines when both break in the same place) ride as above. For the others the pill's
    version travels with the block and fades 520–720, and the console's version fades in 820–1060, once the shell
    is wide enough to hold it, in its own place in the same block (so it keeps its distance to the line that rode
    in): never both, and nothing changes its wrapping in view. A prompt long enough to scroll, or with a line cut
    by the field's edge, is clipped to the field as it goes from the pill's to the console's.
  - **+ → what is being made (bottom-left), 680–920.** The pill's + and the console's first control (the kind:
    stills or clips) share one centre and one size the whole way (the + shrinks 18→15 and drifts 3.5px onto it)
    while one fades into the other, SOFT. Its label follows at 820, then the other controls left to right (stagger
    40, 240 each), then the count and the credits beside the button from 880: the row fades in as the shell
    reaches its height.
  - **The pink button never leaves (bottom-right), 520–1000.** It is the console's generate button from the first
    frame, shown at the pill's size and place (44 → 38, SOFT); AVA's mark in it gives way to the arrow (out
    700–880, in 780–1000).
  - **The room.** The toolbar fades 580–920, what is on it left to right 620–1010 (stagger 30). The hero's dot
    field goes 520–900. The empty state is never drawn.
  - **The first takes, on the clock (760–1300).** When the project mounts, after everything above is measured and
    copied with the words in the field, the console sends the prompt the way it sends any prompt (its own submit:
    its model, its settings, its announcement), undrawn. The four pending takes come up 10px, 60ms apart from 760
    (opacity SOFT 360, the rise ENTER), in the wake of the input as it descends, shimmering; they resolve after
    settle. Sent once: nothing is sent again after settle. The real field is empty from then on, so it stays
    undrawn for the whole clock (at the height it had with the words in it) and a copy of the words, the echo,
    stands over it from the swap at 1240. The generate button in the traveler comes to rest 1000–1240 the way the
    real one now is (an empty console's button is dimmed), so the swap changes nothing.
  - **The console opens set to what the words ask for** (`firstTakes(prompt)`, read by `Console.tsx`): stills when
    the prompt says image, picture, photo or shot(s), otherwise clips; four takes. These are not saved as the
    person's console preferences unless they change a setting themselves.
  - **After settle the words leave the console.** They stay for 120ms, then lift 6px and fade (240, SOFT); the
    placeholder and the caret come back 240–500. A prompt of several lines: the console returns to one line
    320–600, after the words have gone, and the placeholder follows at 480. Nothing is left behind. (If nothing
    could be sent while the flow ran, the prompt is sent now and the takes fade up the old way.)
  - Reduced motion and phones: the prompt is sent while the Playground is still invisible, so the crossfade brings
    in the grid with its takes; the empty state does not flash there either.

What exists today: the engine, the shared travelers, AVA's arrival, and a working baseline arrival per view
(`src/flow/arrive/*`). The Editor's arrival is built in full (footage-as-v1 included). The Canvas's arrival is built in
full (the dot field becoming the grid, the storyboard). The Playground's arrival is built in full
(the console assembled from its own pieces, the first takes).

## Rules (reviewers check these)

1. No blank frame and no cut: outgoing and incoming overlap by ≥150ms; at any instant most of the screen is stable.
   Never a dip: at every 40ms step `max(below, sidebar) >= .25` or `max(stage, header) >= .4`. The middle of the
   screen is never empty: each view's first response arrives during Phase B.
2. The background colour never changes or flashes.
3. A shared element is one object: continuous position, size, radius and border; never visible twice; the swap to
   the real element moves nothing (≤0.5px, same computed colours).
4. Big surfaces animate only opacity, transform and filter. Layout properties animate only on the small travelers.
5. Every visual step is on the seekable clock (`FlowTimeline`), so it can be slowed, paused and scrubbed.
6. Interruptible before 520 (Esc); the browser's Back ends it the same way at any time; no other key reaches
   the app while it runs. `prefers-reduced-motion`: a 200ms crossfade, no travel. Phones (≤760px): a
   short crossfade with an 8px rise; AVA is a sheet there, so nothing travels.
7. After settle nothing is left behind: no attributes, clones, inline styles or running animations; the destination
   is fully interactive; a second run from the dashboard is identical to the first.
8. On brand: the platform's flat surfaces and hairlines; pink only where it already is. No glass, no glow (the
   traveler's shadows are matched by role in `morph.ts`: ring to ring, drop to drop, so a focus ring never blurs
   into a drop shadow on the way).

## Code map

- `src/flow/intent.ts` — the reader above.
- `src/flow/timeline.ts` — `FlowTimeline`: a registry of Web Animations on one clock: `add(el, keyframes, { at,
  duration, easing })`, `from` / `to` (to or from the element's own style), `step` / `show` / `hide` / `between`
  (exact switches), `clear(el)`, `play()`, `pause()`, `seek(ms)`, `peek(ms, fn)`, `cue(at, fn)`, `rate`, `duration`,
  `finished`, `cancel()`.
- `src/flow/morph.ts` — container transform between two elements (shell interpolates geometry, radius, border,
  background, shadow; a baked copy of the source fades out as a baked copy of the destination fades in), plus
  `bake(el)` (a static copy with computed styles inline) and `textMirror(textarea)`.
- `src/flow/flow.ts` — the orchestrator and its store (`useFlow()`): phases `idle → letgo → assemble → settled`;
  `startFlow()`; the shared travelers (input, chip, edge, header); `ArriveCtx`; the motion lab.
- `src/flow/arrive/{editor,canvas,playground}.ts` — each view's incoming tracks and what it does after settle.
  `src/flow/arrive/ava.ts` — AVA's arrival, shared by Editor and Canvas.
- `src/flow/timing.ts`, `src/flow/flow.css` — the numbers above and the few styles the flow needs.
- Hooks in the app: `src/app/App.tsx` (the two layers: keys `page` / `prj` on `<main>`, `FrozenLocation` +
  `FrozenState` around the dashboard, classes `flow-on` / `flow-layered` on `.app`), `src/screens/home/Composer.tsx`
  (`submit()` → `startFlow`, the field locks, AVA's mark inside the send button), `src/app/router.tsx`
  (`FrozenLocation`, `getLocation`, `onNavigate`), `src/data/store.ts` (`FrozenState`), `src/ava/engine.ts`
  (`avaReply`: AVA speaks first, typed out), `src/screens/project/playground/Console.tsx` (`flowSeed`: the console
  starts with the prompt; `firstTakes`: and set to make what it asks for).
- For the Canvas: `src/screens/project/canvas/boardPort.ts` (the open project board, for code outside React:
  `boardOf(projectId)` is its kit stage, `onBoardLaid` / `boardLaid` say that something outside has put things on
  it, `BOARD_Y` is where a project's content starts), `CanvasView.tsx` (registers its stage; holds the empty
  board's cards back while the flow brings the project in), `CanvasList.tsx` (re-reads the board when it was laid),
  and two additions to the kit's stage handle in `src/canvaskit/CanvasStage.tsx`: `setCamera(cam)` and a glide
  length, `fit({ ms })` / `flyTo(rect, { ms })`.

## Contract for the view files (`src/flow/arrive/*.ts`)

Each exports `arrive(ctx: ArriveCtx)`. It runs once, synchronously, when the project is mounted and measured (well
before 520; with the lab's `hold`, at 0), after the shared code has put its tracks on the clock.

- `ctx.tl` is the clock. Arrivals: `tl.from(el, { opacity: 0, transform: … }, { at, duration, easing })` animates
  from those values **to the element's own style**, so the last frame is the natural DOM and settle changes nothing.
  Departures: `tl.to(el, …)`. Explicit keyframes: `tl.add`. Exact switches: `tl.step(el, prop, a, b, at)`,
  `tl.show(el, at)`, `tl.hide(el, at)`, `tl.between(el, a, b)`. `ctx.stagger(els, props, { at, duration, stagger })`
  is `from` in a row. `ctx.T` / `ctx.E` are the timing table and easings.
- **Opacity on SOFT, position on ENTER, as two tracks**: `tl.from(el, { opacity: 0 }, { at, duration: 300–360,
  easing: E.SOFT })` and `tl.from(el, { transform: … }, { at, duration, easing: E.ENTER })`. Never one track with
  both on ENTER or EXIT.
- **One track per property per element.** Every track fills both ways, so a second track on the same property of
  the same element does not chain: the later one wins for the whole clock. Use one track with keyframe offsets,
  animate a parent or child, or `tl.clear(el)` to replace what shared code put on an element.
- Everything inside the project is hidden (visibility) until 520 by a track on `ctx.root` (`.prj`), and on
  `ctx.dock` when the dock is new. From 520 on, anything of yours without a track is simply there: give every
  visible piece of the view a `from` track (the baselines cover today's DOM).
- CSS entrances and transitions inside the project are jumped to their end when it mounts (`finishCss`); loops are
  left alone. The flow's tracks are the only motion. Do not add `animation: none` overrides: removing them at settle
  restarts the CSS animation.
- What shared code has already done, and where it is: `ctx.travelers.input` (the morph handle: `shell`, `src`,
  `dst`, `words`, `from`, `to`), `ctx.travelers.chip`, `ctx.travelers.edge`; `ctx.dest.input` (AVA's `.av-comp`, or
  the Playground's `.pg-con`), `ctx.dest.field` (its textarea, already focused), `ctx.dest.tab`, `ctx.dest.rail`
  (the Editor's `.vv > .ad`, whose right border the edge becomes). The destination input is chosen per view in the
  `VIEWS` table at the top of `flow.ts`.
- The dashboard is still mounted (and frozen) until settle: `ctx.dash` has its elements (`pill`, `field`, `stage`,
  `bg` = the hero's dot field, `logo`, `sidebar`, `main`) and `ctx.dash.geo` their boxes at Enter. Shared code
  leaves `dash.bg` alone: every view decides how the dot field goes.
- Travelers of your own go in `ctx.layer` (fixed, above everything, removed at settle): `ctx.morph(src, dst, opts)`
  for a container transform, `ctx.bake(el)` for a static copy, `ctx.line(box, color)` for a hairline that draws in
  where a real border will be (pair it with `tl.step(el, 'borderLeftColor', 'transparent', color, at)`).
- `ctx.after(fn)` runs once the flow has settled (not on the clock): AVA's reply, takes, frames on the board. It
  also runs in the simple variants (`ctx.mode` is `'reduced'` or `'phone'`), where the tracks you add are ignored.
- AVA (Editor, Canvas): call `arriveAva(ctx, { reply, suggestions })`. The prompt is already a real message in the
  project's thread (`ctx.thread`, `ctx.messageId`); the reply is typed out after settle by `avaReply`.
- `ctx.files` carries `{ id, name, type }` only: the dashboard's composer does not keep the File. Until it does, the
  Editor's file notes the Files as they are attached (capture-phase `change` and `drop` listeners on `.hm-comp`,
  under the composer's own id) and reads a video's length then, so the first cut can be made the moment the project
  mounts. If the composer starts passing the File (a `file` field on `FlowFile`), `editor.ts` reads that first and
  the listeners can go.
- Leave nothing behind: no attributes, inline styles or elements outside `ctx.layer`. Everything on the clock is
  cancelled at settle; anything you start in `after()` is yours to finish.

## Motion lab (for watching it closely)

- Hold **⌥ Option** while pressing Enter: quarter speed. `?slow=8` in the address bar: eighth speed for the session.
- Console, `window.__flow`:
  - `await __flow.run(prompt, { hold: true })` types the prompt into the dashboard's field, sends it, mounts
    everything and stays paused at 0 (`{ slow: 4 }` plays at quarter speed; `{ view: 'canvas' }` forces a view).
    It resolves with `state()` once Phase B is built.
  - `__flow.seek(ms)` shows any instant (and pauses); `__flow.resume()` plays on and settles at the end;
    `__flow.settle()` jumps to the end and settles now; `__flow.cancel()` is Esc; `__flow.duration` is 1300.
  - `__flow.state()` returns `phase`, `t`, `view`, `projectId`, `analysis`, the traveler rectangles (`travelers.input
    / chip / edge`, null when not drawn), the destination rectangles (`dest.input / tab / edge`), the computed look
    of the traveler and of the destination input (`look`), what is drawn of the real elements (`shown`), the drawn
    opacity of the hero headline, the sections below, the sidebar, the logo, the dot field, the project header, the
    tabs, the stage, AVA's dock and the bubble (`opacity`), where focus is (`focus`), and what is left over
    (`left`: flow attributes, layers, classes, `document.getAnimations().length`).
  - Starting a run over a held one, or `cleanup()`, also closes AVA if the dropped run had opened it, so the next
    run starts from the plain dashboard.
  - `__flow.cleanup()` deletes the projects debug runs created (ids are kept in `localStorage['aivideo.flow.debug']`,
    so it works from any tab).
- The lab does not need frames to be drawn: with the tab hidden, `seek` + `state` still tell the truth. A flow that
  cannot reach its end (a tab that stops drawing) is taken there by a watchdog, so the app is never left locked.
