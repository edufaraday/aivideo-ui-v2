# AIVideo — redesign

## The idea in one line

**Claude makes the video. AIVideo is where the video gets decided.**

People now generate and edit with Claude on their own computers. Editing is becoming a commodity; what is not a
commodity is the loop around a draft: a studio shows a cut, a client team reacts at exact moments, and those reactions
become the next cut. AIVideo owns that loop and makes every part of it readable by Claude.

```
   Claude (on your computer) ──draft──▶  AIVideo: a version you can play
            ▲                                   │
            │                         clients and team leave notes
            │                         pinned to a moment (and a drawing)
            └──── notes, handed to Claude ◀─────┘
                  (one button, or Claude reads them over MCP)
```

Everything in the product serves one of three verbs: **look**, **say**, **hand off**.

## The room: the interface, redrawn (December, third pass)

The workflows in the next section stay. What changed is everything a person sees in the first seconds. The old
frame (a left menu, a marker headline, lists and panels) is gone, and so is most of the text. Where a later section
of this file still describes that frame, this one wins.

**One room.** A dark room with nothing on its walls. There is no sidebar. A strip at the top holds the mark,
Projects, Library, search and you; it has no background and no border. The work fills everything else.

**One Line.** One field at the foot of every screen. It talks to AVA. While a video is on screen it is the note
field at that moment, with a small switch between a note and AVA. On Home it rests in the middle of the page, and
when a project opens it glides down to its place. Everything else on a screen appears when it is called and leaves
after.

**AVA answers above the Line.** While she works, one line says what she is doing. When she is done, a small card
holds her answer, one or two next steps and a way into the whole conversation (⌘J). The conversation never opens by
itself: the work is what is on screen, so what AVA did to it can be seen. One thing sits above the Line at a time.

**A project is three frames.** Paper (Doc), wall (Canvas), screen (Editor), side by side. Three small live
pictures at the top centre switch between them and the room slides. The same three pictures under Home's field
start a project in that frame, blank or holding what is in the field.

**Home shows the thing itself.** A greeting, the Line, then "For you": the frame with its notes pinned along it,
the page with the line marked, the board with its directions. One line under each says what is asked, and there is
one card per piece of work. Recent projects follow. Nothing else.

**Paper.** The Doc is a warm sheet in the dark room with a serif title and nothing around it. The review link's
brief is the same sheet.

**The screen.** Watching is the film, the notes beside it and the Line. Edit (E) brings the tools; the timeline
stays closed until asked for. An Editor with nothing cut is one frame, in the shape of the footage, that asks for
footage, with the task and its brief on one line under it.

**The caret follows you.** Home opens with the caret in the Line, and a letter typed anywhere on Home is a word
for it. Choosing a note or AVA on the switch, or giving a name on a review link, leaves the caret in the field
that follows, so the next key is a word and never a shortcut of the player.

**Names and shapes.** A project started from a sentence takes its opening clause as its title, and the page
starts after it: a page never says its title twice. A project started from footage takes the footage's shape.

**Kept from the previous version, on purpose.** The Canvas with its pink + and Media Panel, the Library as
canvases of typed things, the review link, the timeline closed by default, one pink action per screen. Approve
stays switched off.

## December round: built from the workflows

This round started from eight people opening the product, not from screens. The previous version stays the base;
each change below removes a step, a decision or a place someone had to go.

**The eight walks every change is tested against.** A strategist starts a brief at once. A Doc, instantly. A designer
with a task starts exploring. A marketer drops raw client footage, gives context and assigns an editor. The editor
reads the brief, has the footage and starts. A teammate watches the latest render and leaves a note without seeing an
editing interface. A client reviews by link. Someone creates alone.

**Three views: Doc, Canvas, Editor. The Playground is gone.** Its prompt box already lived at the foot of the Media
Panel; what it makes now lands on the Canvas, where it can be compared, arranged and sent on. `/p/:id/doc` is new;
`/p/:id/playground` redirects to the Canvas.

**Start.** One field on Home starts everything. Enter asks AVA, who picks the view. Doc, Canvas or Editor under the
field open a project in that view at once, blank or holding what is in the field. Files dropped anywhere on Home
travel with it. A name in the sentence ("@Marco by Friday") makes that sentence his task, with its day. There is no
"create project" step: Doc under the field is a blank page with the caret in its title.

**The Doc.** A sheet of text. Tools appear when called and leave after: "/" on an empty line, a selection, "@". A line
becomes a task when it gets a name and a day. A line takes a note the way a moment of a video does. The page keeps its
own history when someone else, or another day, changes it.

**For you.** Home shows what is waiting for this person: their tasks, new notes on their work, versions to watch.
One card each, one click to the place where the work happens. Nothing else is a notification.

**A project opens on the work.** A task opens the view it is done in. The Editor opens on the player and the notes;
Edit (E) adds the media panel and the timeline, remembered per person and project. The timeline is closed by default.
A project with footage and no cut opens ready to cut, with the task, the brief and the footage in reach.

**The Canvas.** Takes asked for while the board is open land on it: a shimmering place first, then the picture, in
rows, beside what they were made from. A picture on the board has two verbs of its own: back into the prompt as a
reference, or on to the timeline. The person's own task sits at the top of the screen, readable at any zoom.

**The Library is things with a name and a job.** A character is cast, a voice speaks, a product is placed, a style is
applied, a skill runs. So it is reached the way a person is: "@" wherever someone writes. Home and the prompt box take
the thing as a reference and keep its name in the sentence; the Doc keeps it as a name that shows its face when pointed
at. What a project names comes first in that project's "@" and shows in its media. Keep in the Library (right-click a
picture on the board, or the media tile's menu) turns something that worked into a thing with a name, for the team or
only for you. Everyone has a library of their own beside the shared ones.

**Personal until shared.** A project someone started alone is theirs: nobody else sees it until a second person is
on it (a name on a task). There are no avatars, assignees or people lists on a project with one person.

**The review link is the previous version's.** The brief joins it at `/share/:id/brief`: read only, without the
studio's tasks, with notes on a line; a guest is asked for a name once. Share from the Doc copies that link; from
anywhere else it is the video link as before. Approve stays switched off, as it was.

## Principles (Rams / Ive, applied)

1. **The work is the interface.** Video, frames and images are the loudest things on screen. Chrome is quiet, flat,
   and goes away when not needed (the timeline and the media panel collapse; there is no sidebar).
2. **One accent, used for one thing.** Pink `#FF236D` marks the single primary action on a screen and the playhead.
   Nothing else is pink. Yellow `#FBE18B` marks moments people talked about (note markers). Periwinkle `#8F99CB`
   marks Claude. Everything else is greyscale.
3. **One way to do each thing.** One composer, one notes panel, one share dialog, one handoff to Claude.
4. **Same page, different permissions.** A client's review link and the studio's editor are the same screen. The
   client sees less. Nobody has to learn two products.
5. **State lives in the URL.** `/p/money-lesson?v=3&t=42.1&note=n4` opens the exact version, moment and note.
   People and Claude can both share and follow that link.
6. **Nouns are few and stable:** Workspace (a client) · Project · Version · Note · Library item · Direction.
   Each has an ID Claude can use with the AIVideo MCP (`get_context`, `list_comments`, `create_library_reference`…).
7. **Honest status.** Status is derived from what happened (a client left notes → *Changes requested*), not picked
   from a dropdown.

## Visual system

Combines AIVideo's palette with the AIVideo Brain's restraint.

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--bg` | `#0A0A0B` | `#FFFFFF` | the room |
| `--surface` | `#17171A` | `#F5F5F7` | cards, panels |
| `--surface-2` | `#212125` | `#ECECF0` | hover, wells, inputs |
| `--line` | `rgb(255 255 255/.07)` | `#E8E8ED` | hairlines |
| `--ink` | `#F6F5F2` | `#000000` | text |
| `--ink-2` | `#D9D8D4` | `#1D1D1F` | secondary text that must stay readable |
| `--mute` | `#8D8D92` | `#6E6E73` | metadata |
| `--faint` | `#5A5A5F` | `#A1A1A6` | placeholders, disabled |
| `--pink` | `#FF236D` | `#FF236D` | primary action, playhead, focus ring |
| `--pink-2` | `#FF75B3` | `#E01E5F` | pink text on dark/light |
| `--yellow` | `#FBE18B` | `#F2C94C` | note markers, "needs you" |
| `--claude` | `#8F99CB` | `#5B66A3` | anything Claude did or will do |
| `--ava` | `#FF75B3` | `#D6338A` | AVA, the in-app copilot |
| `--paper` | `#F4F1EA` | `#FFFFFF` | the Doc's sheet |
| `--glass` | `rgb(24 24 27/.72)` | white at .86 | the Line and what floats above the work |

Type
- **DM Sans** (Brain) for all UI. 13px metadata, 14px body, 15px list titles, 600 weight for names.
- **Newsreader** (stand‑in for AIVideo's Reckless) for the greeting, page titles and the title on the paper. Light, large, tight.
- **AIVideo** (the brand's own hand-lettered face) for the mark only. Never for reading text.
- **JetBrains Mono** for timecodes and IDs.
- Section labels: 11px, 600, uppercase, `letter-spacing:.08em`, `--mute` (AIVideo's "PROJECTS" label, quieter).

Shape: pills for every button and chip (both brands do this). Media radius 12px, cards 16px, panels 20px.
Icons: 1.7px line icons, 18px. Motion: 180–320ms, `cubic-bezier(.25,.1,.25,1)`; springs only for toggles.
Glass: only what floats above the work is glass (the Line, AVA's answer, menus): `backdrop-filter: blur(28px)
saturate(1.6)`. The strips at the top have no background at all.

## Information architecture

```
The strip (top of the room)      Screens
──────────────────────────────   ──────────────────────────────────────────────────────
AIVIDEO.COM (Home)               /                          Home
Projects                         /projects                  All projects
Library                          /p/:id?tl=&v=&t=&note=     Editor (the film and its notes; E for the tools)
⌕ Search                ⌘K       /p/:id/doc                 Doc (the brief, tasks, notes on a line)
(E) you: view as, appearance     /p/:id/canvas              Canvas
                                 /p/:id/present             Present (directions, client-facing)
In a project the strip is        /library                   The last library opened
‹ back · title · version         /library/:id               A library: a canvas of sections
[Doc] [Canvas] [Editor]          /library/:id/item/:item    An item (voice studio, skill editor…)
⋯ · Edit · Share                 /share/:shareId            Review link: the videos, as cards
                                 /share/:shareId/brief      The brief, to read and note
The Line (foot of every screen)  /share/:shareId/:tl        One video, with comments
✦ AVA                   ⌘J       /more                      Apps and tutorials
```

The workspace is the client. Studio people switch between clients; client people only ever see their own.

## 1 · Home and navigation

- Home is a greeting and the Line. Enter asks AVA, who picks the frame the work starts in; Doc, Canvas or Editor
  under the field open that frame at once. Files dropped anywhere on the page travel with the message.
- Below: **For you** (what waits for this person, shown as the thing itself) and **Recent**. Nothing else.
- There is no sidebar. Projects, Library and search are in the strip; pinned and recent projects are in ⌘K.
- The account menu holds "View as" (the five people of the demo and a guest), the appearance and a reset.

## 2 · Library — comparison and choice

What people do in the Library: **drop in** a logo, a product shot or a voice sample; **make** things right there (design a
voice, write a skill); find something fast; see a brand's look at a glance; and let the team, AVA and Claude use it.

| | A. Typed shelves | B. Free canvas | C. Shelves + Board view (round 1) | **E. One canvas in typed zones (round 2)** |
|---|---|---|---|---|
| Drop anything in | OK — needs an Add flow | Strong — drop anywhere | OK — two places to drop | **Strong** — drop on a zone, or anywhere and AVA suggests the type |
| Make things in place (voices, skills) | OK — opens a separate editor | Weak — tools don't fit on stickies | OK — opens a sheet | **Strong** — the card you create opens as its own editor on the canvas |
| Understand on day one | Strong | Weak — "where do I put it?" | Strong | **Strong** — zones are labelled; items arrange themselves |
| See the brand at a glance | OK | Strong | Strong (Board) | **Strong** |
| Find a thing fast | Strong | Weak | Strong | **Strong** — search fades the rest and frames the matches |
| Claude and AVA read it reliably | Strong | Weak — meaning is spatial | Strong | **Strong** — the zone *is* the type; move it, and the type changes |
| Stays tidy at 300 items | Strong | Weak | Strong | **Strong** — no free positioning inside zones |
| Works on a phone | Strong | Weak | OK | **Strong** — zones become rows; + opens camera, mic or files |

**Choice: E.** Round 1 chose shelves with a Board view (C). It was correct about types, but it didn't feel like one place
where you can throw things in and make things. The Library is now **one workspace**: a calm canvas with a zone per kind,
a create dock (+ Voice, + Character, + Product, + Style, + Skill, Upload), and a drop layer everywhere. Items arrange
themselves inside their zone, so it never becomes a messy board, and the type stays explicit for AVA and Claude.

**Round 3: libraries are canvases made of sections.** The framed zones worked, so they became the building block. A
library now looks and behaves like a project canvas (dot grid, the floating island on the left, zoom), and you build it
from **sections**: preset ones (Characters, Voices, Products, Styles, Brand, Skills) that give new things their kind, or
custom ones that hold anything. *Add library section* lives on the island. A workspace can have **several libraries**
(a brand kit, holiday references, a cast for one campaign), switched from the canvas title.

## 3 · Studio and client teams

- **Workspaces are clients.** Studio members see every client they work with; client members see their workspace.
  Guests see only what a link shares.
- **Concepts live in projects, not Drive folders.** A concept project's Canvas holds *Directions* (V1…V7). The studio
  works on the Canvas; the client opens **Present**, one direction per page, and can *Choose this direction*, like
  or comment. The choice is recorded and visible to Claude.
- **Visibility on notes:** *Everyone* or *Studio only*, chosen in the composer. Client never sees studio-only notes.
- **Status is derived:** Concept → In progress → In review → Changes requested → Approved. The client sees it as
  "Ready for your review"; the studio as "Waiting on Greenlight".
- **Roles shape actions, not layouts:** studio sees *Send to Claude*, *Display timeline*, assets; client sees
  *Approve v3*; guest sees notes only. Use *View as* in the account menu to see each.

## 4 · Video view (editor + review in one)

```
┌ ‹ Money lesson · v3 ▾                  Video | Canvas        (E)(L)✳   Share   Approve ┐
│▸ │                                                   │ NOTES  Open 5 · All          │
│A │                ┌─────────┐                        │ (L) Laura · Greenlight  0:03  │
│s │                │  video  │                        │   Can the hook land faster?  │
│s │                │  9:16   │                        │   ✳ With Claude              │
│e │                └─────────┘                        │ (M) Maya · Greenlight   0:11  │
│t │  ▶ 0:42.1 / 1:31.9  ──●───◆──◆────◆─────◆──       │   …                          │
│s │              [ Display timeline ⌃ ]                │ ┌──────────────────────────┐ │
│  │                                                   │ │ Note at 0:42 ✎ · Everyone │ │
└──┴───────────────────────────────────────────────────┴─└──────────────────────────┘─┘
```

- Opens on the **player**. Notes are yellow diamonds on the scrubber; ranges are bars.
- **Display timeline** reveals tracks under the player. Note flags sit on the same ruler, so a note and the clip it
  is about line up vertically. Hidden by default; the choice is remembered per person.
- **Assets** collapsed to a 48px rail (as in Canvas). Inside: *Media* and *Generate* (the old Playground console).
- **Notes panel** replaces both the copilot chat and the annotations list: one time‑ordered conversation about the
  video. Claude's work appears inline as replies ("Shortened the hook 6.0 → 3.2 s · Fixed in v3").
- **Draw** on the frame to annotate (Frame.io‑style). Drawings show over the video at their moment.
- **Hand off to Claude:** *Send to Claude* on a note (or many) fills the Claude tray → *Open in Claude Code* /
  *Claude* / *Copy*. The message names the project, version, and note IDs so Claude can call `list_comments` and
  `render_frame` itself. When Claude delivers the next version, the notes it addressed show *Fixed in v4*.
- **Review link** (`/share/:id`) is this screen without the sidebar, assets, timeline or Claude tray.

## AVA and Claude: two different things

- **AVA** is the copilot inside AIVideo. It's always one keystroke away (⌘J, the sidebar, the top bar, the AVA tab on
  phones) and opens as a dock beside whatever you're doing. It reads notes, generates in the Playground, edits the cut,
  answers "what needs me?", and shows each step it takes. Light pink is AVA's colour.
- **Claude Code** is on your computer. You **hand off** work to it, open notes or a new brief, and the next version
  comes back into AIVideo for review. The dark tray at the bottom is that handoff, and nothing else. Periwinkle is
  Claude's colour.
- Round 1 put "Copy for Claude" on every page. It was unclear, so it's gone. Agents still get `/llms.txt`.

## Project views

Doc (say what it is for) · Canvas (explore and generate) · Editor (watch it, note it, cut it).
Clients see the review view and, for concepts, Directions (Present).

**Editor vs Preview (round 3).** The Editor is for making: the media panel on the left, the player and timeline in the
middle, and **AVA as the only panel on the right**. Notes don't take a panel there; they live on the scrubber and in the
timeline's Notes lane and open as small cards when clicked. **Preview** (the review link) is for deciding: the player
with the **comments panel** on the right, and no AVA. The studio opens Preview from the top bar to see exactly what the
client sees.

**Media panel.** The left panel has tabs (Media, Text, Captions, Transitions, Effects, Audio). The prompt box sits at the
bottom of the Media tab, so what you ask for appears right above it, ready to drag onto the timeline.

**Several videos per project.** A project can hold several timelines (a main cut and cut-downs, one per speaker, Ad 1–4).
Each has its own versions and is reviewed and approved on its own. When more than one is shared, the review link opens
on a page of video cards, like a shared Drive folder; each card opens that video's preview.

**Formats.** Any project can be saved as a format (name, category, what makes it work). Formats sit on Home; *Use
template* starts a new project from one.

## Phones

What people do from a phone: see what needs them, watch a cut, leave a note at a moment (drawing with a finger), reply,
approve, choose a direction, ask AVA, drop a photo or record a voice into the Library. The sidebar becomes a tab bar
(Home, Projects, Library, AVA). Inside a project the work takes the whole screen. Dialogs rise from the bottom. The
timeline, the assets drawer and the free canvas stay on desktop.

## Built for Claude

- `llms.txt` at the root describes every route, object and its MCP equivalent.
- Every object has a stable ID shown in its ⋯ menu (*Copy ID*) and a deep link.
- Semantic HTML: landmarks, real buttons and links, `aria-label`s, `data-id` on cards. Agents driving a browser find
  things by name.
- `/claude` shows connected Claude sessions, what Claude may do (generate, resolve notes; never share externally),
  and the MCP address.
