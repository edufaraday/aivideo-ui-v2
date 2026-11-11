/* The conversation: what people asked (right, in a quiet bubble), and what AVA did and said (left).
   AVA's work shows as a short list of steps on a thin line; generated media sits under its step as a grid
   that opens the Playground. Suggestions follow AVA's last answer. */
import { useId, useState } from 'react';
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

type Group = { kind: 'user'; m: AvaMessage; i: number } | { kind: 'ava'; ms: { m: AvaMessage; i: number }[] };

function groupMsgs(msgs: AvaMessage[]): Group[] {
  const out: Group[] = [];
  msgs.forEach((m, i) => {
    const last = out[out.length - 1];
    if (m.role === 'user') out.push({ kind: 'user', m, i });
    else if (last?.kind === 'ava') last.ms.push({ m, i });
    else out.push({ kind: 'ava', ms: [{ m, i }] });
  });
  return out;
}

export function Thread({ msgs, projectId, busy, studio, onSend, go }: {
  msgs: AvaMessage[];
  projectId?: string;
  busy: boolean;
  studio: boolean;
  onSend: (text: string) => void;
  go: Go;
}) {
  const s = useAppState();
  const groups = groupMsgs(msgs);
  const lastUser = msgs.map((m) => m.role).lastIndexOf('user');
  const lastMsg = msgs[msgs.length - 1];
  const sugs = lastMsg?.role === 'ava' && !lastMsg.streaming && !busy ? (lastMsg.suggestions ?? []).filter((x) => !/\bclaude\b/i.test(x)) : [];
  return (
    <div className="av-thread" role="log" aria-live="polite" aria-busy={busy} aria-label="Conversation with AVA">
      {groups.map((g) =>
        g.kind === 'user' ? (
          <UserMsg key={g.m.id} m={g.m} mine={(g.m.authorId ?? s.viewer.personId) === s.viewer.personId} />
        ) : (
          <section key={g.ms[0].m.id} className="av-turn" aria-label="AVA">
            <div className="av-turn-h">
              <AvaGlyph size={14} />
              <span>AVA</span>
              <time dateTime={g.ms[0].m.createdAt}>{fmtAgoLong(g.ms[0].m.createdAt)}</time>
            </div>
            {g.ms.map(({ m, i }) => <AvaMsg key={m.id} m={m} recent={i > lastUser} projectId={projectId} studio={studio} go={go} />)}
          </section>
        ),
      )}
      {sugs.length ? (
        <div className="av-sugs" role="group" aria-label="Suggestions">
          {sugs.map((t) => <button key={t} type="button" className="av-sug" onClick={() => onSend(t)}>{t}</button>)}
        </div>
      ) : null}
    </div>
  );
}

function UserMsg({ m, mine }: { m: AvaMessage; mine: boolean }) {
  const s = useAppState();
  const person = sel.person(s, m.authorId ?? s.viewer.personId);
  return (
    <div className="av-u" data-id={m.id}>
      {!mine ? <span className="av-u-name">{person.short}</span> : null}
      <div className="av-u-row">
        <p className="av-bubble"><UserText text={m.text} /></p>
        <Avatar person={person} size="sm" />
      </div>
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
          <span className="av-work-n">{steps.length} steps</span>
          <Icon name="chevronDown" size={14} className="av-work-chev" />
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
          <button key={i} type="button" className="av-th av-th-btn" data-id={g?.id} title={g?.prompt} aria-label={g ? `Open “${g.prompt}” in the Playground` : 'Open in the Playground'} onClick={() => go(`/p/${pid}/playground`)}>
            {img}{more}
          </button>
        ) : (
          <span key={i} className="av-th" data-id={g?.id}>{img}{more}</span>
        );
      })}
    </div>
  );
}
