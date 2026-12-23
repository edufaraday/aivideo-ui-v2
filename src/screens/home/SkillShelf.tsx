/* Skills, seen as what they make (prefix sk-).

   A skill is chosen for its result, so its result is what is shown: the video it made, playing; the board it laid
   out; the page it wrote. Three places use the same picture of it:
   - the shelf under Home's console: every skill as a tall card, the one used last first. The card under the pointer
     plays. A press takes it;
   - the stage: the skill that was taken, large. The example plays with its parts along the line (a press on a part
     goes there), beside who wrote it, how often it is run, and something to try it on. The console above it already
     asks for the one thing it needs, so looking closer and running it are the same place;
   - the Library, where a skill's tile and its page show the same example. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { fmtAgo, sel, useAppState } from '@/data/store';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { PlayMark, clock, useScrub } from '@/ui/MiniPlayer';
import { skillLength, type RunSkill, type SkillShow } from './skills';
import './skills.css';

/** "2h ago", "just now", "yesterday": when it was last run, as words */
const used = (at: string) => { const a = fmtAgo(at); return /now|ago|yesterday|today/i.test(a) ? a : `${a} ago`; };
const still = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ---------- the picture of a skill: what it makes ---------- */

export function SkillPicture({ sk, play, big }: { sk: RunSkill; play?: boolean; big?: boolean }) {
  const show = sk.show;
  if (show.kind === 'video') return <VideoFace show={show} play={!!play} />;
  if (show.kind === 'board') return <BoardFace show={show} play={!!play} big={big} />;
  return <PageFace show={show} play={!!play} big={big} />;
}

function VideoFace({ show, play }: { show: SkillShow; play: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!play) { setOn(false); return; }
    if (v) void v.play().catch(() => undefined);
  }, [play]);
  return (
    <span className="sk-face is-video" data-on={on || undefined}>
      {show.poster ? <img src={show.poster} alt="" draggable={false} /> : null}
      {play && show.src ? <video ref={ref} src={show.src} muted loop playsInline preload="auto" onPlaying={() => setOn(true)} /> : null}
    </span>
  );
}

/** a board: the frames in order, each over the line it was drawn for */
function BoardFace({ show, play, big }: { show: SkillShow; play: boolean; big?: boolean }) {
  const frames = show.frames ?? [];
  const [over, setOver] = useState(-1);
  return (
    <span className={`sk-face is-board${big ? ' is-big' : ''}`} data-play={play || undefined}>
      {(big ? frames : frames.slice(0, 4)).map((f, i) => (
        <span key={f.image} className="sk-fr" style={{ '--n': i } as CSSProperties} onPointerEnter={big ? () => setOver(i) : undefined} onPointerLeave={big ? () => setOver(-1) : undefined}>
          <span className="sk-fr-m">
            <img src={f.image} alt="" draggable={false} />
            {big && over === i && f.video ? <video src={f.video} muted loop playsInline autoPlay /> : null}
            {big ? <i>{i + 1}</i> : null}
          </span>
          {big ? <span className="sk-fr-l">{f.line}</span> : <span className="sk-fr-b" aria-hidden="true"><i /><i /></span>}
        </span>
      ))}
    </span>
  );
}

/** a page: what a week came to, on paper */
function PageFace({ show, play, big }: { show: SkillShow; play: boolean; big?: boolean }) {
  const pg = show.page;
  if (!pg) return <span className="sk-face is-page" />;
  const top = Math.max(1, ...pg.days);
  return (
    <span className={`sk-face is-page${big ? ' is-big' : ''}`} data-play={play || undefined}>
      <span className="sk-pg">
        <span className="sk-pg-o">{pg.over}</span>
        <span className="sk-pg-t">{pg.title}</span>
        {pg.figures.length ? (
          <span className="sk-pg-f">{pg.figures.map((f) => <span key={f.of}><b>{f.n}</b><i>{f.of}</i></span>)}</span>
        ) : null}
        {pg.days.length ? (
          <span className="sk-pg-d" aria-hidden="true">{pg.days.map((d, i) => <i key={i} style={{ '--h': d / top, '--n': i } as CSSProperties} />)}</span>
        ) : null}
        <span className="sk-pg-w">
          {pg.waiting.map((w) => (big ? <span key={w}>{w}</span> : <i key={w} />))}
        </span>
      </span>
    </span>
  );
}

/* ---------- the shelf ---------- */

export function SkillShelf({ skills, index, onIndex, onTake }: {
  skills: RunSkill[];
  /** the one the arrows are on; none: -1 */
  index: number;
  onIndex: (i: number) => void;
  onTake: (sk: RunSkill, from: DOMRect | null) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const measure = () => {
    const el = row.current;
    if (!el) return;
    const next = { start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 };
    setEdge((e) => (e.start === next.start && e.end === next.end ? e : next));
  };
  useLayoutEffect(measure, [skills.length]);
  // the one the arrows are on is always in view
  useEffect(() => {
    if (index < 0) return;
    row.current?.querySelector<HTMLElement>(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: still() ? 'auto' : 'smooth' });
  }, [index]);
  // until one is pointed at, the one used last plays; with reduced motion nothing plays by itself
  const playing = index >= 0 ? index : still() ? -1 : 0;
  return (
    <div className="sk-shelf" role="listbox" aria-label="Skills" aria-orientation="horizontal" onPointerDown={(e) => e.preventDefault()}>
      <div className="sk-shelf-h">
        <span>Skills</span>
        <Link to={routes.library('skill')} className="sk-all" tabIndex={-1}>All {skills.length}<Icon name="arrowRight" size={13} /></Link>
      </div>
      <div className="sk-row" ref={row} onScroll={measure} data-start={edge.start || undefined} data-end={edge.end || undefined}>
        {skills.map((sk, i) => (
          <button
            key={sk.id} type="button" role="option" tabIndex={-1} id={`sk-${sk.id}`} className="sk-card" data-i={i} data-kind={sk.show.kind}
            aria-selected={i === index} style={{ '--n': i } as CSSProperties}
            onPointerMove={() => { if (index !== i) onIndex(i); }}
            onPointerLeave={() => onIndex(-1)}
            onClick={(e) => onTake(sk, e.currentTarget.querySelector('.sk-card-m')?.getBoundingClientRect() ?? null)}
          >
            <span className="sk-card-m">
              <SkillPicture sk={sk} play={i === playing} />
              {sk.show.seconds ? <span className="sk-len">{skillLength(sk.show.seconds)}</span> : null}
            </span>
            <span className="sk-card-t"><b>{sk.name}</b>{sk.version ? <i>{sk.version}</i> : null}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- the stage ---------- */

export function SkillStage({ sk, from, tried, canRun, onBack, onTry, onRun }: {
  sk: RunSkill;
  /** where its card was, so the picture grows from there */
  from: DOMRect | null;
  /** what is on the tray already (reference keys) */
  tried: string[];
  canRun: boolean;
  onBack: () => void;
  onTry: (t: SkillShow['tries'][number]) => void;
  onRun: () => void;
}) {
  const s = useAppState();
  const show = sk.show;
  const pic = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const by = sel.person(s, sk.by);
  const example = show.projectId ? sel.project(s, show.projectId) : undefined;
  // the picture grows out of the card that was pressed
  useLayoutEffect(() => {
    const el = pic.current;
    if (!el || !from || still() || !el.animate) return;
    const to = el.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const grow = el.animate([
      { transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` },
      { transformOrigin: '0 0', transform: 'none' },
    ], { duration: 520, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    // the effect can run twice: a second run must measure the picture at rest, not mid-flight
    return () => grow.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (x: number) => { const v = video.current; if (!v) return; v.currentTime = x; setT(x); void v.play().catch(() => undefined); };
  const now = show.parts.reduce((k, p, i) => (t + 0.05 >= p.at ? i : k), 0);
  return (
    <div className="sk-stage" data-kind={show.kind} data-grow={from && !still() ? '' : undefined} role="group" aria-label={sk.full} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('a')) e.preventDefault(); }}>
      <div className="sk-pic" ref={pic}>
        {show.kind === 'video' ? <SkillPlayer show={show} vref={video} t={t} onTime={setT} /> : <SkillPicture sk={sk} play big />}
      </div>
      <div className="sk-about">
        <div className="sk-about-h">
          <h3 className="sk-name">{sk.name}{sk.version ? <i>{sk.version}</i> : null}</h3>
          <button type="button" className="ib sm sk-back" tabIndex={-1} onClick={onBack} aria-label="All skills" data-tip="All skills  ⌫"><Icon name="close" size={15} /></button>
        </div>
        <p className="sk-makes">{sk.makes}.</p>
        {show.parts.length ? (
          <ol className="sk-parts" aria-label="What it makes, part by part">
            {show.parts.map((p, i) => (
              <li key={p.at}>
                <button type="button" tabIndex={-1} aria-current={i === now || undefined} onClick={() => go(p.at)}>
                  <time>{clock(p.at)}</time><span className="ellipsis">{p.label}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : sk.steps.length ? (
          <ol className="sk-steps" aria-label="What it does">
            {sk.steps.slice(0, 4).map((x, i) => <li key={x}><i>{i + 1}</i><span>{x}</span></li>)}
          </ol>
        ) : null}
        {show.facts.length ? (
          <ul className="sk-facts">
            {show.facts.map((f) => <li key={f}>{f}</li>)}
            <li className="is-time">about {show.minutes} min</li>
          </ul>
        ) : null}
        <div className="sk-about-gap" />
        {show.tries.length ? (
          <div className="sk-try">
            <span className="sk-lab">Try it on</span>
            <div className="sk-try-row">
              {show.tries.map((x) => {
                const img = x.ref?.kind === 'thing' ? sel.libraryItem(s, x.ref.id)?.images[0] : x.ref?.kind === 'project' ? sel.project(s, x.ref.id)?.poster : undefined;
                const on = !!x.ref && tried.includes(`${x.ref.kind}:${x.ref.id}`);
                return (
                  <button key={x.label} type="button" tabIndex={-1} className="sk-try-c" aria-pressed={on} onClick={() => onTry(x)}>
                    {img ? <img src={img} alt="" draggable={false} /> : null}<span className="ellipsis">{x.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        <div className="sk-foot">
          <span className="sk-meta">
            <Avatar person={by} size="xs" />
            <span className="ellipsis">{by.short}{sk.runs ? ` · ${sk.runs} runs` : ''}{sk.usedAt ? ` · used ${used(sk.usedAt)}` : ''}</span>
          </span>
          <button type="button" className="sk-run" tabIndex={-1} disabled={!canRun} onClick={onRun}>Run<kbd>↵</kbd></button>
        </div>
        {example ? <Link to={routes.project(example.id)} className="sk-from" tabIndex={-1}><span className="ellipsis">Made with it: {example.title}</span><Icon name="arrowRight" size={13} /></Link> : null}
      </div>
    </div>
  );
}

/** the example, playing: its parts lie along the line, and each one can be gone to */
export function SkillPlayer({ show, vref, t, onTime, quiet }: {
  show: SkillShow;
  vref?: RefObject<HTMLVideoElement | null>;
  /** where it is, when someone outside keeps the time (the stage, for its list of parts) */
  t?: number;
  onTime?: (t: number) => void;
  /** it waits for a press instead of playing by itself */
  quiet?: boolean;
}) {
  const own = useRef<HTMLVideoElement>(null);
  const ref = vref ?? own;
  const [on, setOn] = useState(false);
  const [mine, setMine] = useState(0);
  const [d, setD] = useState(show.seconds ?? 0);
  const [muted, setMuted] = useState(true);
  const at = t ?? mine;
  const tell = (x: number) => { setMine(x); onTime?.(x); };
  useEffect(() => {
    if (still() || quiet) return;
    const id = window.setTimeout(() => { void ref.current?.play().catch(() => undefined); }, 200);
    return () => window.clearTimeout(id);
  }, [show.src]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (x: number) => { const v = ref.current; if (!v) return; v.currentTime = x; tell(x); };
  const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) void v.play().catch(() => undefined); else v.pause(); };
  const scrub = useScrub(d, go);
  const parts = show.parts.length ? show.parts : [{ at: 0, label: '' }];
  const stop = (e: RPointerEvent) => e.stopPropagation();
  return (
    <div className="sk-player" data-on={on || undefined}>
      {show.poster ? <img className="sk-player-p" src={show.poster} alt="" /> : null}
      <video
        ref={ref} src={show.src} muted={muted} loop playsInline preload="auto"
        onPlay={() => setOn(true)} onPause={() => setOn(false)}
        onTimeUpdate={(e) => tell(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setD(e.currentTarget.duration)}
      />
      <button type="button" className="sk-player-b" tabIndex={-1} aria-label={on ? 'Pause' : 'Play'} onClick={toggle}><span><PlayMark on={on} /></span></button>
      <div className="sk-ctl">
        <div className="sk-line" role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(at)} {...scrub}>
          {parts.map((p, i) => {
            const end = parts[i + 1]?.at ?? d;
            const len = Math.max(0.001, end - p.at);
            return <i key={p.at} data-tip={p.label || undefined} style={{ flexGrow: len } as CSSProperties}><b style={{ transform: `scaleX(${Math.max(0, Math.min(1, (at - p.at) / len))})` }} /></i>;
          })}
        </div>
        <span className="sk-time">{clock(at)}<i> / {clock(d)}</i></span>
        <button type="button" className="sk-snd" tabIndex={-1} aria-label={muted ? 'Sound on' : 'Sound off'} data-tip={muted ? 'Sound on' : 'Sound off'} onPointerDown={stop} onClick={() => setMuted(!muted)}>
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3.5 7.8h2.7l3.8-3v10.4l-3.8-3H3.5z" />
            {muted ? <path d="M13 8l4 4M17 8l-4 4" /> : <path d="M13 7.5a3.6 3.6 0 0 1 0 5M15 5.5a6.4 6.4 0 0 1 0 9" />}
          </svg>
        </button>
      </div>
    </div>
  );
}
