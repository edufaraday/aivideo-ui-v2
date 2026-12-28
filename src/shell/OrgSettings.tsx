/* What the account menu opens: the organization's settings (its plan, the people in it, and the way to its
   context) and what is new. Both are centered pop-ups, like every other one. */
import { useAppState } from '@/data/store';
import type { State } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { INTEGRATIONS, isConnected } from '@/data/integrations';
import { Icon } from '@/ui/Icon';
import { Avatar, Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { holds, team, filesAt } from '@/screens/context/model';
import './org.css';

/* sample numbers: there is no billing behind a prototype */
const CREDITS = { left: 3180, of: 5000 };

export function OrgSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useAppState();
  const people = team(s);
  const me = s.viewer.personId;
  const on = INTEGRATIONS.filter((i) => isConnected(s, i.id)).length;
  const docs = filesAt(s, { kind: 'org' }).length;
  return (
    <Sheet open={open} onClose={onClose} label="Organization settings" className="og" width={560}>
      <header className="og-h">
        <h2>Organization</h2>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>
      <div className="og-b">
        <section className="og-plan">
          <div className="og-plan-t">
            <b>Studio plan</b>
            <span>{CREDITS.left.toLocaleString('en-US')} <em>of {CREDITS.of.toLocaleString('en-US')} credits left</em></span>
          </div>
          <button type="button" className="btn ink sm" onClick={() => toast('Plans are not part of this prototype')}>Upgrade</button>
          <i className="og-meter" style={{ ['--v' as string]: CREDITS.left / CREDITS.of }} aria-hidden="true" />
        </section>
        <section>
          <div className="og-sec-h">
            <h3 className="label">People<span>{people.length}</span></h3>
            <button type="button" className="og-act" onClick={() => toast('Invitations are not part of this prototype')}><Icon name="plus" size={14} />Invite</button>
          </div>
          <ul className="og-people">
            {people.map((x) => (
              <li key={x.id}>
                <Avatar person={x} size="sm" />
                <span className="og-who"><b className="ellipsis">{x.name}{x.id === me ? <em>You</em> : null}</b><span className="ellipsis">{x.title}</span></span>
                <span className="og-role">{x.id === 'eduardo' ? 'Owner' : x.id === 'sofia' ? 'Admin' : 'Member'}</span>
              </li>
            ))}
          </ul>
        </section>
        <button type="button" className="og-ctx" onClick={() => { onClose(); navigate(routes.context()); }}>
          <span className="og-ctx-i"><Icon name="context" size={18} /></span>
          <span className="og-who"><b>Memory</b><span>{holds(s, { kind: 'org' })} things known · {docs} {docs === 1 ? 'document' : 'documents'} · {on} of {INTEGRATIONS.length} integrations</span></span>
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </Sheet>
  );
}

const NEWS: { t: string; d: string; to: () => string }[] = [
  { t: 'Memory', d: 'What AVA knows about the organization, each folder and each project', to: () => routes.context() },
  { t: 'Widgets from a sentence', d: 'Ask Home for the number you want to see', to: () => '/' },
  { t: 'References with /', d: 'Reference a project, a board or a file in Storage in what you write', to: () => '/' },
  { t: 'Integrations', d: 'Connect an ad account, a channel or a drive once, for everyone', to: () => '/memory?view=integrations' },
];
export function WhatsNew({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="What’s new" className="og" width={480}>
      <header className="og-h">
        <h2>What’s new</h2>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>
      <ul className="og-news">
        {NEWS.map((n) => (
          <li key={n.t}><button type="button" onClick={() => { onClose(); navigate(n.to()); }}><b>{n.t}</b><span>{n.d}</span><Icon name="arrowRight" size={15} /></button></li>
        ))}
      </ul>
    </Sheet>
  );
}

/** the organization's context, as the menu counts it */
export const orgKnows = (s: State) => holds(s, { kind: 'org' }) || undefined;
