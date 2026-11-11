/* Phones: no free canvas. The library switcher sits at the top; each section is a block with the same standard
   header as on the canvas ([icon] Title · count … [+ Add <kind>] [⋯]) and a row of square tiles you swipe through,
   in the order the sections sit on the canvas. "+ Add <kind>" opens the same draft card, as a bottom sheet. The
   section index becomes chips that stay at the top; the + button captures from the phone and adds sections. */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { Library, LibraryItem } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/parts';
import { emptyCopy, reducedMotion, things } from './bits';
import { boardNotes, sectionIcon, sectionMenuLabel, SECTION_KINDS } from './model';
import type { SectionKind } from './layout';
import { SectionHead, type SectionOps } from './SectionHead';
import { Tile } from './Tiles';

export function PhoneLibrary({
  lib, items, hits, studio, selectedId, fresh, focusSec, overSec, switcher, search, toastOn, trayOn,
  renaming, onRenaming, ops, onOpen, onFiles, onAddSection, elsewhere,
}: {
  lib: Library;
  items: LibraryItem[];
  hits: Set<string> | null;
  studio: boolean;
  selectedId?: string;
  fresh: Set<string>;
  focusSec: { id: string; n: number } | null;
  overSec: string | null;
  switcher: ReactNode;
  search: ReactNode;
  /** a toast or the Claude tray is showing: the + button steps above it */
  toastOn: boolean;
  trayOn: boolean;
  renaming: string | null;
  onRenaming: (id: string | null) => void;
  ops: SectionOps;
  onOpen: (id: string) => void;
  onFiles: (files: File[]) => void;
  onAddSection: (k: SectionKind) => void;
  /** the search found things in another library */
  elsewhere?: { name: string; n: number; open: () => void } | null;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // what people wrote on the canvas (text and sticky notes), read once per library
  const notes = useMemo(() => boardNotes(lib.id), [lib.id]);

  // canvas reading order: top to bottom, then left to right
  const ordered = [...lib.sections].sort((a, b) => a.y - b.y || a.x - b.x);
  const sections = ordered.map((sec) => {
    const all = items.filter((i) => i.sectionId === sec.id);
    return { sec, all, list: hits ? all.filter((i) => hits.has(i.id)) : all };
  });
  const shown = hits ? sections.filter((x) => x.list.length) : sections;

  /* the chip for the section at the top of the screen is the current one */
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const secs = [...root.querySelectorAll<HTMLElement>('[data-sec]')];
      const top = root.getBoundingClientRect().top + (chipsRef.current?.offsetHeight ?? 0) + 24;
      let cur = secs[0]?.dataset.sec ?? null;
      secs.forEach((el) => { if (el.getBoundingClientRect().top <= top) cur = el.dataset.sec ?? cur; });
      setActive((a) => (a === cur ? a : cur));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    root.addEventListener('scroll', onScroll, { passive: true });
    check();
    return () => { root.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [hits, lib.id, lib.sections.length]);

  /* keep the current chip in view inside the chip row */
  useEffect(() => {
    const bar = chipsRef.current;
    const chip = active ? bar?.querySelector<HTMLElement>(`[data-chip="${CSS.escape(active)}"]`) : null;
    if (!bar || !chip) return;
    const left = chip.offsetLeft - 16;
    if (left < bar.scrollLeft || chip.offsetLeft + chip.offsetWidth > bar.scrollLeft + bar.clientWidth) {
      bar.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  }, [active]);

  const go = (id: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-sec="${CSS.escape(id)}"]`);
    el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    setActive(id);
  };

  /* /library/:kind, a new section: land on a section */
  const [flash, setFlash] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (!focusSec) return;
    const t = requestAnimationFrame(() => { go(focusSec.id); setFlash(focusSec); });
    return () => cancelAnimationFrame(t);
  }, [focusSec?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setAdding(false);
    if (files.length) onFiles(files);
  };

  return (
    <div className="lb-m" ref={scroller}>
      <header className="lb-m-head">
        <p className="lb-m-k"><Icon name="library" size={14} />Library · {lib.sections.length} {lib.sections.length === 1 ? 'section' : 'sections'} · {things(items.length)}</p>
        {switcher}
        {lib.description ? <p className="lb-m-d">{lib.description}</p> : null}
        {search}
      </header>
      {ordered.length ? (
        <nav className="lb-m-chips" aria-label="Sections" ref={chipsRef}>
          {sections.map(({ sec, all, list }) => (
            <button
              key={sec.id}
              type="button"
              data-chip={sec.id}
              className="lb-m-chip"
              aria-current={active === sec.id ? 'true' : undefined}
              onClick={() => go(sec.id)}
              disabled={!!hits && !list.length}
            >
              {sec.title}<span className="lb-m-chip-n">{hits ? list.length : all.length}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {!ordered.length ? (
        <div className="lb-m-start">
          <b>{studio ? 'Start with a section' : 'Nothing in this library yet'}</b>
          <span>{studio ? 'A section holds one kind of thing, or anything if it’s custom.' : 'The studio adds to it as they make things for you.'}</span>
          {studio ? (
            <div className="lb-m-kinds">
              {SECTION_KINDS.map((k) => (
                <button key={k} type="button" className="chip" onClick={() => onAddSection(k)}><Icon name={sectionIcon(k)} size={15} />{sectionMenuLabel(k)}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : shown.length ? shown.map(({ sec, all, list }) => {
        const hid = `lb-m-${sec.id}`;
        return (
          <section key={sec.id} className={`lb-m-sec${overSec === sec.id ? ' is-over' : ''}`} data-sec={sec.id} data-id={sec.id} aria-labelledby={renaming === sec.id ? undefined : hid} aria-label={renaming === sec.id ? sec.title : undefined}>
            {flash?.id === sec.id ? <span key={flash.n} className="lb-sec-flash" aria-hidden="true" /> : null}
            <SectionHead
              sec={sec}
              all={all.length}
              shown={list.length}
              searching={!!hits}
              studio={studio}
              renaming={renaming === sec.id}
              onRenaming={onRenaming}
              ops={ops}
              variant="phone"
              headingId={hid}
            />
            {list.length ? (
              <div className="lb-m-row">
                {list.map((it) => (
                  <Tile key={it.id} item={it} onOpen={onOpen} selected={selectedId === it.id} className={fresh.has(it.id) ? 'is-new' : undefined} />
                ))}
              </div>
            ) : (
              <p className="lb-m-empty"><Icon name={sectionIcon(sec.kind)} size={18} />{emptyCopy(sec.kind, studio, true)}</p>
            )}
          </section>
        );
      }) : (
        <div className="empty lb-m-none">
          <b>Nothing in {lib.name} matches.</b>
          {elsewhere ? (
            <>
              <span>{elsewhere.n} in {elsewhere.name}.</span>
              <button type="button" className="btn" onClick={elsewhere.open}>Open {elsewhere.name}</button>
            </>
          ) : <span>Search looks at names, what AVA and Claude read, and tags.</span>}
        </div>
      )}

      {notes.length && !hits ? (
        <section className="lb-m-sec lb-m-notes" aria-labelledby="lb-m-notes">
          <header className="lb-sh is-phone">
            <Icon name="note" className="lb-sh-ic" />
            <h2 className="lb-sh-t" id="lb-m-notes">Notes on the canvas</h2>
            <span className="lb-sh-n">{notes.length}</span>
          </header>
          <ul className="lb-m-notes-l">
            {notes.map((n) => <li key={n.id} className="lb-m-note">{n.text}</li>)}
          </ul>
        </section>
      ) : null}

      {studio ? (
        <button type="button" className={`lb-fab${toastOn ? ' is-toast' : ''}${trayOn ? ' is-tray' : ''}`} onClick={() => setAdding(true)} aria-label={`Add to ${lib.name}`} title={`Add to ${lib.name}`}>
          <Icon name="plus" size={24} />
        </button>
      ) : null}

      <Sheet open={adding} onClose={() => setAdding(false)} label={`Add to ${lib.name}`} className="lb-m-add">
        <header className="lb-m-add-h">
          <h2 className="ellipsis">Add to {lib.name}</h2>
          <button type="button" className="ib" onClick={() => setAdding(false)} aria-label="Close" title="Close"><Icon name="close" /></button>
        </header>
        <div className="lb-m-add-b">
          <p className="label">From your phone</p>
          <div className="lb-m-up">
            <button type="button" className="lb-m-opt" onClick={() => photoRef.current?.click()}>
              <span className="lb-m-opt-i"><Icon name="image" /></span>
              <span className="lb-m-opt-t"><b>Take a photo</b><small>A product, a person, a look</small></span>
            </button>
            <button type="button" className="lb-m-opt" onClick={() => audioRef.current?.click()}>
              <span className="lb-m-opt-i"><Icon name="mic" /></span>
              <span className="lb-m-opt-t"><b>Record a voice sample</b><small>Becomes a voice</small></span>
            </button>
            <button type="button" className="lb-m-opt" onClick={() => fileRef.current?.click()}>
              <span className="lb-m-opt-i"><Icon name="upload" /></span>
              <span className="lb-m-opt-t"><b>Choose a file</b><small>Images, audio, video, .md or .txt</small></span>
            </button>
          </div>
          <p className="label">Library section</p>
          <div className="lb-m-kinds">
            {SECTION_KINDS.map((k) => (
              <button key={k} type="button" className="chip" onClick={() => { setAdding(false); onAddSection(k); }}>
                <Icon name={sectionIcon(k)} size={15} />{sectionMenuLabel(k)}
              </button>
            ))}
          </div>
          <p className="lb-meta lb-m-add-n">To make a character, a voice or anything else, use Add in its section.</p>
        </div>
        <span aria-hidden="true" />
      </Sheet>
      <input ref={photoRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={audioRef} type="file" accept="audio/*" capture="user" hidden onChange={pick} />
      <input ref={fileRef} type="file" accept="image/*,audio/*,video/*,.md,.markdown,.txt" multiple hidden onChange={pick} />
    </div>
  );
}
