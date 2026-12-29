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

## Ads run from a conversation (December: Meta Ads)

The brief: the whole life of a paid ad (make the creatives, launch, test every one, stop the weak, scale the
winners) through a conversation, reached from Chats and from Library folders, with no new interface to learn. So
there is no ads page, no dashboard and no new word in the navigation. **A campaign is a Library folder with numbers
on it**: every video in the folder is one ad, and the conversation is where it is decided.

- **One card, in the conversation** (`ava/AdCard.tsx`, `adcard.css`; the part is `{ k: 'campaign' }`). The same
  anatomy in three states: the folder's name, three figures, the creatives as a sheet of frames with what a result
  costs under each, one sentence and one button. Before launch the sentence is the plan, and its terms are
  pressable ("Test 6 creatives for 7 days at $60 a day, counting sign-ups"); while it runs the sentence is the one
  change to make today ("Stop these two. Their $20 a day goes to the winner. The total stays $60 a day.") with
  Apply; when it ends the sentence is who won and what that taught. A conversation shows a campaign once: an earlier
  card folds to the line it said. Pressing a creative opens the ad as it will run, with its numbers, the reason for
  its verdict, and its words, which can be rewritten in place until launch.
- **The same thing on the folder** (`screens/library/ads.tsx`). One pill in the folder's line ("Day 4 of 7 · $193
  spent", a dot when a decision waits) opens the campaign's conversation beside the folder; each creative's tile
  carries its cost and its standing. Selecting videos offers "Test on Meta" in the selection bar. Nothing else is
  added to the page.
- **What AVA knows, so nobody has to** (`data/ads.ts`). The plan is sized from what a result usually costs in this
  account; each creative runs with its own money so the comparison is fair; nothing is judged before it has spent
  twice a usual result; a weak one is stopped and its money moves to the winners with the total unchanged; after a
  change AVA waits two days; a product that is a financial product is declared as one. Every verdict gives its
  reason from the video (who watched past three seconds, who stayed), not only from the money.
- **Permission is one sentence, asked once** (`screens/context/Sources.tsx`). "AVA may launch and change ads, up to
  $100 a day" lives on the Meta source in Context. Nothing is spent before Launch, the card says the most a plan can
  spend, a change can be undone until the next day's results, and "Manage it for me" lets AVA make each day's
  change inside that limit and say what it did.
- **It joins the rest**: a finished test writes what it taught into the organization's Context; "What needs me
  today?" names a campaign with a change waiting; creatives AVA made are the conversation's Outputs and live in a
  folder like any others. From a chat: "Make Meta ads for Family Hub and test them."
- **Sample account**: the prototype talks to no ad account. The numbers come from `data/ads.ts`, and a marked
  control ("Sample account · Next day") moves a campaign through its days. `data/adsSeed.ts` seeds one campaign on
  day 4 of 7 and one folder ready to launch.

## A mind you can read, and a place to start (December, eleventh pass)

The brief: eight parts, three of them to be invented rather than tidied (Context, widgets, the console on Home), and
one rule over all of them: more intelligence on screen, less interface. What ties the round together is that the
product now says what it knows. A number is never shown from a source nobody connected, a count beside a door is
the count behind it, and whatever is asked "which one?" can be searched.

- **The console** (`screens/home/Composer.tsx`, `home/glyphs.tsx`, `home/starts.ts`). At rest one quiet slab of
  glass under the greeting; it is not focused on arrival, so that stepping up to it is an event: light comes up
  behind it from where it was touched, the rest of Home steps back, and under it stand a few sentences written from
  this person's own work. The place the words will open (a conversation, the Doc, the Canvas, the Editor) sits
  inside the console and follows the sentence while it is typed; a press pins it. "@Marco by Friday" gives the work
  away in the same sentence.
- **"/" reaches anything that exists** (`ui/RefPicker.tsx`, `data/refs.ts`). One small window wherever the product
  asks "which one?": projects, boards, Library things, conversations, folders. The caret is in its field the moment
  it opens, Tab narrows by kind, the arrows walk, and what they stand on shows its picture and where it lives.
  What is picked lies on the console's tray and lights up where its name stands in the sentence. Every other
  list that chooses a thing is searched the same way (a menu grows a field past eight lines).
- **Context is the mind behind the work** (`screens/context/Brain.tsx`, `BrainTabs.tsx`, `model.ts`). One window
  at three levels. The scope is drawn as shells one inside the other: the organization holds the folder, the
  folder holds the project; a lit shell feeds what is on screen and a press goes there. Overview is what AVA keeps
  in mind, a few lines under the sentence that leads them, each woven by a thread to the source it came from
  (comments, renders, conversations, referenced projects, rules, documents, integrations), and under them what is
  not known yet with the one press that would change it. Rules is what people said, here and in every level
  around; Memory what was learned from the work; Sources what is read; Integrations what is connected. One search
  finds anything, at any level. A door to this window (a folder's chip, a project's menu) carries the number the
  window opens with.
- **The organization has a context of its own** (`context/OrgContext.tsx`, `shell/OrgSettings.tsx`). A page, reached
  from the account menu, which now holds only what an account needs (Organization context, Organization settings,
  what is new, terms, privacy, log out; Discord and the FAQ are gone). Going into a folder or a project from there
  stays in the page.
- **Integrations are connected once, for everyone** (`data/integrations.ts`). GitHub, Meta Ads, WhatsApp and the
  rest are cards that say in a line what AVA would know; a press connects one. Anything that needs a source asks
  here first: a widget, a line of context and an answer of AVA's all say what they are missing and offer to
  connect it. There is no backend, so connecting is a press and what follows is sample data.
- **A widget is made from a sentence** (`home/widgets/generate.ts`, `Maker.tsx`). The sentence is read into what
  is counted, what it stands next to, over how long, in which form and at which size; the widget takes shape under
  the field at its real size, and what was understood stands as chips that can be changed with a press. The form
  is the platform's, by seven rules written at the head of `generate.ts`: five forms, two numbers at most and never
  on one axis, thirty marks at most, one ink with the accent for today, three sizes on one grid, a title that is a
  name, and nothing from a source that is not connected (such a widget shows its shape, says what it needs, and
  fills in when the source arrives). AVA makes one from a line in any conversation.
- **The timeline** (`project/video/Tracks.tsx`, `comp.ts`, `keys.ts`). Their existing timeline was right about
  bands, so it is bands: each track a strip with a head that names it (T1, V1, A1) and holds Hide and Lock; text
  above, pictures in the middle, sound below. One toolbar row with fixed places: the two tools, Undo, Redo and the
  magnet on the left, the transport in the middle, zoom on the right. A track is never created: carrying something
  over the timeline shows a dashed band, and dropping there makes the track. A gap is something to point at; the
  words of a text clip are edited on the clip; everything else about a clip is on its right-click.
- **The room and the floor** (`project/ProjectScreen.tsx` `.prj-room`, `.prj-floor`). The timeline is the floor of
  the whole window; the frame and the chat stand on it side by side. Folded, the floor is one row and a line (the
  cut itself, one segment per clip). Unfolded it is as tall as its tracks need and can be pulled taller; the room
  gives the height back in one motion, and never falls under a least height.
- **Where a project stands** (`project/BoardControl.tsx`). One control with two halves, like the timeline's: the
  board (a press opens it) and, after the slash, the column (a press moves the project). A project on no board
  offers "Assign to board" when the pointer comes near its title. The title is renamed where it stands; "Add to
  board" and "Copy project ID" left the menu.
- **The Canvas keeps one corner** (`canvaskit/Island.tsx`, `settings.ts`, `project/canvas/CanvasView.tsx`). Search
  is a mark that opens into a field in place, Present stands beside it, and the gear holds the four switches of
  their existing Canvas (smart guides, dot grid, collaborator cursors, autoplay videos), all bottom right with the
  view controls. Guides and cursors are real in the sense that they are drawn; the others on the board are played.
- **The Media Panel** (`project/media/*`). Folders are the folder object of the Library and Projects. Every
  transition and effect is shown on the same two drawn frames (`public/media/ref`: A, a speaker against a sun; B, a
  moon over hills), so the effect is the only thing that differs. The console has three slots (first frame,
  references, last frame) that follow the model: a clip in the first frame means "continue it", a model that takes
  no references dims that slot. Shape, length, resolution, prompt expansion and takes are one sheet. References
  are chosen in a small Library that stands inside the console (`MiniLibrary.tsx`): kinds, brand, folders, search.
- **The review.** Sixteen screens at four window sizes, then the four older suites, then every flow of this round
  by hand. Found and fixed on the way: the organization's context page under the phone's top strip; a folder's
  Context chip and the window it opens counting differently; the Library board's zoom lying under the Ask AVA
  chip, where it could not be pressed; a project named one word short of its sentence; a chip that read "next to
  nothing". The rule that came out of it: **a number beside a door is the number behind the door.**

## Nothing in the way (December, tenth pass)

The brief: two controls at the foot of the Editor that are one thought, tooltips and a New chat mark that were
nobody's design, a pencil that stopped answering, boards that would not move sideways, a context page that read like
a settings form, a footage preview that scrolled in a window with room to spare, and a first field that did not ask
for anything. And one sentence over all of it: these should have been found without being told. So the round has two
halves: the list, and a review of every screen with a ruler instead of an eye.

- **One control for the timeline** (`video/Tracks.tsx` `.tk-ctl`). "Timeline / Main lesson": the first half is the
  larger action and opens or closes the timeline (T); the second half, after a slash and set quieter, names the
  timeline on screen and is the way to the others. One object, two targets, the hierarchy carried by weight alone.
- **One tooltip** (`ui/tooltip.ts`, `ui/tooltip.css`). Every control in the product is named by the same dark slip:
  the words, then each key in its own cap. It waits for the pointer to rest and then travels with it along a row
  without waiting again; it sits beside what it names (under the top bars, beside a canvas's tools, above the rest),
  never leaves the window, never shows on touch, and goes at a press, a key or a scroll. A greyed-out action still
  says what it is. The browser's own slip is never seen.
- **A mark of our own for New chat** (`ava/glyphs.tsx` `NewChatGlyph`). A speech frame left open at its corner,
  where AVA's four-point spark sits in pink: a conversation that has not been written yet, and whose it is. It is
  the only colour in the panel's head.
- **Comments always answer** (`shell/side.ts` `offerNotes`). The pencil was switched off for everyone when any render
  viewer closed. Each thing that can show comments now holds its own claim on them, and letting go of one never
  takes another's. Which conversation is open has no part in it.
- **A board moves as one thing** (`ui/sideways.ts`). A sideways swipe, Shift and the wheel, or a drag on its empty
  parts move the board wherever the pointer is; up and down stays with the column under it. Four columns and the
  place for a fifth fit a 1440 window exactly.
- **Context is one calm page** (`screens/project/Context.tsx`). What you told it (the instructions), what it
  remembers, and what it could remember (from comments, from the ad account), in that order and in one column.
  Where a line came from is a small mark with a tooltip; a remembered comment's mark opens the render at that
  moment. A line is added by typing it, a suggested one is kept by one press, and shared with the folder by one more. A
  project's page says in its head which folder's context comes with it; a folder's page folds what its projects know
  into one last line. The Sources section is gone: the things themselves say where they are from.
- **A thing from the Library, opened** (`screens/library/Viewer.tsx`). The footage takes the room at its own shape,
  as large as the window allows; a narrow rail says what it is (name, where it lives, the words AVA reads, where it
  is used) and offers one action. Everything else is six lines behind three dots, and a line that needs a choice
  opens its list in the same menu (`ui/parts.tsx`: a menu can hold one list inside a
  line, anywhere in the product). The clip's controls come with the pointer. Left and right walk the section, Space
  plays, Esc closes. Nothing scrolls, for a clip, a picture, a sound, a document, a voice, a skill or a brand.
- **The console** (`screens/home/Composer.tsx`). Home's field has two parts because a person brings two things: a
  bay for the material and a field for the words. The bay is drawn (a hand of frames that fans out under the
  pointer), says "Upload", and takes a press, a drop anywhere on the page or a paste. What was brought stands in a
  tray as pictures of itself. While files are over the page the whole console turns to them. Footage with no words
  is a complete request: Enter opens it in the Editor.
- **The review** (throwaway scripts measured twelve screens, some twenty dialogs and the phone at two window sizes
  for anything that scrolls or runs past its box). It found, and this pass fixes: the board twenty pixels too wide,
  the open timeline a few pixels wider than its room, the renders list scrolling for forty pixels, Home's row of
  projects with no way along it for a mouse, a small picture blown up soft, and disabled actions that could not be
  asked what they are. The rule that came out of it: **a surface may scroll only when it is a list of the person's
  own things; a tool never does.**

## Less on the surface (December, ninth pass)

The brief: the project's bar is crowded, timelines have a hierarchy nobody needs, starting a project takes a
decision, the product explains itself in sentences, the boards do not share a layout, and the full-screen Chat cannot
attach. One rule answers all of it: **a thing gets a permanent place only if it is used all the time; everything else
lives where its work is done.**

- **The project's bar** (`screens/project/ProjectScreen.tsx`) holds the name, where the project stands, the three
  views, the menu, Download, Share and AVA's mark. Comments and renders left it.
- **Comments and conversations each have one door, and share one panel** (`shell/side.ts`, `shell/SidePanel.tsx`,
  `video/Editor.tsx`). The panel on the right holds one thing at a time and has no tabs. The pencil beside the
  picture (C) brings the comments of the cut on screen, and with them the picture takes the pencil: a drag draws, a
  click still plays, the words go in the field under the list. AVA's mark (⌘J) brings the conversation. Leaving the
  comments (pencil, Esc, the cross, AVA's mark) puts back what was there. Yellow is what is said on the picture;
  AVA's mark is the conversation. The pencil carries the number of open comments, so nothing in the bar has to.
- **Several conversations per project** (`ava/chats.ts`, `State.chatAt`, `Project.chats`). The head of the panel
  names the one on screen by its first line; that name is the way to the others, and the mark beside it starts a new
  one. On a phone the sheet has the same head.
- **Renders live beside Render** (`screens/project/renders.tsx`). At the foot of the Editor the mark of the last
  render opens this timeline's versions, and one switch away every render of the project across timelines; a row shows
  the picture, where it stands, what changed, its comments and its age, and a download on hover. The same list is in
  the project's menu, so it can be reached from the Doc and the Canvas.
- **Timelines are one list.** A project holds several timelines and nothing above them (`Timeline.folder` is gone);
  the list, the tabs, the share link and the page a reviewer sees are flat.
- **New project** is the first row of the navigation (`app/open.ts` `startProject`). One click makes an untitled
  project and opens it in the Editor; its first line to AVA names it. Search (⌘K), the Projects page and a chat that
  becomes a project all land in the Editor too. Home's field still offers Doc, Canvas and Editor under it, and without
  a clear word for another view it starts in the Editor.
- **No explaining copy.** About seventy sentences and second labels are gone: the strips over a link's preview (the
  studio now sees one "Exit preview"), "v3 by Claude · 5 h ago", the paragraphs under dialog titles, the how-to lines
  in empty places, "Sample" tags, menu headings that repeat their trigger. An empty place says what is missing in a
  few words and offers the action. Tooltips, screen-reader text and warnings about losing work stay.
- **One layout system.** Boards (`screens/tasks/tasks.css`): a column is always the same width and a card the same
  size on every board, whatever the number of columns; a board with more columns than fit scrolls, it never squeezes
  or stretches. Inside a card the same tracks hold who has it, the day and the to-dos, so they line up from card to
  card. The Canvas (`canvas/boardPort.ts`): one measure of 1600, two halves of 784, one gutter of 32. The title
  block, a direction, the storyboard and the empty board's ways in are each a half wide and stand a gutter apart;
  pictures that land on the board come four, three or two across a half by their shape.
- **Attach is part of the field** (`ava/Composer.tsx`). The plus at the start of the field is there in every display
  of the Chat: the full page, the side panel, a project and a phone. It opens one list with a search line: a file from
  the device, the moment on screen (in the Editor), videos, footage, things from the Library. Paste and drop do the
  same. Whatever is held shows as one kind of chip.

## A conversation cut for video (December, eighth pass: the Chat)

The brief: take the Chat much further; make it recognisably a conversation about video (a moment, footage, an edit,
generated work, versions side by side), and keep it simple.

The answer is to let the video into the conversation instead of describing it, and to take everything else out.

- **No bubbles, no sides** (`ava/Thread.tsx`, `ava/ava.css`). A line of yours is set large and bright, like the
  heading of what it set in motion; AVA answers under it in a reading face. Nobody is named while it is you and AVA;
  in a project with a team every line says whose it is. A whole conversation reads like a page.
- **One frame** (`ava/Frames.tsx`, `ava/frames.css`). Every picture in a conversation is the same object: the
  footage at its own shape, a small radius, nothing around it. It plays where it is.
- **AVA shows instead of telling** (`ava/Parts.tsx`; a message carries `parts`). Comments come as *moments*: the
  frame at that time, the time, who said it; a press plays those seconds. What it generated is a *sheet* that fills
  frame by frame; a press looks at one large, a mark holds it for your next line. An edit is *the cut*: the clips
  before and after on one ruler, the change in length, Play and Undo. Two renders lie *over each other* with a line
  to drag between them and the changes as times beside it; it rests on the first change. A render it made is a
  *slate*. Numbers are set as numbers, people as bars.
- **Pointing** (`ava/Composer.tsx`, `ava/picks.ts`). The field holds what your next line is about, as small
  frames: the moment on screen (the mark at its left edge carries the playhead's time; one press pins it), a shot
  you marked, footage carried in from the Media Panel or the desktop, a video called with @. "Trim this", "put this
  at the end", "what is on screen here?" then need no description.
- **A time is a place.** A timecode in a sentence shows its frame under the pointer and moves the Editor there when
  pressed. A moment plays on the Editor's own clock when the Editor shows that video; anywhere else it grows and
  plays in its own frame.
- **Edits are real** (`ava/edits.ts`, `video/history.ts`). AVA trims, cuts, splits, closes gaps, adds titles and
  places footage by changing the timeline through the Editor's own history, so ⌘Z in the Editor, Undo on the card
  and "undo that" in words all take the same step back. A cut goes through every track, so sound stays in step.
- **Work is a reel.** The steps AVA takes are one mark each on a short strip with the running step beside it;
  afterwards it is one quiet line ("Rendered v3 · 6 steps") that opens. Thinking is a playhead moving on a track.
- **An empty page** is three lines you could say, set the way yours will be, waiting in grey above the field.

## Quieter surfaces, and folders that know things (December, eighth pass)

The brief: pinned projects without the band behind them; project folders that feel like actual folders; a folder
that keeps the context for every project in it; a left navigation that never scrolls sideways; a cleaner foot of the
Editor.

- **One folder for the whole product** (`ui/folder.css`). Projects draws its folders with the object the Library
  already had: a back with its tab, the newest three projects standing in it, the name on the pocket in front. The
  sheets rise under the pointer and when a project is held over the folder. In the list layout a folder is a row
  with a small folder in front of its name.
- **Pinned** is a plain name and a row of cards, on the same columns as the folders below it. The row says they are
  pinned, so the pin on each card waits for the pointer like on any other card.
- **A folder keeps context** (`screens/project/Context.tsx`). The same three parts a project has (instructions,
  memory, sources), kept under the folder's id and said once for the series, the client or the campaign. A project
  in a folder uses the folder's context on top of its own: its Context starts with "From the folder", and one press
  on anything it remembers shares it with the whole folder (Undo gives it back). The folder's Context also lists
  what each of its projects knows by itself. It opens from the folder's three-dot menu and from a quiet chip inside
  the folder. Moving a project into a folder says the context comes with it; deleting a folder can be undone,
  context and all.
- **The navigation keeps its width** (`shell/nav.css`). Its lists were grids with an automatic track: one long chat
  title stretched the whole list, and because the column scrolled up and down, the browser let it scroll sideways
  too. A list is now one track that cannot grow past the column, and the column only scrolls vertically.
- **The foot of the Editor** (`video/editor.css`). With the timeline closed there is no strip and no line: Timeline
  and which timeline on the left, the render on the right, as words on the stage, on the line of the chat's field.
  The open timeline stands on the stage's own background under one hairline.

## One thing, three ways in (December, seventh pass)

The brief: talk to AVA without first making a project; let a task be the project where the work happens; let each
person arrange their own Home; and remove steps wherever one was in the way (panels from the side, a popover before
drawing, folders that were tabs).

**The model, in four sentences.** There is one object, the project. A conversation is a project that has not grown a
workspace yet: say something to AVA anywhere, and if it turns into work, one press gives the same messages a Doc, a
Canvas and an Editor. A task is a project placed on a board: opening the card opens the brief in Doc view, and the
work happens right there. Nothing is copied between a chat, a task and a project, because they are the same thing
seen from three places.

- **Conversations** (`screens/talk/`, `ava/engine.ts`, `shell/SidePanel.tsx`). Chats are listed in the left navigation
  and open at `/c/:id`; each one continues where it stopped. Home's field starts a chat unless the sentence plainly
  asks for a video. Beside Projects, the Library and Tasks, "Ask AVA" opens the same conversation with the place it
  was asked from, so "organize this folder" needs no explaining. "Make it a project" keeps the conversation and puts
  the brief AVA drafted in the Doc.
- **Tasks** (`screens/tasks/`). Under Library in the navigation, with its boards. A board is columns of cards; a
  card is a project (`Project.task`: board, column, order, who, when). A new task starts as a small brief with three
  to-dos. Inside a project, a chip in the bar says which column it is in and moves it.
- **Home** (`screens/home/`). Each person's own: the parts (widgets, recent projects, notifications, templates,
  tutorials) can be reordered and hidden in "Customize Home". Templates are one row of playing videos at their own
  shape. Tutorials are seven short lessons with a moving picture each; "Try it" goes to the real place. Widgets are
  small and few: a number per day (alone, or beside a second one on the same days, never on one chart with two
  scales), a board, what is next, the ad account. One is added by choosing words in a sentence, or by asking AVA.
- **Library** (`screens/library/dnd.tsx`, `drops.tsx`). It moves like a file manager. Files from the computer land
  on a section, a folder, a step of the path, the page, or the word "Library" in the navigation from anywhere.
  Things and folders are carried to sections, folders and the path. Several are picked with ⌘, Shift, the round
  mark, or a box drawn over empty space. One line at the foot of the window says what letting go will do, the place
  itself lights up, and every move can be undone. All of it runs through one registry of landing places, so a new
  place is one line.
- **Media Panel** (`project/media/MediaTab.tsx`, `folders.ts`). Folders are places, not filters. A click goes
  inside: the folders it holds first, then its own media, with a path above that leads back out. A folder is its
  path ("Scenes/Alternates"), so folders hold folders to any depth, and moving or renaming one is rewriting the start
  of those paths. Search and the kind filter look through everything inside the place you are in.
- **Comments** (`video/Drawing.tsx`, `NotesPanel.tsx`). "Notes" are called Comments everywhere. The pencil in the
  Editor draws on the player at once; the words are asked for after the stroke, beside it. A comment on a cut that
  is not rendered yet waits on the timeline and joins the next render.
- **Pop-ups**. What used to slide in from the right (project context, a Library thing, the comments of a board) is
  a centered pop-up. Context lives in the project's three-dot menu; the project's name sits top left, beside the
  button that opens the navigation. One dark appearance; one interface for everyone on the team.

## The connections (December, sixth pass)

The brief: make the relationship between projects, timelines, renders and Library things obvious in the interface,
and keep the product simpler as it gets more capable.

**The model, in five sentences.** A project holds the work and what it has learned. A timeline is one composition
in a project: tracks of clips. A render is a frozen output of a timeline, and the notes written on it stay with it.
The Library organizes resources and renders, for one person or for the team. Sections and folders are how the
Library is organized; neither says what a thing is.

- **Editor** (`video/Editor.tsx`, `Tracks.tsx`, `comp.ts`, `clock.ts`, `CompStage.tsx`). The frame plays the
  timeline itself, not the last render: position, length and layering come from the tracks. Media, audio and text
  each have tracks; dropping on the dashed row under a kind makes a new track. Dropping on the frame shows the
  thing at once and inserts it at the playhead. Removing leaves a gap; one press closes gaps. The frame is centred
  in the window and stays there when the Media Panel or the chat opens. Remove, Undo and Redo have one fixed row.
- **Timelines** are switched from the name above the frame. All of them belong to the one project.
- **Renders** (`project/renders.tsx`). "Render" freezes the timeline as its next version. "Renders n" in the
  project bar lists every render of the project across timelines; any one opens in the render viewer with its own
  notes. `?render=<id>` is the one address of a render, from the project, a link or the Library.
- **Context** (`project/Context.tsx`). "Context n" beside it: instructions, what the project remembers, and its
  sources (clients' notes, chosen one at a time; a place for ad results, shown with labelled sample numbers).
- **Projects** (`screens/projects/Projects.tsx`). A folder is Private or Team, chosen with its name. Pinned
  projects come first in a row of their own, at the top and inside a folder; pins are per person. One row says how
  the page is organized: who sees the folder, whose projects, open notes, the order. A card shows Share and Pin
  under the pointer; the rest is under More.
- **Doc** (`doc/Toolbar.tsx`). One formatting toolbar floats near the bottom of the page, with Undo and Redo for
  the whole page. Numbered lists, dividers and alignment are kinds of line.
- **Library** (`screens/library/Front.tsx`, `Folder.tsx`, `AddRender.tsx`). Two spaces, Personal and Team.
  Sections are names people give, at the top of a space and inside a folder. Folders hold folders. A folder's four
  actions are New section, New folder, Upload and Add render. A folder can follow a project, so each new render
  arrives by itself; a render kept in the Library opens the same viewer, with the same notes.

## The refinement (December, fifth pass)

The fourth pass set the structure, and it stands. This pass refines four places inside it. Where a section below
disagrees with this one, this one wins.

**Chat: the conversation, and almost nothing around it.** What a person says is a soft bubble on their side; what
AVA says is plain text with no box. What AVA did folds into one grey line ("Read, used the Library, generated,
edited and rendered"), a time stands between two moments of the day, and what could be asked next is two or three
quiet lines under the last answer. The field is one soft shape with its words in it: no outline, no model menu, no
row of buttons. In a view with no video on screen the panel has no tabs either.

**The Timeline button belongs to the frame.** In an empty project the frame stands in the middle of the stage and
says "Drop footage"; the word Timeline sits under it, on its axis, where the timeline opens. With a film on screen
it is in the same place: under the picture. While there is nothing to draw on, the pen is not offered.

**A Doc is the page the work happens on.** It has the application's own background and colours, dark or light: it
is not a sheet of white paper inside the product. Writing, pictures, clips and sound share one column, and the
strategist never leaves it:

- **Make it here.** "/" on an empty line (or the + in the margin) offers Image, Video, Voice and Storyboard above
  the kinds of line. Choosing one leaves a single field in the page that asks what to make; four pictures (or a
  clip, or a read) arrive in that place. "More like this" adds to them.
- **See a sentence.** Select a line and press "See it": the sentence is drawn in place, under itself.
- **A script becomes a storyboard.** "Storyboard of the lines above" stands one frame over each line of the
  script. A frame can be drawn again, and animated: the still becomes its clip in the same place.
- **Bring it in.** Anything in the Media Panel drags into the page or is added with its +; files from the computer
  drop where they should sit; a picture dropped on a group of pictures joins it. The video itself, a frame of the
  Canvas and a folder of footage can stand in the page too.
- **Nothing is a copy.** What the page makes is project media like any other (the folders "Doc" and "Storyboard"
  in the Media Panel), so the Canvas and the Editor have it at once, and a picture kept in the Library is there for
  every project.

**The Library is folders, kinds and two spaces.** It is the file manager, the canvas and the creative library as
one place, and it answers three questions in the order they are asked:

- **Whose?** Two words at the top: **Team** (what everyone who works on the client shares; each thing says who
  made it, and "Made by" narrows to one person) and **Mine** (what only this person sees). A thing in Mine is
  shared with the team from its own menu, a whole folder from the folder's name. A client sees one Library: the
  one the studio keeps for them.
- **What kind?** Characters, Styles, Voices and Products gather their things from every folder of the space, show
  a few on their face, and make a new one from their own corner. A new thing is a name and a few words, or
  references dropped in; it appears first among its kind while AVA draws it.
- **Where?** Folders hold anything: the kinds above, brand, skills, and plain clips, pictures and sound. A folder
  shows what is inside it through its cover, so it is recognised without being opened. Inside, things sit in
  sections.

A folder opens three ways, with the same three words in the same corner: **Grid** to look through it, **List** to
find one thing (what it is, its section, who made it, when), and **Board**, the same sections as frames on a
canvas, to arrange, compare, draw on and talk over. The choice is remembered for that folder. A thing opens in the
panel on the right in all three. A plain picture or clip can be made a character, a product or a style, and a
sound a voice, where it sits. Files drop onto a folder's cover, onto a section or anywhere on the page.

The search over every project's files (the fourth pass's Library) is still there, one step from the front page:
"All files". On a phone the Library has its own tab.

## The structure (December, fourth pass)

The third pass ("the room") took the sidebar away and put the conversation in one line at the foot of the screen.
Both were wrong for how the product is used. This pass keeps its look and sets the structure: familiar places,
drawn with restraint. Where a later section of this file disagrees with this one, this one wins.

Before anything was added, each screen was asked five questions: what is the person trying to do right now, what
is the shortest way there, what must be on screen for it, what can stay out of sight until it is needed, and is
this better or only more.

**Navigation on the left.** Search, Home, Projects, Library; then the projects pinned and the recent ones; then
you. No lines, no counts, no cards. It is docked beside Home, Projects and the Library. Inside a project the work
takes the whole window and the navigation comes over it when asked (the button in the bar, the window's left
edge, ⌘\), so another project is one click away from anywhere.

**A project has three views and one side panel.** Doc, Canvas, Editor in the bar. On the right, one panel with
two faces: **Chat** (the team and AVA in one conversation: a message with @name goes to that person, anything
else AVA picks up) and **Notes** (the notes on the video on screen, at their moments). ⌘J opens and closes it.
In a narrow window it lies over the work and waits to be asked for. How the conversation looks is in the fifth
pass, above.

**The Editor is the film and two buttons.** A small floating bar on the left: **+** opens the complete media
panel (media, text, sound, the prompt) and the pen draws on the frame. Nothing else stands on the workspace.
A project with several videos shows one folder's videos as tabs.

**The timeline is closed.** One word under the film opens it (T). Open, it is one strip of film, the sound under
it and the notes as dots above. No header, no ruler, no row of tools. Picking a clip brings Split and Delete
beside the transport; an edit brings Undo and Reset; edges trim, clips drag to reorder, media drops in.

**Home, top to bottom.** (1) The field, with Doc, Canvas and Editor under it: write and press Enter, or pick the
view to start in, blank or holding what was written. (2) Recent projects, as pictures. (3) Notifications: what
people said, asked or made, in words; a task given to you leads the list until it is done and is the only thing
there that can be ticked. (4) Templates, small. (5) Tutorials, smaller. (6) The desktop app, one line that can be
put away. Each is quieter than the one above. A video, a project and a task are different things: a video is
watched, a project is opened, and only a task, which is a line of a brief with a name on it, is ever done.

**All files is one search over everything.** (The Library's front page is described in the fifth pass, above;
this is its "All files".) Built for thousands of files: one field (a letter typed anywhere goes to it), the types
with their counts (videos, images, audio, code, other), project and time to narrow, results by month. Grid to
browse, list to scan. A tile opens large with what it is, who made it and the videos it was used in; arrows step
through the results. Picked files go to a project, download or leave, with Undo. Uploads land at the top.

**A link is one of two things.** *One draft*: one version of one video and nothing else. *All videos*: the
project's videos in their folders, each at the version last put in the link; a tick decides what is in it and a
new version reaches the other person only when the sharer updates that row. The dialog says in one sentence what
the link opens, and Preview shows it. The other person lands on the film, or on the folders; a video in a set
shows its place ("3 of 6") and the way back; every note across the set is one list away. A link can be kept to
the people on the project. Folders are made, named and filled in that same dialog.

**AVA answers about what is on screen.** In a project with several videos, "the notes" and "the next version"
mean the video being watched.

**Kept on purpose.** The Canvas with its floating toolbar and task line, the Doc where a line
with a name becomes a task ("@Marco cut a 15 second version by Friday" is enough), the caret that follows the
person, names taken from the first sentence. Approve stays switched off.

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
   and goes away when not needed (the timeline and the media panel are closed until asked for; inside a project
   the navigation and the side panel step aside).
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
| `--glass` | `rgb(24 24 27/.72)` | white at .86 | what floats above the work |

Type
- **DM Sans** (Brain) for all UI. 13px metadata, 14px body, 15px list titles, 600 weight for names.
- **Newsreader** (stand‑in for AIVideo's Reckless) for the greeting, page titles and the title on the paper. Light, large, tight.
- **AIVideo** (the brand's own hand-lettered face) for the mark only. Never for reading text.
- **JetBrains Mono** for timecodes and IDs.
- Section labels: 11px, 600, uppercase, `letter-spacing:.08em`, `--mute` (AIVideo's "PROJECTS" label, quieter).

Shape: pills for every button and chip (both brands do this). Media radius 12px, cards 16px, panels 20px.
Icons: 1.7px line icons, 18px. Motion: 180–320ms, `cubic-bezier(.25,.1,.25,1)`; springs only for toggles.
Glass: only what floats above the work is glass (the Editor's two buttons, the navigation over a project, menus): `backdrop-filter: blur(28px)
saturate(1.6)`. The strips at the top have no background at all.

## Information architecture

```
Navigation (left)                Screens
──────────────────────────────   ──────────────────────────────────────────────────────
AIVIDEO.COM                      /                          Home
⌕ Search                ⌘K       /projects                  All projects, in folders
Home                             /p/:id?tl=&v=&t=&note=     Editor (the film; + and pen; Timeline)
Projects                         /p/:id/doc                 Doc (the brief, tasks, notes on a line)
Library                          /p/:id/canvas              Canvas
Pinned · Recent (projects)       /p/:id/present             Present (directions, client-facing)
(E) you: view as, appearance     /library                   Library: search, types, grid or list
                                 /library/canvas, /:id      The same Library as a canvas of sections
In a project the bar is          /library/:id/item/:item    An item (voice studio, skill editor…)
☰ · title · version              /share/:sid                Link to all videos: folders, then cards
[Doc] [Canvas] [Editor]          /share/:sid/:tl            A video in that link, with its notes
⋯ · Share · side panel           /share/:sid/:tl/vN         Link to one draft: that version alone
                                 /share/:sid/brief          The brief, to read and note
Side panel (right, in a project)
Chat · Notes            ⌘J
```

The workspace is the client. Studio people switch between clients; client people only ever see their own.

## 1 · Home and navigation

- Home, in this order: the field with Doc, Canvas and Editor under it; recent projects; notifications; templates;
  tutorials; the desktop app. Enter asks AVA, who picks the view the work starts in; a view under the field opens
  that view at once. Files dropped anywhere on the page travel with the message.
- The navigation is a column on the left: search, Home, Projects, Library, pinned and recent projects. Inside a
  project it is out of the way and comes over the work when asked (⌘\).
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
