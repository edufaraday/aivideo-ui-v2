/* The project's side panel: the column on the right, under the project's bar. It has no frame of its own: the
   conversation starts at the top and the field sits at the foot. While a video is on screen the panel has a second
   face, Notes (what was said about that video, moment by moment), and only then two words stand at its head to
   choose between them. The button in the project's bar and ⌘J open and close it. */
import { useCallback, useEffect } from 'react';
import { sel, useAppState } from '@/data/store';
import { NavIcon } from '@/ui/NavIcon';
import { Chat } from '@/ava/Chat';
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
