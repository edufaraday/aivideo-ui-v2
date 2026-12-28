/* Home's three doors (prefix dr-): Doc, Canvas, Editor, under the console and outside it.

   A door is the place itself, seen small: a sheet of paper with its title, a board with cards on it, a cut under
   its playhead. Each is drawn at its real scale in HTML, so nothing here is an icon. At rest the three are quiet
   and the same weight. Under the pointer (or the keyboard) one comes on and moves the way it is used: the page
   lights and a line is written, the cards part and are joined, the playhead runs. A press steps in; the project
   opens in that view. A file carried over the page can be let go on a door: it opens there with the file. */
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import type { ProjectView } from '@/app/open';
import { media } from '@/data/seed';
import './doors.css';

const DOORS: { view: ProjectView; name: string }[] = [
  { view: 'doc', name: 'Doc' },
  { view: 'canvas', name: 'Canvas' },
  { view: 'editor', name: 'Editor' },
];
/** the sound under the cut, as heights (per cent of its lane) */
const WAVE = [22, 38, 30, 56, 74, 48, 34, 62, 86, 58, 40, 28, 46, 70, 92, 66, 44, 32, 52, 78, 60, 36, 26, 42, 64, 82, 54, 38, 30, 48, 72, 58, 34, 24, 40, 62, 50, 30, 22, 36, 54, 44, 28, 20];
const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');

export function Doors({ locked, dropping, onStart }: {
  locked?: boolean;
  /** a file is being carried over the page */
  dropping?: boolean;
  onStart: (view: ProjectView, files?: File[]) => void;
}) {
  const [over, setOver] = useState<ProjectView | null>(null);
  const [going, setGoing] = useState<ProjectView | null>(null);
  useEffect(() => { if (!locked) setGoing(null); }, [locked]);
  useEffect(() => { if (!dropping) setOver(null); }, [dropping]);
  const go = (view: ProjectView, files?: File[]) => { setGoing(view); onStart(view, files); };
  return (
    <div className="dr-row" role="group" aria-label="Start in" data-drop={dropping || undefined} data-going={going ?? undefined}>
      {/* talking to AVA is one way to start; these three are the other */}
      <div className="dr-or" role="separator"><span>or</span></div>
      {DOORS.map((d) => (
        <button
          key={d.view} type="button" className="dr" data-view={d.view} disabled={locked}
          data-over={over === d.view || undefined} data-go={going === d.view || undefined}
          aria-label={`New ${d.name}`}
          onClick={() => go(d.view)}
          onDragOver={(e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (over !== d.view) setOver(d.view); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((v) => (v === d.view ? null : v)); }}
          onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); const got = [...e.dataTransfer.files]; setOver(null); if (got.length) go(d.view, got); }}
        >
          <span className="dr-s" aria-hidden="true">{d.view === 'doc' ? <DocScene /> : d.view === 'canvas' ? <CanvasScene /> : <EditorScene />}</span>
          <span className="dr-n">{d.name}</span>
        </button>
      ))}
    </div>
  );
}

/** a sheet with its title; the caret waits after it */
const DocScene = () => (
  <span className="dr-doc">
    <i className="dr-sheet is-back" />
    <span className="dr-sheet">
      <b>Untitled<i className="dr-caret" /></b>
      <i className="dr-l" /><i className="dr-l" /><i className="dr-l is-new" />
    </span>
  </span>
);

/** a board: three things on a dot grid, two of them joined */
const CanvasScene = () => (
  <span className="dr-cv">
    <i className="dr-grid" />
    <svg className="dr-wire" viewBox="0 0 232 132" preserveAspectRatio="xMaxYMin meet">
      <path d="M143 60.5 C 156 60.5, 149 99, 162 99" pathLength={1} />
      <circle className="a" cx="143" cy="60.5" r="2.4" /><circle className="b" cx="162" cy="99" r="2.4" />
    </svg>
    <span className="dr-c c1"><img src={media.poster('clip_ui')} alt="" draggable={false} /></span>
    <span className="dr-c c2"><img src={media.img('hub_2.jpg')} alt="" draggable={false} /></span>
    <span className="dr-c c3"><i /><i /><i /></span>
    <svg className="dr-cur" viewBox="0 0 14 16"><path d="M1.6 1.3v11l3-2.6 2.1 4.4 1.9-.9-2.1-4.3 4.1-.3Z" /></svg>
  </span>
);

/** a cut: two clips of real frames, the sound under them, and the playhead */
function EditorScene() {
  const scene = useRef<HTMLSpanElement>(null);
  const head = useRef<HTMLSpanElement>(null);
  const run = useRef<Animation | null>(null);
  // The playhead runs while the door is entered and comes back from wherever it was when it is left: a loop that
  // is cut off would jump, so its motion is driven here and not by a keyframe.
  useEffect(() => {
    const door = scene.current?.closest<HTMLElement>('.dr');
    const el = head.current;
    if (!door || !el || !el.animate) return;
    const start = () => {
      if (still() || run.current) return;
      run.current = el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(var(--dr-run))' }], { duration: 2800, iterations: Infinity, easing: 'linear' });
    };
    const stop = () => {
      const a = run.current;
      if (!a) return;
      run.current = null;
      const at = getComputedStyle(el).transform;
      a.cancel();
      el.animate([{ transform: at === 'none' ? 'translateX(0)' : at }, { transform: 'translateX(0)' }], { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    };
    door.addEventListener('pointerenter', start);
    door.addEventListener('pointerleave', stop);
    door.addEventListener('focus', start);
    door.addEventListener('blur', stop);
    return () => {
      door.removeEventListener('pointerenter', start);
      door.removeEventListener('pointerleave', stop);
      door.removeEventListener('focus', start);
      door.removeEventListener('blur', stop);
      run.current?.cancel();
      run.current = null;
    };
  }, []);
  const strip = { backgroundImage: `url(${media.poster('money_v3_strip')})` } as CSSProperties;
  return (
    <span className="dr-ed" ref={scene}>
      <i className="dr-ruler" />
      <span className="dr-lane is-v">
        <i className="dr-clip a" style={strip} /><i className="dr-clip b" style={strip} />
      </span>
      <span className="dr-lane is-a">
        <span className="dr-wave">{WAVE.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span>
      </span>
      <span className="dr-ph" ref={head}><i /></span>
    </span>
  );
}
