/* The Library's small dialogs: a new library, renaming or deleting one, and changing what kind a section is. */
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { Library, LibraryItem, LibraryKind, LibrarySection } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Dialog } from '@/ui/parts';
import { kindWord, things } from './bits';
import { canHold, sectionIcon, sectionMenuLabel, SECTION_HINT, SECTION_KINDS } from './model';
import type { SectionKind } from './layout';

export type Start = 'empty' | 'kit';

export function NewLibraryDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (name: string, description: string, start: Start) => void }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [start, setStart] = useState<Start>('empty');
  const formId = useId(), nameId = useId(), descId = useId();
  useEffect(() => { if (open) { setName(''); setDesc(''); setStart('empty'); } }, [open]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate(name.trim(), desc.trim(), start);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New library"
      width={520}
      footer={(
        <>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form={formId} className="btn ink" disabled={!name.trim()}>Create library</button>
        </>
      )}
    >
      <form id={formId} className="lb-dlg" onSubmit={submit}>
        <div className="field">
          <label htmlFor={nameId}>Name</label>
          <input id={nameId} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spring campaign references" maxLength={60} autoFocus autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor={descId}>Description <small>Optional. AVA and Claude read it.</small></label>
          <textarea id={descId} className="textarea" value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} maxLength={200} placeholder="What it’s for" />
        </div>
        <fieldset className="lb-dlg-set">
          <legend className="lb-dlg-l">Start with</legend>
          <div className="lb-dlg-opts">
            <label className={`lb-dlg-opt${start === 'empty' ? ' on' : ''}`}>
              <input type="radio" name="lb-start" value="empty" checked={start === 'empty'} onChange={() => setStart('empty')} />
              <span className="lb-dlg-opt-i"><Icon name="square" /></span>
              <span className="lb-dlg-opt-t"><b>Empty</b><small>Add sections as you need them</small></span>
            </label>
            <label className={`lb-dlg-opt${start === 'kit' ? ' on' : ''}`}>
              <input type="radio" name="lb-start" value="kit" checked={start === 'kit'} onChange={() => setStart('kit')} />
              <span className="lb-dlg-opt-i"><Icon name="grid" /></span>
              <span className="lb-dlg-opt-t"><b>Brand kit</b><small>Brand, Characters, Products, Voices, Styles and Skills</small></span>
            </label>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}

export function RenameLibraryDialog({ lib, open, onClose, onRename }: { lib: Library; open: boolean; onClose: () => void; onRename: (name: string) => void }) {
  const [name, setName] = useState(lib.name);
  const formId = useId(), nameId = useId();
  useEffect(() => { if (open) setName(lib.name); }, [open, lib.name]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Rename library"
      width={440}
      footer={(
        <>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form={formId} className="btn ink" disabled={!name.trim() || name.trim() === lib.name}>Rename</button>
        </>
      )}
    >
      <form id={formId} className="lb-dlg" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onRename(name.trim()); }}>
        <div className="field">
          <label htmlFor={nameId}>Name</label>
          <input id={nameId} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus autoComplete="off" onFocus={(e) => e.currentTarget.select()} />
        </div>
      </form>
    </Dialog>
  );
}

export function DeleteLibraryDialog({ lib, count, open, onClose, onDelete }: { lib: Library; count: number; open: boolean; onClose: () => void; onDelete: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Delete ${lib.name}?`}
      width={440}
      footer={(
        <>
          <button type="button" className="btn ghost" onClick={onClose} autoFocus>Cancel</button>
          <button type="button" className="btn lb-danger" onClick={onDelete}>Delete library</button>
        </>
      )}
    >
      <p className="lb-dlg-p">
        {count
          ? `Its ${lib.sections.length} ${lib.sections.length === 1 ? 'section' : 'sections'} and ${things(count)} go with it. Projects that used them keep their renders. This can’t be undone.`
          : 'It has nothing in it yet. This can’t be undone.'}
      </p>
    </Dialog>
  );
}

/** Change what a section holds. Things in a preset section take its kind; a custom section holds any kind. */
export function KindDialog({ section, items, open, onClose, onApply }: {
  section: LibrarySection;
  items: LibraryItem[];
  open: boolean;
  onClose: () => void;
  onApply: (kind: SectionKind) => void;
}) {
  const [kind, setKind] = useState<SectionKind>(section.kind);
  const formId = useId();
  // a section can't become a kind that something in it can't be (a voice can't become a product)
  const blocked = (k: SectionKind) => k !== 'custom' && items.some((i) => !canHold(k, i));
  useEffect(() => { if (open) setKind(section.kind); }, [open, section.kind]);
  const changing = kind !== 'custom' ? items.filter((i) => i.kind !== kind).length : 0;
  const k = kind as LibraryKind;
  const one = kindWord(k, 1);
  const effect = kind === 'custom'
    ? 'Things keep their own kinds, and the section takes anything you drop in.'
    : changing === 1
      ? `1 thing here becomes ${k === 'brand' ? 'a' : /^[aeiou]/.test(one) ? 'an' : 'a'} ${one}. You can undo it.`
      : changing
        ? `${changing === items.length ? 'All ' : ''}${things(changing)} here become ${kindWord(k, 2)}. You can undo it.`
        : items.length ? `Everything here is already ${kindWord(k, 2)}.` : `New things here will be ${kindWord(k, 2)}.`;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`What ${section.title} holds`}
      width={520}
      footer={(
        <>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form={formId} className="btn ink" disabled={kind === section.kind}>Change kind</button>
        </>
      )}
    >
      <form id={formId} className="lb-dlg" onSubmit={(e) => { e.preventDefault(); if (kind !== section.kind) onApply(kind); }}>
        <fieldset className="lb-dlg-set">
          <legend className="vh">Kind</legend>
          <div className="lb-dlg-kinds">
            {SECTION_KINDS.map((k) => {
              const off = k !== section.kind && blocked(k);
              return (
                <label key={k} className={`lb-dlg-opt${kind === k ? ' on' : ''}${off ? ' is-off' : ''}`}>
                  <input type="radio" name="lb-kind" value={k} checked={kind === k} disabled={off} onChange={() => setKind(k)} />
                  <span className="lb-dlg-opt-i"><Icon name={sectionIcon(k)} /></span>
                  <span className="lb-dlg-opt-t">
                    <b>{sectionMenuLabel(k)}</b>
                    <small>{off ? `Something here can’t be ${/^[aeiou]/.test(kindWord(k as LibraryKind, 1)) ? 'an' : 'a'} ${kindWord(k as LibraryKind, 1)}` : SECTION_HINT[k]}</small>
                  </span>
                  {section.kind === k ? <span className="tag">Now</span> : null}
                </label>
              );
            })}
          </div>
        </fieldset>
        <p className="lb-dlg-p" role="status">{effect}</p>
      </form>
    </Dialog>
  );
}
