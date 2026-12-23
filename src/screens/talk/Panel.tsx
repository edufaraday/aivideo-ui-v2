/* A conversation's right side (prefix tp-): what AVA is working from, and what came of it.

   Two plain things, in the words people already use:
   - Chat context: what AVA reads while it answers here (the organization, the place the chat was started in, what
     was added), under one bar for how much of its window is in use. Each stretch of the bar is one of those
     things, the chat itself included. A thing can be removed; "Add context" brings another one in. While AVA
     answers, what it reads lights up;
   - Outputs and Files: everything made here and everything brought here, newest first. A clip plays under the
     pointer; a press looks at it closely, shows it in the chat, sends it on or brings it back into the
     conversation. It can also be dragged onto the field.

   Nothing else is on it: no chapters, no counts per kind, no token figures. It is not there until there is
   something to show: a question and its answer stay a plain page. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { actions, fmtAgo, sel, useAppState } from '@/data/store';
import type { AvaMessage, Ref, State, Talk } from '@/data/types';
import { navigate } from '@/app/router';
import { factsAt } from '@/data/knowledge';
import { Icon } from '@/ui/Icon';
import { Menu, Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { RefPicker } from '@/ui/RefPicker';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { MiniPlayer } from '@/ui/MiniPlayer';
import { pointing } from '@/ava/picks';
import { useRunning } from '@/ava/engine';
import { ASSET_MIME } from '@/screens/project/media/assets';
import { WINDOW, madeIn, mindOf, sharedIn, type Made, type Mind, type MindItem, type Shared } from './mind';
import './panel.css';

const still = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const K = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
const LINES = '.talk-body .cm-said[data-id], .talk-body .av-m[data-id]';
/** the words a kind answers to in Find, so "video" or "script" finds them without a row of filters */
const KIND_WORDS: Record<string, string> = { video: 'video clip footage', image: 'image picture still', writing: 'writing script text brief', numbers: 'numbers figures data', cut: 'cut edit' };

/* ---------- reading what the conversation holds ---------- */

export interface Memory { mind: Mind; made: Made[]; shared: Shared[]; has: boolean }

export function useMemory(s: State, talk: Talk | undefined, msgs: AvaMessage[]): Memory {
  const known = useMemo(() => factsAt(s, { kind: 'org' }).length, [s.context, s.connections, s.projects.length, s.notes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => {
    const made = madeIn(s, talk, msgs);
    const shared = sharedIn(talk, msgs);
    const mind = talk ? mindOf(s, talk, msgs, known) : { items: [], used: 0, pct: 0 };
    const has = !!talk && msgs.length > 0 && (made.length > 0 || shared.length > 0 || (talk.context?.length ?? 0) > 0 || !!talk.place);
    return { mind, made, shared, has };
  }, [s, talk, msgs, known]);
}

/** go to a line of the conversation, and show which one it is */
export function jumpTo(id: string, smooth = true) {
  const sc = document.querySelector<HTMLElement>('.talk-body .av-scroll');
  const el = [...document.querySelectorAll<HTMLElement>(LINES)].find((x) => x.dataset.id === id);
  if (!sc || !el) return;
  const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 36;
  sc.scrollTo({ top, behavior: smooth && !still() ? 'smooth' : 'auto' });
  if (!smooth) return;
  el.classList.remove('is-found');
  void el.offsetWidth;
  el.classList.add('is-found');
  window.setTimeout(() => el.classList.remove('is-found'), 1900);
}

/** what an answer reads: the organization and the conversation always, a connected thing when the words touch it */
function readsFor(items: MindItem[], words: string): string[] {
  const w = words.toLowerCase();
  const refs = items.filter((i) => i.kind === 'ref');
  const named = refs.filter((i) => i.name.toLowerCase().split(/[^a-z0-9#]+/).some((x) => x.length > 3 && w.includes(x)) || (i.info?.source && /slack|client|feedback|said|discord|ads?\b/.test(w)));
  return items.filter((i) => i.kind === 'org' || i.kind === 'place' || (i.kind === 'shared' && /footage|file|brief|shoot|plan|read\b/.test(w)) || (i.kind === 'summary' && /first|earlier|before|began|start|original|weeks/.test(w)) || (named.length ? named : refs.slice(0, 1)).includes(i)).map((i) => i.key);
}

/* ---------- the mark of a thing ---------- */

function Mark({ i }: { i: MindItem }) {
  if (i.info?.source) return <span className="tp-m"><IntegrationMark id={i.info.source.id} size={15} /></span>;
  if (i.image) return <span className="tp-m is-pic"><img src={i.image} alt="" draggable={false} /></span>;
  return <span className="tp-m"><Icon name={i.icon} size={15} /></span>;
}

/* ---------- the panel ---------- */

export function TalkPanel({ talk, msgs, memory, onFold }: { talk: Talk; msgs: AvaMessage[]; memory: Memory; onFold: () => void }) {
  const busy = useRunning(talk.id);
  const { mind, made, shared } = memory;
  const [hot, setHot] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  /* the wall opens on what was made as soon as there is any; a tab the person chose stays chosen */
  const [chose, setSide] = useState<'made' | 'shared' | null>(null);
  const side: 'made' | 'shared' = chose ?? (made.length || !shared.length ? 'made' : 'shared');
  const [finding, setFinding] = useState(false);
  const [q, setQ] = useState('');
  const [look, setLook] = useState<Made | Shared | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  // while AVA answers, what it reads is lit
  const lastAsk = [...msgs].reverse().find((m) => m.role === 'user')?.text ?? '';
  const lit = useMemo(() => new Set(busy ? readsFor(mind.items, lastAsk) : []), [busy, mind.items, lastAsk]);

  const keys = (talk.context ?? []).map((r) => `${r.kind}:${r.id}`);
  // what can be opened and managed is listed; the chat itself and its files are only part of the bar
  const listed = mind.items.filter((i) => i.kind === 'org' || i.kind === 'place' || i.kind === 'ref');
  const find = q.trim().toLowerCase();
  const shownMade = made.filter((m) => !find || `${m.title} ${m.text ?? ''} ${KIND_WORDS[m.kind] ?? ''}`.toLowerCase().includes(find));
  const shownShared = shared.filter((x) => !find || `${x.name} ${KIND_WORDS[x.kind] ?? ''}`.toLowerCase().includes(find));
  const closeFind = () => { setFinding(false); setQ(''); };
  const remove = (i: MindItem) => {
    const r = i.ref as Ref;
    actions.talkDisconnect(talk.id, r);
    toast(`Removed “${i.name}” from this chat’s context`, { action: { label: 'Undo', run: () => actions.talkConnect(talk.id, r) } });
  };

  const free = Math.max(0, WINDOW - mind.used);
  const share = (n: number) => { const p = (n / WINDOW) * 100; return p < 1 ? 'under 1%' : `${Math.round(p)}%`; };
  return (
    <aside className="tp" aria-label="Chat context and outputs" data-busy={busy || undefined}>
      <div className="tp-scroll">
        <section className="tp-ctx" aria-label="Chat context">
          <div className="tp-h">
            <h2>Chat context</h2>
            <span className="tp-pct" data-tip={`${K(mind.used)} of ${K(WINDOW)} tokens`}>{mind.pct}% used</span>
            <button type="button" className="ib sm tp-fold" onClick={onFold} aria-label="Hide this panel" data-tip="Hide"><Icon name="chevronRight" size={16} /></button>
          </div>
          <div className="tp-bar" role="img" aria-label={`${mind.pct}% of the context window is in use`}>
            {mind.items.map((i) => (
              <i key={i.key} data-kind={i.kind} data-hot={hot === i.key || undefined} data-lit={lit.has(i.key) || undefined} style={{ flexGrow: Math.max(i.tokens, WINDOW * 0.012) } as CSSProperties}
                data-tip={`${i.name} · ${share(i.tokens)}`} onPointerEnter={() => setHot(i.key)} onPointerLeave={() => setHot(null)} />
            ))}
            <i className="tp-free" style={{ flexGrow: free } as CSSProperties} />
          </div>
          <ul className="tp-things">
            {listed.map((i) => (
              <li key={i.key} data-hot={hot === i.key || undefined} data-lit={lit.has(i.key) || undefined} onPointerEnter={() => setHot(i.key)} onPointerLeave={() => setHot(null)}>
                <button type="button" className="tp-thing" disabled={!i.href} onClick={() => i.href && navigate(i.href)}>
                  <Mark i={i} />
                  <b className="ellipsis">{i.name}</b>
                  <span>{i.note}</span>
                </button>
                {i.ref ? <button type="button" className="tp-x" aria-label={`Remove ${i.name} from this chat’s context`} data-tip="Remove" onClick={() => remove(i)}><Icon name="close" size={12} /></button> : null}
              </li>
            ))}
            <li className="tp-add-li">
              <button type="button" ref={addRef} className="tp-thing tp-add" aria-haspopup="dialog" aria-expanded={pick} onClick={() => setPick((v) => !v)}>
                <span className="tp-m"><Icon name="plus" size={15} /></span>
                <b>Add context</b>
              </button>
            </li>
          </ul>
          {pick ? (
            <RefPicker
              anchor={addRef.current} width={Math.min(560, window.innerWidth - 24)} picked={keys} multi label="Add context: a project, a board, the Library, a source"
              onPick={(info) => { if (keys.includes(info.key)) actions.talkDisconnect(talk.id, info.ref); else actions.talkConnect(talk.id, info.ref); }}
              onClose={() => setPick(false)}
            />
          ) : null}
        </section>

        <section className="tp-work" aria-label="Outputs and files">
          {finding ? (
            <label className="tp-find">
              <Icon name="search" size={15} />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={side === 'made' ? 'Find an output' : 'Find a file'} aria-label={side === 'made' ? 'Find an output' : 'Find a file'} spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeFind(); } }} onBlur={() => { if (!q.trim()) closeFind(); }} />
              <button type="button" className="ib sm" onMouseDown={(e) => e.preventDefault()} onClick={closeFind} aria-label="Close Find"><Icon name="close" size={14} /></button>
            </label>
          ) : (
            <div className="tp-work-h">
              <div className="tp-sides" role="tablist">
                <button type="button" role="tab" aria-selected={side === 'made'} onClick={() => setSide('made')}>Outputs<i>{made.length}</i></button>
                <button type="button" role="tab" aria-selected={side === 'shared'} onClick={() => setSide('shared')}>Files<i>{shared.length}</i></button>
              </div>
              {made.length + shared.length > 6 ? <button type="button" className="ib sm tp-find-b" onClick={() => setFinding(true)} aria-label="Find" data-tip="Find"><Icon name="search" size={16} /></button> : null}
            </div>
          )}
          {side === 'made' ? (
            shownMade.length ? <div className="tp-wall">{[...shownMade].reverse().map((m) => <Tile key={m.id} m={m} onOpen={() => setLook(m)} />)}</div>
              : <p className="tp-none">{find ? `No output matches “${q.trim()}”` : 'What AVA makes in this chat is collected here.'}</p>
          ) : (
            shownShared.length ? <div className="tp-wall">{[...shownShared].reverse().map((x) => <SharedTile key={x.id} x={x} onOpen={() => setLook(x)} />)}</div>
              : <p className="tp-none">{find ? `No file matches “${q.trim()}”` : 'Files you add to this chat are collected here.'}</p>
          )}
        </section>
      </div>
      {look ? <Viewer item={look} talk={talk} msgs={msgs} onClose={() => setLook(null)} /> : null}
    </aside>
  );
}

/** the ring in the bar of the page: how full the context window is, and the way to the panel */
export function ContextRing({ pct, on, onClick }: { pct: number; on: boolean; onClick: () => void }) {
  const c = 2 * Math.PI * 7;
  return (
    <button type="button" className="ib tp-ring" aria-pressed={on} onClick={onClick} aria-label={`Chat context and outputs: ${pct}% of the context window is in use`} data-tip={`Chat context · ${pct}% used`}>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" opacity=".22" />
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 10 10)" />
      </svg>
    </button>
  );
}

/* ---------- one thing on the wall ---------- */

function drag(e: DragEvent<HTMLElement>, m: { id: string; title?: string; name?: string; src?: string; poster?: string; kind: string }) {
  if (!m.src || (m.kind !== 'video' && m.kind !== 'image')) { e.preventDefault(); return; }
  e.dataTransfer.setData(ASSET_MIME, JSON.stringify({ id: m.id, kind: m.kind, src: m.src, poster: m.poster, name: m.title ?? m.name ?? '', from: 'chat' }));
  e.dataTransfer.setData('text/plain', m.title ?? m.name ?? '');
  e.dataTransfer.effectAllowed = 'copy';
}

function Tile({ m, onOpen }: { m: Made; onOpen: () => void }) {
  const [over, setOver] = useState(false);
  const pic = m.kind === 'image' ? m.src : m.poster;
  return (
    <button type="button" className="tp-tile" data-kind={m.kind} draggable={m.kind === 'video' || m.kind === 'image'} onDragStart={(e) => drag(e, m)}
      style={m.ar ? ({ aspectRatio: String(Math.max(0.5625, Math.min(1.78, m.ar))) } as CSSProperties) : undefined}
      onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)} onClick={onOpen} aria-label={m.title} data-tip={m.title}>
      {m.kind === 'writing' ? (
        <span className="tp-page"><b>{m.title}</b><span>{(m.text ?? '').replace(/[*_>#`-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150)}</span></span>
      ) : m.kind === 'numbers' ? (
        <span className="tp-fig"><b>{m.figures?.[0]?.value}</b><span>{m.figures?.[0]?.label}</span>{(m.figures?.length ?? 0) > 1 ? <i>+{(m.figures?.length ?? 1) - 1}</i> : null}</span>
      ) : (
        <>
          {pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : null}
          {m.kind === 'video' && over && m.src ? <video src={m.src} muted loop playsInline autoPlay /> : null}
          {m.kind === 'video' ? <i className="tp-play" aria-hidden="true" /> : null}
          {m.kind === 'cut' ? <span className="tp-cut"><Icon name="scissors" size={14} /></span> : null}
        </>
      )}
    </button>
  );
}

function SharedTile({ x, onOpen }: { x: Shared; onOpen: () => void }) {
  const [over, setOver] = useState(false);
  const pic = x.kind === 'image' ? x.src : x.poster;
  const media = x.kind === 'video' || x.kind === 'image';
  return (
    <button type="button" className="tp-tile" data-kind={media ? x.kind : 'file'} draggable={media} onDragStart={(e) => drag(e, x)} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)} onClick={onOpen} aria-label={x.name} data-tip={x.name}>
      {media ? (
        <>
          {pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : null}
          {x.kind === 'video' && over && x.src ? <video src={x.src} muted loop playsInline autoPlay /> : null}
          {x.kind === 'video' ? <i className="tp-play" aria-hidden="true" /> : null}
        </>
      ) : (
        <span className="tp-file"><Icon name={x.kind === 'audio' ? 'wave' : x.kind === 'sheet' ? 'grid' : 'doc'} size={18} /><b>{x.name}</b><span>{x.note}</span></span>
      )}
    </button>
  );
}

/* ---------- a close look ---------- */

function Viewer({ item, talk, msgs, onClose }: { item: Made | Shared; talk: Talk; msgs: AvaMessage[]; onClose: () => void }) {
  const s = useAppState();
  // the words that asked for it
  const at = msgs.findIndex((m) => m.id === item.msgId);
  const asked = ('title' in item ? [...msgs.slice(0, Math.max(0, at))].reverse().find((m) => m.role === 'user')?.text : msgs[at]?.text)?.replace(/[@/]\[([^\]]+)\]/g, '$1').trim();
  const made = 'title' in item ? item : null;
  const name = made ? made.title : (item as Shared).name;
  const kind = item.kind;
  const media = kind === 'video' || kind === 'image';
  const src = item.src;
  const poster = made ? made.poster : (item as Shared).poster;
  const ref = item.ref;
  const projects = sel.projects(s).filter((p) => p.workspaceId === talk.workspaceId).slice(0, 8);
  const use = () => {
    if (!ref) return;
    pointing.add(talk.id, ref);
    onClose();
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.talk-body .av-comp textarea')?.focus(), 60);
  };
  const keep = () => {
    if (!src) return;
    actions.addLibraryItem({ kind: 'file', name, description: `Made in the chat “${talk.title}”.`, images: kind === 'image' ? [src] : poster ? [poster] : [], video: kind === 'video' ? src : undefined, file: { type: kind === 'video' ? 'video' : 'image', ext: src.split('.').pop() ?? '' } });
    toast(`Saved “${name}” to the Library`, { action: { label: 'Open Library', run: () => navigate('/library') } });
  };
  const send = (pid: string, title: string) => {
    if (!src || !media) return;
    actions.bringIn(pid, [{ kind: kind as 'video' | 'image', name, src, poster }]);
    toast(`Added to ${title}`, { action: { label: 'Open', run: () => navigate(`/p/${pid}`) } });
  };
  return (
    <Sheet open onClose={onClose} label={name} className="tv">
      <div className="tv-stage" data-kind={kind}>
        {kind === 'video' && src ? <MiniPlayer src={src} poster={poster} className="tv-player" />
          : kind === 'image' && src ? <img src={src} alt={name} />
          : made?.kind === 'writing' ? <article className="tv-page"><h3>{name}</h3>{(made.text ?? '').split(/\n+/).map((l, i) => <p key={i}>{l.replace(/\*\*/g, '').replace(/^>\s?/, '').replace(/^- /, '· ')}</p>)}</article>
          : made?.kind === 'numbers' ? <dl className="tv-figs">{made.figures?.map((f) => <div key={f.label}><dd>{f.value}</dd><dt>{f.label}</dt></div>)}</dl>
          : kind === 'audio' && src ? <audio src={src} controls />
          : <div className="tv-file"><Icon name={kind === 'sheet' ? 'grid' : kind === 'cut' ? 'scissors' : 'doc'} size={30} /></div>}
      </div>
      <div className="tv-side">
        <button type="button" className="ib sm tv-close" onClick={onClose} aria-label="Close"><Icon name="close" size={16} /></button>
        <h2 className="tv-name">{name}</h2>
        <p className="tv-when">{fmtAgo(item.at)}{'note' in item && item.note ? ` · ${item.note}` : ''}</p>
        {asked ? <p className="tv-asked">{asked}</p> : null}
        <div className="tv-acts">
          {ref ? <button type="button" className="btn pri tv-use" onClick={use}>Use in this chat</button> : null}
          <button type="button" className="tv-act" onClick={() => { onClose(); window.setTimeout(() => jumpTo(item.msgId), 80); }}><Icon name="chat" size={16} />Show in chat</button>
          {made?.kind === 'writing' ? <button type="button" className="tv-act" onClick={() => { void navigator.clipboard?.writeText(made.text ?? ''); toast('Copied'); }}><Icon name="copy" size={16} />Copy text</button> : null}
          {media && src ? <button type="button" className="tv-act" onClick={keep}><Icon name="library" size={16} />Save to Library</button> : null}
          {media && src ? (
            <Menu width={260} align="start" items={projects.map((p) => ({ label: p.title, onSelect: () => send(p.id, p.title) }))}
              trigger={(p) => <button type="button" className="tv-act" {...p}><Icon name="projects" size={16} />Add to a project</button>} />
          ) : null}
          {made?.href ? <button type="button" className="tv-act" onClick={() => navigate(made.href!)}><Icon name="arrowRight" size={16} />Open</button> : null}
        </div>
      </div>
    </Sheet>
  );
}
