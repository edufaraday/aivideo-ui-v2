/* Views of the project, in the page: a folder of its footage as a strip, a frame from the board as a picture, and
   its video as a player. Each one follows the real thing: the strip its folder, the picture its frame, the player
   the latest version. (Pictures, clips and sounds that sit in the writing itself are in gallery.tsx.) */
import { useEffect, useState, type DragEvent } from 'react';
import { createPortal } from 'react-dom';
import { actions, fmtTime, sel, useAppState } from '@/data/store';
import type { DocBlock, Project } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { pathLabel } from '../media/folders';
import { RenderPic } from '../media/frame';
import { ingest, useLocal, UPLOADS } from '../media/local';

type Item = { id: string; kind: 'video' | 'image' | 'audio'; src: string; poster?: string; name: string; duration?: number; aspect?: string };

/** what a folder of the project's media holds right now: what people brought in this session, and what is stored */
export function useFolder(project: Project, folder: string): Item[] {
  const s = useAppState();
  const local = useLocal(project.id);
  return [
    ...local.uploads.filter((u) => u.folder === folder).map((u): Item => ({ id: u.id, kind: u.kind, src: u.src, poster: u.poster ?? (u.kind === 'image' ? u.src : undefined), name: u.name, duration: u.duration, aspect: u.aspect })),
    ...sel.generations(s, project.id).filter((g) => g.status === 'ready' && (g.folder ?? (g.upload ? UPLOADS : '')) === folder)
      .map((g): Item => ({ id: g.id, kind: g.kind, src: g.src, poster: g.poster ?? (g.kind === 'image' ? g.src : undefined), name: g.prompt, duration: g.duration, aspect: g.aspect })),
  ];
}

export function Peek({ item, onClose }: { item: Pick<Item, 'id' | 'kind' | 'src' | 'poster' | 'name'>; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  return createPortal(
    <div className="dv-peek" role="dialog" aria-modal="true" aria-label={item.name} onClick={onClose}>
      <button type="button" className="ib dv-peek-x" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      {item.kind === 'video' ? <video src={item.src} poster={item.poster} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} />
        : item.kind === 'image' ? <img src={item.src} alt={item.name} onClick={(e) => e.stopPropagation()} />
        : <audio src={item.src} controls autoPlay onClick={(e) => e.stopPropagation()} />}
      <span className="dv-peek-n">{item.name}</span>
    </div>,
    document.body,
  );
}

export function MediaBlock({ project, block, ro }: { project: Project; block: DocBlock; ro: boolean }) {
  const s = useAppState();
  const local = useLocal(project.id);
  const folder = block.folder ?? UPLOADS;
  const items = useFolder(project, folder);
  const [peek, setPeek] = useState<Item | null>(null);
  const [over, setOver] = useState(false);
  const MAX = 7;
  const shown = items.slice(0, items.length > MAX ? MAX - 1 : MAX);
  const folders = [...new Set([UPLOADS, ...local.folders, ...sel.generations(s, project.id).map((g) => g.folder).filter((f): f is string => !!f)])];

  const take = (files: File[]) => {
    const { added, skipped } = ingest(project.id, files, folder);
    if (added.length) toast(`${added.length} ${added.length === 1 ? 'file' : 'files'} added to ${pathLabel(folder)}`);
    else if (skipped) toast('Only video, pictures and sound go here');
  };
  const drop = {
    onDragOver: (e: DragEvent) => { if (!ro && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e: DragEvent) => { if (ro || !e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); take([...e.dataTransfer.files]); },
  };

  return (
    <div className={`dv-media${over ? ' over' : ''}`} contentEditable={false} {...drop}>
      {items.length ? (
        <div className="dv-strip">
          {shown.map((it) => (
            <button key={it.id} type="button" className={`dv-th k-${it.kind}`} style={{ aspectRatio: it.kind === 'image' ? '1 / 1' : (it.aspect ?? '9:16').replace(':', ' / ') }} title={it.name} aria-label={`Open ${it.name}`} onClick={() => setPeek(it)}>
              {it.poster ? <img src={it.poster} alt="" loading="lazy" draggable={false} /> : <Icon name={it.kind === 'audio' ? 'audio' : 'film'} />}
              {it.kind === 'video' && it.duration ? <span className="dv-th-d mono">{fmtTime(it.duration)}</span> : null}
            </button>
          ))}
          {items.length > shown.length ? <button type="button" className="dv-th more" onClick={() => navigate(routes.project(project.id))} aria-label={`${items.length - shown.length} more in the Editor`}>+{items.length - shown.length}</button> : null}
        </div>
      ) : !ro ? (
        <label className="dv-dropzone">
          <Icon name="upload" /><span>Drop footage here, or choose files</span>
          <input type="file" multiple hidden accept="video/*,image/*,audio/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) take(f); }} />
        </label>
      ) : null}
      <div className="dv-cap">
        {ro ? <span>{pathLabel(folder)}</span> : (
          <Menu
            items={[
              { header: 'Show the folder' },
              ...folders.map((f) => ({ label: pathLabel(f), checked: f === folder, onSelect: () => actions.docPatch(project.id, block.id, { folder: f }) })),
              'sep',
              { label: 'Remove from the page', icon: 'trash', onSelect: () => actions.docRemove(project.id, block.id) },
            ]}
            trigger={(t) => <button type="button" className="dv-cap-b" {...t}>{pathLabel(folder)}<Icon name="chevronDown" size={12} /></button>}
          />
        )}
        {items.length ? <span>{items.length} {items.length === 1 ? 'file' : 'files'}</span> : null}
      </div>
      {peek ? <Peek item={peek} onClose={() => setPeek(null)} /> : null}
    </div>
  );
}

export function FrameBlock({ project, block, ro }: { project: Project; block: DocBlock; ro: boolean }) {
  const s = useAppState();
  const dirs = sel.directions(s, project.id);
  const d = dirs.find((x) => x.id === block.directionId);
  const studio = s.viewer.role === 'studio';
  if (!d) return ro ? null : (
    <div className="dv-frame gone" contentEditable={false}>
      <span>This frame is no longer on the board.</span>
      <button type="button" className="btn xs ghost" onClick={() => actions.docRemove(project.id, block.id)}>Remove</button>
    </div>
  );
  const open = () => navigate(studio ? `${routes.canvas(project.id)}?d=${d.id}` : routes.present(project.id, d.id));
  return (
    <figure className="dv-frame" contentEditable={false}>
      <button type="button" className="dv-frame-pic" data-n={Math.min(4, d.images.length)} onClick={open} aria-label={`Open ${d.code} ${d.title} on the ${studio ? 'Canvas' : 'board'}`}>
        {d.images.slice(0, 4).map((src) => <img key={src} src={src} alt="" loading="lazy" draggable={false} />)}
      </button>
      <figcaption className="dv-cap">
        {ro ? <span><b>{d.code}</b> {d.title}</span> : (
          <Menu
            items={[
              { header: 'Show the frame' },
              ...dirs.map((x) => ({ label: `${x.code} ${x.title}`, checked: x.id === d.id, onSelect: () => actions.docPatch(project.id, block.id, { directionId: x.id }) })),
              'sep',
              { label: 'Remove from the page', icon: 'trash', onSelect: () => actions.docRemove(project.id, block.id) },
            ]}
            trigger={(t) => <button type="button" className="dv-cap-b" {...t}><b>{d.code}</b> {d.title}<Icon name="chevronDown" size={12} /></button>}
          />
        )}
        {d.status === 'chosen' ? <span>Chosen</span> : d.likes.length ? <span>{d.likes.length} {d.likes.length === 1 ? 'like' : 'likes'}</span> : null}
      </figcaption>
    </figure>
  );
}

/** The project's video, in the page: the latest version plays where it stands, and says what is still open on it. */
export function CutBlock({ project, block, ro }: { project: Project; block: DocBlock; ro: boolean }) {
  const s = useAppState();
  const tls = sel.timelines(s, project.id);
  const tl = tls.find((t) => t.id === block.tl) ?? tls[0];
  const vs = tl ? sel.visibleVersions(s, project.id, tl.id) : [];
  const v = vs[vs.length - 1];
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); }, [v?.id]);
  const studio = s.viewer.role === 'studio';
  const open = v ? sel.notes(s, project.id, v.id).filter((n) => n.status !== 'resolved').length : 0;
  const many = tls.length > 1;
  const name = many && tl ? tl.name : 'The video';
  // the render it shows keeps the dimensions it was made at
  const aspect = v?.aspect ?? tl?.aspect ?? project.aspect;
  const [aw, ah] = aspect.split(':').map(Number);
  const wide = aw / ah >= 1.5;
  return (
    <figure className={`dv-cut${wide ? ' wide' : ''}`} contentEditable={false}>
      <div className="dv-cut-pic" style={{ aspectRatio: aspect.replace(':', ' / ') }}>
        {v ? (on ? <video className={v.fill ? undefined : 'is-whole'} src={v.src} poster={v.poster} controls autoPlay playsInline /> : (
          <>
            <RenderPic v={v} aspect={aspect} />
            <button type="button" className="dv-cut-play" aria-label={`Play ${name}, version ${v.n}`} onClick={() => setOn(true)}><Icon name="play" size={20} /></button>
          </>
        )) : <span className="dv-cut-none">No video yet</span>}
      </div>
      <figcaption className="dv-cut-cap">
        <b>{name}</b>
        <span>{v ? <>v{v.n} · {fmtTime(v.duration)}</> : 'When there is a cut, it plays here.'}</span>
        {v && open ? <span className="dv-cut-open"><i aria-hidden="true" />{open} open {open === 1 ? 'comment' : 'comments'}</span> : null}
        {s.viewer.role !== 'guest' ? (
          <button type="button" className="dv-cut-go" onClick={() => navigate(routes.project(project.id, { tl: many ? tl?.id : undefined }))}>
            {studio ? 'Open in the Editor' : 'Watch and comment'}<Icon name="arrowRight" size={13} />
          </button>
        ) : null}
        {ro ? null : (
          <Menu
            items={[
              ...(many ? [{ header: 'Show the video' }, ...tls.map((t) => ({ label: t.name, checked: t.id === tl?.id, onSelect: () => actions.docPatch(project.id, block.id, { tl: t.id }) })), 'sep' as const] : []),
              { label: 'Remove from the page', icon: 'trash', onSelect: () => actions.docRemove(project.id, block.id) },
            ]}
            trigger={(t) => <button type="button" className="dv-cut-more" {...t} aria-label="More for this video" title="More"><Icon name="more" size={15} /></button>}
          />
        )}
      </figcaption>
    </figure>
  );
}
