/* The conversation, and nothing around it. What you said sits on the right in a quiet bubble; a teammate's words
   sit on the left under their first name; AVA speaks in plain text on the page, with no box of its own. Nothing
   here has an outline. What AVA did is one grey line that opens into its steps; what it made sits under the step
   as pictures that open the Canvas. A time appears only where the conversation paused. What could be said next
   follows AVA's last answer as plain lines. */
import { Fragment, useId, useState } from 'react';
import { fmtAgoLong, sel, useAppState } from '@/data/store';
import type { AvaMessage, AvaStep, AvaStepKind } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { STOPPED, useLiveText } from './engine';
import { Rich, UserText } from './Rich';

type Go = (to: string) => void;

const ICON: Record<AvaStepKind, string> = { read: 'note', search: 'search', generate: 'sparkle', edit: 'scissors', render: 'film', think: 'bolt', library: 'library' };
const VERB: Record<AvaStepKind, string> = { read: 'read', search: 'searched', generate: 'generated', edit: 'edited', render: 'rendered', think: 'planned', library: 'used the Library' };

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

export function Thread({ msgs, projectId, busy, studio, names, onSend, go }: {
  msgs: AvaMessage[];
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
  const lastUser = msgs.map((m) => m.role).lastIndexOf('user');
  const lastMsg = msgs[msgs.length - 1];
  const sugs = lastMsg?.role === 'ava' && !lastMsg.streaming && !busy ? (lastMsg.suggestions ?? []).filter((x) => !/\bclaude\b/i.test(x)) : [];
  const mine = sel.me(s).short;
  return (
    <div className="av-thread" role="log" aria-live="polite" aria-busy={busy} aria-label="The project's conversation">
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
                <span className="cm-who"><AvaGlyph size={13} />AVA</span>
                {g.ms.map(({ m, i }) => <AvaMsg key={m.id} m={m} recent={i > lastUser} projectId={projectId} studio={studio} go={go} />)}
              </article>
            ) : (
              <article className={`cm ${own ? 'cm-me' : 'cm-them'}`} aria-label={own ? 'You' : person.name}>
                {own ? null : <span className="cm-who">{person.short}</span>}
                <div className="cm-row">
                  {own ? null : <Avatar person={person} size="xs" />}
                  <div className="cm-bubs">
                    {g.ms.map(({ m }) => <p key={m.id} className="cm-bub" data-id={m.id} title={new Date(m.createdAt).toLocaleString()}><UserText text={m.text} names={names} me={mine} /></p>)}
                  </div>
                </div>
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
  );
}

function AvaMsg({ m, recent, projectId, studio, go }: { m: AvaMessage; recent: boolean; projectId?: string; studio: boolean; go: Go }) {
  const live = useLiveText(m.id);
  const text = live ?? m.text;
  const steps = m.steps ?? [];
  if (!text && !steps.length && !m.link) {
    return m.streaming ? (
      <div className="av-typing" role="status" aria-label="AVA is thinking"><i /><i /><i /></div>
    ) : null;
  }
  return (
    <div className="av-m" data-id={m.id}>
      {text ? <Rich text={text} go={go} projectId={projectId} live={live !== undefined} /> : null}
      {steps.length ? <Work steps={steps} streaming={!!m.streaming} defaultOpen={recent} projectId={projectId} canOpen={studio} go={go} /> : null}
      {m.link ? (
        <button type="button" className="av-link" onClick={() => go(m.link!.to)}>
          {m.link.label}
          <Icon name="arrowRight" size={14} />
        </button>
      ) : null}
    </div>
  );
}

function Work({ steps, streaming, defaultOpen, projectId, canOpen, go }: { steps: AvaStep[]; streaming: boolean; defaultOpen: boolean; projectId?: string; canOpen: boolean; go: Go }) {
  const [open, setOpen] = useState(defaultOpen || streaming);
  const id = useId();
  const fold = !streaming && steps.length > 3;
  const show = !fold || open;
  const verbs = [...new Set(steps.map((x) => VERB[x.kind]))];
  const summary = verbs.length > 1 ? `${verbs.slice(0, -1).join(', ')} and ${verbs[verbs.length - 1]}` : verbs[0];
  return (
    <div className="av-work">
      {fold ? (
        <button type="button" className="av-work-h" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          <span className="ellipsis">{summary.charAt(0).toUpperCase() + summary.slice(1)}</span>
          <Icon name="chevronDown" size={13} className="av-work-chev" />
        </button>
      ) : null}
      {show ? (
        <ol className="av-steps" id={id}>
          {steps.map((st) => <Step key={st.id} st={st} projectId={projectId} canOpen={canOpen} go={go} />)}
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
