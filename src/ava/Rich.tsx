/* AVA's text: paragraphs, "- " lists, "> " quotes (drafts), **bold**, [links](/path) and timecodes.
   Timecodes are the shared yellow .tc chips; in a project they play from that moment. Only AVA's own text is parsed;
   what people type is shown as typed, except references (/[Skill]) and added comments, which become chips. */
import type { ReactNode } from 'react';
import { routes } from '@/app/router';
import { KIND_LABEL, sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { COMMENTS_RE } from './engine';

type Go = (to: string) => void;
type Block = { k: 'p'; text: string } | { k: 'ul'; items: string[] } | { k: 'q'; text: string };

const TC = /^\d{1,2}:\d{2}(?:–\d{1,2}:\d{2})?$/;
const INLINE = String.raw`(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|(?<![\d.:$/])\d{1,2}:\d{2}(?:–\d{1,2}:\d{2})?(?![\d:]))`;
/** aspect ratios look like timecodes; they are not */
const NOT_TC = new Set(['9:16', '16:9']);

const seconds = (tc: string) => {
  const [m, s] = tc.split('–')[0].split(':').map(Number);
  return m * 60 + s;
};

function toBlocks(text: string): Block[] {
  const out: Block[] = [];
  let brk = true;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { brk = true; continue; }
    const last = out[out.length - 1];
    if (line.startsWith('- ')) {
      if (last?.k === 'ul' && !brk) last.items.push(line.slice(2));
      else out.push({ k: 'ul', items: [line.slice(2)] });
    } else if (line.startsWith('> ')) {
      if (last?.k === 'q' && !brk) last.text += `\n${line.slice(2)}`;
      else out.push({ k: 'q', text: line.slice(2) });
    } else out.push({ k: 'p', text: line });
    brk = false;
  }
  return out;
}

function inline(str: string, go: Go, projectId: string | undefined, key: string, bold = true): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of str.matchAll(new RegExp(INLINE, 'g'))) {
    const tok = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push(str.slice(last, at));
    const k = `${key}.${i++}`;
    if (tok.startsWith('**')) {
      out.push(bold ? <strong key={k}>{inline(tok.slice(2, -2), go, projectId, k, false)}</strong> : tok.slice(2, -2));
    } else if (tok.startsWith('[')) {
      const [, label, to] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok) ?? [tok, tok, ''];
      out.push(
        TC.test(label) ? (
          <button key={k} type="button" className="tc" onClick={() => go(to)} aria-label={`Play from ${label.split('–')[0]}`}>{label}</button>
        ) : (
          <button key={k} type="button" className="av-a" onClick={() => go(to)}>{label}</button>
        ),
      );
    } else if (NOT_TC.has(tok)) {
      out.push(tok);
    } else {
      out.push(
        projectId ? (
          <button key={k} type="button" className="tc" onClick={() => go(routes.project(projectId, { t: seconds(tok) }))} aria-label={`Play from ${tok.split('–')[0]}`}>{tok}</button>
        ) : (
          <span key={k} className="tc">{tok}</span>
        ),
      );
    }
    last = at + tok.length;
  }
  if (last < str.length) out.push(str.slice(last));
  return out;
}

export function Rich({ text, go, projectId, live }: { text: string; go: Go; projectId?: string; live?: boolean }) {
  const blocks = toBlocks(text);
  return (
    <div className={`av-txt${live ? ' live' : ''}`}>
      {blocks.map((b, i) =>
        b.k === 'ul' ? (
          <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, go, projectId, `${i}.${j}`)}</li>)}</ul>
        ) : b.k === 'q' ? (
          <blockquote key={i}>{inline(b.text, go, projectId, `${i}`)}</blockquote>
        ) : (
          <p key={i} className={/^\*\*[^*]+\*\*$/.test(b.text) || /^\*\*v\d+\*\* · /.test(b.text) ? 'av-txt-h' : undefined}>{inline(b.text, go, projectId, `${i}`)}</p>
        ),
      )}
    </div>
  );
}

/** "@Sofia" and "@AVA" in what a person typed: the name stands out, and your own name a little more */
function mentions(str: string, names: string[], me: string | undefined, key: string): ReactNode[] {
  const known = [...new Set([...names, 'AVA'])].map((n) => n.replace(/[^\p{L}\p{N} ]/gu, '')).filter(Boolean);
  if (!known.length || !str.includes('@')) return [str];
  const re = new RegExp('(^|\\s)@(' + known.join('|') + ')(?![\\w-])', 'gi');
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of str.matchAll(re)) {
    const at = (m.index ?? 0) + m[1].length;
    if (at > last) out.push(str.slice(last, at));
    const name = known.find((n) => n.toLowerCase() === m[2].toLowerCase()) ?? m[2];
    out.push(<span key={`${key}.${i++}`} className={`cm-at${name === 'AVA' ? ' ava' : ''}${me && name === me ? ' me' : ''}`}>@{name}</span>);
    last = at + 1 + m[2].length;
  }
  if (last < str.length) out.push(str.slice(last));
  return out;
}

/** what a person typed, with names and skill references standing out; comments added as context show as one quiet chip */
export function UserText({ text: raw, names = [], me }: { text: string; names?: string[]; me?: string }) {
  const s = useAppState();
  const out: ReactNode[] = [];
  const cm = COMMENTS_RE.exec(raw);
  const text = cm ? raw.slice(cm[0].length) : raw;
  if (cm) {
    const label = /^Using these ([^:\n]*):/.exec(cm[0])?.[1] ?? 'comments';
    out.push(
      <span key="ctx" className="av-ref av-ref-notes" title={cm[1].trim()}>
        <span className="av-cbadge-dot" aria-hidden="true" />
        <span className="ellipsis">{label}</span>
      </span>,
      text ? ' ' : null,
    );
  }
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(/([@/])\[([^\]]+)\]\s?/g)) {
    const at = m.index ?? 0;
    if (at > last) out.push(...mentions(text.slice(last, at), names, me, `t${i}`));
    const item = sel.library(s).find((x) => x.name === m[2] && (m[1] === '/' ? x.kind === 'skill' : true));
    out.push(
      <span key={i++} className="av-ref" data-id={item?.id} title={item ? `${KIND_LABEL[item.kind].one}: ${item.name}` : m[2]}>
        {item ? <Icon name={KIND_LABEL[item.kind].icon} /> : <span className="av-ref-mk">{m[1]}</span>}
        <span className="ellipsis">{m[2]}</span>
      </span>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(...mentions(text.slice(last), names, me, 'end'));
  return <>{out}</>;
}
