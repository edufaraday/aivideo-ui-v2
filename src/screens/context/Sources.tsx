/* Where what AVA knows comes from, and where that is managed.

   Three kinds of source, in the order people reach for them. Documents handed to it (a brand book, a brief): each
   a small cover with what was kept from it, and a place to give it another. What the organization has connected
   (Discord and Slack first): each opens on its own page inside the window, where its places are switched, given
   to a folder or a project, and taken into the console. And what AVA picks up by itself as people work: comments,
   renders, conversations. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, fmtAgo, sel } from '@/data/store';
import type { ContextFile, IntegrationId, State } from '@/data/types';
import { ADS, feed, INTEGRATIONS, integration, isAds, isConnected, isMessages, placesOf, sourceId, type Integration } from '@/data/integrations';
import { CAPS, usd } from '@/ads/model';
import { ads } from '@/ads/actions';
import type { Fact, FactOrigin } from '@/data/knowledge';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar, Menu, Switch, type MenuItem } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { toast } from '@/ui/toast';
import { D, G, hit, KINDS, num } from './kit';
import { chain, ctxAt, levelKey, levelName, sameLevel, type Level } from './model';

export interface SourceDoc {
  id: string; name: string; ext: string; level: Level; key: string; at: string; by?: string;
  pages?: number; size?: string;
  /** lines kept from it */
  n: number;
  /** kept in the store (given here by someone); otherwise one the organization gathered before */
  file?: ContextFile;
}
export interface Reading { id: string; key: string; name: string; pages: number; page: number }

const hash = (str: string) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? 'file').toLowerCase();

/** every document within reach of a level, the ones given here first, then by how much was kept from them */
export function docsAt(s: State, level: Level, all: Fact[]): SourceDoc[] {
  const levels: Level[] = level.kind === 'org'
    ? [{ kind: 'org' }, ...sel.folders(s).map((f): Level => ({ kind: 'folder', id: f.id })), ...sel.projects(s).map((p): Level => ({ kind: 'project', id: p.id }))]
    : [...chain(s, level)].reverse();
  const by = new Map<string, Fact[]>();
  all.forEach((f) => { if (f.origin === 'docs' && f.src.doc) { const k = `${f.key}|${f.src.doc}`; const xs = by.get(k); if (xs) xs.push(f); else by.set(k, [f]); } });
  const out: SourceDoc[] = [];
  const seen = new Set<string>();
  levels.forEach((l) => {
    const key = levelKey(s, l);
    (ctxAt(s, l).files ?? []).forEach((file) => {
      seen.add(`${key}|${file.name}`);
      out.push({ id: file.id, name: file.name, ext: file.ext, level: l, key, at: file.at, by: file.by, pages: file.pages, size: file.size, n: by.get(`${key}|${file.name}`)?.length ?? 0, file });
    });
  });
  by.forEach((xs, k) => {
    if (seen.has(k)) return;
    const f = xs[0];
    const h = hash(k);
    const who = new Map<string, number>();
    xs.forEach((x) => { if (x.src.who) who.set(x.src.who, (who.get(x.src.who) ?? 0) + 1); });
    const first = xs.reduce((a, x) => (x.at && x.at < a ? x.at : a), xs[0].at);
    out.push({ id: `v:${k}`, name: f.src.doc!, ext: extOf(f.src.doc!), level: f.level, key: f.key, at: first, by: [...who.entries()].sort((a, b) => b[1] - a[1])[0]?.[0], pages: 4 + (h % 44), size: `${(0.4 + (h % 180) / 10).toFixed(1)} MB`, n: xs.length });
  });
  const own = levelKey(s, level);
  return out.sort((a, b) => Number(b.key === own) - Number(a.key === own) || Number(!!b.file) - Number(!!a.file) || b.n - a.n);
}

/** a document as a small cover: what kind of thing it is, seen before it is read */
export function DocCover({ name, ext, reading }: { name: string; ext: string; reading?: number }) {
  const n = name.toLowerCase();
  const kind = /brand|guideline|style/.test(n) ? 'brand' : /shot|storyboard|board/.test(n) ? 'shots' : /claim|legal|terms|compliance/.test(n) ? 'legal' : /\.(ppt|pptx|key)$/.test(n) ? 'slides' : 'text';
  return (
    <span className="dc" data-kind={kind} aria-hidden="true">
      {kind === 'brand' ? <span className="dc-sw"><i style={{ background: '#1f5a45' }} /><i style={{ background: '#efe9dc' }} /><i style={{ background: '#a9cfd6' }} /><i style={{ background: '#f3dd8e' }} /></span>
        : kind === 'shots' ? <span className="dc-grid"><i /><i /><i /><i /><i /><i /></span>
        : kind === 'slides' ? <span className="dc-slide"><i /><i /></span>
        : <span className="dc-lines"><i /><i /><i /><i />{kind === 'legal' && <b />}</span>}
      <em>{ext}</em>
      {reading !== undefined && <span className="dc-read" style={{ ['--p' as string]: reading }} />}
    </span>
  );
}

export function Sources({ s, level, all, q, reading, onUpload, onList, onInt, onRemoveDoc }: {
  s: State; level: Level; all: Fact[]; q: string; reading: Reading[];
  onUpload: () => void;
  onList: (f: { origin?: FactOrigin; doc?: string; scope?: string }) => void;
  onInt: (id: IntegrationId) => void;
  onRemoveDoc: (d: SourceDoc) => void;
}) {
  const own = levelKey(s, level);
  const orgKey = sel.orgKey(s);
  const off = new Set(s.context?.[orgKey]?.off ?? []);
  const needle = q.trim().toLowerCase();
  const docs = useMemo(() => docsAt(s, level, all), [s, own, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = new Set(reading.map((r) => r.id));
  const shownDocs = (needle ? docs.filter((d) => d.name.toLowerCase().includes(needle)) : docs).filter((d) => !busy.has(d.id));
  const [every, setEvery] = useState(false);
  const cap = every || needle ? shownDocs.length : 8;
  const ints = needle ? INTEGRATIONS.filter((i) => i.name.toLowerCase().includes(needle) || (i.channels ?? []).some((c) => c.toLowerCase().includes(needle))) : INTEGRATIONS;
  const lead = ints.filter((i) => i.id === 'discord' || i.id === 'slack');
  const rest = ints.filter((i) => i.id !== 'discord' && i.id !== 'slack');
  const count = (o: FactOrigin) => all.filter((f) => f.origin === o).length;
  const here = level.kind === 'org' ? 'all' : own;

  const big = (i: Integration) => {
    const c = sel.connection(s, i.id);
    const places = c ? placesOf(s, i.id) : [];
    const n = c ? count(i.id) : 0;
    const last = c && isMessages(i.id) && places[0] ? feed(i.id, places[0])[0] : null;
    return (
      <button key={i.id} type="button" className={`sc-int is-big${c ? ' is-on' : ''}`} data-int={i.id} onClick={() => onInt(i.id)}>
        <span className="sc-int-h">
          <span className="sc-int-m"><IntegrationMark id={i.id} size={24} /></span>
          <span className="sc-int-b"><b>{hit(i.name, needle)}</b><span>{c ? c.account : i.kind}</span></span>
          {c ? <span className="sc-live" data-paused={off.has(`pause:${i.id}`) || undefined}>{off.has(`pause:${i.id}`) ? 'Paused' : 'Connected'}</span> : <span className="btn sm ink">Connect</span>}
        </span>
        {c ? (
          <>
            {last && <span className="sc-int-q"><Avatar person={sel.person(s, last.who)} size="xs" /><span><b>{places[0]}</b>{last.text}</span></span>}
            <span className="sc-int-f"><span>{places.slice(0, 3).join('  ')}{places.length > 3 ? `  +${places.length - 3}` : ''}</span><em>{num(n)} things</em></span>
          </>
        ) : <span className="sc-int-g">{i.gives}</span>}
      </button>
    );
  };
  const small = (i: Integration) => {
    const c = sel.connection(s, i.id);
    return (
      <button key={i.id} type="button" className={`sc-int${c ? ' is-on' : ''}`} data-int={i.id} onClick={() => onInt(i.id)}>
        <span className="sc-int-m"><IntegrationMark id={i.id} size={20} /></span>
        <span className="sc-int-b"><b>{hit(i.name, needle)}</b><span>{c ? `${c.account} · ${num(count(i.id))} things` : i.kind}</span></span>
        {c ? <span className="sc-live" data-paused={off.has(`pause:${i.id}`) || undefined}>{off.has(`pause:${i.id}`) ? 'Paused' : 'Connected'}</span> : <span className="sc-int-c">Connect</span>}
      </button>
    );
  };

  return (
    <div className="sc">
      <section className="sc-sec" aria-label="Documents">
        <h3>Documents<span>{num(docs.length)}</span></h3>
        <div className="sc-docs">
          {!needle && (
            <button type="button" className="sc-doc sc-doc--add" onClick={onUpload}>
              <span className="dc dc--add"><G d={D.drop} size={22} /></span>
              <span className="sc-doc-b"><b>Upload a document</b><span>PDF, Word, slides or text</span></span>
            </button>
          )}
          {reading.filter((r) => r.key === own).map((r) => (
            <div key={r.id} className="sc-doc is-reading">
              <DocCover name={r.name} ext={extOf(r.name)} reading={r.page / r.pages} />
              <span className="sc-doc-b"><b>{r.name}</b><span>Reading page {r.page} of {r.pages}</span></span>
            </div>
          ))}
          {shownDocs.slice(0, cap).map((d) => (
            <div key={d.id} className="sc-doc">
              <button type="button" className="sc-doc-o" onClick={() => onList({ origin: 'docs', doc: d.name, scope: d.key })} aria-label={`${d.name}: show what was learned from it`}>
                <DocCover name={d.name} ext={d.ext} />
                <span className="sc-doc-b">
                  <b>{hit(d.name, needle)}</b>
                  <span>{[d.pages ? `${d.pages} pages` : '', d.size].filter(Boolean).join(' · ')}</span>
                  <span>{d.by ? `${sel.person(s, d.by).short} · ` : ''}{fmtAgo(d.at)}{!sameLevel(d.level, level) ? ` · ${levelName(s, d.level)}` : ''}</span>
                  <em>{d.n ? `${num(d.n)} ${d.n === 1 ? 'thing' : 'things'} learned` : d.file?.about ?? ''}</em>
                </span>
              </button>
              <button type="button" className="ib sm sc-doc-x" aria-label={`Remove ${d.name}`} data-tip="Remove" onClick={() => onRemoveDoc(d)}><Icon name={'trash' as IconName} size={16} /></button>
            </div>
          ))}
        </div>
        {shownDocs.length > cap && <button type="button" className="bn-all" onClick={() => setEvery(true)}>Show all {num(shownDocs.length)}</button>}
      </section>

      {ints.length > 0 && (
        <section className="sc-sec" aria-label="Integrations">
          <h3>Integrations<span>{INTEGRATIONS.filter((i) => isConnected(s, i.id)).length} of {INTEGRATIONS.length} connected</span></h3>
          {lead.length > 0 && <div className="sc-lead">{lead.map(big)}</div>}
          {rest.length > 0 && <div className="sc-rest">{rest.map(small)}</div>}
        </section>
      )}

      {!needle && (
        <section className="sc-sec" aria-label="From your work">
          <h3>From your work</h3>
          <div className="sc-auto">
            {KINDS.filter((k) => k.id === 'comments' || k.id === 'renders' || k.id === 'talks').map((k) => {
              const flag = `src:${here}:${k.id}`;
              const on = !off.has(flag);
              return (
                <div key={k.id} className={`sc-row${on ? '' : ' is-off'}`}>
                  <span className="sc-int-m"><Icon name={k.icon} size={18} /></span>
                  <button type="button" className="sc-int-b" onClick={() => onList({ origin: k.id })} disabled={!on}>
                    <b>{k.id === 'talks' ? 'Conversations with AVA' : k.id === 'comments' ? 'Comments on renders' : 'Renders'}</b>
                    <span>{on ? `${num(count(k.id))} things` : 'Off here'}</span>
                  </button>
                  <Switch checked={on} onChange={(v) => actions.toggleContextOff(orgKey, flag, !v)} label={`Learn from ${k.name.toLowerCase()}`} />
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------- one connection, on its own page inside the window ---------- */
export function IntegrationPane({ s, id, level, all, onList, onUse }: {
  s: State; id: IntegrationId; level: Level; all: Fact[];
  onList: (f: { origin?: FactOrigin }) => void;
  /** take one of its places into the console */
  onUse: (refId: string) => void;
}) {
  const i = integration(id);
  const c = sel.connection(s, id);
  const orgKey = sel.orgKey(s);
  const off = new Set(s.context?.[orgKey]?.off ?? []);
  const paused = off.has(`pause:${id}`);
  const [waiting, setWaiting] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const [at, setAt] = useState<string>(() => (i.channels ?? [])[0] ?? '');
  const places = i.channels ?? [];
  const n = (place?: string) => all.filter((f) => f.origin === id && (!place || f.src.channel === place)).length;
  const connect = () => {
    setWaiting(true);
    timer.current = window.setTimeout(() => { actions.connect(id, i.account); setWaiting(false); toast(`${i.name} connected`); }, 1100);
  };
  const targets = (place: string): MenuItem[] => {
    const cur = c?.map?.[place];
    return [
      { label: 'The whole organization', icon: 'org' as IconName, checked: !cur, onSelect: () => actions.mapPlace(id, place, null) },
      { header: 'Folders' },
      ...sel.folders(s).map((f): MenuItem => ({ label: f.name, icon: 'folder' as IconName, checked: cur === f.id, onSelect: () => actions.mapPlace(id, place, f.id) })),
      { header: 'Projects' },
      ...sel.projects(s).filter((p) => sel.canSee(s, p)).map((p): MenuItem => ({ label: p.title, icon: 'projects' as IconName, checked: cur === p.id, onSelect: () => actions.mapPlace(id, place, p.id) })),
    ];
  };
  const toName = (place: string) => { const k = c?.map?.[place]; return !k ? 'Organization' : sel.folder(s, k)?.name ?? sel.project(s, k)?.title ?? 'Organization'; };
  const hereKey = level.kind === 'org' ? null : levelKey(s, level);
  const mutedHere = !!hereKey && !!s.context?.[hereKey]?.off?.includes(`int:${id}`);

  if (!c) {
    return (
      <div className="ip ip--new">
        <span className="ip-m"><IntegrationMark id={id} size={34} /></span>
        <h3>{i.name}</h3>
        <p>{i.gives}</p>
        <ul className="ip-reads">{i.reads.map((r) => <li key={r}><G d={D.check} size={16} />{r}</li>)}</ul>
        <button type="button" className="btn ink ip-go" disabled={waiting} onClick={connect}>{waiting ? <><i className="ip-spin" />Waiting for {i.name}</> : `Connect ${i.name}`}</button>
        <span className="ip-note">For the whole organization · {i.account}</span>
      </div>
    );
  }
  const msgs = isMessages(id) && at ? feed(id, at) : [];
  const kept = all.filter((f) => f.origin === id && f.src.channel === at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4);
  return (
    <div className="ip">
      <header className="ip-h">
        <span className="ip-m"><IntegrationMark id={id} size={30} /></span>
        <div className="ip-hb">
          <h3>{i.name}<span className="sc-live" data-paused={paused || undefined}>{paused ? 'Paused' : 'Connected'}</span></h3>
          <span>{c.account} · connected by {sel.person(s, c.by).name}, {new Date(c.at).toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
        </div>
        <button type="button" className="btn sm" onClick={() => onList({ origin: id })}>{num(n())} things</button>
        <button type="button" className="ib sm" aria-label={paused ? `Resume ${i.name}` : `Pause ${i.name}`} data-tip={paused ? 'Resume reading' : 'Pause reading'} onClick={() => actions.toggleContextOff(orgKey, `pause:${id}`, !paused)}><G d={paused ? D.play : D.pause} /></button>
        <button type="button" className="ib sm" aria-label={`Disconnect ${i.name}`} data-tip="Disconnect" onClick={() => { const d = actions.disconnect(id); if (d) toast(`${i.name} disconnected`, { action: { label: 'Undo', run: () => actions.reconnect(d) } }); }}><G d={D.plug} /></button>
      </header>

      {hereKey && (
        <div className="ip-here">
          <span>Read in {levelName(s, level)}</span>
          <Switch checked={!mutedHere} onChange={(v) => actions.toggleContextOff(hereKey, `int:${id}`, !v)} label={`Read ${i.name} in ${levelName(s, level)}`} />
        </div>
      )}

      {id === 'meta' ? (
        // what AVA may do in the ad account besides reading it. The figure bounds only what it changes by itself.
        <div className="ip-here">
          <span>{c.manage ? `AVA creates what you launch. By itself it takes budgets up to ${usd(c.manage.cap)} a day` : 'AVA only reads this account. Launching a campaign lets it create it.'}</span>
          <Menu
            align="end" width={230}
            items={[...[...new Set([...CAPS, ...(c.manage ? [c.manage.cap] : [])])].sort((x, y) => x - y).map((cap): MenuItem => ({ label: `By itself, up to ${usd(cap)} a day`, checked: c.manage?.cap === cap, onSelect: () => ads.allow(cap) })), 'sep', { label: 'Only read', checked: !c.manage, onSelect: () => ads.disallow() }]}
            trigger={(props) => <button type="button" className="ip-to" {...props}><span>{c.manage ? 'Change' : 'Allow'}</span><Icon name={'chevronDown' as IconName} size={14} /></button>}
          />
        </div>
      ) : null}

      <div className="ip-cols">
        <div className="ip-places" role="list" aria-label={`${i.place}s`}>
          {places.map((place) => {
            const on = !off.has(`ch:${id}:${place}`);
            return (
              <div key={place} role="listitem" className={`ip-place${at === place ? ' is-at' : ''}${on ? '' : ' is-off'}`}>
                <button type="button" className="ip-place-b" onClick={() => setAt(place)} aria-pressed={at === place}>
                  <b>{place}</b>
                  <span>{on ? `${num(n(place))} things` : 'Not read'}</span>
                </button>
                <Menu
                  trigger={(props) => <button type="button" className="ip-to" data-tip="Applies to" {...props}><Icon name={'arrowRight' as IconName} size={13} /><span>{toName(place)}</span><Icon name={'chevronDown' as IconName} size={14} /></button>}
                  width={260} align="end" items={targets(place)}
                />
                <Switch checked={on} onChange={(v) => actions.toggleContextOff(orgKey, `ch:${id}:${place}`, !v)} label={`Read ${place}`} />
              </div>
            );
          })}
        </div>

        <div className="ip-feed" aria-label={`Latest in ${at}`}>
          <div className="ip-feed-h">
            <b>{at}</b>
            <button type="button" className="btn sm ink" onClick={() => onUse(sourceId(id, at))} data-tip="Start a chat with this source attached"><Icon name={'arrowUp' as IconName} size={14} />Use with AVA</button>
          </div>
          {isAds(id) ? (
            <div className="ip-ads">
              {ADS.map((ad) => {
                const p = sel.project(s, ad.projectId);
                return (
                  <div key={ad.id} className="ip-ad">
                    {p?.poster ? <img src={p.poster} alt="" /> : <span className="ip-ad-n" />}
                    <div><b>{ad.name}</b><span>{ad.why}</span></div>
                    <dl><div><dt>Hook</dt><dd>{Math.round(ad.hook * 100)}%</dd></div><div><dt>Hold</dt><dd>{Math.round(ad.hold * 100)}%</dd></div><div><dt>Results</dt><dd>{num(ad.results)}</dd></div></dl>
                  </div>
                );
              })}
            </div>
          ) : msgs.length ? (
            <div className="ip-msgs">
              {msgs.map((m) => {
                const who = sel.person(s, m.who);
                return (
                  <div key={m.id} className="ip-msg">
                    <Avatar person={who} size="sm" />
                    <div><span><b>{who.short}</b>{fmtAgo(new Date(Date.now() - m.minutesAgo * 60_000).toISOString())}</span><p>{m.text}</p></div>
                  </div>
                );
              })}
            </div>
          ) : (
            <ul className="ip-reads ip-reads--in">{i.reads.map((r) => <li key={r}><G d={D.check} size={16} />{r}</li>)}</ul>
          )}
        </div>
      </div>

      {kept.length > 0 && (
        <section className="ip-kept" aria-label={`Learned from ${at}`}>
          <h4>Learned from {at}<button type="button" className="ov-more" onClick={() => onList({ origin: id })}>All {num(n(at))}<Icon name={'chevronRight' as IconName} size={14} /></button></h4>
          {kept.map((f) => <p key={f.id}>{f.text}{f.src.who && <span>{sel.person(s, f.src.who).short}</span>}</p>)}
        </section>
      )}
    </div>
  );
}
