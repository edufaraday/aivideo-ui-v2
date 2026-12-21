/* Home · widgets (prefix wg-). Each person puts on their Home the few things they look at every day: a number day
   by day (alone, or next to another one), a board, what is next for them, the ad account. Three sizes on one grid.

   Adding one takes a sentence or two clicks: the pop-up shows the widget as it will be, and it changes as you say
   or choose what it shows. A widget is dragged to another place, and its own menu resizes, edits or removes it.
   AVA adds one when asked ("add renders per day next to comments to my Home"): it reads the sentence the same way
   this pop-up does (ava/engine.ts, widgetFrom). */
import { useEffect, useRef, useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { Widget, WidgetSize } from '@/data/types';
import { METRICS, type MetricId } from '@/data/metrics';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Dialog, Menu, Segmented } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { widgetFrom } from '@/ava/engine';
import { askAva } from '@/ava/ask';
import { WidgetView } from './WidgetView';
import { METRIC_GROUPS, nameOf, PERIODS, presets, questionOf, same, SIZES, type Draft } from './model';
import './widgets.css';

const DRAG = 'application/x-aivideo-widget';
/** another part of Home asks for the pop-up (Customize, an empty Home) */
export const ADD_WIDGET = 'aivideo:add-widget';
const strip = ({ id: _id, ...rest }: Widget): Draft => rest;

export function Widgets({ onCustomize }: { onCustomize?: () => void }) {
  const s = useAppState();
  const list = sel.home(s).widgets;
  const [dialog, setDialog] = useState<{ id?: string } | null>(null);
  const [drag, setDrag] = useState<string | null>(null);

  useEffect(() => {
    const on = () => setDialog({});
    window.addEventListener(ADD_WIDGET, on);
    return () => window.removeEventListener(ADD_WIDGET, on);
  }, []);

  return (
    <section className="hm-sec hm-wg" aria-labelledby="hm-wg-h">
      <div className="hm-sec-h">
        <h2 id="hm-wg-h" className="hm-h">Widgets</h2>
        <span className="hm-sec-acts">
          {onCustomize ? <button type="button" className="hm-more" onClick={onCustomize}>Customize</button> : null}
          <button type="button" className="hm-more wg-add" onClick={() => setDialog({})}><Icon name="plus" size={14} />Add widget</button>
        </span>
      </div>
      {list.length ? (
        <ul className={`wg-grid${drag ? ' is-dragging' : ''}`}>
          {list.map((w, i) => (
            <Tile key={w.id} w={w} index={i} count={list.length} dragId={drag} onDrag={setDrag} onEdit={() => setDialog({ id: w.id })} />
          ))}
        </ul>
      ) : (
        <button type="button" className="wg-empty" onClick={() => setDialog({})}>
          <span className="wg-empty-i" aria-hidden="true"><Icon name="plus" /></span>
          <span className="wg-empty-b">
            <b>Put what matters to you here</b>
            <span>A number day by day, a board, what is next for you. Add one, or ask AVA for it in a sentence.</span>
          </span>
        </button>
      )}
      <WidgetDialog open={!!dialog} editId={dialog?.id} onClose={() => setDialog(null)} />
    </section>
  );
}

function Tile({ w, index, count, dragId, onDrag, onEdit }: { w: Widget; index: number; count: number; dragId: string | null; onDrag: (id: string | null) => void; onEdit: () => void }) {
  const s = useAppState();
  const name = nameOf(s, w);
  const remove = () => {
    const d = actions.removeWidget(w.id);
    if (d) toast(`Removed ${name} from your Home`, { action: { label: 'Undo', run: () => actions.addWidget(strip(d.widget), d.index) } });
  };
  return (
    <li
      className={`wg${dragId === w.id ? ' is-drag' : ''}`} data-size={w.size} data-kind={w.kind} data-id={w.id} aria-label={name}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG, w.id); e.dataTransfer.setData('text/plain', name); e.dataTransfer.effectAllowed = 'move'; window.setTimeout(() => onDrag(w.id), 0); }}
      onDragEnd={() => onDrag(null)}
      // the others make room as it passes over them, the way icons do on a phone
      onDragOver={(e) => { if (!dragId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragId !== w.id) actions.moveWidget(dragId, index); }}
      onDrop={(e) => { if (dragId) e.preventDefault(); onDrag(null); }}
    >
      <WidgetView w={w} />
      <Menu
        align="end"
        width={220}
        items={[
          { label: 'Edit', icon: 'edit', onSelect: onEdit },
          'sep', { header: 'Size' },
          ...SIZES.map((z) => ({ label: z.label, hint: z.hint, checked: w.size === z.value, onSelect: () => actions.updateWidget(w.id, { size: z.value }) })),
          'sep',
          ...(index > 0 ? [{ label: 'Move earlier', icon: 'arrowLeft', onSelect: () => actions.moveWidget(w.id, index - 1) }] : []),
          ...(index < count - 1 ? [{ label: 'Move later', icon: 'arrowRight', onSelect: () => actions.moveWidget(w.id, index + 1) }] : []),
          { label: 'Ask AVA about this', icon: 'sparkle', onSelect: () => askAva(questionOf(s, w)) },
          'sep',
          { label: 'Remove', icon: 'trash', danger: true, onSelect: remove },
        ]}
        trigger={(p) => <button type="button" className="ib sm wg-more" {...p} aria-label={`More for ${name}`} title="Edit, resize, remove"><Icon name="more" /></button>}
      />
    </li>
  );
}

/* ---------- the pop-up: say it or choose it, and watch it take shape ---------- */

function WidgetDialog({ open, editId, onClose }: { open: boolean; editId?: string; onClose: () => void }) {
  const s = useAppState();
  const boards = sel.boards(s);
  const editing = editId ? sel.home(s).widgets.find((x) => x.id === editId) : undefined;
  const starts = presets(s);
  const [draft, setDraft] = useState<Draft>(starts[0].draft);
  const [say, setSay] = useState('');
  const sayRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setDraft(editing ? strip(editing) : starts[0].draft);
    setSay('');
  }, [open, editId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  /** a sentence describes it: the preview follows what is typed */
  const describe = (text: string) => {
    setSay(text);
    const w = widgetFrom(text.toLowerCase().replace(/\bcomments?\b/g, 'notes'), boards);
    if (w) setDraft((d) => ({ ...w, size: d.kind === w.kind || w.kind !== 'metric' ? d.size : w.size }));
  };
  const save = () => {
    // what a kind does not use does not stay on it
    const w: Draft = draft.kind === 'metric' ? { kind: 'metric', size: draft.size, metric: draft.metric ?? 'delivered', ...(draft.compare && draft.compare !== draft.metric ? { compare: draft.compare } : null), days: draft.days ?? 7 }
      : draft.kind === 'board' ? { kind: 'board', size: draft.size, boardId: draft.boardId ?? boards[0]?.id }
      : { kind: draft.kind, size: draft.size };
    if (editing) {
      actions.updateWidget(editing.id, { metric: undefined, compare: undefined, days: undefined, boardId: undefined, ...w });
    } else {
      const id = actions.addWidget(w);
      toast(`${nameOf(s, w)} is on your Home`, { action: { label: 'Undo', run: () => { actions.removeWidget(id); } } });
    }
    onClose();
  };

  const metricItems = (now: MetricId | undefined, pick: (id: MetricId) => void, skip?: MetricId) => METRIC_GROUPS.flatMap((g, i) => [
    ...(i ? ['sep' as const] : []),
    { header: g.group },
    ...g.ids.filter((id) => id !== skip).map((id) => ({ label: METRICS[id].label, checked: id === now, onSelect: () => pick(id) })),
  ]);
  const word = (label: string) => (p: { onClick: () => void; 'aria-haspopup': 'menu'; 'aria-expanded': boolean; ref: (el: HTMLElement | null) => void }) => (
    <button type="button" className="wgd-word" {...p}>{label}<Icon name="chevronDown" size={12} /></button>
  );
  const board = sel.board(s, draft.boardId) ?? boards[0];

  return (
    <Dialog
      open={open} onClose={onClose} title={editing ? 'Edit widget' : 'Add a widget'} width={800}
      footer={<>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn pri" onClick={save}>{editing ? 'Done' : 'Add to Home'}</button>
      </>}
    >
      <div className="wgd" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); save(); } }}>
        {!editing ? (
          <label className="wgd-say">
            <AvaGlyph size={18} />
            <input ref={sayRef} autoFocus value={say} onChange={(e) => describe(e.target.value)} placeholder="Say what you want to see: renders per day next to comments, last 30 days" aria-label="Describe the widget" />
          </label>
        ) : null}

        <div className="wgd-main">
          <div className="wgd-stage" data-size={draft.size}>
            <div className="wg wgd-live" data-size={draft.size} data-kind={draft.kind} aria-label="How it will look"><WidgetView w={draft} demo /></div>
          </div>
          <div className="wgd-set">
            {draft.kind === 'metric' ? (
              <p className="wgd-s">
                Show{' '}
                <Menu width={240} items={metricItems(draft.metric, (id) => set({ metric: id, ...(draft.compare === id ? { compare: undefined } : null) }))} trigger={word(METRICS[draft.metric ?? 'delivered'].label.toLowerCase())} />
                {' '}each day, next to{' '}
                <Menu
                  width={240}
                  items={[{ label: 'Nothing', checked: !draft.compare, onSelect: () => set({ compare: undefined }) }, 'sep', ...metricItems(draft.compare, (id) => set({ compare: id, ...(draft.size === 's' ? { size: 'm' as WidgetSize } : null) }), draft.metric)]}
                  trigger={word(draft.compare ? METRICS[draft.compare].label.toLowerCase() : 'nothing')}
                />
                , over the last{' '}
                <Menu width={160} items={PERIODS.map((x) => ({ label: x.label, checked: (draft.days ?? 7) === x.value, onSelect: () => set({ days: x.value }) }))} trigger={word(PERIODS.find((x) => x.value === (draft.days ?? 7))!.label)} />
                .
              </p>
            ) : draft.kind === 'board' ? (
              <p className="wgd-s">
                Show where{' '}
                <Menu width={240} items={boards.map((b) => ({ label: b.name, checked: b.id === board?.id, onSelect: () => set({ boardId: b.id }) }))} trigger={word(board?.name ?? 'a board')} />
                {' '}stands: what is open, column by column.
              </p>
            ) : draft.kind === 'next' ? (
              <p className="wgd-s">What is yours, soonest first: the tasks you hold on any board and the to-dos given to you in a brief.</p>
            ) : (
              <p className="wgd-s">The ad account over the last 7 days: spend, return on ad spend and cost per result. Sample numbers until the account is connected.</p>
            )}
            {draft.kind === 'metric' && draft.compare && draft.size === 's' ? <p className="wgd-note">A small widget shows one number. Choose Medium to see both.</p> : null}
            <div className="wgd-size">
              <span className="label">Size</span>
              <Segmented size="sm" label="Size" value={draft.size} onChange={(v) => set({ size: v })} options={SIZES.map((z) => ({ value: z.value, label: z.label }))} />
            </div>
          </div>
        </div>

        {!editing ? (
          <div className="wgd-starts">
            <span className="label">Or start from one of these</span>
            <ul>
              {starts.map((p) => (
                <li key={p.title}>
                  <button type="button" className="wgd-start" aria-pressed={same(p.draft, draft)} title={p.say} onClick={() => { setDraft(p.draft); setSay(''); }}>{p.title}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
