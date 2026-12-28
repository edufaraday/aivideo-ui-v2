/* One thing AVA knows, wherever it is shown: on Memory's page, or under an answer in a conversation.

   At rest it is its sentence and nothing else. Pressed, it opens in place: who said it, where and when, in their
   own words; the source itself one more press away. Only then do the things that can be done to it appear, and
   there are three: say it another way (the sentence is typed over where it stands), choose what it holds for
   (this project, its folder, everything) and forget it. Each can be undone from the toast. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtAgo, sel, useAppState } from '@/data/store';
import type { Fact } from '@/data/knowledge';
import { changesAt, diffWords } from '@/data/history';
import { forget, holdFor, levelWord, reach, reachWord, rewrite } from '@/data/memory';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { D, G, Mark, sourceTitle } from './kit';
import { Peek } from './Knowledge';
import { sameLevel, type Level } from './model';
import './statement.css';

export function Statement({ f, here, open, onToggle, onMoved, all, tag = true, lead }: {
  f: Fact;
  /** the level it is being read at: a line held somewhere else says where */
  here: Level;
  open: boolean;
  onToggle: () => void;
  /** the line has another id now (it was rewritten, or it holds for another level) */
  onMoved?: (id: string | null) => void;
  /** the lines around it, when the reader has them (a document shows what else was kept from it) */
  all?: Fact[];
  tag?: boolean;
  /** drawn as the statement that stands for its area */
  lead?: boolean;
}) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const who = f.src.who ? sel.person(s, f.src.who) : null;
  const v = sel.version(s, f.src.versionId);
  const away = !sameLevel(f.level, here);
  const [seeing, setSeeing] = useState(false);
  const area = useRef<HTMLTextAreaElement | null>(null);
  const row = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (!open) setSeeing(false); }, [open]);
  useEffect(() => {
    const el = area.current;
    if (!open || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [open, f.text]);
  useEffect(() => { if (open) row.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [open]);
  /* what it said before: read only when the line is open */
  const past = useMemo(() => (open ? changesAt(s, f.level).filter((c) => c.kind === 'changed' && c.before && (c.factId === f.id || (!!f.real?.entryId && c.live?.entryId === f.real.entryId))) : []), [open, s, f.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (value: string) => {
    const id = rewrite(f, value);
    if (!id) return;
    toast('Saved');
    if (id !== f.id) onMoved?.(id);
  };
  const drop = () => {
    const back = forget(f);
    onMoved?.(null);
    toast('Forgotten', back ? { action: { label: 'Undo', run: back } } : {});
  };
  const hold = (to: Level) => {
    const done = holdFor(f, to);
    if (!done) return;
    onMoved?.(done.id);
    toast(`Holds for ${to.kind === 'org' ? 'everything' : levelWord(s, to)}`, { action: { label: 'Undo', run: done.undo } });
  };
  const places = reach(s, here.kind === 'org' ? f.level : here);

  return (
    <div ref={row} className={`st${open ? ' is-open' : ''}${lead ? ' is-lead' : ''}${f.review ? ' is-old' : ''}`} data-id={f.id}>
      {open && studio ? (
        <div className="st-top">
          <textarea
            ref={area} className="st-edit" rows={1} defaultValue={f.text} key={f.text} aria-label="Say it another way" spellCheck
            onInput={(e) => { e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = f.text; onToggle(); } }}
            onBlur={(e) => save(e.currentTarget.value)}
          />
          <button type="button" className="ib sm st-shut" aria-label="Close" data-tip="Close" onClick={onToggle}><Icon name={'chevronUp' as IconName} size={16} /></button>
        </div>
      ) : (
        <button type="button" className="st-line" aria-expanded={open} onClick={onToggle}>
          <span className="st-t">{f.text}</span>
          {tag && away ? <em className="st-at">{levelWord(s, f.level)}</em> : null}
          <span className="st-m" aria-hidden="true"><Mark origin={f.origin} size={14} /></span>
        </button>
      )}
      {open && (
        <div className="st-x">
          <button type="button" className="st-src" aria-expanded={seeing} onClick={() => setSeeing((x) => !x)} disabled={f.origin === 'rules'}>
            {v?.poster ? <img src={v.poster} alt="" /> : who ? <Avatar person={who} size="sm" /> : <span className="st-src-m"><Mark origin={f.origin} size={15} /></span>}
            <span className="st-src-b">
              <span className="st-src-h"><b>{who?.name ?? sourceTitle(s, f)}</b>{who ? <span>{sourceTitle(s, f)}</span> : null}{f.at ? <time>{fmtAgo(f.at)}</time> : null}</span>
              {f.src.quote && f.origin !== 'rules' ? <span className="st-q">{f.src.quote}</span> : null}
            </span>
            {f.origin !== 'rules' ? <Icon name={(seeing ? 'chevronUp' : 'chevronDown') as IconName} size={15} /> : null}
          </button>
          {seeing ? <div className="st-peek"><Peek s={s} f={f} all={all ?? [f]} /></div> : null}
          {past.length > 0 && (
            <ul className="st-past" aria-label="What it said before">
              {past.map((c) => (
                <li key={c.id}>
                  <p>{diffWords(c.before!, c.text ?? f.text).map((x, i) => (x.k === 'same' ? x.t : x.k === 'del' ? <del key={i}>{x.t}</del> : <ins key={i}>{x.t}</ins>))}</p>
                  <time>{c.by ? `${sel.person(s, c.by).short}, ` : ''}{fmtAgo(c.at)}</time>
                  {studio ? <button type="button" className="ib sm" aria-label="Restore the previous wording" data-tip="Restore the previous wording" onClick={() => save(c.before!)}><G d={D.back} /></button> : null}
                </li>
              ))}
            </ul>
          )}
          {studio ? (
            <div className="st-acts">
              {places.length > 1 ? (
                <Menu
                  width={240}
                  items={[{ header: 'Holds for' }, ...places.map((l) => ({ label: reachWord(s, l), checked: sameLevel(l, f.level), onSelect: () => hold(l) }))]}
                  trigger={(p) => <button type="button" className="st-hold" {...p}><i>Holds for</i><span>{reachWord(s, f.level).toLowerCase() === 'everything' ? 'everything' : reachWord(s, f.level)}</span><Icon name={'chevronDown' as IconName} size={13} /></button>}
                />
              ) : <span className="st-hold is-still"><i>Holds for</i>{reachWord(s, f.level).toLowerCase() === 'everything' ? 'everything' : reachWord(s, f.level)}</span>}
              {f.review ? <span className="st-why">{f.review === 'newer' ? 'A newer line says otherwise' : 'Older than six months'}</span> : null}
              <span className="st-sp" />
              <button type="button" className="st-forget" onClick={drop}>Forget</button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
