/* The small parts every view of Context shares: the mark of where a line came from, a few signs the icon set has
   no name for, and how one change reads. */
import type { ReactNode } from 'react';
import { fmtAgo, sel } from '@/data/store';
import type { State } from '@/data/types';
import { integration } from '@/data/integrations';
import { isIntegration, type Fact, type FactOrigin } from '@/data/knowledge';
import { diffWords, type Change } from '@/data/history';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { levelName } from './model';

export const KINDS: { id: FactOrigin; name: string; icon: IconName }[] = [
  { id: 'rules', name: 'Rules', icon: 'flag' as IconName },
  { id: 'comments', name: 'Comments', icon: 'note' as IconName },
  { id: 'renders', name: 'Renders', icon: 'render' as IconName },
  { id: 'talks', name: 'Chats', icon: 'chat' as IconName },
  { id: 'docs', name: 'Documents', icon: 'doc' as IconName },
];
export const originName = (o: FactOrigin) => (isIntegration(o) ? integration(o).name : KINDS.find((k) => k.id === o)?.name ?? '');
export function Mark({ origin, size = 14 }: { origin: FactOrigin; size?: number }) {
  if (isIntegration(origin)) return <IntegrationMark id={origin} size={size} />;
  return <Icon name={KINDS.find((k) => k.id === origin)?.icon ?? ('flag' as IconName)} size={size} />;
}
/** the few signs the icon set has no name for, on the same grid and weight */
export function G({ d, size = 18 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
export const D = {
  up: 'M12 19V6M6.500 11.500 12 6l5.500 5.500M5 3.500h14',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.300l2.800 1.700',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  pause: 'M9 6v12M15 6v12',
  play: 'M8 5.500v13l10.500-6.500z',
  back: 'M4.500 9.500h9a5 5 0 0 1 0 10H9M4.500 9.500 8.500 5.500M4.500 9.500l4 4',
  drop: 'M12 15.500V4.500M7.500 9 12 4.500 16.500 9M5 19.500h14',
  pen: 'M5 19l1-4L16.500 4.500a1.800 1.800 0 0 1 2.600 0l.400.400a1.800 1.800 0 0 1 0 2.600L9 18l-4 1z',
  plug: 'M9 3.500v4M15 3.500v4M6.500 7.500h11v3.500a5.500 5.500 0 0 1-11 0zM12 16.500v4',
};
export const num = (n: number) => n.toLocaleString('en-US');
export function hit(text: string, q: string): ReactNode {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q);
  return i < 0 ? text : <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

export function sourceTitle(s: State, f: Pick<Fact, 'origin' | 'src'>): string {
  const v = sel.version(s, f.src.versionId);
  if (f.origin === 'comments') return v ? `Comment on v${v.n}` : 'Comment';
  if (f.origin === 'renders') return v ? `Render v${v.n}` : 'Render';
  if (f.origin === 'talks') return 'Conversation';
  if (f.origin === 'docs') return f.src.doc ?? 'Document';
  if (f.origin === 'rules') return 'Written here';
  return `${integration(f.origin).name}${f.src.channel ? ` ${f.src.channel}` : ''}`;
}

const VERB: Record<Change['kind'], string> = {
  added: 'added', changed: 'changed', removed: 'removed', restored: 'restored', document: 'uploaded', forgot: 'removed', connected: 'connected', disconnected: 'disconnected',
};
const FROM: Partial<Record<string, string>> = { comments: 'in a comment', renders: 'from a render', talks: 'in a conversation', docs: 'from a document' };
/** who did what, as a short line: "Laura in a comment", "Mark changed", "Eduardo gave Brand book 2026.pdf" */
export function changeLead(s: State, c: Change): { who: string; what: string } {
  const who = c.by ? sel.person(s, c.by).short : 'AVA';
  if (c.kind === 'added') return { who, what: c.origin && isIntegration(c.origin) ? `in ${integration(c.origin).name}` : FROM[c.origin ?? ''] ?? 'wrote' };
  return { who, what: VERB[c.kind] };
}
/** one change, the way both the overview and the history show it */
export function ChangeRow({ s, c, here, onOpen, action }: { s: State; c: Change; here?: string; onOpen?: () => void; action?: ReactNode }) {
  const lead = changeLead(s, c);
  const person = c.by ? sel.person(s, c.by) : null;
  const away = here !== undefined && c.key !== here;
  const body = c.kind === 'changed' && c.before && c.text
    ? <p className="ch-t">{diffWords(c.before, c.text).map((x, i) => (x.k === 'same' ? x.t : x.k === 'del' ? <del key={i}>{x.t}</del> : <ins key={i}>{x.t}</ins>))}</p>
    : c.kind === 'document' || c.kind === 'forgot' ? <p className="ch-t"><b>{c.name}</b>{c.n ? <span>{num(c.n)} {c.n === 1 ? 'thing' : 'things'} {c.kind === 'document' ? 'learned from it' : 'removed with it'}</span> : null}</p>
    : c.kind === 'connected' || c.kind === 'disconnected' ? <p className="ch-t"><b>{c.name}</b>{c.n && c.kind === 'connected' ? <span>{num(c.n)} things since</span> : null}</p>
    : <p className={`ch-t${c.kind === 'removed' ? ' is-gone' : ''}`}>{c.text}</p>;
  const Tag = onOpen ? 'button' : 'div';
  return (
    <div className="ch" data-kind={c.kind}>
      <span className="ch-a">{c.integration ? <span className="ch-m"><IntegrationMark id={c.integration} size={14} /></span> : person ? <Avatar person={person} size="xs" /> : <span className="ch-m"><Icon name={'sparkle' as IconName} size={14} /></span>}</span>
      <Tag className="ch-b" {...(onOpen ? { type: 'button' as const, onClick: onOpen } : {})}>
        <span className="ch-h"><b>{lead.who}</b><span>{lead.what}</span>{away && <em>{levelName(s, c.level)}</em>}<time>{fmtAgo(c.at)}</time></span>
        {body}
      </Tag>
      {action}
    </div>
  );
}
