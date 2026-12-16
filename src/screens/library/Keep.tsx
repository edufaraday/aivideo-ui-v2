/* Keep in the Library: something from the work becomes a thing with a name.

   This is how the Library grows. Nobody files into it; a picture that worked is kept, and from then on it answers
   to its name after an @ wherever anyone writes or generates. So the only things asked are the name it will answer
   to, what it is (which decides what it does: a character is cast, a product is placed, a style is applied), and
   whether it is the team's or only yours. keepInLibrary({...}) from anywhere; the dialog lives once, in the shell. */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { actions, getState, KIND_LABEL } from '@/data/store';
import type { LibraryKind } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Dialog, Segmented, Switch } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { VERB } from './at';
import './keep.css';

export interface Keeping {
  /** the picture (a clip's still) */
  src: string;
  name: string;
  projectId: string;
  /** what it was made from, kept as its description */
  prompt?: string;
  /** the clip, when it is one */
  video?: string;
  /** the take it came from, which then knows it was kept */
  generationId?: string;
}

let current: Keeping | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function keepInLibrary(k: Keeping) { current = k; emit(); }

type Kind = Extract<LibraryKind, 'character' | 'product' | 'style'>;
const KINDS: Kind[] = ['character', 'product', 'style'];
const PERSON = /\b(woman|man|girl|boy|kid|child|mother|mom|father|dad|teen|person|portrait|face|she|he|presenter|host|creator|character)\b/i;
const OBJECT = /\b(product|bottle|pack|packshot|box|card|phone|app|device|can|jar|shoe|bag|watch)\b/i;
const guess = (text: string): Kind => (PERSON.test(text) ? 'character' : OBJECT.test(text) ? 'product' : 'style');

export function KeepHost() {
  const k = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => current);
  const close = () => { current = null; emit(); };
  const formId = useId();
  const [ok, setOk] = useState(true);
  return (
    <Dialog
      open={!!k}
      onClose={close}
      title="Keep in the Library"
      width={440}
      footer={<button type="submit" form={formId} className="btn ink" disabled={!ok}>Keep</button>}
    >
      {k ? <KeepForm k={k} formId={formId} onValid={setOk} onDone={close} /> : null}
    </Dialog>
  );
}

function KeepForm({ k, formId, onValid, onDone }: { k: Keeping; formId: string; onValid: (ok: boolean) => void; onDone: () => void }) {
  const [name, setName] = useState(k.name);
  const [kind, setKind] = useState<Kind>(() => guess(`${k.name} ${k.prompt ?? ''}`));
  const [mine, setMine] = useState(false);
  const nameId = useId();
  const field = useRef<HTMLInputElement>(null);
  const clean = name.trim().replace(/^@+/, '');
  // the name is there to be typed over
  useEffect(() => { const t = window.setTimeout(() => { field.current?.focus(); field.current?.select(); }, 30); return () => window.clearTimeout(t); }, []);
  useEffect(() => { onValid(!!clean); }, [clean, onValid]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean) return;
    const project = getState().projects.find((p) => p.id === k.projectId);
    const libraryId = mine ? actions.myLibrary(project?.workspaceId) : undefined;
    const id = actions.addLibraryItem({
      kind, name: clean, description: k.prompt ?? '', images: [k.src], video: kind === 'character' ? k.video : undefined,
      usedIn: k.projectId ? [k.projectId] : [], ...(libraryId ? { libraryId } : null),
    });
    if (k.generationId) actions.markGenerationKept(k.generationId, id);
    onDone();
    toast(`Kept${mine ? ', only for you' : ''}. Type @${clean.split(/\s+/)[0]} to ${VERB[kind].toLowerCase()} it anywhere.`, { action: { label: 'Open', run: () => navigate(routes.libraryItem(id)) }, ms: 6000 });
  };

  return (
    <form id={formId} className="lb-keep" onSubmit={submit}>
      <span className="lb-keep-th"><img src={k.src} alt="" /></span>
      <div className="lb-keep-f">
        <label htmlFor={nameId} className="vh">Name</label>
        <div className="lb-keep-name">
          <span aria-hidden="true">@</span>
          <input ref={field} id={nameId} className="input" value={name} maxLength={40} autoComplete="off" spellCheck={false} placeholder="Name" onChange={(e) => setName(e.target.value)} />
        </div>
        <Segmented<Kind> label="What it is" size="sm" value={kind} onChange={setKind} options={KINDS.map((v) => ({ value: v, label: KIND_LABEL[v].one, icon: KIND_LABEL[v].icon }))} />
        <label className="lb-keep-me"><Switch checked={mine} onChange={setMine} label="Only me" /><span>Only me</span></label>
      </div>
    </form>
  );
}
