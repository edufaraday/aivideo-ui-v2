/* Home · tutorials: the pictures (prefix ls-). One scene per tutorial, each with a source of its own: the console
   over the host's footage, a page of the Doc, three looks of one video on the Canvas, a player over its clips, a
   drawn comment on an illustration, cards of a board, a folder with what a brand keeps in it. A scene is drawn
   once, around a point at the top middle of its picture, in its own unit (1em); a small card shows the middle of
   it and the large card what lies around it too. Under the pointer a scene is live: footage plays, the to-do is
   ticked, the card is dragged to the next column, the files rise from the folder. With reduced motion nothing
   moves. */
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

/* ---------- 2. brief: the page alone. One line with a name and a day, one line done ---------- */
function Brief() {
  return (
    <>
      <span className="ls-p ls-page" style={at(-14.6, 2.2, 25.4, 30)}>
        <span className="ls-h">Spring teaser</span>
        <span className="ls-todo">
          <i className="ls-box"><Icon name="check" /></i>
          <span className="ls-t">Shoot the kitchen</span>
          <span className="ls-chips">
            <span className="ls-chip"><Who initials="SR" />Sofia</span>
            <span className="ls-chip is-day"><Icon name="calendar" />Fri</span>
          </span>
        </span>
        <span className="ls-todo is-done">
          <i className="ls-box"><Icon name="check" /></i>
          <span className="ls-t">Lock the script</span>
        </span>
      </span>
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
      <Shot poster="/media/poster/teen.jpg" video="/media/video/teen.mp4" live={live} style={at(-6.4, 1.6, 12.8, 7.2)} />
      <span className="ls-p ls-tl" style={at(-23, 9.6, 46, 6.2)}>
        <i className="ls-ruler" />
        {clip('/media/poster/teen.jpg', 2.5, 12.6)}
        {clip('/media/poster/teen.jpg', 15.4, 12.8, true)}
        {clip('/media/poster/teen.jpg', 28.5, 15)}
        <i className="ls-ph" />
      </span>
    </>
  );
}

/* ---------- 5. draw: a line round what is meant, and the words pinned to it ---------- */
function Draw() {
  return (
    <>
      <Shot poster="/media/poster/clip_speed.jpg" style={at(-8.6, 2, 12, 21.3)} />
      <svg className="ls-p ls-ink" style={at(-8.5, 5.4, 11.7, 5.76)} viewBox="0 0 130 64" aria-hidden="true">
        <path pathLength={100} d="M27 36C19 20 44 9 73 11c27 2 44 14 38 28-6 13-40 18-66 13C24 48 15 37 22 25c5-8 17-13 31-15" />
      </svg>
      <span className="ls-p ls-pen" style={at(-4.05, 4.6)}><Icon name="draw" /></span>
      <span className="ls-p ls-g ls-say" style={at(1.6, 2.6, 10.8)}>
        <span className="ls-who"><Who initials="LO" client /><b>Laura</b><em>0:04</em></span>
        <span className="ls-t">Make the shield bigger.</span>
      </span>
    </>
  );
}

/* ---------- 6. board: two columns of cards. At rest one card is in the air on its way to the next column; live,
   it is picked up, the column closes behind it, and it lands in the place that waits ---------- */
function Task({ title, who, due, style, drag }: { title: string; who: string; due: string; style?: CSSProperties; drag?: boolean }) {
  return (
    <span className={`${style ? 'ls-p ' : ''}ls-card${drag ? ' ls-drag' : ''}`} style={style}>
      <span className="ls-t ls-ct">{title}</span>
      <span className="ls-cf"><Who initials={who} /><span className="ls-s">{due}</span></span>
    </span>
  );
}
function Board() {
  return (
    <>
      <span className="ls-p ls-col" style={at(-12.2, 2, 11.8, 36)}><span className="ls-col-h">In production</span></span>
      <span className="ls-p ls-col" style={at(0.6, 2, 11.8, 36)}><span className="ls-col-h">In review</span></span>
      <span className="ls-p ls-rest" style={at(-11.4, 10.9, 10.2)}>
        <Task title="Fixed costs" who="EA" due="Wed" />
        <Task title="Spring teaser" who="SR" due="Mon" />
        <Task title="Founder story" who="LO" due="Jun 3" />
      </span>
      <span className="ls-p ls-slot" style={at(1.4, 4.8, 10.2, 5.4)} />
      <Task title="Launch film" who="JP" due="Thu" style={at(1.4, 10.9, 10.2, 5.4)} />
      <Task title="Kitchen reel" who="EA" due="Tue" style={at(1.4, 17, 10.2, 5.4)} />
      <Task drag title="Three rules" who="MR" due="Fri" style={at(-11.4, 4.8, 10.2, 5.4)} />
    </>
  );
}

/* ---------- 7. storage: a folder, and what a brand keeps in it: a sound, a typeface, its colours ---------- */
const BARS = [1.1, 2.3, 3.5, 2.1, 4.2, 2.8, 1.5, 3.2, 2, 1.2];
function Library() {
  return (
    <>
      <span className="ls-p ls-fold-b" style={at(-14.2, 6.8, 24, 14.4)} />
      <span className="ls-p ls-file ls-tile is-sound" style={at(-11.2, 2.7, 6.6, 9.4, -8)}>
        {BARS.map((v, k) => <i key={k} style={{ height: `${v}em` }} />)}
      </span>
      <span className="ls-p ls-file ls-tile is-type" style={at(-4.9, 1.5, 6.6, 9.4, 3)}><b>Aa</b></span>
      <span className="ls-p ls-file ls-tile is-swatch" style={at(1.4, 2.5, 6.6, 9.4, 9)}><i /><i /><i /></span>
      <span className="ls-p ls-fold-f" style={at(-14.2, 8.5, 24, 12.7)}>
        <span className="ls-fold-n">Brand kit<i>12</i></span>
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
