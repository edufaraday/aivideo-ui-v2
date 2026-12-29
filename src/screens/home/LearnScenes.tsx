/* Home · tutorials: the pictures (prefix ls-). One scene per lesson: footage from the sample library with the
   product's own pieces laid over it (the console, a page of the brief, frames on the Canvas, the timeline, a drawn
   comment, cards of a board, a folder). A scene is drawn once, around a point at the top middle of its picture, in
   its own unit (1em), and the three places that show it open a window of a different width on it: a small card
   shows the middle, the large card and the open lesson show what lies around it too. The footage plays under the
   pointer and in the open lesson; with reduced motion nothing moves. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '@/ui/Icon';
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

const Who = ({ initials, client }: { initials: string; client?: boolean }) => <span className={`ls-av${client ? ' is-client' : ''}`}>{initials}</span>;

/* ---------- 1. ask: a sentence in the console ---------- */
function Ask({ live }: { live: boolean }) {
  return (
    <>
      <Shot poster="/media/poster/host.jpg" video="/media/video/host.mp4" live={live} style={at(3.4, 2, 12, 21.3)} />
      <span className="ls-p ls-g ls-console" style={at(-14.2, 2.4, 20.4, 6.4)}>
        <span className="ls-t ls-typed">What needs me today?<i className="ls-caret" /></span>
        <span className="ls-tools"><Icon name="plus" /><Icon name="attach" /><Icon name="mic" /></span>
        <span className="ls-go"><Icon name="arrowUp" /></span>
      </span>
    </>
  );
}

/* ---------- 2. brief: a page, and one line with a name and a day ---------- */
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
      </span>
      <Shot poster="/media/poster/teen.jpg" video="/media/video/teen.mp4" live={live} style={at(3.6, 3.2, 11.4, 20.3)} />
    </>
  );
}

/* ---------- 3. canvas: three directions side by side, one chosen ---------- */
function Canvas({ live }: { live: boolean }) {
  return (
    <>
      <Shot poster="/media/fx/comic_panel.jpg" style={at(-15.2, 4.4, 8.6, 15.3)} />
      <Shot poster="/media/fx/paper_cut.jpg" video="/media/fx/paper_cut.mp4" live={live} className="is-on" style={at(-5, 2, 10, 17.8)} />
      <Shot poster="/media/fx/kinetic_captions.jpg" style={at(6.6, 3.6, 8.6, 15.3)} />
      <span className="ls-p ls-pick" style={at(3.7, 0.8, 2.6, 2.6)}><Icon name="check" /></span>
    </>
  );
}

/* ---------- 4. editor: the player, the clips under it, the playhead ---------- */
const clip = (src: string, x: number, w: number, on?: boolean) => (
  <i className={`ls-clip${on ? ' is-on' : ''}`} style={{ left: `${x}em`, width: `${w}em`, backgroundImage: `url(${src})` }} />
);
function Editor({ live }: { live: boolean }) {
  return (
    <>
      <Shot poster="/media/poster/creator.jpg" video="/media/video/creator.mp4" live={live} style={at(-6.4, 1.6, 12.8, 7.2)} />
      <span className="ls-p ls-tl" style={at(-23, 9.6, 46, 6.2)}>
        <i className="ls-ruler" />
        {clip('/media/poster/host.jpg', 2.5, 12.6)}
        {clip('/media/poster/creator.jpg', 15.4, 12.8, true)}
        {clip('/media/poster/teen.jpg', 28.5, 9.4)}
        {clip('/media/fx/kinetic_captions.jpg', 38.2, 7.8)}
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
      <span className="ls-p ls-g ls-say" style={at(1.4, 7.3, 11)}>
        <span className="ls-who"><Who initials="LO" client /><b>Laura</b><em>0:04</em></span>
        <span className="ls-t">The caption is cut off here.</span>
      </span>
    </>
  );
}

/* ---------- 6. board: two columns, and one card on its way to the next ---------- */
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
      <span className="ls-p ls-col" style={at(-12.2, 2, 11.8, 36)}><span className="ls-col-h">In production</span></span>
      <span className="ls-p ls-col" style={at(0.6, 2, 11.8, 36)}><span className="ls-col-h">In review</span></span>
      <Card title="Spend smarter: host" poster="/media/poster/host.jpg" who="EA" due="Wed" style={at(-11.4, 4.8, 10.2)} />
      <span className="ls-p ls-slot" style={at(1.4, 4.8, 10.2, 11)} />
      <Card up title="Family Hub: creator UGC" poster="/media/poster/creator.jpg" video="/media/video/creator.mp4" live={live} who="MR" due="Fri" style={at(-0.9, 5.9, 10.2, undefined, 4)} />
    </>
  );
}

/* ---------- 7. library: a folder with what is in it ---------- */
function Library({ live }: { live: boolean }) {
  return (
    <>
      <span className="ls-p ls-fold-b" style={at(-14.2, 6.8, 24, 14.4)} />
      <Shot poster="/media/poster/clip_canvas.jpg" className="ls-file" style={at(-11.2, 2.7, 6.6, 9.4, -8)} />
      <Shot poster="/media/poster/host.jpg" video="/media/video/host.mp4" live={live} className="ls-file" style={at(-4.9, 1.5, 6.6, 9.4, 3)} />
      <Shot poster="/media/poster/clip_speed.jpg" className="ls-file" style={at(1.4, 2.5, 6.6, 9.4, 9)} />
      <span className="ls-p ls-fold-f" style={at(-14.2, 8.5, 24, 12.7)}>
        <span className="ls-fold-n">Client footage<i>24</i></span>
      </span>
    </>
  );
}

const SCENES: Record<SceneId, (p: { live: boolean }) => ReactNode> = { ask: Ask, brief: Brief, canvas: Canvas, editor: Editor, draw: Draw, board: Board, library: Library };

/** The picture of one lesson. `live` plays its footage and sets its pieces moving. */
export function Scene({ id, live = false }: { id: SceneId; live?: boolean }) {
  const Body = SCENES[id];
  return <span className={`ls ls-${id}${live ? ' is-live' : ''}`} aria-hidden="true"><Body live={live} /></span>;
}
