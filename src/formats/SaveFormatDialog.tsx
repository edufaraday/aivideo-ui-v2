/* "Save as a format". Mounted once in App; opens on OPEN_SAVE_FORMAT {projectId, timelineId?}.
   - From a project's ⋯ menu it saves that project (and that video, when the project has several).
   - From Home (projectId '') it starts with a small picker of recent projects.
   Left: the card as it will look in the Formats row, live. Right: name, category, what makes it work, and what the
   format keeps. Studio only: anyone else gets a toast saying who saves formats. */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { actions, fmtTime, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { navigate } from '@/app/router';
import { OPEN_SAVE_FORMAT } from '@/shell/events';
import { AspectIcon, Dialog } from '@/ui/parts';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { FormatFace } from './FormatCard';
import { briefLine, categoriesOf, formatsHref, KIND_CATEGORY, madeWith, savableProjects, scenesFor, summaryFor } from './model';
import './formats.css';

type Req = { projectId: string; timelineId?: string; n: number };

export function SaveFormatDialog() {
  const [req, setReq] = useState<Req | null>(null);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ projectId?: string; timelineId?: string } | undefined>).detail;
      if (getState().viewer.role !== 'studio') {
        toast('Templates are saved by the studio. Ask them to keep this one.');
        return;
      }
      setReq({ projectId: d?.projectId ?? '', timelineId: d?.timelineId, n: ++n });
    };
    window.addEventListener(OPEN_SAVE_FORMAT, on);
    return () => window.removeEventListener(OPEN_SAVE_FORMAT, on);
  }, []);
  if (!req) return null;
  return <SaveForm key={req.n} req={req} onClose={() => setReq(null)} />;
}

const NEW = '__new__';
const fine = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches;

function defaultCategory(p: Project | undefined, existing: string[]): string {
  if (!p) return existing[0] ?? '';
  const k = KIND_CATEGORY[p.kind];
  return existing.find((c) => c.toLowerCase() === k.toLowerCase()) ?? k;
}

function SaveForm({ req, onClose }: { req: Req; onClose: () => void }) {
  const s = useAppState();
  const me = sel.me(s);
  const picking = !req.projectId;
  const candidates = useMemo(() => savableProjects(s).slice(0, 6), [s]);
  const existing = useMemo(() => categoriesOf(sel.formats(s)), [s]);

  const [pid, setPid] = useState(() => req.projectId || candidates[0]?.id || '');
  const p = sel.project(s, pid);
  const tls = p ? sel.timelines(s, p.id) : [];
  const [tlId, setTlId] = useState<string | undefined>(req.timelineId);
  const tl = tls.find((t) => t.id === tlId) ?? tls[0];
  const v = p ? sel.latest(s, p.id, tl?.id) : undefined;

  const [name, setName] = useState(() => p?.title ?? '');
  const [desc, setDesc] = useState(() => briefLine(p?.brief));
  const [cat, setCat] = useState(() => defaultCategory(p, existing));
  const [newCat, setNewCat] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // a role switch or a deleted project closes it
  const studio = s.viewer.role === 'studio';
  useEffect(() => { if (!studio || (!picking && !p)) onClose(); }, [studio, picking, p, onClose]);
  // a mouse and keyboard start in the name; a phone keeps its keyboard down until asked
  useEffect(() => { if (fine()) { nameRef.current?.focus(); nameRef.current?.select(); } }, []);

  const choose = (id: string) => {
    if (id === pid) return;
    const np = sel.project(getState(), id);
    setPid(id);
    setTlId(undefined);
    setName(np?.title ?? '');
    setDesc(briefLine(np?.brief));
    setCat(defaultCategory(np, existing));
  };

  const cats = useMemo(() => {
    const out = [...existing];
    const d = p ? defaultCategory(p, existing) : '';
    if (d && !out.includes(d)) out.push(d);
    return out;
  }, [existing, p]);
  // a typed category that already exists ("ugc" for "UGC") joins it, so the chips on Home don't split in two
  const typed = newCat.trim().replace(/\s+/g, ' ');
  const category = cat === NEW ? (cats.find((c) => c.toLowerCase() === typed.toLowerCase()) ?? typed) : cat;
  const scenes = p ? scenesFor(s, p.id, v) : 1;
  const summary = p ? summaryFor(p.kind, scenes, v?.duration) : '';
  const made = madeWith(s, p?.id);
  const canSave = !!p && name.trim().length > 0 && category.length > 0;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!p || !canSave) return;
    const id = actions.saveAsFormat(p.id, { name: name.trim(), category, description: desc.trim(), timelineId: tl?.id });
    onClose();
    if (id) toast('Saved as a template', { action: { label: 'See it', run: () => navigate(formatsHref(id)) }, ms: 6000 });
  };

  // the project picker is a radio group: arrows move the choice
  const onPickKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.key;
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(k)) return;
    e.preventDefault();
    const box = e.currentTarget;
    const i = candidates.findIndex((c) => c.id === pid);
    const next = candidates[(i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length];
    if (!next) return;
    choose(next.id);
    window.requestAnimationFrame(() => box.querySelector<HTMLElement>(`[data-pid="${next.id}"]`)?.focus());
  };

  const footer = p ? (
    <>
      <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="fm-save-form" className="btn pri" disabled={!canSave}>Save as a template</button>
    </>
  ) : (
    <button type="button" className="btn" onClick={onClose}>Close</button>
  );

  return (
    <Dialog open onClose={onClose} title="Save as a template" width={800} footer={footer}>
      {!p ? (
        <div className="empty fm-save-empty">
          <b>Nothing to save yet</b>
          <span>When a project has a cut, save it here so the team can make it again.</span>
        </div>
      ) : (
        <form id="fm-save-form" className="fm-save" onSubmit={submit} noValidate>
          <div className="fm-save-l">
            <FormatFace id={`preview-${p.id}`} poster={v?.poster ?? p.poster} name={name.trim() || p.title} summary={summary} scenes={scenes} by={me} />
            <p className="fm-save-cap">How it will look in Templates</p>
          </div>

          <div className="fm-save-r">
            {picking && candidates.length ? (
              <div className="fm-field">
                <span className="fm-field-l" id="fm-from-l">From project</span>
                <div className="fm-pick" role="radiogroup" aria-labelledby="fm-from-l" onKeyDown={onPickKey}>
                  {candidates.map((c) => {
                    const on = c.id === pid;
                    const poster = sel.latest(s, c.id)?.poster ?? c.poster;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        tabIndex={on ? 0 : -1}
                        data-pid={c.id}
                        className="fm-pick-i"
                        onClick={() => choose(c.id)}
                        title={c.title}
                      >
                        <span className="fm-pick-th">{poster ? <img src={poster} alt="" loading="lazy" /> : <Icon name="film" size={14} />}</span>
                        <span className="ellipsis">{c.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {tls.length > 1 ? (
              <div className="fm-field">
                <span className="fm-field-l" id="fm-tl-l">Video</span>
                <div className="fm-cats" role="group" aria-labelledby="fm-tl-l">
                  {tls.map((t) => (
                    <button key={t.id} type="button" className="chip" aria-pressed={t.id === tl?.id} onClick={() => setTlId(t.id)}>{t.name}</button>
                  ))}
                </div>
              </div>
            ) : null}

            <label className="fm-field">
              <span className="fm-field-l">Name</span>
              <input ref={nameRef} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={p.title} maxLength={60} required />
            </label>

            <div className="fm-field">
              <span className="fm-field-l" id="fm-cat-l">Category</span>
              <div className="fm-cats" role="group" aria-labelledby="fm-cat-l">
                {cats.map((c) => (
                  <button key={c} type="button" className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>
                ))}
                {cat === NEW ? (
                  <input
                    ref={newRef}
                    className="input fm-newcat"
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value)}
                    placeholder="New category"
                    aria-label="New category name"
                    maxLength={28}
                  />
                ) : (
                  <button type="button" className="chip fm-chip-new" onClick={() => { setCat(NEW); window.requestAnimationFrame(() => newRef.current?.focus()); }}>
                    <Icon name="plus" size={14} />New category…
                  </button>
                )}
              </div>
            </div>

            <label className="fm-field">
              <span className="fm-field-l">What makes it work</span>
              <textarea className="textarea fm-desc" value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder="The structure in a sentence or two: the hook, the turn, the close." />
              <small className="fm-field-h">The team, AVA and Claude read this when they make one.</small>
            </label>

            <div className="fm-keep">
              <span className="fm-field-l">It keeps</span>
              <ul className="fm-keep-l">
                <li><Icon name="layers" size={15} />{scenes} {scenes === 1 ? 'scene' : 'scenes'}</li>
                <li><Icon name="clock" size={15} />{v ? fmtTime(v.duration) : 'No cut yet'}</li>
                <li><AspectIcon aspect={p.aspect} />{p.aspect}</li>
                {tl && tls.length > 1 ? <li><Icon name="film" size={15} />{tl.name}{v ? ` v${v.n}` : ''}</li> : v ? <li><Icon name="film" size={15} />v{v.n}</li> : null}
              </ul>
              {made.length ? (
                <ul className="fm-chips" aria-label="Library items it uses">
                  {made.slice(0, 7).map((i) => (
                    <li key={i.id} className="fm-chip" title={`${KIND_LABEL[i.kind].one}: ${i.name}`}>
                      <span className="fm-chip-th">{i.images[0] ? <img src={i.images[0]} alt="" loading="lazy" /> : <Icon name={KIND_LABEL[i.kind].icon} size={13} />}</span>
                      <span className="ellipsis">{i.name}</span>
                    </li>
                  ))}
                  {made.length > 7 ? <li className="fm-chip fm-chip-more">+{made.length - 7}</li> : null}
                </ul>
              ) : (
                <p className="fm-field-h">It doesn’t use anything from the Library yet.</p>
              )}
            </div>
          </div>
        </form>
      )}
    </Dialog>
  );
}
