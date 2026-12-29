/* Home · tutorials: the pictures (prefix ls-). One scene per lesson: footage from the sample library with the
   product's own pieces laid over it (the console, a page of the brief, frames on the Canvas, the timeline, a drawn
   comment, cards of a board, a folder). A scene is drawn once, around a point at the top middle of its picture, in
   its own unit (1em), and the three places that show it open a window of a different width on it: a small card
   shows the middle, the large card and the open lesson show what lies around it too. The footage plays under the
   pointer and in the open lesson; with reduced motion nothing moves. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import './learn-scenes.css';

export type SceneId = 'ask' | 'brief' | 'canvas' | 'editor' | 'draw' | 'board' | 'library';

/** where a piece sits: x from the middle of the picture, y from its top, then its width, height and turn */
const at = (x: number, y: number, w?: number, h?: number, r?: number): CSSProperties =>
  ({ '--x': x, '--y': y, '--w': w, '--h': h, '--r': r ? `${r}deg` : undefined }) as CSSProperties;

const calm = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A piece of footage: its poster at rest, the clip itself while the scene is live. */
function Shot({ poster, video, live, style, className, children }: { poster: string; video?: string; live?: boolean; style?: CSSProperties; className?: string; children?: ReactNode }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [ever, setEver] = useState(false);
  const play = !!live && !!video;
  useEffect(() => { if (play && !calm()) setEver(true); }, [play]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (play) void v.play().catch(() => undefined);
    else v.pause();
  }, [play, ever]);
  return (
    <span className={`ls-p ls-f${className ? ' ' + className : ''}`} style={style}>
      <img src={poster} alt="" draggable={false} decoding="async" />
      {video && ever ? <video ref={ref} src={video} poster={poster} muted loop playsInline preload="auto" tabIndex={-1} /> : null}
      {children}
    </span>
  );
}

/** a teammate's pointer with their name */
function Pointer({ name, style }: { name?: string; style: CSSProperties }) {
  return (
    <span className="ls-p ls-cur" style={style}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4l14 6-6 2-2 6z" /></svg>
      {name ? <span className="ls-tag">{name}</span> : null}
    </span>
  );
}

const Who = ({ initials, client }: { initials: string; client?: boolean }) => <span className={`ls-av${client ? ' is-client' : ''}`}>{initials}</span>;

/* ---------- 1. ask: a sentence in the console, and what AVA answers with ---------- */
function Ask({ live }: { live: boolean }) {
  return (
    <>
      <Shot poster="/media/poster/host.jpg" video="/media/video/host.mp4" live={live} style={at(3.4, 2, 12, 21.3)} />
      <Shot poster="/media/poster/creator.jpg" className="is-far" style={at(16.8, 5.6, 9, 16)} />
      <span className="ls-p ls-g ls-console" style={at(-14.2, 2.4, 20.4, 6.4)}>
        <span className="ls-t ls-typed">What needs me today?<i className="ls-caret" /></span>
        <span className="ls-tools"><Icon name="plus" /><Icon name="attach" /><Icon name="mic" /></span>
        <span className="ls-go"><Icon name="arrowUp" /></span>
      </span>
      <span className="ls-p ls-g ls-reply" style={at(-11.1, 9.9)}>
        <span className="ls-mark"><AvaGlyph size={16} /></span>
        <span className="ls-t">Two cuts to review.</span>
      </span>
      <span className="ls-p ls-g ls-pill" style={at(-11.1, 16.6)}><Icon name="projects" /><span className="ls-t">Make it a project</span></span>
    </>
  );
}

/* ---------- 2. brief: a line with a name and a day, and a sentence seen as a picture ---------- */
function Brief({ live }: { live: boolean }) {
  return (
    <>
      <span className="ls-p ls-page" style={at(-14.6, 2.2, 19.4, 30)}>
        <span className="ls-h">Spring teaser</span>
        <span className="ls-todo">
          <i className="ls-box" />
          <span className="ls-t">Shoot the kitchen</span>
          <span className="ls-chips">
            <span className="ls-chip"><Who initials="SR" />Sofia</span>
            <span className="ls-chip is-day"><Icon name="calendar" />Fri</span>
          </span>
        </span>
        <span className="ls-t ls-line"><mark>Her first allowance.</mark></span>
        <span className="ls-todo is-done">
          <i className="ls-box"><Icon name="check" /></i>
          <span className="ls-t">Lock the script</span>
        </span>
        <span className="ls-todo">
          <i className="ls-box" />
          <span className="ls-t">Record the voice</span>
          <span className="ls-chips">
            <span className="ls-chip"><Who initials="MR" />Marco</span>
            <span className="ls-chip is-day"><Icon name="calendar" />Mon</span>
          </span>
        </span>
      </span>
      <Shot poster="/media/poster/teen.jpg" video="/media/video/teen.mp4" live={live} style={at(3.6, 3.2, 11.4, 20.3)} />
      <span className="ls-p ls-g ls-pill" style={at(1.9, 11.3)}><Icon name="sparkle" /><span className="ls-t">Visualise</span></span>
      <Pointer style={at(9, 13)} />
    </>
  );
}

/* ---------- 3. canvas: directions side by side, one chosen, more like it one press away ---------- */
function Canvas({ live }: { live: boolean }) {
  return (
    <>
      <Shot poster="/media/fx/photo_collage.jpg" className="is-far" style={at(-25, 6, 8.6, 15.3)} />
      <Shot poster="/media/fx/comic_panel.jpg" style={at(-15.2, 4.4, 8.6, 15.3)}><b className="ls-let">A</b></Shot>
      <Shot poster="/media/fx/paper_cut.jpg" video="/media/fx/paper_cut.mp4" live={live} className="is-on" style={at(-5, 2, 10, 17.8)}><b className="ls-let">B</b></Shot>
      <Shot poster="/media/fx/kinetic_captions.jpg" style={at(6.6, 3.6, 8.6, 15.3)}><b className="ls-let">C</b></Shot>
      <Shot poster="/media/fx/light_painting.jpg" className="is-far" style={at(16.8, 5.4, 8.6, 15.3)} />
      <span className="ls-p ls-pick" style={at(3.7, 0.8, 2.6, 2.6)}><Icon name="check" /></span>
      <span className="ls-p ls-g ls-pill" style={at(-4.2, 10.4)}><Icon name="sparkle" /><span className="ls-t">More like this</span></span>
      <Pointer name="Ana" style={at(6.3, 12)} />
    </>
  );
}

/* ---------- 4. editor: the player, the tracks under it, the playhead, the other timelines and the renders ---------- */
const WAVE = Array.from({ length: 96 }, (_, i) => 2.2 + Math.abs(Math.sin(i * 0.53) * 4.2 + Math.sin(i * 1.71) * 2.6 + Math.sin(i * 0.13) * 1.6));
const clip = (src: string, x: number, w: number, on?: boolean) => (
  <i className={`ls-clip${on ? ' is-on' : ''}`} style={{ left: `${x}em`, width: `${w}em`, backgroundImage: `url(${src})` }} />
);
function Editor({ live }: { live: boolean }) {
  return (
    <>
      <Shot poster="/media/poster/creator.jpg" video="/media/video/creator.mp4" live={live} style={at(-5, 1.6, 10, 17.8)} />
      <span className="ls-p ls-g ls-menu" style={at(6.6, 2.8, 10.2)}>
        <span className="ls-row is-on"><i className="ls-live" />Main<em>0:42</em></span>
        <span className="ls-row">Teaser<em>0:15</em></span>
        <span className="ls-row">Square<em>0:30</em></span>
      </span>
      <span className="ls-p ls-g ls-pill ls-rend" style={at(-11.1, 5.2)}><span className="ls-t">Renders</span><b className="ls-t">3</b></span>
      <span className="ls-p ls-tl" style={at(-23, 10.2, 46, 16)}>
        <i className="ls-ruler" />
        <i className="ls-dot" style={{ left: '14.4em' }} />
        <i className="ls-dot" style={{ left: '30.8em' }} />
        {clip('/media/poster/host.jpg', 2.5, 12.6)}
        {clip('/media/poster/creator.jpg', 15.4, 12.8, true)}
        {clip('/media/poster/teen.jpg', 28.5, 9.4)}
        {clip('/media/fx/kinetic_captions.jpg', 38.2, 7.8)}
        <i className="ls-txt" style={{ left: '15.4em', width: '7.4em' }}>One rule</i>
        <i className="ls-txt" style={{ left: '28.5em', width: '7.6em' }}>In one month</i>
        <svg className="ls-wave" viewBox="0 0 384 16" preserveAspectRatio="none" aria-hidden="true">
          {WAVE.map((h, i) => <rect key={i} x={i * 4 + 1} y={8 - h / 2} width={2} height={h} rx={1} />)}
        </svg>
        <svg className="ls-wave is-2" viewBox="0 0 384 16" preserveAspectRatio="none" aria-hidden="true">
          {WAVE.map((_, i) => { const h = WAVE[(i * 7 + 11) % WAVE.length] * 0.8; return <rect key={i} x={i * 4 + 1} y={8 - h / 2} width={2} height={h} rx={1} />; })}
        </svg>
        <i className="ls-ph" />
      </span>
    </>
  );
}

/* ---------- 5. draw: a line round what is meant, and the words pinned to that second. The frame stands still:
   a comment belongs to one moment. ---------- */
function Draw() {
  return (
    <>
      <Shot poster="/media/fx/kinetic_captions.jpg" style={at(-8.6, 2, 12, 21.3)} />
      <svg className="ls-p ls-ink" style={at(-10.4, 2.3, 11.7, 5.76)} viewBox="0 0 130 64" aria-hidden="true">
        <path pathLength={100} d="M27 36C19 20 44 9 73 11c27 2 44 14 38 28-6 13-40 18-66 13C24 48 15 37 22 25c5-8 17-13 31-15" />
      </svg>
      <span className="ls-p ls-pen" style={at(-5.95, 1.5)}><Icon name="draw" /></span>
      <span className="ls-p ls-g ls-dock" style={at(-11.1, 8.6)}>
        <i className="ls-add"><Icon name="plus" /></i>
        <i className="ls-pencil"><Icon name="draw" /></i>
      </span>
      <span className="ls-p ls-g ls-say" style={at(1.4, 7.3, 11)}>
        <span className="ls-who"><Who initials="LO" client /><b>Laura</b><em>0:04</em></span>
        <span className="ls-t">The caption is cut off here.</span>
      </span>
      <span className="ls-p ls-g ls-say is-answer" style={at(3, 14.5, 9.4)}>
        <span className="ls-who"><Who initials="MR" /><b>Marco</b><i className="ls-done"><Icon name="check" /></i></span>
        <span className="ls-t">Fixed in v4.</span>
      </span>
    </>
  );
}

/* ---------- 6. board: columns of cards, and one on its way to the next column ---------- */
function Card({ title, poster, video, live, who, due, style, up }: { title: string; poster: string; video?: string; live?: boolean; who: string; due: string; style: CSSProperties; up?: boolean }) {
  return (
    <span className={`ls-p ls-card${up ? ' is-up' : ''}`} style={style}>
      <Shot poster={poster} video={video} live={live} className="ls-th" />
      <span className="ls-t ls-ct">{title}</span>
      <span className="ls-cf"><Who initials={who} /><span className="ls-s">{due}</span></span>
    </span>
  );
}
function Board({ live }: { live: boolean }) {
  return (
    <>
      <span className="ls-p ls-col" style={at(-25, 2, 11.8, 36)}><span className="ls-col-h">Brief<i>2</i></span></span>
      <span className="ls-p ls-col" style={at(-12.2, 2, 11.8, 36)}><span className="ls-col-h">In production<i>3</i></span></span>
      <span className="ls-p ls-col" style={at(0.6, 2, 11.8, 36)}><span className="ls-col-h">In review<i>1</i></span></span>
      <span className="ls-p ls-col" style={at(13.4, 2, 11.8, 36)}><span className="ls-col-h">Done<i>4</i></span></span>
      <Card title="Money lesson: Fixed costs" poster="/media/poster/money_v1.jpg" who="AS" due="Mon" style={at(-24.2, 4.8, 10.2)} />
      <Card title="Spend smarter: host" poster="/media/poster/host.jpg" who="EA" due="Wed" style={at(-11.4, 4.8, 10.2)} />
      <Card title="Safe Kids: teen hook" poster="/media/poster/teen.jpg" who="SR" due="Thu" style={at(-11.4, 16.6, 10.2)} />
      <span className="ls-p ls-slot" style={at(1.4, 4.8, 10.2, 11)} />
      <Card title="Holiday campaign" poster="/media/fx/photo_collage.jpg" who="AS" due="Next week" style={at(1.4, 16.6, 10.2)} />
      <Card title="Money lesson, v2" poster="/media/poster/money_v3.jpg" who="MR" due="Done" style={at(14.2, 4.8, 10.2)} />
      <Card up title="Family Hub: creator UGC" poster="/media/poster/creator.jpg" video="/media/video/creator.mp4" live={live} who="MR" due="Fri" style={at(-0.9, 5.9, 10.2, undefined, 4)} />
      <Pointer name="Marco" style={at(5, 10.2)} />
    </>
  );
}

/* ---------- 7. library: a folder that takes what is dropped on it, and the sections AVA sorted it into ---------- */
function Library({ live }: { live: boolean }) {
  return (
    <>
      <span className="ls-p ls-fold-b" style={at(-14.2, 6.8, 24, 14.4)} />
      <Shot poster="/media/poster/clip_canvas.jpg" className="ls-file" style={at(-11.2, 2.7, 6.2, 9, -8)} />
      <Shot poster="/media/poster/host.jpg" video="/media/video/host.mp4" live={live} className="ls-file" style={at(-6.3, 1.5, 6.2, 9, 3)} />
      <Shot poster="/media/poster/clip_speed.jpg" className="ls-file" style={at(-1.2, 2.5, 6.2, 9, 10)} />
      <span className="ls-p ls-fold-f" style={at(-14.2, 8.5, 24, 12.7)}>
        <span className="ls-fold-n">Client footage<i>24</i></span>
        <span className="ls-secs"><span className="ls-mark"><AvaGlyph size={16} /></span><i>Interviews<b>9</b></i><i>B-roll<b>11</b></i><i>Stills<b>4</b></i></span>
      </span>
      <Shot poster="/media/poster/teen.jpg" className="ls-file is-up" style={at(6.2, 2.2, 6, 8.6, 8)}><b className="ls-n">3</b></Shot>
      <Pointer style={at(9.2, 8.3)} />
      <span className="ls-p ls-fold-b is-far" style={at(13.6, 14.4, 9, 8)} />
      <span className="ls-p ls-fold-f is-far" style={at(13.6, 15.6, 9, 6.8)}><span className="ls-fold-n">Brand</span></span>
    </>
  );
}

const SCENES: Record<SceneId, (p: { live: boolean }) => ReactNode> = { ask: Ask, brief: Brief, canvas: Canvas, editor: Editor, draw: Draw, board: Board, library: Library };

/** The picture of one lesson. `live` plays its footage and sets its pieces moving. */
export function Scene({ id, live = false }: { id: SceneId; live?: boolean }) {
  const Body = SCENES[id];
  return <span className={`ls ls-${id}${live ? ' is-live' : ''}`} aria-hidden="true"><Body live={live} /></span>;
}
