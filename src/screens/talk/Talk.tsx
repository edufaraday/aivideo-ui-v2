/* A conversation with AVA that is not a project (prefix talk-).

   You can talk to AVA without deciding anything first: ask about the ad account, how the team is doing, or have it
   put a Library folder in order. What is said is kept, listed under Chats in the navigation, and picked up again
   from where it stopped.

   A conversation is a project that has not grown a workspace yet. When it turns into something to make, one press
   ("Make it a project") gives it a Doc, a Canvas and an Editor: the same conversation goes on in the project's chat,
   and the brief AVA drafted is on the project's page. Nothing is copied and nothing is left behind. */
import { useEffect, useRef, useState } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import { navigate, routes, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { Chat } from '@/ava/Chat';
import { promoteTalk } from '@/ava/engine';
import { isPhone, side } from '@/shell/side';
import { ContextRing, TalkPanel, useMemory } from './Panel';
import { Start } from './Start';
import './talk.css';

/** A conversation becomes a project, and you are taken to its page with the conversation beside it. */
export function makeProject(talkId: string) {
  const pid = promoteTalk(talkId);
  if (!pid) return;
  if (!isPhone()) side.show('chat');
  navigate(routes.project(pid), { replace: true });
  const p = sel.project(getState(), pid);
  toast(`“${p?.title ?? 'This'}” is a project now. The conversation came along.`);
}

export function TalkScreen({ id }: { id: string }) {
  const s = useAppState();
  const { query } = useLocation();
  const fresh = id === 'new';
  const talk = fresh ? undefined : sel.talk(s, id);
  const [renaming, setRenaming] = useState(false);
  const msgs = talk ? sel.avaThread(s, talk.id) : [];
  const became = talk?.projectId && sel.project(s, talk.projectId) ? talk.projectId : undefined;
  const make = query.get('make') === 'project';

  /* The right side: the chat's context and what came of it. It is there by itself once there is something to show,
     beside the conversation where there is room, over it where there is not, and from below on a phone. Hidden, it
     leaves nothing behind: the ring in the bar brings it back. */
  const memory = useMemory(s, talk, msgs);
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'side' | 'over' | 'sheet'>('side');
  const [pref, setPref] = useState(() => { try { return localStorage.getItem('aiv.talk.panel') !== 'folded'; } catch { return true; } });
  const [want, setWant] = useState<boolean | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => { const w = el.clientWidth; setMode(w <= 620 ? 'sheet' : w < 1040 ? 'over' : 'side'); };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [talk?.id, became]);
  useEffect(() => { setWant(null); }, [talk?.id, mode]);
  const open = !!talk && msgs.length > 0 && (want ?? (mode === 'side' && memory.has && pref));
  const fold = (to: boolean) => {
    setWant(to);
    if (mode === 'side' && memory.has) { setPref(to); try { localStorage.setItem('aiv.talk.panel', to ? 'open' : 'folded'); } catch { /* private mode */ } }
  };
  useEffect(() => {
    if (!open || mode === 'side') return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.scrim, [role="dialog"]')) setWant(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, mode]);

  // a conversation that became a project is that project: its link leads there
  useEffect(() => {
    if (became) { if (!isPhone()) side.show('chat'); navigate(routes.project(became), { replace: true }); }
    else if (talk && make) makeProject(talk.id);
  }, [became, make, talk?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!fresh && !talk) {
    return (
      <div className="page"><div className="page-in"><div className="empty"><b>This chat is gone.</b><span>It was deleted, or it belongs to someone else.</span><button className="btn" onClick={() => navigate('/')}>Go home</button></div></div></div>
    );
  }
  if (became) return <div className="page talk" aria-busy="true" />;

  const place = talk?.place;
  const lib = place?.kind === 'library' ? sel.libraryById(s, place.id) : undefined;
  const board = place?.kind === 'board' ? s.boards.find((b) => b.id === place.id) : undefined;
  const remove = () => {
    if (!talk) return;
    const d = actions.deleteTalk(talk.id);
    if (side.get().talk === talk.id) side.setTalk(null);
    navigate('/', { replace: true });
    if (d) toast(`Deleted “${talk.title}”`, { action: { label: 'Undo', run: () => { actions.restoreTalk(d); navigate(routes.talk(d.talk.id)); } } });
  };

  return (
    <div className="page talk" ref={root}>
      <header className="talk-bar">
        <span className="talk-mark" aria-hidden="true"><NavIcon name="ava" active size={17} /></span>
        {talk && renaming ? (
          <input
            className="talk-title-in" defaultValue={talk.title} maxLength={80} aria-label="Name of this chat" autoFocus spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => { actions.renameTalk(talk.id, e.currentTarget.value); setRenaming(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setRenaming(false); } }}
          />
        ) : (
          <h1 className="talk-title ellipsis" onDoubleClick={talk ? () => setRenaming(true) : undefined} title={talk ? 'Double-click to rename' : undefined}>{talk?.title ?? 'New chat'}</h1>
        )}
        {lib ? <button type="button" className="talk-place" onClick={() => navigate(routes.library(lib.id))}><Icon name="folder" size={13} />{lib.name}</button> : null}
        {board ? <button type="button" className="talk-place" onClick={() => navigate(`/tasks/${board.id}`)}><Icon name="board" size={13} />{board.name}</button> : null}
        <span className="spacer" />
        {talk && msgs.length ? <ContextRing pct={memory.mind.pct} on={open} onClick={() => fold(!open)} /> : null}
        {talk && msgs.length ? (
          <button type="button" className="btn sm line talk-make" onClick={() => makeProject(talk.id)} title="Give this conversation a Doc, a Canvas and an Editor. The conversation comes along.">
            <NavIcon name="projects" size={16} />Make it a project
          </button>
        ) : null}
        {talk ? (
          <Menu
            align="end"
            width={200}
            items={[
              ...(msgs.length ? [{ label: 'Make it a project', icon: 'projects', onSelect: () => makeProject(talk.id) }, 'sep' as const] : []),
              { label: sel.isTalkPinned(s, talk.id) ? 'Unpin' : 'Pin', icon: 'pin', onSelect: () => actions.toggleTalkPin(talk.id) },
              { label: 'Rename', icon: 'text', onSelect: () => setRenaming(true) },
              'sep',
              { label: 'Delete chat', icon: 'trash', danger: true, onSelect: remove },
            ]}
            trigger={(p) => <button type="button" className="ib" aria-label="More for this chat" title="More" {...p}><Icon name="more" /></button>}
          />
        ) : null}
      </header>
      <div className="talk-body" data-mode={mode} data-open={open || undefined}>
        <Chat
          talkId={talk?.id ?? null} onTalk={(tid) => navigate(routes.talk(tid), { replace: true })} autoFocus
          // nothing said yet: the page holds what there is to ask or hand over (a client keeps the three plain lines)
          start={s.viewer.role === 'studio' ? (say, write) => <Start onSay={say} onWrite={write} /> : undefined}
        />
        {talk && open && mode !== 'side' ? <div className="tp-veil" onClick={() => fold(false)} aria-hidden="true" /> : null}
        {talk && open ? <TalkPanel key={talk.id} talk={talk} msgs={msgs} memory={memory} onFold={() => fold(false)} /> : null}
      </div>
    </div>
  );
}
