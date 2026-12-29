/* The widget maker: say what you want to see.

   One field. As the sentence is typed it is read (generate.ts) and the widget takes shape under it at its real
   size, so there is nothing to configure before seeing it. Under the widget, what was understood stands as a few
   chips; each one can be changed with a press when the sentence was read differently than meant. How a widget is
   drawn (its forms, sizes, type and colour) is the platform's own business: generate.ts applies those rules to
   every widget, and nothing here explains them. The one thing said is a fact about the request itself, when what
   is shown differs from what was asked (a year was asked for, and the last 30 days are shown).
   A sentence can ask for anything the workspace holds, for anyone on the team: tasks, things in Storage, renders,
   comments, the ad account's campaigns, what people did, places to jump to (view.ts). Typing @ offers the people.
   A widget that needs a source nobody connected shows the shape it will take and the press that connects it; it
   can also be added as it is, and fills in the day the source is connected.

   Before anything is typed the field offers sentences to try, written from this person's own boards and numbers,
   and a few ready-made widgets, which are sentences too. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { ViewSpec, Widget, WidgetSize } from '@/data/types';
import { METRICS, type MetricId } from '@/data/metrics';
import { integration, isConnected, metricNeeds } from '@/data/integrations';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { Avatar, Menu, Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { WidgetView } from './WidgetView';
import { generate, needsOf, sentenceOf } from './generate';
import { METRIC_GROUPS, nameOf, PERIODS, presets, SIZES, type Draft } from './model';
import { OWNED, RANKS, SPANS, STATES, team, TIMED, WHAT, whatOf } from './view';

const strip = ({ id: _id, ...rest }: Widget): Draft => rest;
type Trigger = { onClick: () => void; 'aria-haspopup': 'menu'; 'aria-expanded': boolean; ref: (el: HTMLElement | null) => void };

export function WidgetMaker({ open, editId, onClose }: { open: boolean; editId?: string; onClose: () => void }) {
  const s = useAppState();
  const boards = sel.boards(s);
  const editing = editId ? sel.home(s).widgets.find((x) => x.id === editId) : undefined;
  const [say, setSay] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const area = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setNotes([]);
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
    if (editing) actions.updateWidget(editing.id, { metric: undefined, compare: undefined, days: undefined, boardId: undefined, form: undefined, view: undefined, also: undefined, ...w });
    else {
      const id = actions.addWidget(w);
      toast(`${nameOf(s, w)} is on your Home`, { action: { label: 'Undo', run: () => { actions.removeWidget(id); } } });
    }
    onClose();
  };

  /* sentences to try, from what this person has */
  const ideas = useMemo(() => {
    const board = boards[0];
    /* the first two name a teammate who has something to show */
    const mates = team(s).filter((p) => p.id !== s.viewer.personId && p.org === 'studio');
    const busy = mates.find((p) => s.projects.some((x) => x.task?.assigneeId === p.id)) ?? mates[0];
    const maker = mates.find((p) => p.id !== busy?.id && s.library.some((i) => i.kind === 'style' && i.by === p.id)) ?? mates[1] ?? busy;
    return [
      ...(busy ? [`Show me all the active tasks assigned to @${busy.short} over the last few weeks`] : []),
      ...(maker ? [`Show me the latest styles created by @${maker.short}`] : []),
      'List all our active Meta Ads campaigns with conversions, CAC and total spend',
      'Show me how many videos our team has delivered each day over the last month',
      'Compare our daily advertising spend with the number of videos delivered',
      ...(board ? [`Where the ${board.name} board stands`] : []),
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
  const key = draft ? `${draft.kind}:${draft.metric}:${draft.compare}:${draft.days}:${draft.boardId}:${draft.form}:${draft.size}:${needs.join()}:${JSON.stringify([draft.view, draft.also])}` : '';
  const ideaIcon = (d: Draft) => (d.kind === 'board' ? 'board' : d.kind === 'rank' ? 'users' : d.kind === 'view' && d.view ? whatOf(d.view).icon : 'chart');

  /* a name being typed after @: the people it could be, the first one taken with Enter */
  const at = /(?:^|\s)@([\wÀ-ÿ]*)$/.exec(say);
  const typedName = at ? at[1].toLowerCase() : '';
  const offered = at ? team(s).filter((p) => p.short.toLowerCase().startsWith(typedName) || p.name.toLowerCase().startsWith(typedName)).slice(0, 6) : [];
  // a name typed whole is no longer a question
  const mates = offered.length === 1 && offered[0].short.toLowerCase() === typedName ? [] : offered;
  const mention = (short: string) => { describe(say.replace(/@[\wÀ-ÿ]*$/, `@${short} `)); area.current?.focus(); };

  /* a view's chips: what, whose, which ones, since when. Each one corrects a reading with a press. */
  const viewChips = (v: ViewSpec, put: (next: ViewSpec) => void) => {
    const people = team(s);
    const states = STATES[v.source];
    const owned = OWNED(v.source);
    const timed = TIMED(v.source);
    const span = SPANS.find((x) => x.value === v.days);
    const rank = RANKS.find((x) => x.id === (v.cols?.[0] ?? 'results')) ?? RANKS[0];
    return (
      <>
        <Menu width={200} items={WHAT.map((x) => ({ label: x.label, icon: x.icon, checked: whatOf(v) === x, onSelect: () => put({ ...x.spec, ...(OWNED(x.spec.source) && v.who ? { who: v.who } : null), ...(TIMED(x.spec.source) && v.days ? { days: v.days } : null) }) }))} trigger={chip(v.source === 'adVideos' && v.low ? 'Weakest videos' : whatOf(v).label)} />
        {/* ranked videos: by which figure and from which end, then over which month */}
        {v.source === 'adVideos' ? <Menu width={190} items={[...RANKS.map((x) => ({ label: x.label, checked: x === rank, onSelect: () => put({ ...v, cols: x.id === 'results' ? undefined : [x.id] }) })), 'sep' as const, { label: 'Best first', checked: !v.low, onSelect: () => put({ ...v, low: undefined }) }, { label: 'Weakest first', checked: !!v.low, onSelect: () => put({ ...v, low: true }) }]} trigger={chip(`By ${/^[A-Z]{2,}$/.test(rank.label) ? rank.label : rank.label.toLowerCase()}`, !v.cols?.length)} /> : null}
        {v.source === 'adVideos' ? <Menu width={170} items={[{ label: 'This month', checked: v.period !== 'last', onSelect: () => put({ ...v, period: undefined }) }, { label: 'Last month', checked: v.period === 'last', onSelect: () => put({ ...v, period: 'last' }) }]} trigger={chip(v.period === 'last' ? 'Last month' : 'This month', v.period !== 'last')} /> : null}
        {owned ? <Menu width={232} items={[{ label: 'Anyone', checked: !v.who, onSelect: () => put({ ...v, who: undefined }) }, 'sep', ...people.map((p) => ({ label: p.name, hint: p.id === s.viewer.personId ? 'You' : undefined, checked: v.who === p.id, onSelect: () => put({ ...v, who: p.id }) }))]} trigger={chip(v.who ? sel.person(s, v.who).short : 'Anyone', !v.who)} /> : null}
        {states ? <Menu width={190} items={states.map((x) => ({ label: x.label, checked: (v.state ?? undefined) === x.value, onSelect: () => put({ ...v, state: x.value }) }))} trigger={chip(states.find((x) => x.value === (v.state ?? undefined))?.label ?? states[0].label, !v.state)} /> : null}
        {timed ? <Menu width={170} items={[...SPANS, ...(span ? [] : [{ value: v.days, label: `${v.days} days` }])].map((x) => ({ label: x.label, checked: x.value === v.days, onSelect: () => put({ ...v, days: x.value }) }))} trigger={chip(span?.label ?? `${v.days} days`, !v.days)} /> : null}
      </>
    );
  };

  return (
    <Sheet open={open} onClose={onClose} label={editing ? 'Change the widget' : 'Make a widget'} className="wm" width={780}>
      <label className="wm-say">
        <span className="wm-say-i"><AvaGlyph size={20} /></span>
        <textarea
          ref={area} rows={1} autoFocus value={say} onChange={(e) => describe(e.target.value)} placeholder="Describe what you want to see" aria-label="Describe the widget" spellCheck={false}
          onKeyDown={(e) => {
            if (mates.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); mention(mates[0].short); return; }
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
          }}
        />
        {say ? <button type="button" className="ib sm" aria-label="Start over" title="Start over" onClick={() => { describe(''); area.current?.focus(); }}><Icon name="close" /></button> : null}
      </label>
      {mates.length ? (
        <div className="wm-people" role="group" aria-label="People">
          {mates.map((p) => <button key={p.id} type="button" onClick={() => mention(p.short)}><Avatar person={p} size="xs" />{p.name}</button>)}
        </div>
      ) : null}

      <div className="wm-stage" data-has={draft ? 'true' : undefined}>
        {draft ? (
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
                      trigger={chip(draft.compare ? `next to ${METRICS[draft.compare].label.toLowerCase()}` : 'Compare', !draft.compare)}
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
              ) : draft.kind === 'view' && draft.view ? (
                <>
                  {/* a chip changes what the words said, so the words follow: the field always says what is shown */}
                  {viewChips(draft.view, (view) => { set({ view }); setSay(sentenceOf(s, { ...draft, view })); })}
                  {draft.also ? viewChips(draft.also, (also) => { set({ also }); setSay(sentenceOf(s, { ...draft, also })); }) : null}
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
                      <span className="wm-idea-i"><Icon name={ideaIcon(made!.draft)} size={15} /></span>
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
        <span className="wm-f-r">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn ink" onClick={save} disabled={!draft}>{editing ? 'Done' : 'Add to Home'}</button>
        </span>
      </footer>
    </Sheet>
  );
}
