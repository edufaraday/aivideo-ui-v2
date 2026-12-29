/* What AVA knows, as part of an answer: the lines themselves. Each opens to where it came from and can be changed,
   held for another level or forgotten right there, the same way as on Memory's page (context/Statement). A line that
   was changed shows what it said before; one that was forgotten stays as words, struck through. */
import { useMemo, useState } from 'react';
import { useAppState } from '@/data/store';
import type { AvaPart } from '@/data/types';
import { factsAt } from '@/data/knowledge';
import { levelOfKey } from '@/data/memory';
import { Statement } from '@/screens/context/Statement';
import { Icon } from '@/ui/Icon';

export function MemoryPart({ p, go }: { p: Extract<AvaPart, { k: 'memory' }>; go: (to: string) => void }) {
  const s = useAppState();
  const level = useMemo(() => levelOfKey(s, p.key), [p.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => factsAt(s, level), [s.context, s.connections, level]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="av-mem">
      {p.items.map((it) => {
        const f = it.gone ? undefined : all.find((x) => x.id === it.id);
        return (
          <div key={it.id} className="av-mem-i" data-gone={it.gone || undefined}>
            {it.before ? <p className="av-mem-was">{it.before}</p> : null}
            {f ? <Statement f={f} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} onMoved={setOpen} all={all} /> : <p className="av-mem-t">{it.text}</p>}
          </div>
        );
      })}
      {p.more ? <button type="button" className="av-mem-all" onClick={() => go(p.more!.to)}>All {p.more.n.toLocaleString('en-US')}<Icon name="chevronRight" size={14} /></button> : null}
    </div>
  );
}
