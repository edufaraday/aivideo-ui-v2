/* Home · tutorials (prefix lrn-; the small moving pictures are vg-). Seven short lessons that follow the way a video
   is made here: ask, brief, look, cut, comment, track, keep. Each card is a small picture of the thing itself,
   moving, in one colour of the palette, so the row can be read without a word. The lesson you have not taken yet is
   the large card. A lesson is three sentences and a button that takes you to the real place to try it: nothing is
   watched from a seat. What you have been through keeps a tick, per person. */
import { useState, type ReactNode } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { State } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Dialog } from '@/ui/parts';
import './learn.css';

type Hue = 'pink' | 'yellow' | 'peri' | 'ink';
type Lesson = {
  id: string;
  title: string;
  /** one sentence: what you will be able to do */
  promise: string;
  min: number;
  hue: Hue;
  steps: [string, string, string];
  /** the real place to try it */
  go: { label: string; to: (s: State) => string };
  picture: () => ReactNode;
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
    picture: () => <span className="vg vg-ask" aria-hidden="true"><i className="b1"><b /><b /><b /></i><i className="b2"><b /><b /></i><i className="pg"><b /><b /><b /><b /></i></span>,
  },
  {
    id: 'brief', title: 'Write the brief once', min: 3, hue: 'yellow',
    promise: 'The Doc is the page everyone works from. A line becomes a to-do with a name and a day.',
    steps: ['Press / on an empty line for headings, lists and to-dos.', 'Type @ and a day on a to-do: it shows up on that person’s Home.', 'Select a sentence and press Visualise to see it as pictures.'],
    go: { label: 'Open a brief', to: (s) => { const p = aProject(s); return p ? routes.doc(p.id) : routes.projects(); } },
    picture: () => <span className="vg vg-brief" aria-hidden="true"><i className="pg"><b className="t" /><b className="r r1"><u /></b><b className="r r2"><u /></b><b className="r r3"><u /></b></i><i className="who" /></span>,
  },
  {
    id: 'canvas', title: 'Find the look', min: 4, hue: 'peri',
    promise: 'Put directions side by side on the Canvas, make more like the one you love, and choose.',
    steps: ['Open the Canvas of a project: every direction is a frame on one board.', 'Ask for more like a picture, or drop your own references beside it.', 'Choose one. The Editor starts from it.'],
    go: { label: 'Open a Canvas', to: (s) => { const p = sel.projects(s).find((x) => sel.directions(s, x.id).length) ?? aProject(s); return p ? routes.canvas(p.id) : routes.projects(); } },
    picture: () => <span className="vg vg-canvas" aria-hidden="true"><i className="t t1" /><i className="t t2" /><i className="t t3" /><i className="t t4" /></span>,
  },
  {
    id: 'editor', title: 'Cut the video', min: 4, hue: 'ink',
    promise: 'Timelines, tracks and renders in one place. A project holds every variation of the video.',
    steps: ['Drop media on the player: it lands at the playhead.', 'Add a timeline for each variation. Tracks for media, sound and text appear as you drop.', 'Render freezes a version you can share, compare and download.'],
    go: { label: 'Open the Editor', to: (s) => { const p = aProject(s, true); return p ? routes.project(p.id) : routes.projects(); } },
    picture: () => <span className="vg vg-editor" aria-hidden="true"><i className="scr" /><i className="tk k1"><b /><b /></i><i className="tk k2"><b /><b /><b /></i><i className="tk k3"><b /></i><i className="ph" /></span>,
  },
  {
    id: 'draw', title: 'Draw your feedback', min: 2, hue: 'pink',
    promise: 'Press the pencil, circle what you mean on the picture, and say it. The comment stays with that moment.',
    steps: ['In the Editor, press the pencil. Draw straight on the player.', 'Type what you mean and press Enter: it is pinned to that second of that cut.', 'Open Comments to walk through them, answer and resolve.'],
    go: { label: 'Try the pencil', to: (s) => { const p = aProject(s, true); return p ? routes.project(p.id) : routes.projects(); } },
    picture: () => (
      <span className="vg vg-draw" aria-hidden="true">
        <i className="fr" />
        <svg viewBox="0 0 100 64" className="ink"><path d="M58 14c-14-3-27 4-27 15s12 17 26 15 22-11 19-20S66 13 52 16" pathLength="100" /></svg>
        <i className="cm"><b /><b /></i>
      </span>
    ),
  },
  {
    id: 'board', title: 'Track work on a board', min: 3, hue: 'yellow',
    promise: 'A task is a project on a board. Its card opens the brief, and the Canvas and the Editor are one step away.',
    steps: ['Open Tasks and choose a board. Every card is a video in the making.', 'Write a task with @name and a day, or ask AVA to add it.', 'Drag a card to the next column as the work moves. Open it: the brief comes first.'],
    go: { label: 'Open a board', to: (s) => routes.tasks(sel.boards(s)[0]?.id) },
    picture: () => <span className="vg vg-board" aria-hidden="true"><i className="c c1"><b /><b /></i><i className="c c2"><b /></i><i className="c c3"><b /><b /></i><i className="mv" /></span>,
  },
  {
    id: 'library', title: 'Keep it all in reach', min: 2, hue: 'peri',
    promise: 'Drop files into the Library, drag them between folders, and let AVA sort a pile into sections.',
    steps: ['Drop files from your computer anywhere in a folder.', 'Drag things onto a folder or a section. Hold ⌘ to pick several.', 'With a pile in front of you, ask AVA: “Organize everything in this folder”.'],
    go: { label: 'Open the Library', to: () => routes.library() },
    picture: () => <span className="vg vg-library" aria-hidden="true"><i className="fd"><b /></i><i className="f f1" /><i className="f f2" /><i className="f f3" /></span>,
  },
];

export function Learn() {
  const s = useAppState();
  const learned = sel.home(s).learned;
  const [open, setOpen] = useState<number | null>(null);
  const next = LESSONS.findIndex((l) => !learned.includes(l.id));
  const lead = next < 0 ? 0 : next;
  const done = LESSONS.filter((l) => learned.includes(l.id)).length;
  const cur = open === null ? null : LESSONS[open];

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
        {LESSONS.map((l, i) => {
          const isLead = i === lead;
          const ok = learned.includes(l.id);
          return (
            <li key={l.id} className={`lrn${isLead ? ' is-lead' : ''}${ok ? ' is-done' : ''}`} data-hue={l.hue}>
              <button type="button" className="lrn-a" onClick={() => setOpen(i)} aria-haspopup="dialog" aria-label={`Lesson ${i + 1}: ${l.title}, ${l.min} minutes${ok ? ', done' : ''}`}>
                <span className="lrn-pic">{l.picture()}</span>
                <span className="lrn-b">
                  {isLead ? <span className="lrn-eye">{next < 0 ? 'Once more' : done ? 'Next lesson' : 'Start here'} · {l.min} min</span> : null}
                  <span className="lrn-t"><span className="lrn-n">{String(i + 1).padStart(2, '0')}</span>{l.title}</span>
                  {isLead ? <span className="lrn-p">{l.promise}</span> : null}
                  {isLead ? <span className="lrn-cta">Open the lesson<Icon name="arrowRight" size={14} /></span> : null}
                </span>
                {ok ? <span className="lrn-ok" title="Done"><Icon name="check" size={12} /></span> : null}
              </button>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!cur} onClose={() => setOpen(null)} title={cur && open !== null ? `Lesson ${open + 1} of ${LESSONS.length}` : ''} width={860}>
        {cur && open !== null ? (
          <div className="lrn-dlg" data-hue={cur.hue} key={cur.id}>
            <div className="lrn-stage">{cur.picture()}</div>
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
