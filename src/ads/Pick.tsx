/* Folders to choose from, under AVA's question (prefix adk-).

   When a request for ads does not say which videos, and no folder is on screen, AVA does not ask for a name to be
   typed: it shows the folders that hold videos, each with the first few of them, how many there are, and whether
   they already run. Pressing one answers the question, and the request that was waiting goes on with it. */
import type { AvaMessage, AvaPart, State } from '@/data/types';
import { useAppState } from '@/data/store';
import { useChat } from '@/ava/picks';
import { useRunning } from '@/ava/engine';
import { campaignOf, plural, stateOf, videosIn } from './model';
import './ads.css';

function about(s: State, libId: string): string {
  const c = campaignOf(s, libId);
  const st = c ? stateOf(c) : undefined;
  return st === 'draft' ? 'Campaign prepared' : st === 'review' ? 'In review on Meta' : st === 'live' ? 'Running on Meta' : st === 'paused' ? 'Paused on Meta' : 'Not on Meta';
}

export function FolderPick({ p, m }: { p: Extract<AvaPart, { k: 'folders' }>; m: AvaMessage }) {
  const s = useAppState();
  const { thread, onSend, studio } = useChat();
  const msgs = s.ava[thread] ?? [];
  const last = msgs[msgs.length - 1]?.id === m.id;
  const running = useRunning(thread);
  const folders = p.ids.map((id) => s.libraries.find((l) => l.id === id)).filter((l): l is NonNullable<typeof l> => !!l);
  if (!folders.length) return null;
  // the question was answered once the conversation went on: the folders stay as what was offered
  const busy = running || !studio || !last;
  return (
    <ul className={`adk${last ? '' : ' is-past'}`} aria-label="Folders with videos">
      {folders.map((l) => {
        const vids = videosIn(s, l.id);
        const parent = l.parentId ? s.libraries.find((x) => x.id === l.parentId)?.name : undefined;
        return (
          <li key={l.id}>
            <button type="button" className="adk-b" disabled={busy} onClick={() => onSend(l.name)} title={`Use the videos in ${l.name}`}>
              <span className="adk-th" aria-hidden="true">
                {vids.slice(0, 3).map((v) => <span key={v.id}>{v.images[0] ? <img src={v.images[0]} alt="" draggable={false} loading="lazy" /> : null}</span>)}
              </span>
              <span className="adk-t">
                <b>{l.name}</b>
                <small>{vids.length} {plural(vids.length, 'video')}{parent ? ` · in ${parent}` : ''}</small>
                <em>{about(s, l.id)}</em>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
