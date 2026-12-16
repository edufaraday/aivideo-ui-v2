/* The project's videos, as tabs. A project can hold several timelines (one per speaker, Ad 1–4, a cut-down…); each
   has its own versions and notes, and the selected one drives the whole Editor.
   A project that files its videos in folders shows one folder's videos at a time: the folder's name stands before
   the tabs and opens the list of folders. (Folders are made and filled in Share, where the set is seen whole.)
   For clients and on phones the tabs sit above the player. Name per tab (v2: no status dots); double-click (or F2)
   renames; + makes a new blank one at once, the same shape as the first, in the folder on show. */
import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { Project, ProjectStatus, Timeline } from '@/data/types';
import { setQuery } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { inFolders } from './model';

/** Select a timeline: everything that belonged to the old one (version, moment, note, compare) goes. */
export function selectTimeline(p: Project, id: string, push = true) {
  const first = sel.mainTimeline(getState(), p.id);
  setQuery({ tl: first && first.id === id ? null : id, v: null, t: null, note: null, compare: null }, { push });
}

export const TimelineTabs = memo(function TimelineTabs({ project: p, current, canEdit, compact, aside, seq }: {
  project: Project;
  current?: Timeline;
  /** studio: rename and make new timelines */
  canEdit: boolean;
  /** phones: bigger targets, no rename */
  compact: boolean;
  /** sits at the far end of the bar (the Editor's "What changed in vN" and the timeline's show/hide) */
  aside?: ReactNode;
  /** the timeline's header strip in the Editor, instead of a bar above the player */
  seq?: boolean;
}) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const every = studio ? sel.timelines(s, p.id) : sel.sharedTimelines(s, p.id);
  // with folders, the tabs are the videos of the folder the current video is in
  const groups = inFolders(every);
  const foldered = groups.some((g) => g.name);
  const group = foldered ? groups.find((g) => g.items.some((t) => t.id === current?.id)) ?? groups[0] : undefined;
  const tls = group ? group.items : every;
  const [renaming, setRenaming] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ l: false, r: false });

  // the selected tab is always in view (a project can have four; a long name can push one out)
  useLayoutEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const box = scroller.current;
    if (!el || !box) return;
    const a = el.offsetLeft, b = a + el.offsetWidth;
    if (a < box.scrollLeft + 8) box.scrollLeft = Math.max(0, a - 24);
    else if (b > box.scrollLeft + box.clientWidth - 8) box.scrollLeft = b - box.clientWidth + 24;
  }, [current?.id, tls.length]);

  // soft fades on the side that has more tabs
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const measure = () => {
      const l = box.scrollLeft > 2;
      const r = box.scrollLeft + box.clientWidth < box.scrollWidth - 2;
      setEdges((e) => (e.l === l && e.r === r ? e : { l, r }));
    };
    measure();
    box.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => { box.removeEventListener('scroll', measure); ro.disconnect(); };
  }, [tls.length]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const tabs = [...(scroller.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
    const i = tabs.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    let j: number | null = null;
    if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    else if (e.key === 'F2' && canEdit && !compact) { e.preventDefault(); setRenaming(tls[i]?.id ?? null); return; }
    if (j === null) return;
    // preventDefault also keeps the player's arrow keys (seek) out of it
    e.preventDefault();
    tabs[j]?.focus();
    const t = tls[j];
    if (t && t.id !== current?.id) selectTimeline(p, t.id);
  };

  if (!tls.length && !canEdit) return null;

  return (
    <div className={`vv-tabs${compact ? ' m' : ''}${seq ? ' seq' : ''}`}>
      {group ? (
        <Menu
          width={240}
          items={[
            { header: 'Folders' },
            ...groups.map((g) => ({ label: g.name || 'No folder', icon: g.name ? 'folder' : undefined, hint: String(g.items.length), checked: g === group, onSelect: () => { if (g !== group) selectTimeline(p, g.items[0].id); } })),
          ]}
          trigger={(t) => (
            <button type="button" className="vv-fold" {...t} aria-label={`Folder: ${group.name || 'No folder'}. Choose another folder`} title="Folders in this project">
              <Icon name="folder" size={16} /><span className="ellipsis">{group.name || 'No folder'}</span><Icon name="chevronDown" size={13} />
            </button>
          )}
        />
      ) : null}
      <div
        className={`vv-tabs-scroll${edges.l ? ' fade-l' : ''}${edges.r ? ' fade-r' : ''}`}
        ref={scroller}
        role="tablist"
        aria-label={seq ? 'Timelines in this project' : 'Videos in this project'}
        onKeyDown={onKey}
      >
        {tls.map((t) => {
          const on = t.id === current?.id;
          if (renaming === t.id) return <RenameField key={t.id} t={t} onDone={() => setRenaming(null)} />;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-id={t.id}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              className="vv-tab"
              title={canEdit && !compact ? `${t.name}. Double-click to rename` : t.name}
              onClick={() => { if (!on) selectTimeline(p, t.id); }}
              onDoubleClick={() => { if (canEdit && !compact) setRenaming(t.id); }}
            >
              <span className="vv-tab-n">{t.name}</span>
            </button>
          );
        })}
      </div>
      {/* outside the tab list, so it stays in reach however many tabs scroll */}
      {canEdit ? (
        <button
          type="button"
          className={`vv-tab-add${tls.length ? ' ib sm' : ' btn ghost sm'}`}
          onClick={() => {
            // one click: a blank timeline, the same shape as the first one, selected straight away
            const first = tls[0];
            const id = actions.createTimeline(p.id, { name: `Video ${every.length + 1}`, aspect: first?.aspect ?? p.aspect });
            if (group?.name) actions.setTimelineFolder(id, group.name);
            selectTimeline(p, id);
          }}
          aria-label="New timeline"
          title="New timeline (double-click a tab to rename)"
        >
          <Icon name="plus" />{tls.length ? null : 'New timeline'}
        </button>
      ) : null}
      {aside}
    </div>
  );
});

function StatusDot({ st }: { st: ProjectStatus }) {
  if (st === 'approved') return <span className="vv-tab-dot ok" aria-hidden="true"><Icon name="check" size={11} /></span>;
  return <span className={`vv-tab-dot ${st}`} aria-hidden="true" />;
}

function RenameField({ t, onDone }: { t: Timeline; onDone: () => void }) {
  const ref = useRef<HTMLInputElement | null>(null);
  const done = useRef(false);
  useLayoutEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const save = (val: string) => {
    if (done.current) return;
    done.current = true;
    const name = val.trim();
    if (name && name !== t.name) { actions.renameTimeline(t.id, name); toast(`Renamed to ${name}`); }
    onDone();
  };
  return (
    <input
      ref={ref}
      className="vv-tab-in"
      defaultValue={t.name}
      aria-label={`Rename ${t.name}`}
      maxLength={48}
      size={Math.max(6, t.name.length + 2)}
      onBlur={(e) => save(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); save(e.currentTarget.value); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done.current = true; onDone(); }
      }}
    />
  );
}
