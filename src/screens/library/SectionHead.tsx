/* The one header every section has, preset or custom, on the canvas and on phones:
     [kind icon] Title · count  ………………  [+ Add <kind>] [⋯]
   The title renames with a double-click (or Rename in ⋯). "+ Add <kind>" is always there, always in the same place,
   for the studio: it opens the same draft card for every kind. A custom section says "+ Add" and asks what kind
   first. ⋯ holds Rename, Change kind and Delete section (undoable). On the canvas the header is also the handle the
   section is dragged by. */
import type { LibraryKind, LibrarySection } from '@/data/types';
import { KIND_LABEL } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { InlineTitle, things } from './bits';
import { addLabel, MAKE_ANY, sectionIcon } from './model';

export type SectionOps = {
  /** null: the rename was cancelled */
  rename: (secId: string, title: string | null) => void;
  changeKind: (secId: string) => void;
  remove: (secId: string) => void;
  /** open a draft of `kind` at the top of a section */
  create: (kind: LibraryKind, secId: string) => void;
};

export function SectionHead({ sec, all, shown, searching, studio, renaming, onRenaming, ops, variant, headingId }: {
  sec: Pick<LibrarySection, 'id' | 'kind' | 'title'>;
  /** everything in the section, and how many of those match the search */
  all: number;
  shown: number;
  searching: boolean;
  studio: boolean;
  renaming: boolean;
  onRenaming: (id: string | null) => void;
  ops: SectionOps;
  variant: 'canvas' | 'phone';
  headingId: string;
}) {
  const preset = sec.kind !== 'custom';
  const kindLabel = preset ? KIND_LABEL[sec.kind as LibraryKind].many : 'Any kind';
  // a renamed preset still says what it holds; a custom one says it holds anything
  const tag = !preset || sec.title.trim().toLowerCase() !== kindLabel.toLowerCase() ? kindLabel : '';
  const add = addLabel(sec.kind);

  return (
    <header className={`lb-sh is-${variant}`} data-ck-handle={variant === 'canvas' && studio ? '' : undefined}>
      <Icon name={sectionIcon(sec.kind)} className="lb-sh-ic" />
      {renaming ? (
        <InlineTitle className="lb-sh-tin" value={sec.title} label={`Name of the ${kindLabel.toLowerCase()} section`} onDone={(v) => ops.rename(sec.id, v)} />
      ) : (
        <h2
          className="lb-sh-t ellipsis"
          id={headingId}
          title={studio ? 'Double-click to rename' : undefined}
          onDoubleClick={studio ? (e) => { e.stopPropagation(); onRenaming(sec.id); } : undefined}
        >
          {sec.title}
        </h2>
      )}
      <span className="lb-sh-n" aria-label={searching ? `${shown} of ${all} match` : things(all)}>{searching ? `${shown} of ${all}` : all}</span>
      {tag && !renaming ? <span className="lb-sh-tag">{tag}</span> : null}
      <span className="lb-sh-sp" />
      {studio ? (
        <span className="lb-sh-a">
          {preset ? (
            <button type="button" className="lb-sh-add" onClick={() => ops.create(sec.kind as LibraryKind, sec.id)}>
              <Icon name="plus" />{add}
            </button>
          ) : (
            <Menu
              align="end"
              items={[
                { header: `Add to ${sec.title}` },
                ...MAKE_ANY.map((k) => ({ label: k === 'brand' ? 'Brand item' : KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => ops.create(k, sec.id) })),
              ]}
              trigger={(p) => (
                <button type="button" className="lb-sh-add" {...p} aria-label={`Add to ${sec.title}`}>
                  <Icon name="plus" />{add}<Icon name="chevronDown" className="lb-sh-chev" />
                </button>
              )}
            />
          )}
          <Menu
            align="end"
            items={[
              { label: 'Rename', icon: 'text', onSelect: () => onRenaming(sec.id) },
              { label: 'Change kind…', icon: 'layers', onSelect: () => ops.changeKind(sec.id) },
              'sep',
              { label: 'Delete section', icon: 'trash', danger: true, onSelect: () => ops.remove(sec.id) },
            ]}
            trigger={(p) => (
              <button type="button" className="ib sm lb-sh-more" {...p} aria-label={`${sec.title} section options`} title="Section options">
                <Icon name="more" />
              </button>
            )}
          />
        </span>
      ) : null}
    </header>
  );
}
