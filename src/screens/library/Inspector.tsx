/* One library item in the inspector: a glass panel beside the canvas on desktop, a full-height sheet on phones.
   The work leads (pictures, the clip, colours, the voice, the skill); then what AVA and Claude read, tags and
   the projects that use it. The studio edits in place (saved on blur); clients read, listen and ask AVA. */
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { LibraryItem, LibraryKind, Project, VoiceTake } from '@/data/types';
import { actions, fmtAgoLong, fmtTime, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { Link, routes } from '@/app/router';
import { openPath } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Segmented, StatusPill } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { playAudio, stopAudio, useAudioClock } from './audio';
import { AutoTextarea, kindWord, lsGet, lsSet, Markdown, modKey, Saved, useDraft, Waveform } from './bits';
import { Pop, usePop } from './Chrome';
import { VoiceSliders, type Settings } from './Create';
import { fromFiles, isSessionItem } from './intake';
import { canHold, kindsFor, sectionIcon, sectionOf } from './model';
import { Img, LiveWave, PlayButton, voiceMeta } from './Tiles';

const MODE_KEY = 'aivideo.library.skillMode';
const upper = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
/** "a product", "an item" */
const aWord = (w: string) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;
const DEFAULT_SETTINGS: Settings = { stability: 0.5, style: 0.4, speed: 1 };

/** a plain file is named for what it is */
const fileWord = (item: LibraryItem) => (item.file?.type === 'video' ? 'Clip' : item.file?.type === 'image' ? 'Picture' : item.file?.type === 'audio' ? 'Sound' : 'Document');
const fileIcon = (item: LibraryItem) => (item.file?.type === 'video' ? 'film' : item.file?.type === 'image' ? 'image' : item.file?.type === 'audio' ? 'wave' : 'doc');

/** Enter commits, Esc throws the edit away (and does not close the inspector). */
function lineKeys(revert: () => void) {
  return (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
    if (e.key === 'Escape') { e.stopPropagation(); revert(); e.currentTarget.blur(); }
  };
}

/** Three parts (header, scrolling body, footer) for whatever frame holds them. */
export function InspectorBody({ itemId, onClose, onMoveKind, onMoveTo, onDelete, onAskAva }: {
  itemId: string;
  onClose: () => void;
  onMoveKind: (id: string, to: LibraryKind) => void;
  /** file it in another section, in this library or another one */
  onMoveTo: (id: string, libId: string, secId: string) => void;
  onDelete: (item: LibraryItem) => void;
  onAskAva: () => void;
}) {
  const s = useAppState();
  const item = sel.libraryItem(s, itemId);
  const studio = s.viewer.role === 'studio';
  const here = !!item && item.workspaceId === s.workspaceId;
  const other = item && !here && studio ? sel.workspace(s, item.workspaceId) : undefined;
  const kindId = useId();
  const move = usePop();

  useEffect(() => () => stopAudio(itemId), [itemId]);

  if (!item || !here) {
    return (
      <>
        <header className="lb-insp-h">
          <span className="lb-insp-kind"><Icon name="library" size={16} /><span className="label">Library</span></span>
          <span className="spacer" />
          <button type="button" className="ib" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="lb-insp-b">
          <div className="empty">
            <b>{other ? `This is in ${other.name}’s Library.` : 'This isn’t in the Library.'}</b>
            <span>{other ? 'Switch to that client to open it.' : 'It may have been deleted, or it belongs to another client.'}</span>
            {other ? <button type="button" className="btn" onClick={() => actions.setWorkspace(other.id)}>Switch to {other.name}</button> : <button type="button" className="btn" onClick={onClose}>Back to the Library</button>}
          </div>
        </div>
        <footer className="lb-insp-f" />
      </>
    );
  }

  const K = KIND_LABEL[item.kind];
  const at = sectionOf(s, item);
  const libs = sel.libraries(s);
  // a voice stays a voice and a skill stays a skill; pictures can be any of the picture kinds
  const kinds = kindsFor(item);
  // what a plain file can become: a picture or a clip a character, a product or a style; a sound a voice
  const casts = kinds.filter((k) => k === 'character' || k === 'product' || k === 'style' || k === 'voice');
  return (
    <>
      <header className="lb-insp-h">
        {item.kind === 'file' ? (
          <span className="lb-insp-kind"><Icon name={fileIcon(item)} size={16} /><span className="label">{fileWord(item)}</span></span>
        ) : studio && kinds.length > 1 ? (
          <span className="lb-insp-kind">
            <Icon name={K.icon} size={16} />
            <label className="vh" htmlFor={kindId}>Kind</label>
            <select id={kindId} className="lb-kindsel" value={item.kind} onChange={(e) => onMoveKind(item.id, e.target.value as LibraryKind)} title={at?.sec.kind === 'custom' ? 'Change its kind' : 'Change its kind (it moves to that section)'}>
              {kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k].one}</option>)}
            </select>
            <Icon name="chevronDown" size={14} className="lb-kindsel-c" />
          </span>
        ) : (
          <span className="lb-insp-kind"><Icon name={K.icon} size={16} /><span className="label">{K.one}</span></span>
        )}
        <span className="spacer" />
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>
      <div className="lb-insp-b" key={item.id} data-id={item.id}>
        {item.kind === 'voice' || item.kind === 'skill' || (item.kind === 'file' && !item.images.length) ? null : <Preview item={item} studio={studio} />}
        {item.kind === 'file' && item.file?.type === 'audio' && item.audio ? (
          <section className="lb-insp-sec lb-insp-sound">
            <PlayButton playKey={item.id} src={item.audio} name={item.name} />
            <LiveWave playKey={item.id} seed={item.id} bars={44} className="lb-insp-wave" />
          </section>
        ) : null}
        {item.kind === 'file' && !item.images.length && item.file?.text ? <pre className="lb-insp-code mono">{item.file.text}</pre> : null}
        <TitleBlock item={item} studio={studio} where={at ? at.sec.title : undefined} />
        {studio && item.kind === 'file' && casts.length ? (
          <section className="lb-insp-sec lb-insp-cast" aria-label="Make it a">
            <h3 className="label">Make it a</h3>
            <div className="lb-cast">
              {casts.map((k) => (
                <button key={k} type="button" className="btn sm" onClick={() => onMoveKind(item.id, k)}><Icon name={KIND_LABEL[k].icon} size={15} />{KIND_LABEL[k].one}</button>
              ))}
            </div>
          </section>
        ) : null}
        {isSessionItem(item) ? <p className="lb-note">Part of this lives in the browser tab it was added in, and is gone after a reload. Upload a smaller image to keep it.</p> : null}
        {item.kind === 'voice' ? <VoiceStudio item={item} studio={studio} /> : null}
        <Reads item={item} studio={studio} />
        {item.kind === 'skill' ? <SkillEditor item={item} studio={studio} /> : null}
        <UsedIn item={item} studio={studio} />
      </div>
      <footer className="lb-insp-f">
        <span className="lb-id">
          <code className="mono">{item.id}</code>
          <button type="button" className="ib sm" onClick={() => void copyText(item.id, 'Copied the ID')} aria-label={`Copy ID ${item.id}`} title="Copy ID"><Icon name="copy" /></button>
        </span>
        <span className="spacer" />
        <button type="button" className="btn sm lb-ava-btn" onClick={onAskAva}><AvaGlyph size={15} />Ask AVA about this</button>
        {studio ? (
          <button
            ref={move.btn}
            type="button"
            className="ib"
            aria-haspopup="menu"
            aria-expanded={move.open}
            onClick={() => move.setOpen((o) => !o)}
            aria-label={`Move ${item.name} to another section`}
            title="Move to another section"
          >
            <Icon name="folder" />
          </button>
        ) : null}
        {studio && move.open ? (
          <Pop anchor={move.btn} onClose={move.close} place="above" align="end" label={`Move ${item.name} to`} className="lb-move">
            {libs.map((l) => (
              <Fragment key={l.id}>
                <div className="menu-h">{libs.length > 1 ? l.name : 'Move to'}</div>
                {l.sections.length ? l.sections.map((sec) => {
                  const here = at?.sec.id === sec.id;
                  const ok = canHold(sec.kind, item);
                  const hint = here ? '' : !ok ? `${upper(kindWord(sec.kind as LibraryKind, 2))} only` : sec.kind === 'custom' ? 'Any kind' : sec.kind === item.kind ? '' : `Becomes ${aWord(kindWord(sec.kind, 1))}`;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={here}
                      disabled={!ok}
                      className="menu-i"
                      data-id={sec.id}
                      onClick={() => { move.close(true); if (!here) onMoveTo(item.id, l.id, sec.id); }}
                    >
                      <Icon name={sectionIcon(sec.kind)} />
                      <span className="ellipsis">{sec.title}</span>
                      {hint ? <small>{hint}</small> : null}
                    </button>
                  );
                }) : <p className="lb-pop-none">No sections yet</p>}
              </Fragment>
            ))}
          </Pop>
        ) : null}
        {studio ? <button type="button" className="ib lb-del" onClick={() => onDelete(item)} aria-label={`Delete ${item.name}`} title="Delete"><Icon name="trash" /></button> : null}
      </footer>
    </>
  );
}

/* ====================================================================================================
   preview
   ==================================================================================================== */

function Preview({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const isFile = item.kind === 'file';
  const hasClip = (item.kind === 'character' || isFile) && !!item.video;
  const spec = item.kind === 'brand' && !!(item.colors?.length || item.fonts?.length);
  const [at, setAt] = useState<number | 'clip'>(hasClip ? 'clip' : 0);
  const fileRef = useRef<HTMLInputElement>(null);
  const n = item.images.length;
  const clip = at === 'clip' && hasClip;
  const idx = clip ? -1 : Math.min(typeof at === 'number' ? at : 0, Math.max(0, n - 1));

  const add = async (files: File[]) => {
    if (!files.length) return;
    const { list } = await fromFiles(files);
    const imgs = list.map((x) => (x.media === 'video' ? x.poster : x.media === 'image' ? x.src : undefined)).filter((x): x is string => !!x);
    if (!imgs.length) { toast('Choose an image.'); return; }
    const cur = sel.libraryItem(getState(), item.id);
    if (!cur) return;
    actions.updateLibraryItem(item.id, { images: [...cur.images, ...imgs] });
    setAt(cur.images.length);
  };
  const removeCurrent = () => {
    const cur = sel.libraryItem(getState(), item.id);
    if (!cur || !cur.images.length || idx < 0) return;
    const before = cur.images;
    const k = Math.min(idx, before.length - 1);
    actions.updateLibraryItem(item.id, { images: before.filter((_, x) => x !== k) });
    setAt(Math.max(0, k - 1));
    toast('Removed the image', { action: { label: 'Undo', run: () => actions.updateLibraryItem(item.id, { images: before }) } });
  };
  const step = (d: number) => { if (n > 1) setAt((idx + d + n) % n); };

  return (
    <section className="lb-insp-sec" data-drop-item={studio ? item.id : undefined}>
      {spec ? (
        <>
          {item.colors?.length ? <BigSwatches item={item} /> : null}
          {item.fonts?.length ? <Specimens item={item} /> : null}
        </>
      ) : null}
      {clip ? (
        <div className="lb-pv lb-pv-video">
          <video src={item.video} poster={item.images[0]} controls muted autoPlay loop playsInline aria-label={`${item.name}, clip`} />
        </div>
      ) : spec && !n ? null : (
        <div
          className={`lb-pv${item.kind === 'character' ? ' tall' : ''}`}
          role="group"
          aria-roledescription="carousel"
          aria-label={`${item.name}, ${n} ${n === 1 ? 'image' : 'images'}`}
          tabIndex={n > 1 ? 0 : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
            if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
          }}
        >
          <Img key={item.images[idx] ?? 'none'} src={item.images[idx]} icon={KIND_LABEL[item.kind].icon} alt={n ? `${item.name}, image ${idx + 1} of ${n}` : ''} />
          {n > 1 ? (
            <>
              <button type="button" className="ib sm glass lb-pv-nav prev" onClick={() => step(-1)} aria-label="Previous image"><Icon name="chevronLeft" /></button>
              <button type="button" className="ib sm glass lb-pv-nav next" onClick={() => step(1)} aria-label="Next image"><Icon name="chevronRight" /></button>
            </>
          ) : null}
        </div>
      )}
      {n > 1 || (hasClip && !isFile) ? (
        <div className="lb-thumbs" role="group" aria-label="Images">
          {hasClip ? (
            <button type="button" className="lb-thumb" aria-pressed={clip} aria-label="Clip" onClick={() => setAt('clip')}>
              <Img src={item.images[0]} icon="film" /><span className="lb-thumb-play"><Icon name="play" size={11} /></span>
            </button>
          ) : null}
          {item.images.map((src, k) => (
            <button key={src + k} type="button" className="lb-thumb" aria-pressed={!clip && k === idx} aria-label={`Image ${k + 1} of ${n}`} onClick={() => setAt(k)}>
              <Img src={src} />
            </button>
          ))}
        </div>
      ) : null}
      {studio && !isFile ? (
        <div className="lb-row lb-pv-tools">
          <button type="button" className="btn ghost xs" onClick={() => fileRef.current?.click()}><Icon name="plus" size={14} />Add images</button>
          {n && !clip ? <button type="button" className="btn ghost xs" onClick={removeCurrent}><Icon name="trash" size={14} />Remove this one</button> : null}
          <span className="lb-meta lb-pv-hint">or drop images here</span>
          <input ref={fileRef} type="file" hidden multiple accept="image/*" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void add(f); }} />
        </div>
      ) : null}
    </section>
  );
}

function BigSwatches({ item }: { item: LibraryItem }) {
  return (
    <div className="lb-insp-sec">
      <div className="lb-insp-sec-h"><h3 className="label">Colours</h3><span className="lb-meta">Each one copies its hex</span></div>
      <ul className="lb-swb-list">
        {(item.colors ?? []).map((c) => (
          <li key={c.hex + c.name}>
            <button type="button" className="lb-swb" onClick={() => void copyText(c.hex, `Copied ${c.name} ${c.hex.toUpperCase()}`)} aria-label={`Copy ${c.name}, ${c.hex}`}>
              <span className="lb-swb-c" style={{ background: c.hex }} />
              <span className="lb-swb-t"><b className="ellipsis">{c.name}</b><code className="mono">{c.hex.toUpperCase()}</code></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Specimens({ item }: { item: LibraryItem }) {
  return (
    <div className="lb-insp-sec">
      <h3 className="label">Type</h3>
      <ul className="lb-specs">
        {(item.fonts ?? []).map((f) => {
          const family = `"${f.name}", var(--font-ui)`;
          return (
            <li key={f.name} className="lb-spec">
              <span className="lb-spec-aa" style={{ fontFamily: family }} aria-hidden="true">Aa</span>
              <span className="lb-spec-t">
                <b style={{ fontFamily: family }}>{f.name}</b>
                <span className="lb-meta">{f.role}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ====================================================================================================
   name, what AVA and Claude read, tags, used in
   ==================================================================================================== */

function TitleBlock({ item, studio, where }: { item: LibraryItem; studio: boolean; where?: string }) {
  const s = useAppState();
  const by = sel.person(s, item.by);
  const d = useDraft(item.name, (v) => actions.updateLibraryItem(item.id, { name: v }), { normalize: (v) => v.trim() || null });
  const meta = item.kind === 'voice' ? voiceMeta(item) : '';
  return (
    <div className="lb-insp-title">
      {studio ? (
        <input className="lb-title-in" {...d.bind} onKeyDown={lineKeys(d.revert)} aria-label="Name" maxLength={80} spellCheck={false} />
      ) : (
        <h2 className="lb-title">{item.name}</h2>
      )}
      <p className="lb-meta">
        {meta ? `${meta} · ` : ''}{where ? `In ${where} · ` : ''}Added by {by.short} · Updated {fmtAgoLong(item.updatedAt)}
        {d.saved ? <span> · Saved</span> : null}
      </p>
    </div>
  );
}

function Reads({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const id = useId();
  const d = useDraft(item.description, (v) => actions.updateLibraryItem(item.id, { description: v }), { normalize: (v) => v.trim() });
  const ph = item.kind === 'skill' ? 'One line: what this skill is for.' : 'When and how to use this. AVA and Claude read it every time they use it.';
  return (
    <section className="lb-insp-sec" aria-labelledby={id}>
      <div className="lb-insp-sec-h">
        <h3 className="label" id={id}>What AVA and Claude read</h3>
        <Saved on={d.saved} />
      </div>
      {studio ? (
        <AutoTextarea {...d.bind} aria-labelledby={id} rows={2} placeholder={ph} className="lb-reads-in" />
      ) : (
        <p className="lb-reads">{item.description || 'Nothing written yet.'}</p>
      )}
      <Tags item={item} studio={studio} />
    </section>
  );
}

function Tags({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const [draft, setDraft] = useState('');
  const add = (value: string) => {
    const t = value.trim();
    setDraft('');
    if (!t) return;
    const cur = sel.libraryItem(getState(), item.id);
    if (!cur || cur.tags.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    actions.updateLibraryItem(item.id, { tags: [...cur.tags, t] });
  };
  const remove = (t: string) => {
    const cur = sel.libraryItem(getState(), item.id);
    if (cur) actions.updateLibraryItem(item.id, { tags: cur.tags.filter((x) => x !== t) });
  };
  if (!studio && !item.tags.length) return null;
  return (
    <ul className="lb-tags" aria-label="Tags">
      {item.tags.map((t) => (
        <li key={t} className="tag">
          {t}
          {studio ? <button type="button" className="lb-tag-x" onClick={() => remove(t)} aria-label={`Remove tag ${t}`}><Icon name="close" size={11} /></button> : null}
        </li>
      ))}
      {studio ? (
        <li>
          <input
            className="lb-tag-in"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => add(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(e.currentTarget.value); }
              if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = ''; setDraft(''); e.currentTarget.blur(); }
            }}
            placeholder="Add tag"
            aria-label="Add a tag"
            maxLength={24}
          />
        </li>
      ) : null}
    </ul>
  );
}

function UsedIn({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const s = useAppState();
  const projects = item.usedIn.map((id) => sel.project(s, id)).filter((p): p is Project => !!p);
  return (
    <section className="lb-insp-sec">
      <div className="lb-insp-sec-h"><h3 className="label">Used in</h3>{projects.length ? <span className="lb-meta">{projects.length}</span> : null}</div>
      {projects.length ? (
        <ul className="lb-used">
          {projects.map((p) => {
            const vs = sel.visibleVersions(s, p.id);
            const poster = vs[vs.length - 1]?.poster ?? p.poster;
            const href = openPath(s, p);
            return (
              <li key={p.id}>
                <Link to={href} className="lb-used-i" data-id={p.id} draggable={false}>
                  <span className="media lb-used-thumb"><Img src={poster} icon="film" /></span>
                  <span className="lb-used-t"><span className="ellipsis">{p.title}</span><StatusPill project={p} /></span>
                  <Icon name="chevronRight" size={16} className="lb-used-go" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="lb-meta">Not used in a project yet.</p>
      )}
    </section>
  );
}

/* ====================================================================================================
   voice studio
   ==================================================================================================== */

function VoiceStudio({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const s = useAppState();
  const settings = item.voice?.settings ?? DEFAULT_SETTINGS;
  const takes = item.voice?.takes ?? [];
  const [t, d] = useAudioClock(item.id);
  const sayId = useId();

  /* settings: live locally, saved 450 ms after the last change (and when the panel closes) */
  const [local, setLocal] = useState<Settings>(settings);
  const [saved, setSaved] = useState(false);
  const pending = useRef<Settings | null>(null);
  const timer = useRef(0);
  const savedTimer = useRef(0);
  const flush = useRef(() => {});
  flush.current = () => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    const cur = sel.libraryItem(getState(), item.id);
    if (!cur) return;
    actions.updateLibraryItem(item.id, { voice: { accent: cur.voice?.accent ?? '', takes: cur.voice?.takes ?? [], settings: next } });
    setSaved(true);
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 1600);
  };
  useEffect(() => { if (!pending.current) setLocal(settings); }, [settings.stability, settings.style, settings.speed]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (key: keyof Settings, v: number) => {
    const next = { ...local, [key]: v };
    setLocal(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flush.current(), 450);
  };

  /* generate a take: a short wait, then it lands at the top of the list and plays */
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const gen = useRef<{ timer: number; line: string } | null>(null);
  const generate = () => {
    const line = text.trim();
    if (!line || gen.current) return;
    setBusy(line);
    setText('');
    gen.current = {
      line,
      timer: window.setTimeout(() => {
        gen.current = null;
        actions.addVoiceTake(item.id, line);
        setBusy(null);
        const take = sel.libraryItem(getState(), item.id)?.voice?.takes[0];
        if (take) playAudio(`${item.id}:${take.id}`, take.src);
      }, 1200),
    };
  };

  useEffect(() => () => {
    flush.current();
    window.clearTimeout(savedTimer.current);
    // closing mid-generation still keeps the take
    if (gen.current) { window.clearTimeout(gen.current.timer); actions.addVoiceTake(item.id, gen.current.line); gen.current = null; }
  }, [item.id]);

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <div className="lb-vs">
      <div className="lb-vs-hero">
        <PlayButton playKey={item.id} src={item.audio ?? ''} name={`${item.name} sample`} size="lg" />
        <div className="lb-vs-wave">
          <LiveWave playKey={item.id} seed={item.id} bars={64} className="lb-vs-w" onSeek={(f) => playAudio(item.id, item.audio ?? '', f)} />
          <div className="lb-vs-under">
            <span>{item.audio ? 'Sample' : 'No sample yet'}</span>
            <span className="mono">{d > 0 ? `${fmtTime(t)} / ${fmtTime(d)}` : ''}</span>
          </div>
        </div>
      </div>

      <section className="lb-insp-sec" aria-label="Voice settings">
        <div className="lb-insp-sec-h"><h3 className="label">Settings</h3><Saved on={saved} /></div>
        <VoiceSliders value={local} onChange={change} disabled={!studio} />
      </section>

      {studio ? (
        <section className="lb-insp-sec">
          <label className="label" htmlFor={sayId}>Generate a take</label>
          <AutoTextarea
            id={sayId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            maxLength={600}
            placeholder={`A line for ${item.name} to read`}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); generate(); } }}
          />
          <div className="lb-say-row">
            <span className="lb-meta">{busy ? 'Generating a take…' : words ? `${words} ${words === 1 ? 'word' : 'words'} · about ${Math.max(1, Math.round(words / 2.5))} s` : `${modKey()}Enter to generate`}</span>
            <button type="button" className="btn pri sm" onClick={generate} disabled={!text.trim() || !!busy}>
              <Icon name="sparkle" />{busy ? 'Generating…' : 'Generate'}
            </button>
          </div>
        </section>
      ) : null}

      <section className="lb-insp-sec" aria-label="Takes">
        <div className="lb-insp-sec-h"><h3 className="label">Takes</h3>{takes.length ? <span className="lb-meta">{takes.length}</span> : null}</div>
        {busy || takes.length ? (
          <ul className="lb-takes">
            {busy ? (
              <li className="lb-take gen" aria-busy="true">
                <span className="lb-play sm idle" aria-hidden="true"><Icon name="wave" /></span>
                <span className="lb-take-t"><span className="lb-take-x">“{busy}”</span><span className="lb-meta">Generating…</span></span>
                <Waveform seed={busy} bars={24} busy className="lb-take-w" />
              </li>
            ) : null}
            {takes.map((tk) => <TakeRow key={tk.id} itemId={item.id} take={tk} who={sel.person(s, tk.by).short} />)}
          </ul>
        ) : (
          <p className="lb-meta">{studio ? 'No takes yet. Type a line above and generate one.' : 'No takes yet.'}</p>
        )}
      </section>
    </div>
  );
}

function TakeRow({ itemId, take, who }: { itemId: string; take: VoiceTake; who: string }) {
  const key = `${itemId}:${take.id}`;
  return (
    <li className="lb-take" data-id={take.id}>
      <PlayButton playKey={key} src={take.src} name={`take “${take.text}”`} size="sm" />
      <span className="lb-take-t">
        <span className="lb-take-x">“{take.text}”</span>
        <span className="lb-meta">{who} · {fmtAgoLong(take.createdAt)} · <span className="mono">{fmtTime(take.duration, true)}</span></span>
      </span>
      <LiveWave playKey={key} seed={take.id} bars={24} className="lb-take-w" />
    </li>
  );
}

/* ====================================================================================================
   skill editor
   ==================================================================================================== */

function SkillEditor({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const trigId = useId();
  const bodyId = useId();
  const sk = item.skill ?? { trigger: '', body: '' };
  // a skill with nothing written yet opens ready to write
  const [mode, setMode] = useState<'edit' | 'preview'>(() => (studio && (lsGet(MODE_KEY) === 'edit' || !sk.body.trim()) ? 'edit' : 'preview'));
  const pickMode = (m: 'edit' | 'preview') => { setMode(m); lsSet(MODE_KEY, m); };
  const patch = (p: Partial<{ trigger: string; body: string }>) => {
    const cur = sel.libraryItem(getState(), item.id);
    actions.updateLibraryItem(item.id, { skill: { trigger: cur?.skill?.trigger ?? '', body: cur?.skill?.body ?? '', ...p } });
  };
  const trig = useDraft(sk.trigger, (v) => patch({ trigger: v }), { normalize: (v) => v.trim() });
  const body = useDraft(sk.body, (v) => patch({ body: v }));
  const words = body.draft.trim() ? body.draft.trim().split(/\s+/).length : 0;

  return (
    <>
      <section className="lb-insp-sec">
        <div className="lb-insp-sec-h"><label className="label" htmlFor={trigId}>When AVA and Claude use it</label><Saved on={trig.saved} /></div>
        {studio ? (
          <input id={trigId} className="input" {...trig.bind} onKeyDown={lineKeys(trig.revert)} placeholder="e.g. Any video with a price on screen." />
        ) : (
          <p className="lb-reads" id={trigId}>{sk.trigger || 'Not set.'}</p>
        )}
      </section>

      <section className="lb-insp-sec" aria-labelledby={bodyId}>
        <div className="lb-insp-sec-h">
          <h3 className="label" id={bodyId}>Instructions</h3>
          <div className="lb-row">
            <Saved on={body.saved} />
            <span className="lb-meta">{words} {words === 1 ? 'word' : 'words'}</span>
            {studio ? (
              <Segmented size="sm" label="Instructions view" value={mode} onChange={pickMode} options={[{ value: 'edit', label: 'Write' }, { value: 'preview', label: 'Preview' }]} />
            ) : null}
          </div>
        </div>
        {studio && mode === 'edit' ? (
          <AutoTextarea {...body.bind} className="lb-sk-body" aria-labelledby={bodyId} spellCheck placeholder={'# Name\n\n- What to always do\n- What never to do'} />
        ) : (
          <div className="lb-sk-prev">
            {body.draft.trim() ? <Markdown text={body.draft} /> : <p className="lb-meta">Nothing written yet.{studio ? ' Switch to Write to start.' : ''}</p>}
          </div>
        )}
      </section>
    </>
  );
}
