/* The conversation, set like the notes of a cut and not like a messenger.

   Nothing sits in a bubble and nothing takes a side. What a person says is a line in the larger, brighter face: it
   reads as the heading of what it set in motion, so a long thread can be found again by its requests. What a line
   points at (a moment, a shot, a video) sits over it as small frames. AVA answers under it in the reading face, and
   shows the work instead of describing it (Parts.tsx). The two faces are enough to tell who speaks, so nobody is
   named while it is one person and AVA; with a team in the thread every line says whose it is. What AVA did is one
   short reel of marks, one per step, with the step it is on beside it; it opens into the steps. A time appears only
   where the conversation paused. What could be said next follows AVA's last answer as plain lines. */
import { Fragment, useId, useState } from 'react';
import { fmtAgoLong, sel, useAppState } from '@/data/store';
import type { AvaMessage, AvaRef, AvaStep, AvaStepKind } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { STOPPED, useLiveText } from './engine';
import { MediaFrame, MomentFrame } from './Frames';
import { Parts } from './Parts';
import { ChatCtx, useChat } from './picks';
import { Rich, UserText } from './Rich';
import { momentText } from './stills';

type Go = (to: string) => void;

const ICON: Record<AvaStepKind, string> = { read: 'note', search: 'search', generate: 'sparkle', edit: 'scissors', render: 'film', think: 'bolt', library: 'library' };

/** what one person said in a row: one name over it */
type Group = { who: string; ms: { m: AvaMessage; i: number }[] };

const FIVE_MIN = 5 * 60 * 1000;
/** a pause long enough that the next words get a time over them */
const PAUSE = 60 * 60 * 1000;

function groupMsgs(msgs: AvaMessage[], me: string): Group[] {
  const out: Group[] = [];
  msgs.forEach((m, i) => {
    const who = m.role === 'ava' ? 'ava' : m.authorId ?? me;
    const last = out[out.length - 1];
    const prev = last?.ms[last.ms.length - 1].m;
    const near = !!prev && Math.abs(Date.parse(m.createdAt) - Date.parse(prev.createdAt)) < FIVE_MIN;
    if (last && last.who === who && (who === 'ava' || near)) last.ms.push({ m, i });
    else out.push({ who, ms: [{ m, i }] });
  });
  return out;
}

export function Thread({ msgs, thread, projectId, busy, studio, names, onSend, go }: {
  msgs: AvaMessage[];
  /** the conversation's key: what is marked in it shows over its field */
  thread: string;
  projectId?: string;
  busy: boolean;
  studio: boolean;
  /** first names a message can speak to with @ */
  names?: string[];
  onSend: (text: string) => void;
  go: Go;
}) {
  const s = useAppState();
  const me = s.viewer.personId;
  const groups = groupMsgs(msgs, me);
  const lastMsg = msgs[msgs.length - 1];
  const sugs = lastMsg?.role === 'ava' && !lastMsg.streaming && !busy ? (lastMsg.suggestions ?? []).filter((x) => !/\bclaude\b/i.test(x)) : [];
  const mine = sel.me(s).short;
  // alone with AVA nobody needs naming; with a team in the thread every line says whose it is
  const team = msgs.some((m) => m.role === 'user' && (m.authorId ?? me) !== me);
  return (
    <ChatCtx.Provider value={{ thread, projectId, studio, go, onSend }}>
      <div className={`av-thread${team ? ' is-team' : ''}`} role="log" aria-live="polite" aria-busy={busy} aria-label={projectId ? 'The project’s conversation' : 'The conversation'}>
        {groups.map((g, gi) => {
          const first = g.ms[0].m;
          const person = sel.person(s, g.who);
          const ava = g.who === 'ava';
          const own = g.who === me;
          const before = gi > 0 ? groups[gi - 1].ms[groups[gi - 1].ms.length - 1].m : undefined;
          const paused = !before || Date.parse(first.createdAt) - Date.parse(before.createdAt) > PAUSE;
          return (
            <Fragment key={first.id}>
              {paused ? <time className="cm-when" dateTime={first.createdAt} title={new Date(first.createdAt).toLocaleString()}>{fmtAgoLong(first.createdAt)}</time> : null}
              {ava ? (
                <article className="cm cm-ava" aria-label="AVA">
                  {team ? <span className="cm-who"><AvaGlyph size={13} />AVA</span> : null}
                  {g.ms.map(({ m }) => <AvaMsg key={m.id} m={m} projectId={projectId} go={go} />)}
                </article>
              ) : (
                <article className={`cm cm-line ${own ? 'cm-me' : 'cm-them'}`} aria-label={own ? 'You' : person.name}>
                  {team ? <span className="cm-who"><Avatar person={person} size="xs" />{own ? 'You' : person.short}</span> : null}
                  {g.ms.map(({ m }) => (
                    <div key={m.id} className="cm-said" data-id={m.id} title={new Date(m.createdAt).toLocaleString()}>
                      {m.refs?.length ? <Refs refs={m.refs} /> : null}
                      {m.text ? <p className="cm-bub"><UserText text={m.text} names={names} me={mine} /></p> : null}
                    </div>
                  ))}
                </article>
              )}
            </Fragment>
          );
        })}
        {sugs.length ? (
          <div className="av-sugs" role="group" aria-label="Suggestions">
            {sugs.map((t) => <button key={t} type="button" className="av-sug" onClick={() => onSend(t)}>{t}</button>)}
          </div>
        ) : null}
      </div>
    </ChatCtx.Provider>
  );
}

/** What a line points at, as small frames over the words. A moment plays where it is pressed. */
function Refs({ refs }: { refs: AvaRef[] }) {
  const s = useAppState();
  const { go } = useChat();
  return (
    <div className="cm-refs">
      {refs.map((r, i) => {
        if (r.k === 'moment') return <figure key={i} className="cm-ref"><MomentFrame at={r} className="cm-ref-f" /><figcaption className="cm-ref-tc">{momentText(r)}</figcaption></figure>;
        if (r.k === 'media') return <figure key={i} className="cm-ref"><MediaFrame kind={r.kind} src={r.src} poster={r.poster} aspect={r.aspect} className="cm-ref-f" /><figcaption className="ellipsis" title={r.name}>{r.name}</figcaption></figure>;
        const p = sel.project(s, r.projectId);
        if (!p) return null;
        const tl = sel.timeline(s, r.tl) ?? sel.mainTimeline(s, p.id);
        const v = sel.latest(s, p.id, tl?.id);
        const name = r.tl && tl && sel.timelines(s, p.id).length > 1 ? tl.name : p.title;
        return (
          <figure key={i} className="cm-ref">
            <MediaFrame kind="video" src={v?.src ?? ''} poster={v?.poster ?? p.poster} aspect={v?.aspect ?? tl?.aspect ?? p.aspect} className="cm-ref-f" onOpen={() => go(`/p/${p.id}${r.tl && tl && tl.id !== sel.mainTimeline(s, p.id)?.id ? `?tl=${tl.id}` : ''}`)} label={`Open ${name}`} />
            <figcaption className="ellipsis" title={name}>{name}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function AvaMsg({ m, projectId, go }: { m: AvaMessage; projectId?: string; go: Go }) {
  const live = useLiveText(m.id);
  const text = live ?? m.text;
  const steps = m.steps ?? [];
  if (!text && !steps.length && !m.link && !m.parts?.length) {
    return m.streaming ? (
      <div className="av-typing" role="status" aria-label="AVA is thinking"><i /></div>
    ) : null;
  }
  return (
    <div className="av-m" data-id={m.id}>
      {text ? <Rich text={text} go={go} projectId={projectId} live={live !== undefined} /> : null}
      {steps.length ? <Work steps={steps} streaming={!!m.streaming} projectId={projectId} go={go} /> : null}
      <Parts m={m} />
      {m.link ? (
        <button type="button" className="av-link" onClick={() => go(m.link!.to)}>
          {m.link.label}
          <Icon name="arrowRight" size={14} />
        </button>
      ) : null}
    </div>
  );
}

/** What AVA did: a reel with one mark for each step. While it works, the step it is on is beside the reel; after,
    one line says what was done, and a press opens the steps. */
function Work({ steps, streaming, projectId, go }: { steps: AvaStep[]; streaming: boolean; projectId?: string; go: Go }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { studio } = useChat();
  const running = steps.find((x) => x.status === 'running');
  // while it works, the step it is on; after, the last thing it did (where the work ended) and how many steps it took
  const last = steps[steps.length - 1];
  const shown = running ?? last;
  const label = shown.label;
  const detail = running ? running.detail : steps.length > 1 ? `${steps.length} steps` : last.detail;
  return (
    <div className={`av-work${running ? ' is-live' : ''}`}>
      <button type="button" className="av-work-h" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} title={open ? 'Hide the steps' : 'Show the steps'}>
        <span className="av-reel" aria-hidden="true">
          {steps.map((st) => <i key={st.id} className={st.status === 'running' ? 'run' : st.detail === STOPPED ? 'stop' : undefined} />)}
          {streaming && !running ? <i className="next" /> : null}
        </span>
        <span className="av-work-l ellipsis">{label}{detail && detail !== STOPPED ? <em>{detail}</em> : null}</span>
        {steps.length > 1 || open ? <Icon name="chevronDown" size={13} className="av-work-chev" /> : null}
      </button>
      {open ? (
        <ol className="av-steps" id={id}>
          {steps.map((st) => <Step key={st.id} st={st} projectId={projectId} canOpen={studio} go={go} />)}
        </ol>
      ) : null}
    </div>
  );
}

function Step({ st, projectId, canOpen, go }: { st: AvaStep; projectId?: string; canOpen: boolean; go: Go }) {
  const running = st.status === 'running';
  const stopped = st.status === 'done' && st.detail === STOPPED;
  return (
    <li className={`av-step${running ? ' run' : ''}${stopped ? ' stop' : ''}`} data-id={st.id} aria-busy={running || undefined}>
      <span className="av-step-ic" aria-hidden="true"><Icon name={ICON[st.kind]} /></span>
      <span className="av-step-t">
        <span className="av-step-l">{st.label}</span>
        {st.detail ? <span className="av-step-d">{st.detail}</span> : null}
      </span>
      <span className="av-step-s">
        {running ? <span className="av-spin" role="img" aria-label="Working" /> : stopped ? <Icon name="minus" size={14} title="Stopped" /> : <Icon name="check" size={14} title="Done" />}
      </span>
      {st.media?.length ? <Thumbs media={st.media} projectId={projectId} canOpen={canOpen} go={go} /> : null}
    </li>
  );
}

function Thumbs({ media, projectId, canOpen, go }: { media: string[]; projectId?: string; canOpen: boolean; go: Go }) {
  const s = useAppState();
  const shown = media.slice(0, 12);
  const extra = media.length - shown.length;
  return (
    <div className="av-grid">
      {shown.map((u, i) => {
        if (!u) return <span key={i} className="av-th av-th-ph" aria-hidden="true" />;
        const g = s.generations.find((x) => x.poster === u || x.src === u);
        const pid = g?.projectId ?? projectId;
        const more = extra > 0 && i === shown.length - 1 ? <span className="av-th-more">+{extra}</span> : null;
        const img = <img src={u} alt="" loading="lazy" decoding="async" draggable={false} />;
        return canOpen && pid ? (
          <button key={i} type="button" className="av-th av-th-btn" data-id={g?.id} title={g?.prompt} aria-label={g ? `Open “${g.prompt}” on the Canvas` : 'Open on the Canvas'} onClick={() => go(`/p/${pid}/canvas`)}>
            {img}{more}
          </button>
        ) : (
          <span key={i} className="av-th" data-id={g?.id}>{img}{more}</span>
        );
      })}
    </div>
  );
}
