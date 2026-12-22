/* The widget maker: say what you want to see.

   One field. As the sentence is typed it is read (generate.ts) and the widget takes shape under it at its real
   size, so there is nothing to configure before seeing it. Under the widget, what was understood stands as a few
   chips; each one can be changed with a press when the sentence was read differently than meant. When the platform
   had to bend the request to its rules (two numbers at most, thirty days at most, no pies) it says so in a line.
   A widget that needs a source nobody connected shows the shape it will take and the press that connects it; it
   can also be added as it is, and fills in the day the source is connected.

   Before anything is typed the field offers sentences to try, written from this person's own boards and numbers,
   and a few ready-made widgets, which are sentences too. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { Widget, WidgetSize } from '@/data/types';
import { METRICS, type MetricId } from '@/data/metrics';
import { integration, isConnected, metricNeeds } from '@/data/integrations';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { Menu, Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { WidgetView } from './WidgetView';
import { generate, needsOf, RULES, sentenceOf } from './generate';
import { METRIC_GROUPS, nameOf, PERIODS, presets, SIZES, type Draft } from './model';

const strip = ({ id: _id, ...rest }: Widget): Draft => rest;
type Trigger = { onClick: () => void; 'aria-haspopup': 'menu'; 'aria-expanded': boolean; ref: (el: HTMLElement | null) => void };

export function WidgetMaker({ open, editId, onClose }: { open: boolean; editId?: string; onClose: () => void }) {
  const s = useAppState();
  const boards = sel.boards(s);
  const editing = editId ? sel.home(s).widgets.find((x) => x.id === editId) : undefined;
  const [say, setSay] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [rules, setRules] = useState(false);
  const area = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setRules(false); setNotes([]);
    if (editing) { setDraft(strip(editing)); setSay(editing.prompt ?? sentenceOf(s, editing)); }
    else { setDraft(null); setSay(''); }
  }, [open, editId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }, [say, open]);

  /** the sentence is read as it is typed: the widget follows */
  const describe = (text: string) => {
    setSay(text);
    const made = text.trim().length > 2 ? generate(text, s) : null;
    setDraft(made ? made.draft : null);
    setNotes(made ? made.notes : []);
  };
  const set = (patch: Partial<Draft>) => { setDraft((d) => (d ? { ...d, ...patch } : d)); setNotes([]); };
  const save = () => {
    if (!draft) return;
    const w: Draft = { ...draft, prompt: say.trim() || undefined };
    if (editing) actions.updateWidget(editing.id, { metric: undefined, compare: undefined, days: undefined, boardId: undefined, form: undefined, ...w });
    else {
      const id = actions.addWidget(w);
      toast(`${nameOf(s, w)} is on your Home`, { action: { label: 'Undo', run: () => { actions.removeWidget(id); } } });
    }
    onClose();
  };

  /* sentences to try, from what this person has */
  const ideas = useMemo(() => {
    const board = boards[0];
    return [
      'Show me how many videos our team has delivered each day over the last month',
      'Compare our daily advertising spend with the number of videos delivered',
      'Who delivered the most videos in the last 30 days',
      ...(board ? [`Where the ${board.name} board stands`] : []),
      'Comments received next to comments resolved, last two weeks',
    ].map((text) => ({ text, made: generate(text, s) })).filter((x) => x.made);
  }, [open, s.connections, boards.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = presets(s);

  const needs = draft ? needsOf(s, draft) : [];
  const typed = say.trim().length > 2;
  const chip = (label: string, quiet?: boolean) => (p: Trigger) => <button type="button" className={`wm-chip${quiet ? ' is-quiet' : ''}`} {...p}>{label}<Icon name="chevronDown" size={12} /></button>;
  const metricItems = (now: MetricId | undefined, pick: (id: MetricId) => void, skip?: MetricId) => METRIC_GROUPS.flatMap((g, i) => [
    ...(i ? ['sep' as const] : []),
    { header: g.group },
    ...g.ids.filter((id) => id !== skip).map((id) => { const n = metricNeeds(id); return { label: METRICS[id].label, hint: n && !isConnected(s, n) ? `Needs ${integration(n).name}` : undefined, checked: id === now, onSelect: () => pick(id) }; }),
  ]);
  const board = draft?.kind === 'board' ? sel.board(s, draft.boardId) ?? boards[0] : undefined;
  const form = draft?.kind === 'rank' ? 'rank' : draft?.form === 'line' ? 'line' : 'bars';
  const key = draft ? `${draft.kind}:${draft.metric}:${draft.compare}:${draft.days}:${draft.boardId}:${draft.form}:${draft.size}:${needs.join()}` : '';

  return (
    <Sheet open={open} onClose={onClose} label={editing ? 'Change the widget' : 'Make a widget'} className="wm" width={780}>
      <label className="wm-say">
        <span className="wm-say-i"><AvaGlyph size={20} /></span>
        <textarea
          ref={area} rows={1} autoFocus value={say} onChange={(e) => describe(e.target.value)} placeholder="Describe what you want to see" aria-label="Describe the widget" spellCheck={false}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } }}
        />
        {say ? <button type="button" className="ib sm" aria-label="Start over" title="Start over" onClick={() => { describe(''); area.current?.focus(); }}><Icon name="close" /></button> : null}
      </label>

      <div className="wm-stage" data-has={draft ? 'true' : undefined}>
        {rules ? (
          <ul className="wm-rules">
            {RULES.map((r) => <li key={r.t}><b>{r.t}</b><span>{r.d}</span></li>)}
          </ul>
        ) : draft ? (
          <>
            <div className="wm-live-box" data-size={draft.size}>
              <div className="wg wm-live" key={key} data-size={draft.size} data-kind={draft.kind} aria-label="How it will look"><WidgetView w={draft} demo /></div>
            </div>
            <div className="wm-read" role="group" aria-label="Understood as">
              {draft.kind === 'metric' || draft.kind === 'rank' ? (
                <>
                  <Menu width={248} items={metricItems(draft.metric, (id) => set({ metric: id, ...(draft.compare === id ? { compare: undefined } : null), ...(draft.kind === 'rank' && (!METRICS[id].sum || METRICS[id].group === 'Ad account') ? { kind: 'metric' as const } : null) }))} trigger={chip(METRICS[draft.metric ?? 'delivered'].label)} />
                  {draft.kind === 'metric' ? (
                    <Menu
                      width={248}
                      items={[{ label: 'Nothing', checked: !draft.compare, onSelect: () => set({ compare: undefined }) }, 'sep', ...metricItems(draft.compare, (id) => set({ compare: id, ...(draft.size === 's' ? { size: 'm' as WidgetSize } : null) }), draft.metric)]}
                      trigger={chip(draft.compare ? `next to ${METRICS[draft.compare].label.toLowerCase()}` : 'next to nothing', !draft.compare)}
                    />
                  ) : null}
                  <Menu width={160} items={PERIODS.map((x) => ({ label: x.label, checked: (draft.days ?? 7) === x.value, onSelect: () => set({ days: x.value }) }))} trigger={chip(PERIODS.find((x) => x.value === (draft.days ?? 7))!.label)} />
                  <Menu
                    width={200}
                    items={[
                      { label: 'Columns', hint: 'Each day', checked: form === 'bars', onSelect: () => set({ kind: 'metric', form: undefined }) },
                      { label: 'Line', hint: 'The trend', checked: form === 'line', onSelect: () => set({ kind: 'metric', form: 'line' }) },
                      { label: 'By person', hint: 'Who made it', checked: form === 'rank', disabled: !METRICS[draft.metric ?? 'delivered'].sum || METRICS[draft.metric ?? 'delivered'].group === 'Ad account', onSelect: () => set({ kind: 'rank', compare: undefined, form: undefined, ...(draft.size === 's' ? { size: 'm' as WidgetSize } : null) }) },
                    ]}
                    trigger={chip(form === 'rank' ? 'By person' : form === 'line' || !METRICS[draft.metric ?? 'delivered'].sum ? 'Line' : 'Columns')}
                  />
                </>
              ) : draft.kind === 'board' ? (
                <Menu width={240} search items={boards.map((b) => ({ label: b.name, checked: b.id === board?.id, onSelect: () => set({ boardId: b.id }) }))} trigger={chip(board?.name ?? 'Board')} />
              ) : (
                <span className="wm-chip is-fixed">{nameOf(s, draft)}</span>
              )}
              <Menu width={220} items={SIZES.map((z) => ({ label: z.label, hint: z.hint, checked: draft.size === z.value, disabled: z.value === 's' && (draft.kind === 'rank' || !!draft.compare), onSelect: () => set({ size: z.value }) }))} trigger={chip(SIZES.find((z) => z.value === draft.size)!.label)} />
            </div>
            {notes.length ? <p className="wm-note">{notes.join(' · ')}</p> : null}
          </>
        ) : (
          <div className="wm-ideas">
            {typed ? <p className="wm-none">Nothing to show for that yet</p> : null}
            <ul>
              {ideas.map(({ text, made }) => {
                const n = made!.needs[0];
                return (
                  <li key={text}>
                    <button type="button" onClick={() => { describe(text); area.current?.focus(); }}>
                      <span className="wm-idea-i"><Icon name={made!.draft.kind === 'board' ? 'board' : made!.draft.kind === 'rank' ? 'users' : 'chart'} size={15} /></span>
                      <span className="wm-idea-t">{text}</span>
                      {n ? <span className="wm-idea-n" data-tip={`Needs ${integration(n).name}`}><IntegrationMark id={n} size={15} /></span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="wm-ready">
              {ready.map((r) => (
                <button key={r.title} type="button" onClick={() => { const text = sentenceOf(s, r.draft); setSay(text); setDraft({ ...r.draft, prompt: text }); setNotes([]); area.current?.focus(); }}>
                  <Icon name={r.icon} size={14} />{r.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <footer className="wm-f">
        <button type="button" className="wm-rules-b" aria-pressed={rules} onClick={() => setRules((x) => !x)}>Design rules</button>
        <span className="wm-f-r">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn ink" onClick={save} disabled={!draft}>{editing ? 'Done' : 'Add to Home'}</button>
        </span>
      </footer>
    </Sheet>
  );
}
