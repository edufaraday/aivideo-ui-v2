/* Tasks (prefix bd-).

   A task is a project. A board is columns of cards, and each card is a project placed on the board: the board says
   where the work stands and who has it, and the project is where the work is done. So nothing is kept twice:
   - a new task is a new project, with its page ready for the brief;
   - opening a card opens that project in Doc view, where the brief is; Canvas and Editor are one step from there;
   - the same project is in Projects, in the navigation's recent list and in the chat, as it always was.
   Cards are dragged between columns. Who has a task and the day it is due are changed on the card itself.

   /tasks is what is yours across every board, and the boards themselves. /tasks/:id is one board. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { actions, dayFromNow, docText, fmtDue, getState, sel, useAppState } from '@/data/store';
import type { Aspect, Board, BoardColumn, Person, Project } from '@/data/types';
import { Link, navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Avatar, Dialog, Menu, Segmented } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { readTask, teamOf } from './read';
import './tasks.css';

const DRAG = 'application/x-aivideo-task';
const team = teamOf;
const face = (p: Project, pics: string[]) => p.poster || pics[0] || '';

/* ====================================================================================================
   /tasks: what is yours, and the boards
   ==================================================================================================== */

export function TasksHome() {
  const s = useAppState();
  const me = s.viewer.personId;
  const boards = sel.boards(s);
  const [naming, setNaming] = useState(false);
  const doneCols = new Set(boards.flatMap((b) => b.columns.filter((c) => c.done).map((c) => c.id)));
  const mine = s.projects
    .filter((p) => p.task && p.task.assigneeId === me && !doneCols.has(p.task.col) && boards.some((b) => b.id === p.task!.boardId) && sel.canSee(s, p))
    .sort((a, b) => (a.task!.due ?? '9999').localeCompare(b.task!.due ?? '9999'));
  // a to-do line on a page that is already your card is a step of that task, not another thing of yours
  const lines = sel.needs(s).flatMap((n) => (n.kind === 'task' && !mine.some((p) => p.id === n.project.id) ? [n] : []));

  return (
    <div className="page bd-page">
      <div className="bd-in">
        <header className="bd-top">
          <h1 className="bd-title">Tasks</h1>
          <span className="spacer" />
          <button type="button" className="btn sm" onClick={() => setNaming(true)}><Icon name="plus" />New board</button>
        </header>

        <section className="bd-sec" aria-label="Boards">
          <h2 className="bd-h">Boards</h2>
          <div className="bd-boards">
            {boards.map((b) => <BoardTile key={b.id} board={b} />)}
            <button type="button" className="bd-btile bd-btile-new" onClick={() => setNaming(true)}>
              <Icon name="plus" size={18} /><span>New board</span>
            </button>
          </div>
        </section>

        <section className="bd-sec" aria-label="Yours">
          <h2 className="bd-h">Yours<span className="n">{mine.length + lines.length}</span></h2>
          {mine.length || lines.length ? (
            <ul className="bd-mine">
              {mine.map((p) => {
                const b = sel.board(s, p.task!.boardId)!;
                const col = b.columns.find((c) => c.id === p.task!.col);
                const due = fmtDue(p.task!.due);
                const todo = sel.todo(s, p.id);
                const pic = face(p, sel.directions(s, p.id).map((d) => d.images[0]));
                return (
                  <li key={p.id}>
                    <Link to={routes.doc(p.id)} className="bd-row">
                      <span className="bd-thumb" style={pic ? ({ backgroundImage: `url(${pic})` } as CSSProperties) : undefined} aria-hidden="true">{pic ? null : <NavIcon name="projects" size={15} />}</span>
                      <b className="ellipsis">{p.title}</b>
                      <span className="bd-row-where ellipsis">{b.name} · {col?.name}{todo.all ? ` · ${todo.done} of ${todo.all} done` : ''}</span>
                      {due ? <span className={`bd-due${due.late ? ' late' : due.soon ? ' soon' : ''}`}>{due.label}</span> : <span />}
                    </Link>
                  </li>
                );
              })}
              {lines.map((n) => {
                const due = fmtDue(n.block.due);
                return (
                  <li key={n.block.id}>
                    <div className="bd-row bd-row-line">
                      <button type="button" className="bd-check" role="checkbox" aria-checked={!!n.block.done} aria-label={`Done: ${docText(n.block.html)}`} onClick={() => actions.toggleTask(n.project.id, n.block.id)} />
                      <Link to={routes.doc(n.project.id, n.block.id)} className="bd-row-t ellipsis">{docText(n.block.html)}</Link>
                      <span className="bd-row-where ellipsis">A line in {n.project.title}</span>
                      {due ? <span className={`bd-due${due.late ? ' late' : due.soon ? ' soon' : ''}`}>{due.label}</span> : <span />}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="bd-none">Nothing is waiting on you. A task given to you on any board shows up here.</p>}
        </section>
      </div>
      <NameBoard open={naming} onClose={() => setNaming(false)} />
    </div>
  );
}

function BoardTile({ board: b }: { board: Board }) {
  const s = useAppState();
  const cards = sel.cards(s, b.id);
  const people = [...new Set(cards.map((p) => p.task!.assigneeId).filter((x): x is string => !!x))];
  return (
    <Link to={routes.tasks(b.id)} className="bd-btile">
      <span className="bd-btile-cols" aria-hidden="true">
        {b.columns.map((c) => {
          const n = cards.filter((p) => p.task!.col === c.id).length;
          return <span key={c.id} className="bd-btile-col">{Array.from({ length: Math.min(n, 5) }, (_, i) => <i key={i} className={c.done ? 'done' : ''} />)}</span>;
        })}
      </span>
      <b className="ellipsis">{b.name}</b>
      <span className="bd-btile-m">
        <span>{cards.length} {cards.length === 1 ? 'task' : 'tasks'}</span>
        <span className="bd-btile-p">{people.slice(0, 4).map((id) => <Avatar key={id} person={sel.person(s, id)} size="xs" />)}</span>
      </span>
    </Link>
  );
}

export function NameBoard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  useEffect(() => { if (open) setName(''); }, [open]);
  const create = () => {
    const id = actions.createBoard(name.trim() || 'New board');
    onClose();
    navigate(routes.tasks(id));
  };
  return (
    <Dialog open={open} onClose={onClose} title="New board" width={420} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" onClick={create}>Create board</button></>}>
      <label className="field">
        <span className="label">Name</span>
        <input className="input" autoFocus value={name} placeholder="Spring campaign" maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') create(); }} />
      </label>
      <p className="bd-dlg-p">It starts with three columns: To do, Doing and Done. Every task on it is a project, with its own Doc, Canvas and Editor.</p>
    </Dialog>
  );
}

/* ====================================================================================================
   /tasks/:id: one board
   ==================================================================================================== */

export function BoardScreen({ id }: { id: string }) {
  const s = useAppState();
  const board = sel.board(s, id);
  const people = team(s.people);
  const [who, setWho] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [colName, setColName] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: string; index: number } | null>(null);
  const [form, setForm] = useState(false);
  const all = useMemo(() => (board ? sel.cards(s, board.id) : []), [s.projects, board?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setWho(null); setAdding(null); }, [id]);

  if (!board || board.workspaceId !== s.workspaceId) {
    return <div className="page"><div className="page-in"><div className="empty"><b>This board is gone.</b><span>It was deleted, or it belongs to another team.</span><button className="btn" onClick={() => navigate(routes.tasks())}>All tasks</button></div></div></div>;
  }

  const assignees = [...new Set(all.map((p) => p.task!.assigneeId).filter((x): x is string => !!x))];
  const shown = who ? all.filter((p) => p.task!.assigneeId === who) : all;

  const remove = () => {
    const d = actions.deleteBoard(board.id);
    navigate(routes.tasks(), { replace: true });
    if (d) toast(`Deleted ${board.name}. Its tasks are still projects.`, { action: { label: 'Undo', run: () => { actions.restoreBoard(d); navigate(routes.tasks(d.board.id)); } }, ms: 7000 });
  };

  /* ---------- dragging a card: the line shows where it will land ---------- */
  const isTask = (e: DragEvent) => [...e.dataTransfer.types].includes(DRAG);
  const indexAt = (list: HTMLElement, y: number) => {
    const cards = [...list.querySelectorAll<HTMLElement>('[data-card]')].filter((el) => el.dataset.card !== drag);
    const i = cards.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; });
    return i < 0 ? cards.length : i;
  };
  const colDrop = (col: BoardColumn) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!isTask(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const index = indexAt(e.currentTarget, e.clientY);
      setOver((o) => (o && o.col === col.id && o.index === index ? o : { col: col.id, index }));
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o?.col === col.id ? null : o)); },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!isTask(e)) return;
      e.preventDefault();
      const pid = e.dataTransfer.getData(DRAG);
      const index = indexAt(e.currentTarget, e.clientY);
      setOver(null); setDrag(null);
      const p = sel.project(getState(), pid);
      if (!p?.task) return;
      const from = p.task.col;
      // with a person filtered, the place among the cards on screen is the place among all of that column's cards
      const visible = shown.filter((x) => x.task!.col === col.id && x.id !== pid);
      const before = visible[index];
      const others = all.filter((x) => x.task!.col === col.id && x.id !== pid);
      const at = before ? others.findIndex((x) => x.id === before.id) : others.length;
      actions.moveTask(pid, board.id, col.id, at);
      if (from !== col.id && col.done) toast(`${p.title} is done`, { action: { label: 'Undo', run: () => actions.moveTask(pid, board.id, from) } });
    },
  });

  return (
    <div className="page bd-page bd-board">
      <header className="bd-top">
        <Link to={routes.tasks()} className="bd-crumb">Tasks</Link>
        <span className="bd-slash" aria-hidden="true">/</span>
        {renaming ? (
          <input
            className="bd-title-in" defaultValue={board.name} maxLength={60} aria-label="Name of this board" autoFocus spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => { actions.renameBoard(board.id, e.currentTarget.value); setRenaming(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setRenaming(false); } }}
          />
        ) : <h1 className="bd-title bd-title-b ellipsis" onDoubleClick={() => setRenaming(true)} title="Double-click to rename">{board.name}</h1>}
        <Menu
          width={210}
          items={[
            { label: 'Rename', icon: 'text', onSelect: () => setRenaming(true) },
            { label: 'Add a column', icon: 'plus', onSelect: () => setColName(actions.addColumn(board.id, 'New column')) },
            'sep',
            { label: 'Delete board', icon: 'trash', danger: true, onSelect: remove },
          ]}
          trigger={(p) => <button type="button" className="ib sm" aria-label={`More for ${board.name}`} title="More" {...p}><Icon name="more" /></button>}
        />
        <span className="spacer" />
        {assignees.length > 1 ? (
          <div className="bd-people" role="group" aria-label="Show one person's tasks">
            {assignees.map((pid) => {
              const x = sel.person(s, pid);
              return (
                <button key={pid} type="button" className="bd-person" aria-pressed={who === pid} onClick={() => setWho(who === pid ? null : pid)} title={who === pid ? 'Show everyone' : `Only ${x.short}’s tasks`} aria-label={`Only ${x.short}’s tasks`}>
                  <Avatar person={x} size="sm" />
                </button>
              );
            })}
          </div>
        ) : null}
        <button type="button" className="btn sm ink" onClick={() => setForm(true)}><Icon name="plus" />New task</button>
      </header>

      <div className={`bd-cols${drag ? ' is-dragging' : ''}`}>
        {board.columns.map((col) => {
          const cards = shown.filter((p) => p.task!.col === col.id);
          const line = over?.col === col.id ? over.index : -1;
          const rest = cards.filter((p) => p.id !== drag);
          return (
            <section key={col.id} className={`bd-col${over?.col === col.id ? ' is-over' : ''}`} aria-label={col.name} data-col={col.id}>
              <header className="bd-col-h">
                {colName === col.id ? (
                  <input
                    className="bd-col-in" defaultValue={col.name} maxLength={40} aria-label="Name of this column" autoFocus spellCheck={false}
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={(e) => { actions.renameColumn(board.id, col.id, e.currentTarget.value); setColName(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setColName(null); } }}
                  />
                ) : <h2 onDoubleClick={() => setColName(col.id)} title="Double-click to rename">{col.name}</h2>}
                <span className="n">{cards.length}</span>
                <span className="spacer" />
                <button type="button" className="ib sm bd-col-b" onClick={() => setAdding(col.id)} aria-label={`New task in ${col.name}`} title={`New task in ${col.name}`}><Icon name="plus" /></button>
                <Menu
                  align="end"
                  width={220}
                  items={[
                    { label: 'Rename', icon: 'text', onSelect: () => setColName(col.id) },
                    ...(board.columns.length > 1 ? ['sep' as const, { label: 'Delete column', icon: 'trash', danger: true, hint: cards.length ? 'Tasks move left' : undefined, onSelect: () => actions.removeColumn(board.id, col.id) }] : []),
                  ]}
                  trigger={(p) => <button type="button" className="ib sm bd-col-b" aria-label={`More for ${col.name}`} title="More" {...p}><Icon name="more" /></button>}
                />
              </header>
              <div className="bd-list" {...colDrop(col)}>
                {cards.map((p) => {
                  const i = rest.indexOf(p);
                  return (
                    <div key={p.id} className="bd-slot">
                      {line >= 0 && i === line ? <i className="bd-drop" aria-hidden="true" /> : null}
                      <Card project={p} board={board} people={people} dragging={drag === p.id} onDrag={setDrag} />
                    </div>
                  );
                })}
                {line >= 0 && line >= rest.length ? <i className="bd-drop" aria-hidden="true" /> : null}
                {adding === col.id ? (
                  <NewTask board={board} col={col} people={people} onClose={() => setAdding(null)} />
                ) : (
                  <button type="button" className="bd-add" onClick={() => setAdding(col.id)}><Icon name="plus" size={15} />New task</button>
                )}
              </div>
            </section>
          );
        })}
        <button type="button" className="ib sm bd-addcol" onClick={() => setColName(actions.addColumn(board.id, 'New column'))} aria-label="Add a column" title="Add a column"><Icon name="plus" /></button>
      </div>
      <NewTaskDialog board={board} people={people} open={form} onClose={() => setForm(false)} />
    </div>
  );
}

/** A new task with what whoever takes it needs to begin: the brief, who has it, the day, the shape of the video.
    The brief becomes the first lines of the task's page. */
function NewTaskDialog({ board, people, open, onClose }: { board: Board; people: Person[]; open: boolean; onClose: () => void }) {
  const s = useAppState();
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [who, setWho] = useState<string | undefined>();
  const [due, setDue] = useState<string | undefined>();
  const [aspect, setAspect] = useState<Aspect>('9:16');
  useEffect(() => { if (open) { setTitle(''); setBrief(''); setWho(undefined); setDue(undefined); setAspect('9:16'); } }, [open]);
  // a name and a day written in the title count too
  const read = readTask(title, people);
  const assigneeId = who ?? read.assigneeId;
  const day = due ?? read.due;
  const can = !!read.title.trim();
  const create = (go: boolean) => {
    if (!can) return;
    const id = actions.createTask(board.id, board.columns[0].id, { title: read.title, brief, assigneeId, due: day, aspect });
    onClose();
    if (!id) return;
    if (go) navigate(routes.doc(id));
    else toast(`${read.title} is in ${board.columns[0].name}`, { action: { label: 'Open its brief', run: () => navigate(routes.doc(id)) } });
  };
  const days: [string, string][] = [['Today', dayFromNow(0)], ['Tomorrow', dayFromNow(1)], ['In a week', dayFromNow(7)]];
  const other = day && !days.some(([, d]) => d === day) ? fmtDue(day)?.label : null;
  return (
    <Dialog
      open={open} onClose={onClose} title="New task" width={540}
      footer={<>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn line" disabled={!can} onClick={() => create(true)}>Create and open</button>
        <button type="button" className="btn pri" disabled={!can} onClick={() => create(false)}>Create task</button>
      </>}
    >
      <div className="bd-form" onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); create(false); } }}>
        <label className="field">
          <span className="label">The video</span>
          <input className="input" autoFocus value={title} maxLength={90} placeholder="Spring savings: 15-second teaser" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Brief</span>
          <textarea className="textarea" rows={4} value={brief} placeholder="What it is for, who it speaks to, what must be in it." onChange={(e) => setBrief(e.target.value)} />
        </label>
        <div className="bd-form-row">
          <div className="field">
            <span className="label">Who has it</span>
            <div className="bd-pick" role="group" aria-label="Who has it">
              {people.map((x) => (
                <button key={x.id} type="button" className="bd-pick-b" aria-pressed={assigneeId === x.id} onClick={() => setWho(assigneeId === x.id ? undefined : x.id)} title={x.name}>
                  <Avatar person={x} size="xs" /><span>{x.id === s.viewer.personId ? 'You' : x.short}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="bd-form-row two">
          <div className="field">
            <span className="label">Due</span>
            <div className="bd-pick" role="group" aria-label="Due">
              {days.map(([label, d]) => <button key={d} type="button" className="bd-pick-b" aria-pressed={day === d} onClick={() => setDue(day === d ? undefined : d)}>{label}</button>)}
              {other ? <button type="button" className="bd-pick-b" aria-pressed onClick={() => { setDue(undefined); setTitle(read.title); }}>{other}</button> : null}
            </div>
          </div>
          <div className="field">
            <span className="label">Shape</span>
            <Segmented size="sm" label="Shape of the video" value={aspect} onChange={setAspect} options={[{ value: '9:16', label: '9:16' }, { value: '16:9', label: '16:9' }, { value: '1:1', label: '1:1' }, { value: '4:5', label: '4:5' }]} />
          </div>
        </div>
        <p className="bd-dlg-p">A task is a project. The brief goes on its page, and its Canvas and Editor are where the work happens.</p>
      </div>
    </Dialog>
  );
}

function Card({ project: p, board, people, dragging, onDrag }: { project: Project; board: Board; people: Person[]; dragging: boolean; onDrag: (id: string | null) => void }) {
  const s = useAppState();
  const t = p.task!;
  const who = t.assigneeId ? sel.person(s, t.assigneeId) : undefined;
  const due = fmtDue(t.due);
  const todo = sel.todo(s, p.id);
  const open = sel.openNotes(s, p.id).length;
  const v = sel.latest(s, p.id);
  const pic = face(p, sel.directions(s, p.id).map((d) => d.images[0]));
  const done = !!board.columns.find((c) => c.id === t.col)?.done;
  const days: [string, string | undefined][] = [['Today', dayFromNow(0)], ['Tomorrow', dayFromNow(1)], ['In a week', dayFromNow(7)], ['No date', undefined]];
  return (
    <article
      className={`bd-card${dragging ? ' is-drag' : ''}${done ? ' is-done' : ''}`}
      data-card={p.id}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG, p.id); e.dataTransfer.setData('text/plain', p.title); e.dataTransfer.effectAllowed = 'move'; window.setTimeout(() => onDrag(p.id), 0); }}
      onDragEnd={() => onDrag(null)}
    >
      <Link to={routes.doc(p.id)} className="bd-card-a" draggable={false} aria-label={`${p.title}. Open its brief`}>
        <span className="bd-thumb" style={pic ? ({ backgroundImage: `url(${pic})` } as CSSProperties) : undefined} aria-hidden="true">{pic ? null : <NavIcon name="projects" size={15} />}</span>
        <span className="bd-card-t">
          <b>{p.title}</b>
          <span className="bd-card-s">{v ? `v${v.n}` : 'No cut yet'}{open ? ` · ${open} open ${open === 1 ? 'comment' : 'comments'}` : ''}</span>
        </span>
      </Link>
      <footer className="bd-card-f">
        <Menu
          width={220}
          items={[
            { header: 'Who has it' },
            ...people.map((x) => ({ label: x.id === s.viewer.personId ? `${x.short} (you)` : x.short, hint: x.title, checked: t.assigneeId === x.id, onSelect: () => actions.setTask(p.id, { assigneeId: x.id }) })),
            ...(t.assigneeId ? ['sep' as const, { label: 'Nobody yet', onSelect: () => actions.setTask(p.id, { assigneeId: undefined }) }] : []),
          ]}
          trigger={(m) => (
            <button type="button" className="bd-who" {...m} aria-label={who ? `${who.short} has it. Change` : 'Give it to someone'} title={who ? `${who.name} has it` : 'Give it to someone'}>
              {who ? <><Avatar person={who} size="xs" /><span>{who.id === s.viewer.personId ? 'You' : who.short}</span></> : <><span className="bd-nobody" aria-hidden="true"><Icon name="user" size={12} /></span><span>Assign</span></>}
            </button>
          )}
        />
        <Menu
          width={180}
          items={[{ header: 'Due' }, ...days.map(([label, day]) => ({ label, checked: (t.due ?? undefined) === day, onSelect: () => actions.setTask(p.id, { due: day }) }))]}
          trigger={(m) => (
            <button type="button" className={`bd-due as-b${due?.late && !done ? ' late' : due?.soon && !done ? ' soon' : ''}${due ? '' : ' none'}`} {...m} aria-label={due ? `Due ${due.label}. Change` : 'Set a day'} title={due ? `Due ${due.label}` : 'Set a day'}>
              <Icon name="calendar" size={12} />{due ? <span>{due.label}</span> : null}
            </button>
          )}
        />
        <span className="spacer" />
        {todo.all ? <span className={`bd-todo${todo.done === todo.all ? ' all' : ''}`} title={`${todo.done} of ${todo.all} to-dos on its page are done`}><Icon name="check" size={12} />{todo.done}/{todo.all}</span> : null}
        <Menu
          align="end"
          width={220}
          items={[
            { label: 'Open the Doc', icon: 'doc', onSelect: () => navigate(routes.doc(p.id)) },
            { label: 'Open the Canvas', icon: 'frame', onSelect: () => navigate(routes.canvas(p.id)) },
            { label: 'Open the Editor', icon: 'film', onSelect: () => navigate(routes.project(p.id)) },
            'sep', { header: 'Move to' },
            ...board.columns.map((c) => ({ label: c.name, checked: c.id === t.col, onSelect: () => actions.moveTask(p.id, board.id, c.id) })),
            'sep',
            { label: 'Take off the board', icon: 'minus', onSelect: () => { const was = actions.removeTask(p.id); toast(`${p.title} is off the board. It is still a project.`, { action: { label: 'Undo', run: () => { if (was) { actions.moveTask(p.id, was.boardId, was.col, was.order); actions.setTask(p.id, { assigneeId: was.assigneeId, due: was.due }); } } } }); } },
          ]}
          trigger={(m) => <button type="button" className="ib sm bd-card-more" {...m} aria-label={`More for ${p.title}`} title="More"><Icon name="more" /></button>}
        />
      </footer>
    </article>
  );
}

/** A new task, written where it will sit. A name and a day in the sentence become who has it and when. */
function NewTask({ board, col, people, onClose }: { board: Board; col: BoardColumn; people: Person[]; onClose: () => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => { ref.current?.focus(); box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const read = readTask(text, people);
  const who = read.assigneeId ? people.find((x) => x.id === read.assigneeId) : undefined;
  const due = fmtDue(read.due);
  const add = () => {
    if (!read.title.trim()) { onClose(); return; }
    actions.createTask(board.id, col.id, read);
    setText('');
    ref.current?.focus();
  };
  return (
    <form ref={box} className="bd-new" onSubmit={(e) => { e.preventDefault(); add(); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !text.trim()) onClose(); }}>
      <textarea
        ref={ref} rows={2} value={text} placeholder="Name the video. @someone and a day if you like." aria-label={`New task in ${col.name}`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
      />
      <div className="bd-new-f">
        {who ? <span className="bd-new-chip"><Avatar person={who} size="xs" />{who.short}</span> : null}
        {due ? <span className="bd-new-chip"><Icon name="calendar" size={12} />{due.label}</span> : null}
        <span className="spacer" />
        <button type="button" className="btn xs ghost" onClick={onClose}>Done</button>
        <button type="submit" className="btn xs ink" disabled={!read.title.trim()}>Add</button>
      </div>
    </form>
  );
}

/* ====================================================================================================
   inside a project: where it stands as a task
   ==================================================================================================== */

/** The chip beside a project's name when the project is a task: its column, one click from another. */
export function TaskChip({ project: p }: { project: Project }) {
  const s = useAppState();
  const board = sel.board(s, p.task?.boardId);
  if (!p.task || !board) return null;
  const col = board.columns.find((c) => c.id === p.task!.col);
  return (
    <Menu
      width={230}
      items={[
        { header: board.name },
        ...board.columns.map((c) => ({ label: c.name, checked: c.id === p.task!.col, onSelect: () => actions.moveTask(p.id, board.id, c.id) })),
        'sep',
        { label: 'Open the board', icon: 'board', onSelect: () => navigate(routes.tasks(board.id)) },
      ]}
      trigger={(m) => (
        <button type="button" className={`ptb-ver bd-chip${col?.done ? ' is-done' : ''}`} {...m} aria-label={`A task on ${board.name}: ${col?.name}. Change`} title={`A task on ${board.name}`}>
          <Icon name="board" size={14} /><span>{col?.name ?? 'Task'}</span><Icon name="chevronDown" size={12} />
        </button>
      )}
    />
  );
}
