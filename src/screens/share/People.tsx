/* Who is in. One part for the three things a person shares with people (a project, a folder of projects, a folder of
   Storage), so it reads and works the same wherever Share is pressed:
   - one field adds a person by name, or asks someone by email who is not here yet;
   - the list says who can open it and what each may do: the owner, everyone on the team, then the people added;
   - the link, with one Copy.
   In a project it is the People side of the Share window; a folder opens it as the whole window. */
import { useRef, useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { ShareRole } from '@/data/types';
import { ROLES, accessOf, candidates, facesOf, isEmail, roleLabel, teamOf, type ShareTarget } from '@/data/share';
import { siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, AvatarStack, Dialog, Menu } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import './share-dialog.css';

/** the part itself: the field, who is in, the link */
export function PeoplePanel({ target, onTeam }: { target: ShareTarget; /** told after the team's access changed (a folder of Storage moves between spaces) */ onTeam?: (role: ShareRole | null) => void }) {
  const s = useAppState();
  const a = accessOf(s, target);
  const [q, setQ] = useState('');
  const [role, setRole] = useState<ShareRole>('edit');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  if (!a) return null;

  const me = s.viewer.personId;
  const canChange = s.viewer.role === 'studio';
  // people are offered once something is typed: the window keeps its size until then
  const found = q.trim() ? candidates(s, a, q).slice(0, 5) : [];
  const mail = q.trim().toLowerCase();
  const asks = isEmail(mail) && !a.invited.some((x) => x.email === mail);
  const options: ({ person: string } | { email: string })[] = [...found.map((p) => ({ person: p.id })), ...(asks ? [{ email: mail }] : [])];
  const cur = Math.min(at, Math.max(0, options.length - 1));

  const add = (o: { person: string } | { email: string }) => {
    if ('person' in o) actions.shareWith(target, o.person, role);
    else actions.invite(target, o.email, role);
    setQ(''); setAt(0);
    field.current?.focus();
  };
  const remove = (personId: string) => {
    const p = sel.person(s, personId);
    const was = actions.unshareWith(target, personId);
    toast(`${p.short} no longer has access`, { action: { label: 'Undo', run: () => { if (was) actions.shareWith(target, personId, was); } } });
  };
  const setTeam = (r: ShareRole | null) => { actions.setTeamRole(target, r); onTeam?.(r); };
  const url = `${siteRoot()}${a.path}`;
  const copy = async () => {
    await copyText(url, 'Link copied');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  const roleItems = (now: ShareRole, set: (r: ShareRole) => void) => ROLES.map((r) => ({ label: r.label, checked: now === r.id, onSelect: () => set(r.id) }));
  const team = teamOf(s);

  return (
    <div className="shp">
      {canChange ? (
        <div className="shp-addw">
        <div className="shp-add">
          <Icon name="search" size={16} />
          <input
            ref={field} value={q} spellCheck={false} autoComplete="off" placeholder="Add people by name or email" aria-label="Add people by name or email"
            role="combobox" aria-expanded={open && options.length > 0} aria-controls="shp-sug" aria-autocomplete="list"
            onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt(Math.min(cur + 1, options.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(cur - 1, 0)); }
              else if (e.key === 'Enter') { e.preventDefault(); const o = options[cur]; if (open && o) add(o); }
              else if (e.key === 'Escape' && (open && options.length || q)) { e.stopPropagation(); if (q) setQ(''); else setOpen(false); }
            }}
          />
          <Menu
            align="end" width={190}
            items={roleItems(role, setRole)}
            trigger={(t) => <button type="button" className="shp-role" {...t} aria-label={`New people: ${roleLabel(role)}`}>{roleLabel(role)}<Icon name="chevronDown" size={13} /></button>}
          />
        </div>
          {open && options.length ? (
            <ul className="shp-sug" id="shp-sug" role="listbox" aria-label="People to add">
              {options.map((o, i) => {
                const p = 'person' in o ? sel.person(s, o.person) : null;
                return (
                  <li key={'person' in o ? o.person : o.email} role="option" aria-selected={i === cur}>
                    {/* the pointer goes down before the field loses the cursor: the list must still be there to take the press */}
                    <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onPointerEnter={() => setAt(i)} onClick={() => add(o)}>
                      {p ? <Avatar person={p} /> : <span className="shp-mail" aria-hidden="true"><Icon name="mail" size={15} /></span>}
                      <span className="shp-n"><b className="ellipsis">{p ? p.name : (o as { email: string }).email}</b><small className="ellipsis">{p ? p.title : 'Invite by email'}</small></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : open && q.trim() ? <p className="shp-none">No one by that name. Type an email to invite someone.</p> : null}
        </div>
      ) : null}

      <ul className="shp-list" aria-label="Who has access">
        <li>
          <Avatar person={sel.person(s, a.ownerId)} />
          <span className="shp-n"><b className="ellipsis">{sel.person(s, a.ownerId).name}{a.ownerId === me ? <i> (you)</i> : null}</b></span>
          <span className="shp-role static">Owner</span>
        </li>
        <li>
          <span className="shp-team" aria-hidden="true"><Icon name={a.team ? 'users' : 'lock'} size={15} /></span>
          <span className="shp-n"><b className="ellipsis">Everyone on the team</b><small>{team.length} people</small></span>
          {canChange ? (
            <Menu
              align="end" width={190}
              items={[...roleItems(a.team ?? 'edit', setTeam).map((x) => ({ ...x, checked: a.team !== null && x.checked })), 'sep', { label: 'No access', checked: a.team === null, onSelect: () => setTeam(null) }]}
              trigger={(t) => <button type="button" className={`shp-role${a.team ? '' : ' is-off'}`} {...t} aria-label={`Everyone on the team: ${a.team ? roleLabel(a.team) : 'No access'}`}>{a.team ? roleLabel(a.team) : 'No access'}<Icon name="chevronDown" size={13} /></button>}
            />
          ) : <span className="shp-role static">{a.team ? roleLabel(a.team) : 'No access'}</span>}
        </li>
        {a.people.map((x) => {
          const p = sel.person(s, x.id);
          return (
            <li key={x.id} data-id={x.id}>
              <Avatar person={p} />
              <span className="shp-n"><b className="ellipsis">{p.name}{x.id === me ? <i> (you)</i> : null}</b>{p.role === 'studio' ? null : <small className="ellipsis">{p.title}</small>}</span>
              {canChange ? (
                <Menu
                  align="end" width={190}
                  items={[...roleItems(x.role, (r) => actions.shareWith(target, x.id, r)), 'sep', { label: 'Remove', danger: true, onSelect: () => remove(x.id) }]}
                  trigger={(t) => <button type="button" className="shp-role" {...t} aria-label={`${p.name}: ${roleLabel(x.role)}`}>{roleLabel(x.role)}<Icon name="chevronDown" size={13} /></button>}
                />
              ) : <span className="shp-role static">{roleLabel(x.role)}</span>}
            </li>
          );
        })}
        {a.invited.map((x) => (
          <li key={x.email} data-id={x.email}>
            <span className="shp-mail" aria-hidden="true"><Icon name="mail" size={15} /></span>
            <span className="shp-n"><b className="ellipsis">{x.email}</b><small>Invited</small></span>
            {canChange ? (
              <Menu
                align="end" width={190}
                items={[...roleItems(x.role, (r) => actions.invite(target, x.email, r)), 'sep', { label: 'Cancel the invitation', danger: true, onSelect: () => actions.invite(target, x.email, null) }]}
                trigger={(t) => <button type="button" className="shp-role" {...t} aria-label={`${x.email}: ${roleLabel(x.role)}`}>{roleLabel(x.role)}<Icon name="chevronDown" size={13} /></button>}
              />
            ) : <span className="shp-role static">{roleLabel(x.role)}</span>}
          </li>
        ))}
      </ul>

      <div className="shd-link">
        <Icon name="link" size={16} />
        <input readOnly value={url.replace(/^https?:\/\//, '')} aria-label="Link" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn ink sm shd-copy" onClick={() => void copy()}>{copied ? <><Icon name="check" size={15} />Copied</> : 'Copy link'}</button>
      </div>
    </div>
  );
}

/** Share, for a folder: the People part is the whole window. */
export function SharePeopleDialog({ target, open, onClose, onTeam }: { target: ShareTarget; open: boolean; onClose: () => void; onTeam?: (role: ShareRole | null) => void }) {
  const s = useAppState();
  const a = open ? accessOf(s, target) : null;
  if (!a) return null;
  return (
    <Dialog open onClose={onClose} title={<span className="shp-title"><span>Share</span><b className="ellipsis">{a.name}</b></span>} width={500}>
      <PeoplePanel target={target} onTeam={onTeam} />
    </Dialog>
  );
}

/** Who can open it, said once beside its name: the team or private, and the faces. It opens Share. */
export function AccessChip({ target, onOpen, className }: { target: ShareTarget; onOpen: () => void; className?: string }) {
  const s = useAppState();
  const a = accessOf(s, target);
  if (!a) return null;
  const faces = facesOf(s, a);
  const also = a.invited.length;
  return (
    <button type="button" className={`shp-chip${className ? ` ${className}` : ''}`} onClick={onOpen} title="Share" aria-label={`${a.team ? 'The team has access' : faces.length > 1 ? 'Private, shared with people' : 'Private, only you'}. Share`}>
      <Icon name={a.team ? 'users' : 'lock'} size={14} />
      <span>{a.team ? 'Team' : 'Private'}</span>
      {a.team || faces.length > 1 ? <AvatarStack ids={faces} max={5} size="xs" /> : null}
      {also ? <span className="shp-chip-n">+{also} invited</span> : null}
    </button>
  );
}
