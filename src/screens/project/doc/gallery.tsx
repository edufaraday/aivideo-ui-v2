/* Media in the page. A gallery is a place in the writing where pictures, clips and sounds sit: brought in, or made
   right here from a few words. Empty, it is one field that asks what to make. A storyboard is the same thing with
   every frame standing over the line it shows.

   Nothing here is a copy. What was made is in the project's media, so the Media Panel, the Canvas and the Editor
   have it too; a still that is animated turns into its clip in the same place. */
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { actions, docText, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Aspect, DocBlock, DocMedia, GenKind, Project } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { keepInLibrary } from '@/screens/library/Keep';
import { toggleAudio, useAudioPlaying, useAudioProgress, waveBars } from '@/screens/library/audio';
import { ingest, useLocal } from '../media/local';
import { place } from '../media/place';
import { Peek } from './blocks';
import { animate, BOARD_FOLDER, dm, DOC_FOLDER, esc, MAKE_LABEL, makeItems, ratioOf } from './make';

type Shown = {
  it: DocMedia; kind: GenKind; src: string;
  /** a picture to show for it: the image, a clip's poster, or (while a clip is being made) the still it comes from */
  still?: string;
  name: string; duration?: number; aspect?: Aspect;
  /** width ÷ height, when it is known before the picture has loaded */
  ratio?: number;
  busy: boolean; genId?: string;
};

/** the items as they are right now: what was made follows its generation, what was brought carries itself */
function useShown(project: Project, items: DocMedia[]): Shown[] {
  const s = useAppState();
  const local = useLocal(project.id);
  const out: Shown[] = [];
  items.forEach((it) => {
    if (it.gen) {
      const g = s.generations.find((x) => x.id === it.gen);
      if (g) {
        const busy = g.status === 'generating';
        out.push({
          it, kind: g.kind, src: g.src, still: busy ? it.poster : g.poster ?? (g.kind === 'image' ? g.src : undefined),
          name: g.prompt, duration: g.duration, aspect: g.aspect, ratio: ratioOf(g.kind, g.aspect), busy, genId: g.id,
        });
        return;
      }
      const u = local.uploads.find((x) => x.id === it.gen);
      if (u) { out.push({ it, kind: u.kind, src: u.src, still: u.poster ?? (u.kind === 'image' ? u.src : undefined), name: u.name, duration: u.duration, aspect: u.aspect, ratio: u.kind === 'video' ? ratioOf('video', u.aspect ?? '16:9') : undefined, busy: false }); return; }
    }
    if (it.src && it.kind) out.push({ it, kind: it.kind, src: it.src, still: it.poster ?? (it.kind === 'image' ? it.src : undefined), name: it.name ?? '', duration: it.duration, aspect: it.aspect, ratio: it.aspect ? ratioOf(it.kind, it.aspect) : undefined, busy: false });
  });
  return out;
}

const GAP = 8;
/** how tall a row may get when it has few things in it: a storyboard stays a strip, a wide picture may fill the column */
const maxH = (board: boolean, sum: number) => (board ? 280 : sum >= 1.3 ? 430 : 340);
/** rows of about the same weight: four squares, five upright frames, two wide ones */
function intoRows<T extends { r: number }>(xs: T[]): T[][] {
  let n = 0, cur = 0, sum = 0;
  xs.forEach((x) => { if (cur && (cur >= 5 || sum + x.r > 4.2)) { n++; cur = 0; sum = 0; } cur++; sum += x.r; });
  if (cur) n++;
  const per = Math.ceil(xs.length / Math.max(1, n));
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += per) out.push(xs.slice(i, i + per));
  return out;
}

const PH: Record<GenKind, string> = { image: 'Describe the picture', video: 'Describe the shot', audio: 'Write what the voice says' };

/* ---------- empty: one field that asks what to make ---------- */
function Ask({ project, block, focus, onMade, onCancel }: { project: Project; block: DocBlock; focus: boolean; onMade: () => void; onCancel: (how: 'back' | 'left') => void }) {
  const [kind, setKind] = useState<GenKind>(block.make ?? 'image');
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const picking = useRef(false);
  const go = () => {
    const q = text.trim();
    if (!q) return;
    actions.docPatch(project.id, block.id, { items: makeItems(project, kind, q), html: esc(q), make: undefined });
    onMade();
  };
  return (
    <form
      className="dg-ask"
      onSubmit={(e) => { e.preventDefault(); go(); }}
      // a question nobody answered does not stay on the page
      onBlur={(e) => { if (picking.current || e.currentTarget.contains(e.relatedTarget as Node | null)) return; if (!text.trim()) onCancel('left'); }}
    >
      <span className="dg-ask-g" aria-hidden="true"><AvaGlyph size={15} /></span>
      <input
        ref={input} className="dg-ask-in" data-ask={block.id} value={text} autoFocus={focus} placeholder={PH[kind]} aria-label={PH[kind]} enterKeyHint="go"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Backspace' && !text)) { e.preventDefault(); e.stopPropagation(); onCancel('back'); } }}
      />
      <span className="dg-ask-k" role="radiogroup" aria-label="What to make">
        {(['image', 'video', 'audio'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={k === kind} className="dg-ask-kb" onClick={() => { setKind(k); input.current?.focus(); }}>{MAKE_LABEL[k]}</button>
        ))}
      </span>
      <button type="button" className="dg-ask-up" aria-label="Upload from your computer" title="Upload from your computer" onClick={() => { picking.current = true; file.current?.click(); window.setTimeout(() => { picking.current = false; }, 800); }}><Icon name="upload" size={16} /></button>
      <input
        ref={file} type="file" multiple hidden accept="video/*,image/*,audio/*"
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = '';
          const added = fs.length ? ingest(project.id, fs, DOC_FOLDER).added : [];
          if (!added.length) { input.current?.focus(); return; }
          actions.docPatch(project.id, block.id, { items: added.map((u) => ({ id: dm(), gen: u.id })), make: undefined });
          onMade();
        }}
      />
    </form>
  );
}

/* ---------- a sound: play it where it stands ---------- */
function Sound({ x, more }: { x: Shown; more: ReactNode }) {
  const key = `doc:${x.it.id}`;
  const playing = useAudioPlaying(key);
  const at = useAudioProgress(key);
  const bars = waveBars(x.it.id, 64);
  if (x.busy) return <div className="dg-snd busy"><span className="dg-shim" aria-hidden="true" /><span className="dg-snd-n ellipsis">{x.name}</span></div>;
  return (
    <div className="dg-snd">
      <button type="button" className="dg-snd-play" aria-label={playing ? `Pause ${x.name}` : `Play ${x.name}`} onClick={() => toggleAudio(key, x.src)}><Icon name={playing ? 'pause' : 'play'} size={14} /></button>
      <span className="dg-snd-wave" aria-hidden="true">{bars.map((h, i) => <i key={i} className={(i + 0.5) / bars.length <= at ? 'on' : undefined} style={{ height: `${Math.round(12 + h * 88)}%` }} />)}</span>
      <span className="dg-snd-n ellipsis">{x.name}</span>
      {x.duration ? <span className="dg-snd-d mono">{fmtTime(x.duration)}</span> : null}
      {more}
    </div>
  );
}

/* ---------- a picture or a clip ---------- */
function Tile({ x, r, onOpen, onNatural, acts }: { x: Shown; r: number; onOpen: () => void; onNatural: (r: number) => void; acts: ReactNode }) {
  const vid = useRef<HTMLVideoElement>(null);
  return (
    <div
      className={`dg-it k-${x.kind}${x.busy ? ' busy' : ''}`} style={{ aspectRatio: String(r) }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') void vid.current?.play().catch(() => { /* not ready yet */ }); }}
      onPointerLeave={() => { const v = vid.current; if (v) { v.pause(); v.currentTime = 0; } }}
    >
      {x.still ? <img src={x.still} alt="" loading="lazy" draggable={false} onLoad={(e) => { const i = e.currentTarget; if (x.ratio === undefined && i.naturalWidth && i.naturalHeight) onNatural(i.naturalWidth / i.naturalHeight); }} /> : null}
      {x.kind === 'video' && !x.busy ? <video ref={vid} src={x.src} poster={x.still} muted loop playsInline preload="none" /> : null}
      {x.busy ? <span className="dg-shim" aria-hidden="true" /> : null}
      <button type="button" className="dg-open" disabled={x.busy} aria-label={x.busy ? 'Being made' : `Open ${x.name}`} onClick={onOpen} />
      {x.kind === 'video' && !x.busy ? <span className="dg-d mono"><Icon name="play" size={9} />{x.duration ? fmtTime(x.duration) : null}</span> : null}
      {acts}
    </div>
  );
}

export function GalleryBlock({ project, block, ro, focus, onMade, onCancel }: {
  project: Project; block: DocBlock; ro: boolean;
  /** just called for: the caret starts in its field */
  focus: boolean;
  /** it has something in it now: the writing goes on under it */
  onMade: () => void;
  /** the question was left unanswered */
  onCancel: (how: 'back' | 'left') => void;
}) {
  const items = block.items ?? [];
  const shown = useShown(project, items);
  const [peek, setPeek] = useState<Shown | null>(null);
  const [nat, setNat] = useState<Record<string, number>>({});

  if (!items.length) return ro ? null : <div className="dg" contentEditable={false}><Ask project={project} block={block} focus={focus} onMade={onMade} onCancel={onCancel} /></div>;

  const board = !!block.board;
  const patch = (next: DocMedia[]) => actions.docPatch(project.id, block.id, { items: next });
  const caption = docText(block.html);

  /** take one out of the page (the project's media keeps it); the last one takes the place with it */
  const remove = (id: string) => {
    const before = items;
    const next = items.filter((i) => i.id !== id);
    if (next.length) { patch(next); toast('Removed from the page. The project’s media still has it.', { action: { label: 'Undo', run: () => patch(before) } }); return; }
    const all = sel.doc(getState(), project.id)?.blocks ?? [];
    const prev = all[all.findIndex((b) => b.id === block.id) - 1]?.id ?? null;
    actions.docRemove(project.id, block.id);
    toast('Removed from the page. The project’s media still has it.', { action: { label: 'Undo', run: () => { actions.docInsert(project.id, prev, { type: 'gallery', html: block.html, items: before, board: block.board }); } } });
  };
  const stills = shown.filter((x) => x.kind === 'image' && !x.busy && x.still);
  const animateThese = (xs: Shown[]) => {
    if (!xs.length) return;
    const made = new Map(xs.map((x) => [x.it.id, { gen: animate(project, x.still ?? x.src, x.it.text ?? x.name, project.aspect === '16:9' && !board && (x.ratio ?? 1) > 1.2 ? '16:9' : '9:16', board ? BOARD_FOLDER : DOC_FOLDER), was: x.genId, poster: x.still }]));
    patch(items.map((i) => { const m = made.get(i.id); return m ? { id: i.id, gen: m.gen, text: i.text, was: m.was, poster: m.poster } : i; }));
  };
  const more = () => {
    const first = shown.find((x) => x.kind !== 'audio') ?? shown[0];
    const kind = first?.kind ?? 'image';
    patch([...items, ...makeItems(project, kind, caption || first?.name || 'More like these', kind === 'image' ? 2 : 1)]);
  };
  const toTimeline = (xs: Shown[]) => {
    const ok = xs.filter((x) => !x.busy);
    if (!ok.length) return;
    place(ok.map((x) => (x.kind === 'audio'
      ? { lane: 'voice' as const, label: x.name, src: x.src, duration: x.duration }
      : { lane: 'video' as const, label: x.it.text ?? x.name, src: x.src, poster: x.still, duration: x.duration ?? (x.kind === 'image' ? 5 : undefined) })), { projectId: project.id, onCanvas: true }, ok.length === 1 ? undefined : `${ok.length} items`);
  };

  const itemMenu = (x: Shown) => (
    <Menu
      align="end" width={220}
      items={[
        ...(x.kind === 'image' ? [{ label: 'Animate', icon: 'film', onSelect: () => animateThese([x]) }] : []),
        { label: 'Add to the timeline', icon: 'timeline', onSelect: () => toTimeline([x]) },
        ...(x.kind !== 'audio' && x.still ? [{ label: 'Keep in the Library', icon: 'library', onSelect: () => keepInLibrary({ src: x.still ?? x.src, name: (x.it.text ?? x.name).split(/[.,:]/)[0].slice(0, 40), projectId: project.id, prompt: x.name, video: x.kind === 'video' ? x.src : undefined, generationId: x.genId }) }] : []),
        'sep' as const,
        { label: 'Remove from the page', icon: 'trash', onSelect: () => remove(x.it.id) },
      ]}
      trigger={(t) => <button type="button" className="dg-act" {...t} aria-label={`More for ${x.name}`} title="More"><Icon name="more" size={15} /></button>}
    />
  );

  const tiles = shown.filter((x) => x.kind !== 'audio').map((x) => ({ x, r: x.ratio ?? nat[x.it.id] ?? 1 }));
  const sounds = shown.filter((x) => x.kind === 'audio');
  const rows = intoRows(tiles);
  const s1 = rows[0]?.reduce((a, t) => a + t.r, 0) ?? 1;
  const n1 = rows[0]?.length ?? 1;
  let n = 0;

  return (
    <figure className={`dg${board ? ' board' : ''}`} contentEditable={false}>
      {rows.map((row, k) => {
        const sum = row.reduce((a, t) => a + t.r, 0);
        const cap = `calc(${sum.toFixed(4)} * ${maxH(board, sum)}px + ${(row.length - 1) * GAP}px)`;
        const like = `calc((100% - ${(n1 - 1) * GAP}px) * ${(sum / s1).toFixed(4)} + ${(row.length - 1) * GAP}px)`;
        return (
          <div key={row[0].x.it.id} className="dg-row" style={{ maxWidth: k === 0 ? cap : `min(${cap}, ${like})` } as CSSProperties}>
            {row.map(({ x, r }) => {
              n++;
              const tile = (
                <Tile
                  x={x} r={r} onOpen={() => setPeek(x)} onNatural={(v) => setNat((m) => (m[x.it.id] === v ? m : { ...m, [x.it.id]: v }))}
                  acts={ro || x.busy ? null : (
                    <span className="dg-acts">
                      {x.kind === 'image' ? <button type="button" className="dg-act" aria-label={`Animate ${x.name}`} title="Animate" onClick={() => animateThese([x])}><Icon name="film" size={15} /></button> : null}
                      {itemMenu(x)}
                    </span>
                  )}
                />
              );
              return board ? (
                <div key={x.it.id} className="dg-cell" style={{ flex: `${r} 1 0%` }}>
                  {tile}
                  <p className="dg-line"><span className="mono">{n}</span>{x.it.text ?? x.name}</p>
                </div>
              ) : <div key={x.it.id} className="dg-cell" style={{ flex: `${r} 1 0%` }}>{tile}</div>;
            })}
          </div>
        );
      })}
      {sounds.map((x) => <Sound key={x.it.id} x={x} more={ro ? null : itemMenu(x)} />)}
      {caption || !ro ? (
        <figcaption className="dg-cap">
          <span
            className="dg-cap-t" data-ph={board ? 'Storyboard' : 'Caption'} role={ro ? undefined : 'textbox'} aria-label={ro ? undefined : 'Caption'}
            contentEditable={!ro} suppressContentEditableWarning spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); } }}
            onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); }}
            onBlur={(e) => { const t = (e.currentTarget.textContent ?? '').trim(); if (t !== caption) actions.docPatch(project.id, block.id, { html: esc(t) }); }}
          >{caption}</span>
          {ro ? null : (
            <span className="dg-do">
              {stills.length > 1 || (board && stills.length) ? <button type="button" className="dg-do-b" onClick={() => animateThese(stills)}>{stills.length > 1 ? 'Animate all' : 'Animate'}</button> : null}
              {!board && tiles.length ? <button type="button" className="dg-do-b" onClick={more}>More like {tiles.length > 1 ? 'these' : 'this'}</button> : null}
              <Menu
                align="end" width={220}
                items={[
                  { label: 'Add all to the timeline', icon: 'timeline', onSelect: () => toTimeline(shown) },
                  'sep',
                  { label: 'Remove from the page', icon: 'trash', onSelect: () => {
                    const all = sel.doc(getState(), project.id)?.blocks ?? [];
                    const prev = all[all.findIndex((b) => b.id === block.id) - 1]?.id ?? null;
                    actions.docRemove(project.id, block.id);
                    toast('Removed from the page. The project’s media still has them.', { action: { label: 'Undo', run: () => { actions.docInsert(project.id, prev, { type: 'gallery', html: block.html, items, board: block.board }); } } });
                  } },
                ]}
                trigger={(t) => <button type="button" className="dg-do-b ic-only" {...t} aria-label="More for these" title="More"><Icon name="more" size={15} /></button>}
              />
            </span>
          )}
        </figcaption>
      ) : null}
      {peek ? <Peek item={{ id: peek.it.id, kind: peek.kind, src: peek.src, poster: peek.still, name: peek.it.text ?? peek.name }} onClose={() => setPeek(null)} /> : null}
    </figure>
  );
}
