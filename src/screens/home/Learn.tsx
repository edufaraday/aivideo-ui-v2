/* Home · tutorials (prefix lrn-; the pictures are in LearnScenes.tsx). Seven short videos that follow the way a
   video is made here: ask, brief, look, cut, comment, track, keep. A card carries the name of the part of the
   product it teaches and shows that part itself; under the pointer its picture moves and a play button appears.
   Opening one plays its video from YouTube, with one button under it that goes to the real place. The tutorial
   you have not opened yet is the large card, with the one pink button of the row. What you have opened shows a
   tick where its number was, per person. */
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
  /** the part of the product, by the name it has everywhere else: the card's title */
  name: string;
  /** what its video shows, in a few words */
  line: string;
  hue: Hue;
  /** the YouTube id of its video */
  video: string;
  /** the real place to try it */
  go: { label: string; to: (s: State) => string };
};

/** Until every tutorial has a video of its own on YouTube, each one plays this stand-in. */
const STAND_IN = 'aqz-KE-bpKQ';
const embed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`;

/** the project a lesson opens: the one opened last, with a cut when the lesson needs one */
const aProject = (s: State, withCut = false) => {
  const all = sel.projects(s);
  const pool = withCut ? all.filter((p) => p.versionIds.length) : all;
  return s.recent.map((id) => pool.find((p) => p.id === id)).find(Boolean) ?? pool[0] ?? all[0];
};

const LESSONS: Lesson[] = [
  { id: 'ask', name: 'AVA', line: 'Start with a sentence', hue: 'pink', video: STAND_IN, go: { label: 'Ask AVA something', to: () => routes.talk('new') } },
  { id: 'brief', name: 'Doc', line: 'Write the brief once', hue: 'yellow', video: STAND_IN, go: { label: 'Open a Doc', to: (s) => { const p = aProject(s); return p ? routes.doc(p.id) : routes.projects(); } } },
  { id: 'canvas', name: 'Canvas', line: 'Find the look', hue: 'peri', video: STAND_IN, go: { label: 'Open a Canvas', to: (s) => { const p = sel.projects(s).find((x) => sel.directions(s, x.id).length) ?? aProject(s); return p ? routes.canvas(p.id) : routes.projects(); } } },
  { id: 'editor', name: 'Editor', line: 'Cut the video', hue: 'ink', video: STAND_IN, go: { label: 'Open the Editor', to: (s) => { const p = aProject(s, true); return p ? routes.project(p.id) : routes.projects(); } } },
  { id: 'draw', name: 'Comments', line: 'Draw your feedback', hue: 'yellow', video: STAND_IN, go: { label: 'Try the pencil', to: (s) => { const p = aProject(s, true); return p ? routes.project(p.id) : routes.projects(); } } },
  { id: 'board', name: 'Boards', line: 'Track every video', hue: 'ink', video: STAND_IN, go: { label: 'Open a board', to: (s) => routes.tasks(sel.boards(s)[0]?.id) } },
  { id: 'library', name: 'Storage', line: 'Organize your files', hue: 'peri', video: STAND_IN, go: { label: 'Open Storage', to: () => routes.library() } },
];

/** One tutorial on Home. Its picture is live under the pointer and under keyboard focus. */
function LessonCard({ lesson: l, index: i, lead, done, eye, onOpen }: { lesson: Lesson; index: number; lead: boolean; done: boolean; eye: string; onOpen: () => void }) {
  const [live, setLive] = useState(false);
  return (
    <li className={`lrn${lead ? ' is-lead' : ''}${done ? ' is-done' : ''}`} data-hue={l.hue}>
      <button
        type="button" className="lrn-a" onClick={onOpen} aria-haspopup="dialog"
        aria-label={`Play tutorial ${i + 1}: ${l.name}. ${l.line}${done ? ', watched' : ''}`}
        onPointerEnter={() => setLive(true)} onPointerLeave={() => setLive(false)}
        onFocus={(e) => setLive(e.currentTarget.matches(':focus-visible'))} onBlur={() => setLive(false)}
      >
        <span className="lrn-pic"><Scene id={l.id} live={live} /></span>
        <span className="lrn-b">
          {lead ? <span className="lrn-eye">{eye}</span> : null}
          <span className="lrn-t">{done && !lead ? <span className="lrn-n is-ok"><Icon name="check" size={14} /></span> : <span className="lrn-n">{String(i + 1).padStart(2, '0')}</span>}{l.name}</span>
          <span className="lrn-s">{l.line}</span>
          <span className="lrn-play"><Icon name="play" size={lead ? 17 : 13} /></span>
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
  const eye = next < 0 ? 'Once more' : done ? 'Up next' : 'Start here';

  /** opening a tutorial is watching it */
  const show = (i: number) => {
    setOpen(i);
    actions.setLearned(LESSONS[i].id, true);
  };
  const tryIt = (l: Lesson) => {
    setOpen(null);
    navigate(l.go.to(s));
  };

  return (
    <section className="hm-sec hm-learn" aria-labelledby="hm-learn-h">
      <div className="hm-sec-h">
        <h2 id="hm-learn-h" className="hm-h">Tutorials</h2>
        <span className="lrn-prog" aria-label={`${done} of ${LESSONS.length} watched`}>
          <span className="lrn-dots" aria-hidden="true">{LESSONS.map((l) => <i key={l.id} className={learned.includes(l.id) ? 'on' : ''} />)}</span>
          {done === LESSONS.length ? 'All watched' : `${done} of ${LESSONS.length}`}
        </span>
      </div>
      <ul className="lrn-grid">
        {LESSONS.map((l, i) => <LessonCard key={l.id} lesson={l} index={i} lead={i === lead} done={learned.includes(l.id)} eye={eye} onOpen={() => show(i)} />)}
      </ul>

      <Dialog open={!!cur} onClose={() => setOpen(null)} title={cur && open !== null ? `Tutorial ${open + 1} of ${LESSONS.length}` : ''} width={860}>
        {cur && open !== null ? (
          <div className="lrn-dlg" key={cur.id}>
            <div className="lrn-video">
              <iframe
                src={embed(cur.video)} aria-label={`${cur.name}: ${cur.line}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
              />
            </div>
            <div className="lrn-meta">
              <div className="lrn-say">
                <h3 className="lrn-h">{cur.name}</h3>
                <p className="lrn-lead">{cur.line}</p>
              </div>
              <div className="lrn-act">
                {open < LESSONS.length - 1 ? <button type="button" className="btn ghost" onClick={() => show(open + 1)}>Next</button> : null}
                <button type="button" className="btn pri" onClick={() => tryIt(cur)}>{cur.go.label}<Icon name="arrowRight" size={15} /></button>
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
