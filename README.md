# AIVideo · UI v2 (experiment)

**Live:** https://edufaraday.github.io/aivideo-ui-v2/

A clickable prototype of AIVideo as one room: no sidebar, one Line at the foot of every screen that talks to AVA
or leaves a note, and projects made of three frames side by side: paper (Doc), wall (Canvas), screen (Editor).
Home is a greeting, the Line and what waits for you, shown as the thing itself. DESIGN.md, "The room", has the
reasoning. Everything runs in the browser: the data is demo data, saved in your browser's local storage.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:5208.

## Deploy

Every push to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/deploy.yml`).
The build serves the app under `/<repo>/`; `BASE_PATH` sets that prefix and `vite.config.ts` applies it to links,
fonts and media.

---

# AIVideo — redesign prototype

A working, local prototype of AIVideo rebuilt around one idea: **Claude makes the video; AIVideo is where the video
gets decided.** The reasoning, the visual system and the Library comparison are in [DESIGN.md](DESIGN.md).

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5207. Node 18 or newer.

`npm run build` typechecks and builds to `dist/`.

## A two-minute tour

1. **Home.** Type in the Line and press Enter: AVA picks the frame the work starts in and answers above the Line.
   Or press Doc, Canvas or Editor under it for a blank one. "For you" is one card per piece of work.
2. **Money lesson: Fixed costs**, Editor: the film, the notes beside it, and the Line as the note field (the small
   switch turns it to AVA). **Edit** (E) brings the media panel and the timeline.
3. **Doc**: the brief on a sheet of paper. "/" on an empty line, "@" and a day make a line someone's task.
4. **Holiday campaign: key art**, Canvas: the pink + opens the Media Panel with its prompt box; Present is what the
   client chooses from.
5. **Hand work to someone** from Home: drop footage, say what it needs, "@Marco by Friday". It is on his Home.
6. **Library**: canvases of typed things (brand, characters, products, voices, styles, skills), reached with "@"
   wherever you write.
7. Account menu, **View as**: Sofia, Ana, Marco, Laura the client, or a guest on the review link. Share in any
   project has the link itself. Try it at phone size.

Everything you change is kept in your browser. Account menu → *Reset the demo* starts over.

## What's real and what's simulated

- Real: every screen, navigation, notes (add, draw, reply, resolve), versions and comparison, the timeline, drag and
  drop into the Library, the Claude handoff message and its deep links (`claude://code/new?q=…`, the same ones the
  AIVideo Brain uses), command palette (⌘K), roles, phones, light and dark themes.
- Simulated: AVA's replies (scripted but built from the real project state, in `src/ava/engine.ts`), Claude's
  delivery of the next version (`simulateDelivery`), generations in the Playground and the voice designer (they
  resolve to existing media), and sharing (links work locally; nobody is emailed).
- Media is Greenlight work from the AIVideo Brain (`~/Downloads/aivideo-brain/public/media`).

## For agents

`/llms.txt` describes every page, object and its MCP equivalent.

## Code map

```
src/
  app/          App (routes), router (URL state)
  data/         types, seed (demo content), store (selectors + named actions)
  ava/          AVA, the in-app copilot (dock, thread, composer, scripted engine)
  claude/       handoff to Claude Code (message builder, deep links), ClaudeTray
  shell/        Sidebar, TabBar (phones), CommandK
  ui/           Icon, parts (avatars, menus, dialogs…), ProjectCard, toast
  screens/      home, projects, project (video = Editor, playground, canvas, present, assets), library, share, claude
  styles/       tokens (both themes), base, ui (shared components)
```
