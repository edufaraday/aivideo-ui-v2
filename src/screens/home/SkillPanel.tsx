/* Skills, seen as what they make (prefix sk-).

   One panel under Home's console, in the arrangement of the reference picker: the skills by name on the left, and
   beside them the one in hand: what it gives, next to its name, what it is for and what it does, step by step.

   The preview is the result of a real run, whatever the skill is. One that makes something shows it at its own
   proportions: a vertical video, a wide one, a set of pictures, a storyboard, a page. One that makes nothing to
   look at shows what it handed back: a check shows what it found, each thing at its moment in the cut, and a
   change to code shows what it bought and the lines that changed. Nothing in the layout assumes a video.

   The words beside it are the same for every skill: its name, what it is for, and its own steps as written. A
   skill that has a format or a length carries those two words under its steps (a press changes them), and
   whatever is typed in the field goes with it as instructions ("30 seconds", "square", "no offer"). There is no
   button to run it here: the console's send is the one.

   The Library draws a skill's tile and page with the same pictures (SkillPicture, SkillPlayer). */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { PlayMark, clock, useScrub } from '@/ui/MiniPlayer';
import { RATIO_NAME, ratioValue, skillLength, skillThumb, type RunSkill, type SkillShow, type SkillTune } from './skills';
import './skills.css';

const still = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ---------- the picture of a skill: what it makes ---------- */

export function SkillPicture({ sk, play, big }: { sk: RunSkill; play?: boolean; big?: boolean }) {
  const show = sk.show;
  if (show.kind === 'video') return <VideoFace show={show} play={!!play} />;
  if (show.kind === 'images') return <ImagesFace show={show} play={!!play} big={big} />;
  if (show.kind === 'board') return <BoardFace show={show} play={!!play} big={big} />;
  if (show.kind === 'report') return <ReportFace show={show} play={!!play} big={big} />;
  if (show.kind === 'code') return <CodeFace show={show} play={!!play} big={big} />;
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
    <span className="sk-face is-video" data-ratio={show.ratio} data-on={on || undefined}>
      {show.poster ? <img src={show.poster} alt="" draggable={false} /> : null}
      {play && show.src ? <video ref={ref} src={show.src} muted loop playsInline preload="auto" onPlaying={() => setOn(true)} /> : null}
    </span>
  );
}

/** a set of pictures, side by side as they would be compared */
function ImagesFace({ show, play, big }: { show: SkillShow; play: boolean; big?: boolean }) {
  const images = show.images ?? [];
  return (
    <span className={`sk-face is-images${big ? ' is-big' : ''}`} data-play={play || undefined}>
      {(big ? images.slice(0, 6) : images.slice(0, 4)).map((src, i) => <img key={src} src={src} alt="" draggable={false} style={{ '--n': i } as CSSProperties} />)}
    </span>
  );
}

/** a board: the frames in order, numbered */
function BoardFace({ show, play, big }: { show: SkillShow; play: boolean; big?: boolean }) {
  const frames = show.frames ?? [];
  const [over, setOver] = useState(-1);
  return (
    <span className={`sk-face is-board${big ? ' is-big' : ''}`} data-play={play || undefined}>
      {(big ? frames : frames.slice(0, 4)).map((f, i) => (
        <span key={f.image} className="sk-fr" style={{ '--n': i } as CSSProperties} data-tip={big ? f.line || undefined : undefined} onPointerEnter={big ? () => setOver(i) : undefined} onPointerLeave={big ? () => setOver(-1) : undefined}>
          <span className="sk-fr-m">
            <img src={f.image} alt="" draggable={false} />
            {big && over === i && f.video ? <video src={f.video} muted loop playsInline autoPlay /> : null}
            {big ? <i>{i + 1}</i> : null}
          </span>
          {big ? null : <span className="sk-fr-b" aria-hidden="true"><i /><i /></span>}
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

const Cross = () => <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>;
const Tick = () => <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.6 6.4l2.3 2.3 4.5-5" /></svg>;

/** what a check found: the cut it looked at, each thing to fix at its moment, and what passed */
function ReportFace({ show, play, big }: { show: SkillShow; play: boolean; big?: boolean }) {
  const rp = show.report;
  if (!rp) return <span className="sk-face is-report" />;
  const bad = rp.rows.filter((r) => !r.ok);
  const good = rp.rows.filter((r) => r.ok);
  return (
    <span className={`sk-face is-report${big ? ' is-big' : ''}`} data-play={play || undefined}>
      <span className="sk-rp">
        <span className="sk-rp-o">{rp.on}</span>
        {(big ? bad : bad.slice(0, 2)).map((r, i) => (
          <span key={r.text} className="sk-rp-r" style={{ '--n': i } as CSSProperties}>
            {/* the moment itself, where the thing was found */}
            {r.at !== undefined && show.src
              ? <span className="sk-rp-m">{show.poster ? <img src={show.poster} alt="" draggable={false} /> : null}<video src={`${show.src}#t=${r.at}`} muted playsInline preload="metadata" tabIndex={-1} /></span>
              : <span className="sk-rp-m is-none"><Cross /></span>}
            <span className="sk-rp-t">{r.at !== undefined ? <time>{clock(r.at)}</time> : null}<span>{r.text}</span></span>
          </span>
        ))}
        {/* what passed: by name where there is room, as a count where there is not. The first one sits at the foot,
            and a row that does not fit whole is not shown (skills.css) */}
        {(good.length ? (big ? good : [{ text: `${good.length} pass` }]) : []).map((r, i) => (
          <span key={r.text} className="sk-rp-ok" data-first={i === 0 || undefined} style={{ '--n': bad.length + i } as CSSProperties}><Tick /><span>{r.text}</span></span>
        ))}
      </span>
    </span>
  );
}

/** a change to code: what it bought, then the lines that changed */
function CodeFace({ show, play, big }: { show: SkillShow; play: boolean; big?: boolean }) {
  const cd = show.code;
  if (!cd) return <span className="sk-face is-code" />;
  return (
    <span className={`sk-face is-code${big ? ' is-big' : ''}`} data-play={play || undefined}>
      <span className="sk-cd">
        <span className="sk-cd-f">
          {cd.figures.map((f) => <span key={f.of}><b>{f.now}{f.was ? <s>{f.was}</s> : null}</b><i>{f.of}</i></span>)}
        </span>
        <span className="sk-cd-n">{cd.file}</span>
        <span className="sk-cd-l">
          {cd.lines.map((l, i) => <span key={i} data-sign={l.sign === ' ' ? undefined : l.sign} style={{ '--n': i } as CSSProperties}><i aria-hidden="true">{l.sign === '-' ? '−' : l.sign}</i>{l.text}</span>)}
        </span>
      </span>
    </span>
  );
}

/* ---------- the panel ---------- */

export function SkillPanel({ skills, index, taken, tune, onIndex, onTake, onLeave, onTune }: {
  /** the ones on offer, the one used last first */
  skills: RunSkill[];
  /** the one the pointer or the arrows are on; none: -1 */
  index: number;
  /** the one that was taken: it is on the console's tray, and Enter runs it */
  taken: RunSkill | null;
  /** how this run stands: format, length, parts left out (what was chosen and what the words in the field say) */
  tune: { ratio?: string; seconds?: number; off: string[] };
  onIndex: (i: number) => void;
  onTake: (sk: RunSkill) => void;
  onLeave: () => void;
  onTune: (sk: RunSkill, change: Partial<SkillTune>) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // the pointer has to rest on a line for it to be shown: crossing the list on the way to the right changes nothing
  const rest = useRef(0);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const shown = taken ?? skills[index >= 0 ? index : 0] ?? null;
  // the one the arrows are on is always in view
  useEffect(() => {
    if (index < 0) return;
    list.current?.querySelector<HTMLElement>(`[data-i="${index}"]`)?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
  }, [index]);
  if (!shown) return null;
  return (
    <div className="sk-panel" role="group" aria-label="Skills" onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('a')) e.preventDefault(); }}>
      <div className="sk-list">
        <div className="sk-list-h">
          <span>Skills</span>
          <Link to={routes.library('skill')} className="sk-all" tabIndex={-1}>All<Icon name="arrowRight" size={13} /></Link>
        </div>
        <div className="sk-items" role="listbox" aria-label="Skills" ref={list} onPointerLeave={() => { window.clearTimeout(rest.current); if (!taken) onIndex(-1); }}>
          {skills.map((sk, i) => (
            <button
              key={sk.id} type="button" role="option" tabIndex={-1} id={`sk-${sk.id}`} className="sk-item" data-i={i}
              aria-selected={sk.id === shown.id} data-taken={taken?.id === sk.id || undefined}
              onPointerMove={() => { if (taken || index === i) return; window.clearTimeout(rest.current); rest.current = window.setTimeout(() => onIndex(i), 70); }}
              onClick={() => { window.clearTimeout(rest.current); if (taken?.id === sk.id) onLeave(); else onTake(sk); }}
            >
              <span className="sk-item-t">{sk.name}</span>
            </button>
          ))}
        </div>
      </div>
      <SkillDetail key={shown.id} sk={shown} taken={taken?.id === shown.id} tune={taken?.id === shown.id ? tune : { ratio: shown.show.ratio, seconds: shown.show.seconds, off: [] }} onTune={(c) => onTune(shown, c)} />
    </div>
  );
}

/* ---------- the one in hand: its preview beside what it is ---------- */

/** a step as it is written in the skill, without its emphasis marks */
const plain = (x: string) => x.replace(/\*\*/g, '');

function SkillDetail({ sk, taken, tune, onTune }: {
  sk: RunSkill; taken: boolean;
  tune: { ratio?: string; seconds?: number; off: string[] };
  onTune: (change: Partial<SkillTune>) => void;
}) {
  const show = sk.show;
  const ratio = tune.ratio ?? show.ratio;
  const seconds = tune.seconds ?? show.seconds;
  const amb = skillThumb(show);
  // a tall format stands four frames to a row, a wide one two
  const style = { '--ar': ratioValue(ratio), '--cols': ratioValue(ratio) < 1 ? 4 : 2 } as CSSProperties;
  return (
    <div className="sk-detail" data-kind={show.kind} data-taken={taken || undefined} aria-label={sk.full}>
      <div className="sk-frame" style={style}>
        {amb ? <img className="sk-amb" src={amb} alt="" aria-hidden="true" draggable={false} /> : null}
        <div className="sk-fit">
          {show.kind === 'video' ? <SkillPlayer show={show} /> : <SkillPicture sk={sk} play big />}
        </div>
      </div>
      <div className="sk-about">
        <h3 className="sk-name">{sk.name}{sk.version ? <i>{sk.version}</i> : null}</h3>
        <p className="sk-makes">{sk.makes}.</p>
        {sk.steps.length ? (
          <ol className="sk-steps" aria-label="What it does">
            {sk.steps.slice(0, 4).map((x, i) => <li key={x}><i>{i + 1}</i><span>{plain(x)}</span></li>)}
          </ol>
        ) : null}
        <div className="sk-about-gap" />
        {(show.ratios?.length || show.lengths?.length) ? (
          <div className="sk-tune" role="group" aria-label="Format and length">
            {show.ratios?.length && ratio ? (
              <Menu
                width={190} align="start"
                items={show.ratios.map((r) => ({ label: `${RATIO_NAME[r] ?? r}`, hint: r, checked: r === ratio, onSelect: () => onTune({ ratio: r }) }))}
                trigger={(p) => <button type="button" tabIndex={-1} className="sk-tune-b" data-changed={ratio !== show.ratio || undefined} aria-label={`Format: ${ratio}`} data-tip="Format" {...p}>{ratio}<Icon name="chevronDown" size={12} /></button>}
              />
            ) : null}
            {show.lengths?.length && seconds ? (
              <Menu
                width={150} align="start"
                items={[...new Set([...show.lengths, seconds])].sort((a, b) => a - b).map((n) => ({ label: skillLength(n), checked: n === seconds, onSelect: () => onTune({ seconds: n }) }))}
                trigger={(p) => <button type="button" tabIndex={-1} className="sk-tune-b" data-changed={seconds !== show.seconds || undefined} aria-label={`Length: ${skillLength(seconds)}`} data-tip="Length" {...p}>{skillLength(seconds)}<Icon name="chevronDown" size={12} /></button>}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** the example, playing: its parts lie along the line, and each one can be gone to */
export function SkillPlayer({ show, vref, t, onTime, quiet }: {
  show: SkillShow;
  vref?: RefObject<HTMLVideoElement | null>;
  /** where it is, when someone outside keeps the time (the panel, for its list of parts) */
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
  const parts = show.parts.length && show.parts.every((p) => p.at !== undefined) ? (show.parts as { at: number; label: string }[]) : [{ at: 0, label: '' }];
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
