/* A project's conversations with AVA. A project starts with one (the thread keyed by the project's id, where the
   team talks too); "New chat" starts another, and each is named by its first line. Which one is open is kept per
   project (State.chatAt), so everything that speaks to "the project's chat" speaks in the one on screen. */
import { sel } from '@/data/store';
import type { State } from '@/data/types';
import { titleFrom } from '@/screens/home/intents';

export interface ChatRow {
  /** '' is the project's first conversation */
  id: string;
  title: string;
  /** when it was last spoken in */
  at: string;
  /** nobody has said anything in it yet */
  empty: boolean;
  on: boolean;
}

/** what a line points at ("@[Name]") reads as its name */
const REF = /[@/]\[([^\]]+)\]/g;

/** The conversations of a project, the one spoken in last first. One that is empty is only listed while it is open. */
export function projectChats(s: State, projectId: string): ChatRow[] {
  const p = sel.project(s, projectId);
  if (!p) return [];
  const cur = p.chats?.some((c) => c.id === s.chatAt?.[p.id]) ? s.chatAt![p.id] : '';
  const row = (id: string, createdAt: string): ChatRow => {
    const msgs = s.ava[id ? `${p.id}/${id}` : p.id] ?? [];
    const first = msgs.find((m) => m.role === 'user' && m.text.trim());
    return {
      id,
      title: first ? titleFrom(first.text.replace(REF, '$1'), 'Chat') : 'New chat',
      at: msgs[msgs.length - 1]?.createdAt ?? createdAt,
      empty: !msgs.length,
      on: id === cur,
    };
  };
  return [row('', p.createdAt), ...(p.chats ?? []).map((c) => row(c.id, c.createdAt))]
    .filter((r) => !r.empty || r.on)
    .sort((a, b) => b.at.localeCompare(a.at));
}
