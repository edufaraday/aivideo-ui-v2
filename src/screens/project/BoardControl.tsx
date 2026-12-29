/* Where a project stands, in the project's bar. One control with two halves, the way the timeline's control is:
   the board the project is on (a press opens that board) and, after the slash, the column it is in (a press moves
   it to another). The same control puts it on another board, or takes it off.

   A project made on its own is on no board. A quiet mark stands where the control would be; when the pointer comes
   near the title it says "Assign to board", and a press chooses the board. */
import { useLayoutEffect, useRef } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { Board, Project } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';

/** How far along a column is on its board: an empty ring, a ring that fills, a full disc with a tick at the end. */
export function StageGlyph({ i, n, done, size = 14 }: { i: number; n: number; done?: boolean; size?: number }) {
  const k = done ? 1 : n > 1 ? Math.max(0, Math.min(1, i / (n - 1))) : 0;
  const a = k * Math.PI * 2, r = 3.1;
  const x = 8 + r * Math.sin(a), y = 8 - r * Math.cos(a);
  return (
    <svg className="bc-stage-g" viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" data-done={done ? '' : undefined}>
      {done ? (
        <><circle cx="8" cy="8" r="6.4" fill="currentColor" /><path d="M5.2 8.2l2 2 3.6-4.1" fill="none" stroke="var(--bg)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></>
      ) : (
        <>
          <circle cx="8" cy="8" r="5.7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray={k === 0 ? '2.2 2.3' : undefined} opacity={k === 0 ? 0.75 : 0.6} />
          {k > 0 ? <path d={k >= 0.999 ? 'M8 4.9a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2z' : `M8 8V${8 - r}A${r} ${r} 0 ${k > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}z`} fill="currentColor" /> : null}
        </>
      )}
    </svg>
  );
}

/** How much of the control the bar has room for. Names give way whole, never half a word: first the board's (its
    mark still opens it), and when the project's own name would be cut short, the column's too (its ring still says
    how far along it is). Measured, because the room depends on how long the project's name is. */
function useFit(...deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current, host = el?.parentElement;
    if (!el || !host) return;
    const room = () => {
      const name = host.querySelector<HTMLElement>('.ptb-name > span');
      const short = () => (name ? name.scrollWidth - name.clientWidth : 0);
      el.dataset.fit = 'full';
      if (short() <= 0) return;
      el.dataset.fit = 'stage';
      if (short() <= 0 || (name?.clientWidth ?? 0) >= 160) return;
      el.dataset.fit = 'marks';
    };
    /* A long name is cut with an ellipsis and never widens the bar. Whatever is not readable in full is said in full
       by the tooltip: the column's whole name when it is cut or put away, what a press does when it is all there. */
    const say = () => {
      const stage = el.querySelector<HTMLElement>('.bc-stage'), words = stage?.querySelector<HTMLElement>('.ellipsis');
      if (!stage || !words) return;
      const away = el.dataset.fit === 'marks', cut = !away && words.scrollWidth > words.clientWidth + 1;
      // (put away, the name is still the button's text, so the tip is told apart from it by a mark nobody sees)
      stage.setAttribute('data-tip', away ? `${stage.dataset.name ?? ''}\u200b` : cut ? stage.dataset.name ?? '' : 'Move to another column');
    };
    const fit = () => {
      if (host.querySelector('.ptb-name-in')) return;   // the name is being written: nothing moves under the hand
      room();
      say();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; ro.disconnect(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

export function BoardControl({ project: p }: { project: Project }) {
  const s = useAppState();
  const boards = sel.boards(s);
  const board = sel.board(s, p.task?.boardId);
  const cards = (b: Board) => s.projects.filter((x) => x.task?.boardId === b.id).length;
  const put = (b: Board) => {
    actions.moveTask(p.id, b.id, b.columns[0].id);
    toast(`On ${b.name}, in ${b.columns[0].name}`, { action: { label: 'Open the board', run: () => navigate(routes.tasks(b.id)) } });
  };

  if (!p.task || !board) return boards.length ? <OffBoard boards={boards} cards={cards} put={put} title={p.title} /> : null;
  return <OnBoard project={p} board={board} boards={boards} cards={cards} put={put} />;
}

/** A project on no board. The mark says "Assign to board" when the pointer comes near the name, as long as saying it
    costs the name nothing: where the bar is short of room the mark stays a mark, and its tooltip says it. */
function OffBoard({ boards, cards, put, title }: { boards: Board[]; cards: (b: Board) => number; put: (b: Board) => void; title: string }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current, host = el?.parentElement;
    if (!el || !host) return;
    const fit = () => {
      if (host.querySelector('.ptb-name-in')) return;
      const name = host.querySelector<HTMLElement>('.ptb-name > span');
      const cut = !!name && name.scrollWidth > name.clientWidth;
      const words = el.querySelector<HTMLElement>('span')?.scrollWidth ?? 96;
      const room = !cut && host.getBoundingClientRect().right - el.getBoundingClientRect().left >= 28 + 6 + words;
      el.toggleAttribute('data-room', room);
      // a tooltip never repeats words that are on the screen
      if (room) el.removeAttribute('data-tip'); else el.setAttribute('data-tip', 'Assign to board');
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; ro.disconnect(); };
  }, [title]);
  return (
    <Menu
      width={264} search="Find a board"
      items={boards.map((b) => ({ label: b.name, icon: 'board', hint: `${cards(b)}`, onSelect: () => put(b) }))}
      trigger={({ ref: anchor, ...m }) => (
        <button type="button" className="bc-add" ref={(n) => { ref.current = n; anchor(n); }} {...m} aria-label="Assign to a board">
          <Icon name="board" size={14} /><span>Assign to board</span>
        </button>
      )}
    />
  );
}

function OnBoard({ project: p, board, boards, cards, put }: { project: Project; board: Board; boards: Board[]; cards: (b: Board) => number; put: (b: Board) => void }) {
  const i = Math.max(0, board.columns.findIndex((c) => c.id === p.task!.col));
  const col = board.columns[i];
  const others = boards.filter((b) => b.id !== board.id);
  const ref = useFit(p.title, board.id, board.name, col?.name);
  return (
    <div className="bc" ref={ref} data-fit="full" role="group" aria-label={`A task on ${board.name}`}>
      <button type="button" className="bc-board" onClick={() => navigate(routes.tasks(board.id))} aria-label={`Open the board ${board.name}`} title={`Open ${board.name}`}>
        <Icon name="board" size={14} /><span className="ellipsis">{board.name}</span>
      </button>
      <i className="tk-ctl-sep" aria-hidden="true" />
      <Menu
        width={236}
        items={[
          { header: 'Move to' },
          ...board.columns.map((c, n) => ({ label: c.name, glyph: <StageGlyph i={n} n={board.columns.length} done={c.done} />, checked: c.id === col?.id, onSelect: () => { if (c.id !== col?.id) actions.moveTask(p.id, board.id, c.id); } })),
          'sep' as const,
          ...(others.length ? [{ label: 'Another board', icon: 'board', search: 'Find a board', items: others.map((b) => ({ label: b.name, icon: 'board', hint: `${cards(b)}`, onSelect: () => put(b) })) }] : []),
          {
            label: 'Take off the board', icon: 'minus',
            onSelect: () => { const was = actions.removeTask(p.id); if (was) toast(`Off ${board.name}. It is still a project.`, { action: { label: 'Undo', run: () => actions.moveTask(p.id, was.boardId, was.col, was.order) } }); },
          },
        ]}
        trigger={(m) => (
          <button type="button" className="bc-stage" {...m} aria-label={`${col?.name ?? 'Stage'}. Move to another column`} data-name={col?.name ?? ''}>
            <StageGlyph i={i} n={board.columns.length} done={col?.done} /><span className="ellipsis">{col?.name}</span><Icon name="selector" className="ed-tl-c" />
          </button>
        )}
      />
    </div>
  );
}
