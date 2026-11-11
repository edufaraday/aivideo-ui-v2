/* Home · the desktop app. One wide card: the app icon, what it's for, two download links, and on the right the
   notification it sends, built from the workspace's real latest cut (it links to that version), over a dock.
   The notification slides in the first time the card scrolls into view; reduced motion shows it in place.
   Dismissible; the choice is kept on this device. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtAgo, fmtTime, sel, useAppState } from '@/data/store';
import type { Project, State, Timeline, Version } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';

const KEY = 'aivideo.home.appBanner';
const SITE = 'https://www.aivideo.com/';

function readHidden(): boolean {
  try { return localStorage.getItem(KEY) === 'hidden'; } catch { return false; }
}
function writeHidden(v: boolean) {
  try { if (v) localStorage.setItem(KEY, 'hidden'); else localStorage.removeItem(KEY); } catch { /* private mode: it shows again next time */ }
}

/** AIVideo's mark: a cut gem, drawn as a line. */
export function GemMark({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="hm-gem">
      <g transform="rotate(-12 16 16)" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round">
        <path d="M9.5 7.5h13L27.5 13 16 26.5 4.5 13z" />
        <path d="M4.5 13h23" />
        <path d="M9.5 7.5 12.3 13 16 7.5l3.7 5.5 2.8-5.5" />
        <path d="M12.3 13 16 26.5 19.7 13" />
      </g>
    </svg>
  );
}

/** The newest cut this viewer may watch, across every project and video in the workspace. */
function latestCut(s: State): { p: Project; v: Version; tl?: Timeline; many: boolean } | null {
  let best: { p: Project; v: Version; tl?: Timeline; many: boolean } | null = null;
  for (const p of sel.projects(s)) {
    const tls = sel.timelines(s, p.id);
    for (const t of tls) {
      const vs = sel.visibleVersions(s, p.id, t.id);
      const v = vs[vs.length - 1];
      if (v && (!best || v.createdAt > best.v.createdAt)) best = { p, v, tl: t, many: tls.length > 1 };
    }
  }
  return best;
}

export function AppBanner() {
  const s = useAppState();
  const [hidden, setHidden] = useState(readHidden);
  const ref = useRef<HTMLElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const cut = useMemo(() => latestCut(s), [s]);

  // the notification arrives once, when its column comes into view. The column is watched rather than the whole
  // card: stacked on a short landscape phone the card can be taller than the screen and never be 40% visible.
  useEffect(() => {
    const el = ref.current;
    const watch = rightRef.current;
    if (!el || !watch) return;
    if (typeof IntersectionObserver === 'undefined') { el.setAttribute('data-in', ''); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { el.setAttribute('data-in', ''); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(watch);
    return () => io.disconnect();
  }, [hidden]);

  if (hidden) return null;

  const hide = () => {
    writeHidden(true);
    setHidden(true);
    toast('Desktop app banner hidden', { action: { label: 'Undo', run: () => { writeHidden(false); setHidden(false); } } });
  };

  const by = cut ? sel.person(s, cut.v.by) : null;
  // a notification is short: "Money lesson v4", the part of the title before the colon
  const video = cut?.many && cut.tl ? ` · ${cut.tl.name}` : '';
  const what = cut ? `${cut.p.title.split(':')[0].trim() || cut.p.title}${video} v${cut.v.n}` : '';
  const whatFull = cut ? `${cut.p.title}${video} v${cut.v.n}` : '';
  const from = cut ? (cut.v.via ? `From ${cut.v.via}` : by?.id === 'claude' ? 'From Claude' : `From ${by?.short ?? 'the studio'}`) : '';

  return (
    <section className="hm-app" ref={ref} aria-labelledby="hm-app-h">
      <button type="button" className="ib sm hm-app-x" onClick={hide} aria-label="Hide the desktop app banner" title="Hide">
        <Icon name="close" size={16} />
      </button>

      <div className="hm-app-l">
        <span className="hm-app-icon" aria-hidden="true"><GemMark size={40} /></span>
        <div className="hm-app-c">
          <h2 id="hm-app-h" className="hm-app-t">AIVideo for desktop</h2>
          <p className="hm-app-p">Faster renders, footage straight from Finder, and a ping the moment your video is ready.</p>
          <div className="hm-app-a">
            <a className="btn lg hm-app-mac" href={SITE} target="_blank" rel="noopener noreferrer">
              <Icon name="download" />Download for Mac<span className="vh"> (opens aivideo.com in a new tab)</span>
            </a>
            <a className="btn lg hm-app-win" href={SITE} target="_blank" rel="noopener noreferrer">
              Windows<span className="vh"> download (opens aivideo.com in a new tab)</span>
            </a>
            <span className="hm-app-v">Version 3.2, Apple silicon and Intel</span>
          </div>
        </div>
      </div>

      <div className="hm-app-r" ref={rightRef}>
        {cut ? (
          <Link
            to={routes.project(cut.p.id, { tl: cut.many ? cut.tl?.id : undefined, v: cut.v.n })}
            className="hm-app-note"
            aria-label={`Watch ${whatFull}`}
          >
            <span className="hm-app-note-i" aria-hidden="true"><GemMark size={20} /></span>
            <span className="hm-app-note-b">
              <span className="hm-app-note-h"><b>AIVideo</b><time dateTime={cut.v.createdAt}>{fmtAgo(cut.v.createdAt)}</time></span>
              <span className="hm-app-note-t">{what} is ready to watch</span>
              <span className="hm-app-note-s">{from} · {fmtTime(cut.v.duration)}</span>
            </span>
            {cut.v.poster ? <img className="hm-app-note-th" src={cut.v.poster} alt="" loading="lazy" decoding="async" /> : null}
          </Link>
        ) : null}
        <div className="hm-app-dock" aria-hidden="true">
          <i className="hm-app-ai hm-app-ai-blue" />
          <i className="hm-app-ai hm-app-ai-green" />
          <i className="hm-app-ai hm-app-ai-me"><GemMark size={22} /></i>
          <i className="hm-app-ai hm-app-ai-orange" />
          <i className="hm-app-ai hm-app-ai-grey" />
        </div>
      </div>
    </section>
  );
}
