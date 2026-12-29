# AIVideo · UI v2 (experiment)

**Live:** https://edufaraday.github.io/aivideo-ui-v2/

A clickable prototype of AIVideo: a quiet navigation on the left, projects with three views (Doc, Canvas, Editor)
and one side panel on the right that holds the Chat (the team and AVA) and the Notes on the video. Home is the
field, recent projects and what needs you. DESIGN.md, "The structure", has the reasoning. Everything runs in the
browser: the data is demo data, saved in your browser's local storage.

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

1. **Home.** Type in the field and press Enter: AVA picks the view the work starts in. Or press Doc, Canvas or
   Editor under it for a blank one. Below: recent projects, then notifications (a task given to you comes first).
2. **Money lesson: Fixed costs**, Editor: the film, with the Chat and the Notes in the panel on the right (⌘J).
   The pink **+** opens the media panel, the pen draws on the frame, **Timeline** (T) opens the timeline.
3. **Doc**: the brief, with pictures, clips and sound in the writing. "/" on an empty line makes an image, a
   video, a voice or a storyboard of the script, in place; select a sentence and press "See it"; drag anything in
   from the Media Panel. "@Marco cut a 15 second version by Friday" makes the line Marco's task, on his Home.
4. **Holiday campaign: key art**, Canvas: the pink + opens the Media Panel with its prompt box; Present is what the
   client chooses from.
5. **Library**: **Team** and **Mine** at the top; Characters, Styles, Voices and Products (the + on each makes a
   new one); folders that show what is inside them. Open a folder and switch Grid, List, Board. "All files" is the
   search over every project's files, by type, project and time.
6. **Share** in a project: *One draft* is one version of one video; *All videos* is the project's videos in their
   folders, with a tick for each one the link shows. Preview opens what the other person gets.
7. The menu on your name, **View as**: Sofia, Ana, Marco, Laura the client, or a guest on a link. Navigation inside
   a project: the button at the top left, the window's left edge, or ⌘\. Try it at phone size.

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
