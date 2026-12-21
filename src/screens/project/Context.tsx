/* Project context: what a project knows.

   A project gathers knowledge as it goes: how it should be made, what clients said on its renders, how its
   renders did as ads. AVA and Claude keep it in mind in everything they make here. It lives beside the work, not
   in it: one quiet word in the project's bar opens it, and it closes again.

   Three parts, in the order of how often they are touched:
   - Instructions: how this project should be made, in the person's own words.
   - Memory: single things worth remembering, each with where it came from. One that came from a client's note
     opens the render it was written on.
   - Sources: what feeds the memory by itself. Notes on renders today; ad results once that connection exists
     (the numbers shown for it are samples). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, fmtAgo, getState, sel, useAppState } from '@/data/store';
import type { ContextEntry, Note, Project, State, Version } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Sheet, Switch } from '@/ui/parts';
import { toast } from '@/ui/toast';
import './context.css';

export const OPEN_CONTEXT = 'aivideo:context';
/** open the context of the project on screen (the project's bar listens) */
export const openContext = () => window.dispatchEvent(new CustomEvent(OPEN_CONTEXT));

const EMPTY = { instructions: '', entries: [] as ContextEntry[], fromNotes: true, ads: false };

/** remember what a note says, with the render it was said on */
export function rememberNote(n: Note) {
  const s = getState();
  const id = actions.addContext(n.projectId, { text: n.body, source: 'notes', versionId: n.versionId || undefined, noteId: n.id, by: n.authorId });
  if (!id) { toast('Already in this project’s context', { action: { label: 'Open', run: openContext } }); return; }
  toast(`Remembered for ${sel.project(s, n.projectId)?.title ?? 'this project'}`, { action: { label: 'Open', run: openContext } });
}

const renderName = (s: State, v: Version) => {
  const tls = sel.timelines(s, v.projectId);
  const tl = tls.find((t) => t.id === v.timelineId);
  return `${tls.length > 1 && tl ? `${tl.name} ` : ''}v${v.n}`;
};

/* ---------- ad results: sample numbers until the real connection exists ---------- */
type AdRow = { v: Version; name: string; hook: number; hold: number; ctr: number };
function adRows(s: State, p: Project): AdRow[] {
  const hash = (x: string) => [...x].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return s.versions.filter((v) => v.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4).map((v) => {
    const h = hash(v.id);
    return { v, name: renderName(s, v), hook: 22 + (h % 19), hold: 8 + ((h >> 5) % 11), ctr: Math.round((0.9 + ((h >> 9) % 14) / 10) * 10) / 10 };
  });
}

export function ContextSheet({ project: p, open, onClose, onOpenRender }: { project: Project; open: boolean; onClose: () => void; onOpenRender: (versionId: string, noteId?: string) => void }) {
  const s = useAppState();
  const c = s.context?.[p.id] ?? EMPTY;
  const me = s.viewer.personId;

  /* instructions: typed freely, kept when the field is left or the sheet closes */
  const [inst, setInst] = useState(c.instructions);
  const instRef = useRef(inst);
  instRef.current = inst;
  useEffect(() => { if (open) setInst(getState().context?.[p.id]?.instructions ?? ''); }, [open, p.id]);
  const keep = () => { if (instRef.current !== (getState().context?.[p.id]?.instructions ?? '')) actions.setContextInstructions(p.id, instRef.current.trim()); };
  useEffect(() => { if (!open) return; return keep; }, [open, p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.max(76, el.scrollHeight)}px`; }, [inst, open]);

  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const add = () => { if (!draft.trim()) return; actions.addContext(p.id, { text: draft, source: 'you' }); setDraft(''); };
  const remove = (e: ContextEntry) => {
    const d = actions.removeContext(p.id, e.id);
    if (d) toast('Forgotten', { action: { label: 'Undo', run: () => actions.restoreContext(p.id, d) } });
  };

  /* what clients said on renders and is not remembered yet: offered, never added by itself */
  const offers = useMemo(() => {
    if (!c.fromNotes) return [];
    const known = new Set(c.entries.map((e) => e.noteId).filter(Boolean));
    return s.notes
      .filter((n) => n.projectId === p.id && n.versionId && !n.blockId && sel.isClientAuthor(s, n.authorId) && !known.has(n.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  }, [s.notes, c.entries, c.fromNotes, p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const ads = c.ads ? adRows(s, p) : [];
  const best = ads.length ? [...ads].sort((a, b) => b.hook - a.hook)[0] : undefined;

  const openAt = (versionId?: string, noteId?: string) => { if (!versionId || !sel.version(s, versionId)) return; onClose(); onOpenRender(versionId, noteId); };

  return (
    <Sheet open={open} onClose={onClose} label="Project context" className="ctx" width={620}>
      <header className="ctx-h">
        <div>
          <b>Project context</b>
          <span>What AVA and Claude keep in mind in {p.title.trim() || 'this project'}. It grows with the project.</span>
        </div>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>

      <div className="ctx-b">
        <section className="ctx-s">
          <h3 className="label">Instructions</h3>
          <textarea
            ref={area}
            className="ctx-inst"
            value={inst}
            onChange={(e) => setInst(e.target.value)}
            onBlur={keep}
            placeholder="How this project should be made: the audience, the tone, what never to do."
            aria-label="Instructions for this project"
            spellCheck
          />
        </section>

        <section className="ctx-s">
          <h3 className="label">Memory{c.entries.length ? <span>{c.entries.length}</span> : null}</h3>
          <form className="ctx-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Icon name="plus" size={16} />
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add something worth remembering" aria-label="Add to this project’s memory" />
            {draft.trim() ? <button type="submit" className="btn xs ink">Remember</button> : null}
          </form>
          {c.entries.length ? (
            <ul className="ctx-list">
              {c.entries.map((e) => {
                const v = e.versionId ? sel.version(s, e.versionId) : undefined;
                const who = e.by ? (e.by === me ? 'You' : sel.person(s, e.by).short) : '';
                return (
                  <li key={e.id} className={`ctx-e is-${e.source}`}>
                    <div className="ctx-e-h">
                      {e.source === 'notes' ? (
                        v ? <button type="button" className="ctx-from" onClick={() => openAt(e.versionId, e.noteId)} title="Open the render this was said on"><Icon name="note" size={14} />{who ? `${who}, on ` : 'On '}{renderName(s, v)}<Icon name="chevronRight" size={12} /></button>
                          : <span className="ctx-from"><Icon name="note" size={14} />{who ? `${who}, in a comment` : 'From a comment'}</span>
                      ) : e.source === 'ads' ? (
                        <span className="ctx-from"><Icon name="filter" size={14} />Meta Ads</span>
                      ) : e.source === 'ava' ? (
                        <span className="ctx-from"><Icon name="star" size={14} />AVA noticed</span>
                      ) : (
                        <span className="ctx-from"><Icon name="user" size={14} />{who === 'You' ? 'You added this' : `Added by ${who || 'the studio'}`}</span>
                      )}
                      <time dateTime={e.at}>{fmtAgo(e.at)}</time>
                      <button type="button" className="ib sm ctx-x" onClick={() => remove(e)} aria-label="Forget this" title="Forget this"><Icon name="close" /></button>
                    </div>
                    {editing === e.id ? (
                      <EditEntry text={e.text} onDone={(t) => { if (t !== null) actions.editContext(p.id, e.id, t); setEditing(null); }} />
                    ) : (
                      <p className="ctx-t" onClick={() => setEditing(e.id)} title="Click to edit">{e.text}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="ctx-none">Nothing yet. What you add here, and what you keep from clients’ comments, is used in everything AVA makes for this project.</p>
          )}

          {offers.length ? (
            <div className="ctx-offers">
              <h4>From clients’ comments, not remembered yet</h4>
              {offers.map((n) => {
                const v = sel.version(s, n.versionId);
                return (
                  <div key={n.id} className="ctx-o">
                    <div>
                      <p className="ctx-o-t">{n.body}</p>
                      <button type="button" className="ctx-from" onClick={() => openAt(n.versionId, n.id)}>{sel.person(s, n.authorId).short}{v ? `, on ${renderName(s, v)}` : ''}<Icon name="chevronRight" size={12} /></button>
                    </div>
                    <button type="button" className="btn xs" onClick={() => actions.addContext(p.id, { text: n.body, source: 'notes', versionId: n.versionId, noteId: n.id, by: n.authorId })}>Remember</button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>

        <section className="ctx-s">
          <h3 className="label">Sources</h3>
          <div className="ctx-src">
            <Icon name="note" size={18} />
            <div><b>Clients’ comments and drawings</b><span>What clients say on a render is offered here to remember, with the render it was said on.</span></div>
            <Switch checked={c.fromNotes} onChange={(on) => actions.setContextSource(p.id, 'fromNotes', on)} label="Offer clients’ comments" />
          </div>
          <div className="ctx-src">
            <Icon name="filter" size={18} />
            <div><b>Meta Ads results</b><span>How each render does as an ad, so the next one starts from what worked.</span></div>
            <Switch checked={c.ads} onChange={(on) => actions.setContextSource(p.id, 'ads', on)} label="Use Meta Ads results" />
          </div>
          {c.ads ? (
            ads.length ? (
              <div className="ctx-ads">
                <table>
                  <thead><tr><th>Render</th><th>Hook</th><th>Hold</th><th>CTR</th></tr></thead>
                  <tbody>
                    {ads.map((r) => (
                      <tr key={r.v.id} className={r === best ? 'is-best' : ''}>
                        <td><button type="button" className="ctx-from" onClick={() => openAt(r.v.id)}>{r.name}</button></td>
                        <td>{r.hook}%</td><td>{r.hold}%</td><td>{r.ctr}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="ctx-ads-f">
                  <span>Sample numbers. The real connection comes later.</span>
                  {best ? <button type="button" className="btn xs" onClick={() => actions.addContext(p.id, { text: `${best.name} keeps ${best.hook}% of viewers past three seconds, the best of ${ads.length} renders (sample numbers).`, source: 'ads', versionId: best.v.id })}>Remember the best</button> : null}
                </div>
              </div>
            ) : <p className="ctx-none">Results appear here once this project has a render running as an ad.</p>
          ) : null}
        </section>
      </div>
    </Sheet>
  );
}

function EditEntry({ text, onDone }: { text: string; onDone: (text: string | null) => void }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = ref.current; if (!el) return; el.focus(); el.setSelectionRange(el.value.length, el.value.length); el.style.height = `${el.scrollHeight}px`; }, []);
  return (
    <textarea
      ref={ref}
      className="ctx-edit"
      defaultValue={text}
      aria-label="Edit what is remembered"
      onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }}
      onBlur={(e) => onDone(e.currentTarget.value.trim() && e.currentTarget.value.trim() !== text ? e.currentTarget.value : null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = text; e.currentTarget.blur(); }
      }}
    />
  );
}
