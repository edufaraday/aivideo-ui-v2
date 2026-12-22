/* Home · templates (prefix tpl-). One row of the videos themselves, playing: every one at its own shape, a tall one
   beside a wide one, all the same height. A template is understood by watching it, so the picture is the tile and
   the words under it are two short lines. A click looks closer; "Use" starts a project from it.
   A video plays while it is in view and rests when it is not. With reduced motion it plays under the pointer only. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { sel, useAppState } from '@/data/store';
import type { Aspect, Format } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { FormatPreview } from '@/formats/FormatPreview';
import { prefersReducedMotion, startFromFormat } from '@/formats/model';

const RATIO: Record<Aspect, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '3:4': 3 / 4, '21:9': 21 / 9 };
const len = (sec?: number) => (!sec ? 'Still' : sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

export function Templates() {
  const s = useAppState();
  const formats = sel.formats(s);
  const [preview, setPreview] = useState<Format | undefined>();
  const [lit, setLit] = useState<string | null>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const row = useRef<HTMLUListElement>(null);
  const sec = useRef<HTMLElement>(null);

  const measure = () => {
    const el = row.current;
    if (!el) return;
    const next = { start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 };
    setEdge((e) => (e.start === next.start && e.end === next.end ? e : next));
  };
  useEffect(() => {
    measure();
    const el = row.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [formats.length]);

  // "See it" after saving a template lands here (/#formats/<id>): the row comes into view with the new one in it
  useEffect(() => {
    const m = /^#formats(?:\/(.+))?$/.exec(window.location.hash);
    if (!m) return;
    sec.current?.scrollIntoView({ block: 'center' });
    if (!m[1]) return;
    setLit(m[1]);
    row.current?.querySelector(`[data-id="${CSS.escape(m[1])}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const id = window.setTimeout(() => setLit(null), 2600);
    return () => window.clearTimeout(id);
  }, []);

  if (!formats.length) return null;
  const page = (dir: 1 | -1) => { const el = row.current; if (el) el.scrollBy({ left: dir * el.clientWidth * 0.82, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); };
  return (
    <section className="hm-sec hm-tpl" id="formats" ref={sec} aria-labelledby="hm-tpl-h">
      <div className="hm-sec-h">
        <h2 id="hm-tpl-h" className="hm-h">Templates</h2>
        {!(edge.start && edge.end) ? (
          <span className="tpl-nav">
            <button type="button" className="ib sm" disabled={edge.start} onClick={() => page(-1)} aria-label="Earlier templates" title="Earlier"><Icon name="chevronLeft" /></button>
            <button type="button" className="ib sm" disabled={edge.end} onClick={() => page(1)} aria-label="More templates" title="More"><Icon name="chevronRight" /></button>
          </span>
        ) : null}
      </div>
      <ul className="tpl-row" ref={row} onScroll={measure} data-start={edge.start ? '' : undefined} data-end={edge.end ? '' : undefined}>
        {formats.map((f) => <Tile key={f.id} f={f} lit={lit === f.id} onOpen={() => setPreview(f)} />)}
      </ul>
      <FormatPreview format={preview} onClose={() => setPreview(undefined)} />
    </section>
  );
}

function Tile({ f, lit, onOpen }: { f: Format; lit: boolean; onOpen: () => void }) {
  const li = useRef<HTMLLIElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  /** the shape the tile takes: what the template says, then what the file itself says once it is read */
  const [ratio, setRatio] = useState(RATIO[f.aspect] ?? 9 / 16);
  const [seen, setSeen] = useState(false);
  const [over, setOver] = useState(false);
  const still = prefersReducedMotion();

  useEffect(() => {
    const el = li.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting && e.intersectionRatio >= 0.4), { threshold: [0, 0.4, 0.8] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (seen && (!still || over)) el.play().catch(() => { /* a browser that will not start it shows the first frame */ });
    else el.pause();
  }, [seen, over, still]);

  const shape = (w: number, h: number) => { if (w > 0 && h > 0) setRatio(w / h); };
  return (
    <li
      ref={li} className="tpl" data-id={f.id} data-lit={lit ? '' : undefined} data-playing={seen && (!still || over) ? '' : undefined}
      style={{ '--tpl-r': ratio } as CSSProperties}
      onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}
    >
      <button type="button" className="tpl-a" onClick={onOpen} aria-haspopup="dialog" aria-label={`Look at the template ${f.name}: ${f.summary}`}>
        <span className="tpl-m">
          {f.video ? (
            <video ref={video} src={f.video} poster={f.poster} muted loop playsInline preload="none" tabIndex={-1} aria-hidden="true" onLoadedMetadata={(e) => shape(e.currentTarget.videoWidth, e.currentTarget.videoHeight)} />
          ) : f.poster ? (
            <img src={f.poster} alt="" loading="lazy" decoding="async" onLoad={(e) => shape(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
          ) : <Icon name="film" size={20} />}
          <span className="tpl-len">{len(f.duration)}</span>
        </span>
        <span className="tpl-b">
          <span className="tpl-t">{f.name}</span>
          <span className="tpl-s">{f.summary}</span>
        </span>
      </button>
      <button type="button" className="tpl-use" onClick={() => startFromFormat(f.id)} aria-label={`Use the template ${f.name}`}>Use</button>
    </li>
  );
}
