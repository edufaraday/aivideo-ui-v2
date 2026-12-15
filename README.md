# AIVideo · UI v2 (experiment)

**Live:** https://edufaraday.github.io/aivideo-ui-v2/

A clickable prototype of a much simpler AIVideo: no company switcher, no statuses (folders only), no left menu inside
projects, a minimal dashboard focused on the input with an MCP setup banner and a short course, AVA as the copilot
(with `/` for skills and the Library), video comments offered to AVA as context, and a shared Canvas.
Everything runs in the browser: the data is demo data, saved in your browser's local storage.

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

1. **Home** — the header cycles intents, each with its own stage; below it, two rows of projects beside Team
   activity, your saved **Formats** (*Use template* / *Preview*), and the desktop app.
2. **Money lesson: Fixed costs** → **Editor**: media panel on the left (Media, Text, Captions, Transitions, Effects,
   Audio, with the prompt box inside), the player and timeline in the middle, **AVA** on the right (⌘J). Notes show as
   markers; click one to open it. **Preview** in the top bar shows what the client sees, with the comments panel.
3. **Family Hub: creator UGC** has three videos (Jordan, Dana, Mia) as tabs above the player. Its review link
   (Share → *See what they see*) opens on a page of video cards first.
4. **Doc** — every project has a page: write the brief, give a line to someone with @ and a day. The Media Panel's
   prompt box generates; on the Canvas, what it makes lands on the board.
5. Pick notes → **Send to Claude** → the tray hands them to Claude Code on your computer; the next version comes back.
6. **Holiday campaign: key art** → *Canvas* for the studio; *Present* for the client to choose.
7. **Library** — a canvas of sections. *Add library section* on the left island; switch or create libraries from the
   title. Drop files anywhere, or make a voice in place.
8. ⋯ in any project → **Save as a format**. Account menu → **View as** client or guest. Try it all at phone size.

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
