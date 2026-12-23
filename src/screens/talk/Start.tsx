/* The start of a chat (prefix ns-), where the conversation will be.

   Before anything is said, the page holds what there is to ask or hand over, drawn from the person's own work. It
   is built upward from the field: over the field a row of words that chooses the area, and over that up to six
   starting points (starts.ts), so the words and the field keep their place whatever the area holds. Pressing a
   starting point says it, and the conversation begins with its answer. One that needs the person's own detail is
   written into the field to be finished; one that picks a conversation up, or connects a source, leads there.
   On a computer the three stand together in the middle of the page, and the field travels to the foot with the
   first line (Chat.tsx); on a phone the field stays at the foot. The starting points step back as soon as the
   person types their own line. */
import { useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useAppState } from '@/data/store';
import { navigate } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { AvatarStack } from '@/ui/parts';
import { startSets, type StartSetId, type StartTile, type Token } from './starts';
import './start.css';

export function Start({ onSay, onWrite }: {
  /** say a line: the conversation starts with it */
  onSay: (text: string) => void;
  /** write a line into the field, to be finished there */
  onWrite: (text: string) => void;
}) {
  const s = useAppState();
  const sets = useMemo(() => startSets(s), [s]);
  const [at, setAt] = useState<StartSetId>('today');
  const cur = sets.find((x) => x.id === at) ?? sets[0];
  if (!cur) return null;

  const run = (t: StartTile) => {
    if (t.to) navigate(t.to);
    else if (t.edit) onWrite(t.say);
    else onSay(t.say);
  };
  /** the row of words is one stop for the Tab key: the arrows move along it */
  const onKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -99 : e.key === 'End' ? 99 : 0;
    if (!d) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(sets.length - 1, d === -99 ? 0 : d === 99 ? sets.length - 1 : sets.indexOf(cur) + d));
    setAt(sets[i].id);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i]?.focus();
  };

  return (
    <div className="ns">
      <div className="ns-grid" role="tabpanel" id="ns-panel" aria-labelledby={`ns-tab-${cur.id}`} key={cur.id} data-set={cur.id}>
        {cur.tiles.map((t, i) => (
          <button key={t.id} type="button" className="ns-t" data-id={t.id} data-does={t.to ? 'open' : t.edit ? 'write' : 'say'} style={{ '--i': i } as CSSProperties} onClick={() => run(t)}>
            <span className="ns-tok" aria-hidden="true"><TokenView token={t.token} /></span>
            <span className="ns-go" aria-hidden="true"><Icon name={t.to ? 'arrowRight' : t.edit ? 'edit' : 'arrowUp'} size={14} /></span>
            <span className="ns-b">
              <span className="ns-say">{t.say}</span>
              {t.fact ? <span className="ns-fact ellipsis">{t.fact}</span> : null}
            </span>
          </button>
        ))}
      </div>
      <div className="ns-sets" role="tablist" aria-label="Where to start" onKeyDown={onKeys}>
        {sets.map((x) => (
          <button
            key={x.id} type="button" role="tab" id={`ns-tab-${x.id}`} aria-selected={x.id === cur.id} aria-controls="ns-panel" tabIndex={x.id === cur.id ? 0 : -1}
            className={`ns-set${x.id === 'recent' ? ' is-end' : ''}`} onClick={() => setAt(x.id)}
          >
            {x.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The thing a starting point is about, small: its frames, its people, a week of its numbers, its columns. */
function TokenView({ token }: { token: Token }) {
  if (token.k === 'shots') return <span className="ns-shots">{token.pics.map((src) => <span key={src} className="ns-shot"><img src={src} alt="" draggable={false} loading="lazy" decoding="async" /></span>)}</span>;
  if (token.k === 'pic') return <span className="ns-pic"><img src={token.src} alt="" draggable={false} loading="lazy" decoding="async" /></span>;
  if (token.k === 'faces') return <AvatarStack ids={token.ids} max={4} size="sm" />;
  if (token.k === 'bars') {
    const max = Math.max(...token.values, 1);
    return (
      <svg className="ns-bars" viewBox={`0 0 ${token.values.length * 8 - 3} 30`} width={token.values.length * 8 - 3} height={30}>
        {token.values.map((v, i) => {
          const h = Math.max(3, Math.round((v / max) * 30));
          return <rect key={i} x={i * 8} y={30 - h} width={5} height={h} rx={2} opacity={i === token.values.length - 1 ? 1 : 0.4} />;
        })}
      </svg>
    );
  }
  if (token.k === 'cols') {
    return (
      <span className="ns-cols">
        {token.cols.map((c, i) => (
          <span key={i} className={c.done ? 'is-done' : undefined}>
            {Array.from({ length: Math.min(c.n, 4) }, (_, j) => <i key={j} />)}
          </span>
        ))}
      </span>
    );
  }
  return <span className="ns-mark">{token.k === 'source' ? <IntegrationMark id={token.id} size={20} /> : <Icon name={token.name} size={18} />}</span>;
}
