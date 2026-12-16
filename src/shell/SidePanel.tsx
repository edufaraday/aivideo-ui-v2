/* The project's side panel: the column on the right, under the project's bar. Two faces, named by two words at
   its head: Chat (the people on the project and AVA, in one thread) and Notes (what was said about the video on
   screen, moment by moment). Notes is only there while a video is: the Editor draws its notes into this panel,
   so the stage beside it stays the video and nothing else. ⌘J opens and closes it. */
import { useCallback, useEffect } from 'react';
import { sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { Chat, chatPeople } from '@/ava/Chat';
import { side, useSide } from './side';
import './side.css';

export function SidePanel({ projectId }: { projectId: string }) {
  const s = useAppState();
  const st = useSide();
  const people = chatPeople(s, projectId);
  const host = useCallback((el: HTMLDivElement | null) => side.setHost(el), []);
  useEffect(() => () => side.setHost(null), []);
  if (!st.open) return null;
  const tab = st.tab;
  const names = [...people.map((x) => x.short), 'AVA'];
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return (
    <aside className="side" aria-label={st.notes ? 'Chat and notes' : 'Chat'} data-tab={tab}>
      <header className="side-h">
        <div className="side-tabs" role="tablist" aria-label="Panel">
          <button type="button" role="tab" id="side-t-chat" aria-selected={tab === 'chat'} aria-controls="side-chat" className={`side-word${tab === 'chat' ? ' is-on' : ''}`} onClick={() => side.setTab('chat')}>Chat</button>
          {st.notes ? (
            <button type="button" role="tab" id="side-t-notes" aria-selected={tab === 'notes'} aria-controls="side-notes" className={`side-word${tab === 'notes' ? ' is-on' : ''}`} onClick={() => side.setTab('notes')}>
              Notes{st.count ? <span className="side-n" aria-label={`${st.count} open`}>{st.count}</span> : null}
            </button>
          ) : null}
        </div>
        <span className="spacer" />
        {tab === 'chat' ? (
          <span className="side-faces" title={`${who} ${names.length > 1 ? 'are' : 'is'} in this chat`} aria-label={`In this chat: ${who}`}>
            {people.slice(0, 3).map((x) => <Avatar key={x.id} person={x} size="sm" />)}
            <span className="side-face-ava"><AvaGlyph size={13} /></span>
          </span>
        ) : null}
        <button type="button" className="ib sm side-x" onClick={() => side.setOpen(false)} aria-label="Close the panel" title="Close  ⌘J">
          <Icon name="close" />
        </button>
      </header>
      <div className="side-pane" id="side-chat" role="tabpanel" aria-labelledby="side-t-chat" hidden={tab !== 'chat'}>
        <Chat projectId={sel.project(s, projectId)?.id} />
      </div>
      {/* the Editor draws the video's notes here (VideoView) */}
      <div className="side-pane side-notes" id="side-notes" role="tabpanel" aria-labelledby="side-t-notes" ref={host} hidden={tab !== 'notes'} />
    </aside>
  );
}

/** The button in the project's bar that opens and closes the panel. */
export function SideToggle() {
  const st = useSide();
  return (
    <button
      type="button"
      className="ib side-toggle"
      aria-pressed={st.open}
      aria-label={st.open ? 'Close chat and notes' : 'Open chat and notes'}
      title={'Chat and notes  ⌘J'}
      onClick={() => side.toggle()}
    >
      <Icon name="panel" />
      {!st.open && st.notes && st.count ? <i className="side-dot" aria-hidden="true" /> : null}
    </button>
  );
}
