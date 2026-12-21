/* The project's side panel: the column on the right, under the project's bar. It has no frame of its own: the
   conversation starts at the top and the field sits at the foot. While a video is on screen the panel has a second
   face, Notes (what was said about that video, moment by moment), and only then two words stand at its head to
   choose between them. The button in the project's bar and ⌘J open and close it. */
import { useCallback, useEffect } from 'react';
import { sel, useAppState } from '@/data/store';
import { navigate, routes, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { Chat } from '@/ava/Chat';
import { placeNow } from '@/ava/engine';
import { ComposeGlyph } from '@/ava/glyphs';
import { side, useSide } from './side';
import './side.css';

export function SidePanel({ projectId }: { projectId: string }) {
  const s = useAppState();
  const st = useSide();
  const host = useCallback((el: HTMLDivElement | null) => side.setHost(el), []);
  useEffect(() => () => side.setHost(null), []);
  if (!st.open) return null;
  const tab = st.notes ? st.tab : 'chat';
  return (
    <aside className="side" aria-label={st.notes ? 'Chat and comments' : 'Chat'} data-tab={tab}>
      {st.notes ? (
        <header className="side-h">
          <div className="side-tabs" role="tablist" aria-label="Panel">
            <button type="button" role="tab" id="side-t-chat" aria-selected={tab === 'chat'} aria-controls="side-chat" className={`side-word${tab === 'chat' ? ' is-on' : ''}`} onClick={() => side.setTab('chat')}>Chat</button>
            <button type="button" role="tab" id="side-t-notes" aria-selected={tab === 'notes'} aria-controls="side-notes" className={`side-word${tab === 'notes' ? ' is-on' : ''}`} onClick={() => side.setTab('notes')}>
              Comments{st.count ? <span className="side-n" aria-label={`${st.count} open`}>{st.count}</span> : null}
            </button>
          </div>
        </header>
      ) : null}
      <div className="side-pane" id="side-chat" role="tabpanel" aria-label="Chat" hidden={tab !== 'chat'}>
        <Chat projectId={sel.project(s, projectId)?.id} />
      </div>
      {/* the Editor draws the video's notes here (VideoView) */}
      <div className="side-pane side-notes" id="side-notes" role="tabpanel" aria-labelledby="side-t-notes" ref={host} hidden={tab !== 'notes'} />
    </aside>
  );
}

/** The button in the project's bar that opens and closes the panel: AVA's own mark, since AVA is who is there. */
export function SideToggle() {
  const st = useSide();
  return (
    <button
      type="button"
      className="ib side-toggle"
      aria-pressed={st.open}
      aria-label={st.open ? 'Close AVA' : 'Open AVA'}
      title={'AVA  ⌘J'}
      onClick={() => side.toggle()}
    >
      <NavIcon name="ava" active={st.open} />
      {!st.open && st.notes && st.count ? <i className="side-dot" aria-hidden="true" /> : null}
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
            items={[{ header: 'Chats' }, ...recent.map((t) => ({ label: t.title, checked: t.id === talk?.id, onSelect: () => side.setTalk(t.id) }))]}
            trigger={(p) => <button type="button" className="ib sm" aria-label="Earlier chats" title="Earlier chats" {...p}><Icon name="history" /></button>}
          />
        ) : null}
        <button type="button" className="ib sm" onClick={() => side.setTalk(null)} disabled={!talk} aria-label="New chat" title="New chat"><ComposeGlyph /></button>
        {talk ? <button type="button" className="ib sm" onClick={() => navigate(routes.talk(talk.id))} aria-label="Open this chat as a page" title="Open as a page"><Icon name="expand" /></button> : null}
        <button type="button" className="ib sm" onClick={() => side.setFree(false)} aria-label="Close AVA" title={'Close  ⌘J'}><Icon name="close" /></button>
      </header>
      {where && !talk ? <p className="side-where"><Icon name={place?.kind === 'board' ? 'board' : 'folder'} size={13} />Asking from {where}</p> : null}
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
