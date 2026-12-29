/* The project's side panel: the column on the right, under the project's bar. It holds one thing at a time.
   - The conversation with AVA: AVA's mark in the project's bar (⌘J) brings it. A project can hold several; the
     one on screen is named at the panel's head, which is also the way to the others and to a new one.
   - The comments of the cut on screen: the pencil in the Editor brings them, and with them the picture takes the
     pencil. They go with the pencil, with Esc, or when AVA's mark is pressed, and the conversation that was there
     before them comes back.
   Nothing at the head chooses between the two: each has its own door, where its work is done. */
import { useCallback, useEffect } from 'react';
import { actions, fmtAgo, sel, useAppState } from '@/data/store';
import { navigate, routes, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { Chat } from '@/ava/Chat';
import { projectChats } from '@/ava/chats';
import { placeNow } from '@/ava/engine';
import { NewChatGlyph } from '@/ava/glyphs';
import { side, useSide } from './side';
import './side.css';

export function SidePanel({ projectId }: { projectId: string }) {
  const s = useAppState();
  const st = useSide();
  const host = useCallback((el: HTMLDivElement | null) => side.setHost(el), []);
  useEffect(() => () => side.setHost(null), []);
  if (!st.open) return null;
  const p = sel.project(s, projectId);
  return (
    <aside className="side" aria-label={st.tab === 'notes' ? 'Comments' : 'AVA'} data-tab={st.tab}>
      {st.tab === 'chat' && p ? <ChatHead projectId={p.id} /> : null}
      <div className="side-pane" id="side-chat" hidden={st.tab !== 'chat'}>
        <Chat projectId={p?.id} />
      </div>
      {/* the Editor draws the cut's comments here */}
      <div className="side-pane side-notes" id="side-notes" ref={host} hidden={st.tab !== 'notes'} />
    </aside>
  );
}

/** The conversation on screen, by its first line. With more than one it opens the list of them; the mark beside
    it starts a new one. */
export function ChatHead({ projectId }: { projectId: string }) {
  const s = useAppState();
  const rows = projectChats(s, projectId);
  const cur = rows.find((r) => r.on);
  return (
    <header className="side-h side-ch">
      {rows.length > 1 ? (
        <Menu
          width={300}
          items={rows.map((r) => ({ label: r.title, hint: r.on ? undefined : fmtAgo(r.at), checked: r.on, onSelect: () => actions.openChat(projectId, r.id) }))}
          trigger={(t) => (
            <button type="button" className="side-word is-on side-pick" {...t} aria-label={`${cur?.title ?? 'Chat'}. Choose another chat`}>
              <span className="ellipsis">{cur?.title}</span><Icon name="chevronDown" size={13} />
            </button>
          )}
        />
      ) : <h2 className="side-word is-on ellipsis">{cur?.title}</h2>}
      <span className="spacer" />
      <button type="button" className="ib sm" onClick={() => actions.newChat(projectId)} disabled={!cur || cur.empty} aria-label="New chat" title="New chat"><NewChatGlyph /></button>
    </header>
  );
}

/** The button in the project's bar that brings the conversation and puts it away: AVA's own mark. */
export function SideToggle() {
  const st = useSide();
  const on = st.open && st.tab === 'chat';
  return (
    <button
      type="button"
      className="ib side-toggle"
      aria-pressed={on}
      aria-label={on ? 'Close AVA' : 'Open AVA'}
      title={'AVA  ⌘J'}
      onClick={() => side.toggle()}
    >
      <NavIcon name="ava" active={on} />
    </button>
  );
}

/* ---------- AVA beside a page that is not a project (Projects, the Library, Tasks) ----------
   The same column, holding a conversation that needs no project. AVA knows the place it is asked from: in a Library
   folder, "organize this" means that folder. What is said is kept as a conversation (the Chats list in the
   navigation), and it opens as a page of its own with one click. */
export function AvaSide() {
  const s = useAppState();
  const st = useSide();
  useLocation();
  if (!st.free) return null;
  const found = sel.talk(s, st.talk);
  // a conversation that became a project belongs to that project now: the panel starts a new one
  const talk = found && !found.projectId ? found : undefined;
  const place = placeNow(s);
  const recent = sel.talks(s).filter((t) => !t.projectId).slice(0, 8);
  const where = place?.kind === 'library' ? sel.libraryById(s, place.id)?.name : place?.kind === 'board' ? s.boards.find((b) => b.id === place.id)?.name : undefined;
  return (
    <aside className="side side-free" aria-label="AVA">
      <header className="side-h">
        <h2 className="side-word is-on ellipsis" title={talk?.title}>{talk?.title ?? 'New chat'}</h2>
        <span className="spacer" />
        {recent.length ? (
          <Menu
            align="end"
            width={264}
            items={[...recent.map((t) => ({ label: t.title, checked: t.id === talk?.id, onSelect: () => side.setTalk(t.id) }))]}
            trigger={(p) => <button type="button" className="ib sm" aria-label="Earlier chats" title="Earlier chats" {...p}><Icon name="history" /></button>}
          />
        ) : null}
        <button type="button" className="ib sm" onClick={() => side.setTalk(null)} disabled={!talk} aria-label="New chat" title="New chat"><NewChatGlyph /></button>
        {talk ? <button type="button" className="ib sm" onClick={() => navigate(routes.talk(talk.id))} aria-label="Open this chat as a page" title="Open as a page"><Icon name="expand" /></button> : null}
        <button type="button" className="ib sm" onClick={() => side.setFree(false)} aria-label="Close AVA" title={'Close  ⌘J'}><Icon name="close" /></button>
      </header>
      <div className="side-pane"><Chat talkId={talk?.id ?? null} place={place} onTalk={side.setTalk} autoFocus /></div>
    </aside>
  );
}

/** The way to AVA from a page that is not a project: its mark, resting in the corner. */
export function AvaFloat() {
  const st = useSide();
  if (st.free) return null;
  return (
    <button type="button" className="ava-float" onClick={() => side.setFree(true)} aria-label="Ask AVA" title={'Ask AVA  ⌘J'}>
      <NavIcon name="ava" active size={20} />
      <span>Ask AVA</span>
    </button>
  );
}
