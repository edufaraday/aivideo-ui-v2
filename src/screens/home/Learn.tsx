/* Home · tutorials (prefix lrn-; the pictures are in LearnScenes.tsx). Seven short lessons that follow the way a
   video is made here: ask, brief, look, cut, comment, track, keep. Each card is a picture of the thing itself:
   footage with the product's own pieces over it, and its title at the foot. The lesson you have not taken yet is
   the large card, with the one pink arrow of the row. A lesson is three sentences and a button that takes you to
   the real place to try it: nothing is watched from a seat. What you have been through shows a tick where its
   number was, per person. */
import { useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { State } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Dialog } from '@/ui/parts';
import { Scene, type SceneId } from './LearnScenes';
import './learn.css';

type Hue = 'pink' | 'yellow' | 'peri' | 'ink';
type Lesson = {
  id: SceneId;
  title: string;
  /** one sentence: what you will be able to do */
  promise: string;
  min: number;
  hue: Hue;
  steps: [string, string, string];
  /** the real place to try it */
  go: { label: string; to: (s: State) => string };
};

/** the project a lesson opens: the one opened last, with a cut when the lesson needs one */
const aProject = (s: State, withCut = false) => {
  const all = sel.projects(s);
  const pool = withCut ? all.filter((p) => p.versionIds.length) : all;
  return s.recent.map((id) => pool.find((p) => p.id === id)).find(Boolean) ?? pool[0] ?? all[0];
};

const LESSONS: Lesson[] = [
  {
    id: 'ask', title: 'Start with a sentence', min: 2, hue: 'pink',
    promise: 'Ask AVA about the team, a folder or what needs you. A chat needs no project, and becomes one when it has grown.',
    steps: ['Type a question on Home and press Enter. No project is made.', 'Find it again under Chats, in the navigation, and go on where you stopped.', 'When the idea is ready for a workspace, press Make it a project: the chat comes along.'],
    go: { label: 'Ask AVA something', to: () => routes.talk('new') },
  },
  {
    id: 'brief', title: 'Write the brief once', min: 3, hue: 'yellow',
    promise: 'The Doc is the page everyone works from. A line becomes a to-do with a name and a day.',
    steps: ['Press / on an empty line for headings, lists and to-dos.', 'Type @ and a day on a to-do: it shows up on that person’s Home.', 'Select a sentence and press Visualise to see it as pictures.'],
    go: { label: 'Open a brief', to: (s) => { const p = aProject(s); return p ? routes.doc(p.id) : routes.projects(); } },
  },
  {
    id: 'canvas', title: 'Find the look', min: 4, hue: 'peri',
    promise: 'Put directions side by side on the Canvas, make more like the one you love, and choose.',
    steps: ['Open the Canvas of a project: every direction is a frame on one board.', 'Ask for more like a picture, or drop your own references beside it.', 'Choose one. The Editor starts from it.'],
    go: { label: 'Open a Canvas', to: (s) => { const p = sel.projects(s).find((x) => sel.directions(s, x.id).length) ?? aProject(s); return p ? routes.canvas(p.id) : routes.projects(); } },
  },
  {
    id: 'editor', title: 'Cut the video', min: 4, hue: 'ink',
    promise: 'Timelines, tracks and renders in one place. A project holds every variation of the video.',
    steps: ['Drop media on the player: it lands at the playhead.', 'Add a timeline for each variation. Tracks for media, sound and text appear as you drop.', 'Render freezes a version you can share, compare and download.'],
    go: { label: 'Open the Editor', to: (s) => { const p = aProject(s, true); return p ? routes.project(p.id) : routes.projects(); } },
  },
  {
    id: 'draw', title: 'Draw your feedback', min: 2, hue: 'yellow',
    promise: 'Press the pencil, circle what you mean on the picture, and say it. The comment stays with that moment.',
    steps: ['In the Editor, press the pencil. Draw straight on the player.', 'Type what you mean and press Enter: it is pinned to that second of that cut.', 'Open Comments to walk through them, answer and resolve.'],
    go: { label: 'Try the pencil', to: (s) => { const p = aProject(s, true); return p ? routes.project(p.id) : routes.projects(); } },
  },
  {
    id: 'board', title: 'Track work on a board', min: 3, hue: 'ink',
    promise: 'A task is a project on a board. Its card opens the brief, and the Canvas and the Editor are one step away.',
    steps: ['Open Tasks and choose a board. Every card is a video in the making.', 'Write a task with @name and a day, or ask AVA to add it.', 'Drag a card to the next column as the work moves. Open it: the brief comes first.'],
    go: { label: 'Open a board', to: (s) => routes.tasks(sel.boards(s)[0]?.id) },
  },
  {
    id: 'library', title: 'Organize Storage', min: 2, hue: 'peri',
    promise: 'Drop files into Storage, drag them between folders, and let AVA sort a pile into sections.',
    steps: ['Drop files from your computer anywhere in a folder.', 'Drag things onto a folder or a section. Hold ⌘ to pick several.', 'With a pile in front of you, ask AVA: “Organize everything in this folder”.'],
    go: { label: 'Open Storage', to: () => routes.library() },
  },
];

/** One lesson on Home. Its picture is live under the pointer and under keyboard focus. */
function LessonCard({ lesson: l, index: i, lead, done, eye, onOpen }: { lesson: Lesson; index: number; lead: boolean; done: boolean; eye: string; onOpen: () => void }) {
  const [live, setLive] = useState(false);
  return (
    <li className={`lrn${lead ? ' is-lead' : ''}${done ? ' is-done' : ''}`} data-hue={l.hue}>
      <button
        type="button" className="lrn-a" onClick={onOpen} aria-haspopup="dialog"
        aria-label={`Lesson ${i + 1}: ${l.title}, ${l.min} minutes${done ? ', done' : ''}`}
        onPointerEnter={() => setLive(true)} onPointerLeave={() => setLive(false)}
        onFocus={(e) => setLive(e.currentTarget.matches(':focus-visible'))} onBlur={() => setLive(false)}
      >
        <span className="lrn-pic"><Scene id={l.id} live={live} /></span>
        <span className="lrn-b">
          {lead ? <span className="lrn-eye">{eye} · {l.min} min</span> : null}
          <span className="lrn-t">{done && !lead ? <span className="lrn-n is-ok"><Icon name="check" size={14} /></span> : <span className="lrn-n">{String(i + 1).padStart(2, '0')}</span>}{l.title}</span>
          {lead ? <span className="lrn-cta"><Icon name="arrowRight" size={17} /></span> : null}
        </span>
      </button>
    </li>
  );
}

export function Learn() {
  const s = useAppState();
  const learned = sel.home(s).learned;
  const [open, setOpen] = useState<number | null>(null);
  const next = LESSONS.findIndex((l) => !learned.includes(l.id));
  const lead = next < 0 ? 0 : next;
  const done = LESSONS.filter((l) => learned.includes(l.id)).length;
  const cur = open === null ? null : LESSONS[open];
  const eye = next < 0 ? 'Once more' : done ? 'Next lesson' : 'Start here';

  const tryIt = (l: Lesson) => {
    actions.setLearned(l.id, true);
    setOpen(null);
    navigate(l.go.to(s));
  };

  return (
    <section className="hm-sec hm-learn" aria-labelledby="hm-learn-h">
      <div className="hm-sec-h">
        <h2 id="hm-learn-h" className="hm-h">Tutorials</h2>
        <span className="lrn-prog" aria-label={`${done} of ${LESSONS.length} done`}>
          <span className="lrn-dots" aria-hidden="true">{LESSONS.map((l) => <i key={l.id} className={learned.includes(l.id) ? 'on' : ''} />)}</span>
          {done === LESSONS.length ? 'All done' : `${done} of ${LESSONS.length}`}
        </span>
      </div>
      <ul className="lrn-grid">
        {LESSONS.map((l, i) => <LessonCard key={l.id} lesson={l} index={i} lead={i === lead} done={learned.includes(l.id)} eye={eye} onOpen={() => setOpen(i)} />)}
      </ul>

      <Dialog open={!!cur} onClose={() => setOpen(null)} title={cur && open !== null ? `Lesson ${open + 1} of ${LESSONS.length}` : ''} width={900}>
        {cur && open !== null ? (
          <div className="lrn-dlg" data-hue={cur.hue} key={cur.id}>
            <div className="lrn-stage"><Scene id={cur.id} live /></div>
            <div className="lrn-say">
              <h3 className="lrn-h">{cur.title}</h3>
              <p className="lrn-lead">{cur.promise}</p>
              <ol className="lrn-steps">{cur.steps.map((x, k) => <li key={k}><span>{k + 1}</span>{x}</li>)}</ol>
              <div className="lrn-act">
                <button type="button" className="btn pri" onClick={() => tryIt(cur)}>{cur.go.label}<Icon name="arrowRight" size={15} /></button>
                {open < LESSONS.length - 1 ? <button type="button" className="btn ghost" onClick={() => setOpen(open + 1)}>Next lesson</button> : null}
              </div>
              <label className="lrn-mark">
                <input type="checkbox" checked={learned.includes(cur.id)} onChange={(e) => actions.setLearned(cur.id, e.target.checked)} />
                <span>I know this one</span>
              </label>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
