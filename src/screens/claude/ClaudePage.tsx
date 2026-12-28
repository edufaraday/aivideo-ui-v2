/* /claude — the relationship with Claude in one page: connect it, see who is using it, decide what it may do,
   see what it can reach and what it did lately.
   It opens by keeping two kinds of help apart: AVA works inside AIVideo; Claude Code works on your computer and
   hands the next version back here. */
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { actions, fmtAgo, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { ActivityVerb, ClaudeSession, ClaudeTarget, Permissions, State } from '@/data/types';
import { Link, routes, setQuery, useLocation } from '@/app/router';
import { ClaudeGlyph, Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar, ClaudeAvatar, Segmented, Switch, Timecode } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { MCP_URL, openInClaude } from '@/claude/handoff';
import { scrollBehavior, usePhone } from '@/screens/project/canvas/usePhone';
import './claude-page.css';

type AppKey = 'code' | 'desktop' | 'web';
const APPS: { value: AppKey; label: string }[] = [
  { value: 'code', label: 'Claude Code' },
  { value: 'desktop', label: 'Claude desktop' },
  { value: 'web', label: 'claude.ai' },
];
const APP_TARGET: Record<AppKey, { target: ClaudeTarget; ask: string }> = {
  code: { target: 'code', ask: 'Ask in Claude Code' },
  desktop: { target: 'chat', ask: 'Ask in Claude' },
  web: { target: 'web', ask: 'Ask on claude.ai' },
};
const CLI = `claude mcp add --transport http aivideo ${MCP_URL}`;

/** The AIVideo MCP, grouped the way people think about the work. Names match the MCP exactly. */
const TOOL_GROUPS: { name: string; desc: string; tools: string[] }[] = [
  { name: 'Account and research', desc: 'Who you are, the clients you work with, credits and what the Library holds.', tools: ['get_context'] },
  { name: 'Projects', desc: 'Start a project, rename it and keep its brief up to date.', tools: ['create_project', 'rename_project', 'update_context'] },
  { name: 'Files and assets', desc: 'The footage, images, audio and documents a project uses.', tools: ['list_project_files', 'upload_file_to_project', 'move_project_file', 'copy_project_files', 'delete_project_files'] },
  { name: 'Library', desc: 'Save a logo, product, character, style, voice or skill for every project to use.', tools: ['create_library_reference'] },
  { name: 'Generation', desc: 'Make images, video and voice, and check what it costs first.', tools: ['generate_media', 'preview_cost'] },
  { name: 'Timeline', desc: 'Place and remove clips, and add transitions between them.', tools: ['place_clips', 'delete_clips', 'add_transitions'] },
  { name: 'Canvas', desc: 'Read and arrange boards and directions.', tools: ['get_canvas_scene', 'add_canvas_nodes', 'update_canvas_nodes', 'delete_canvas_nodes', 'group_canvas_nodes', 'ungroup_canvas_frames'] },
  { name: 'Rendering and review', desc: 'Render frames and versions, read notes and answer them.', tools: ['render_frame', 'render_project_video', 'check_render_video_progress', 'list_comments', 'add_comment', 'reply_to_comment', 'resolve_comment'] },
];
const TOOL_COUNT = TOOL_GROUPS.reduce((n, g) => n + g.tools.length, 0);

const VERB: Record<ActivityVerb, string> = {
  commented: 'Commented on', approved: 'Approved', delivered: 'Delivered', shared: 'Shared', added: 'Added',
  resolved: 'Resolved a note on', chose: 'Chose', liked: 'Liked', requested: 'Requested', assigned: 'Assigned', invited: 'Invited to',
};

/** Studio people move between clients; following a link into another client's project switches to it.
    Modified clicks open a new tab, so they leave this tab's client alone. */
function enterWorkspace(id: string) {
  return (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (getState().workspaceId !== id) actions.setWorkspace(id);
  };
}

export function ClaudePage() {
  const s = useAppState();
  const ws = sel.workspace(s);
  return (
    <div className="page">
      <div className="page-in cl-in">
        <header className="page-head cl-head">
          <ClaudeGlyph size={44} className="cl-glyph" />
          <h1 className="t-title">Claude</h1>
          <p>
            Connect Claude once and it can read this workspace (projects, notes and the Library), make new versions and
            reply to notes. People decide what ships.
          </p>
        </header>

        <TwoKinds />

        <section className="sec" aria-labelledby="cl-connect-h">
          <div className="sec-h"><h2 className="label" id="cl-connect-h">Connect</h2></div>
          <Connect />
        </section>

        <section className="sec" aria-labelledby="cl-now-h">
          <Sessions />
        </section>

        <section className="sec" aria-labelledby="cl-may-h">
          <div className="sec-h">
            <h2 className="label" id="cl-may-h">What Claude may do in {ws.name}</h2>
            <span className="t-small mute">{s.viewer.role === 'studio' ? `Applies to every Claude connected to ${ws.name}` : 'Set by AIVideo Studio'}</span>
          </div>
          <PermissionsPanel />
        </section>

        <section className="sec" aria-labelledby="cl-reach-h">
          <div className="sec-h">
            <h2 className="label" id="cl-reach-h">What Claude can reach</h2>
            <span className="t-small mute">{TOOL_COUNT} tools in the AIVideo MCP</span>
          </div>
          <Reach permissions={sel.permissions(s)} />
        </section>

        <section className="sec" aria-labelledby="cl-recent-h">
          <div className="sec-h"><h2 className="label" id="cl-recent-h">Recently, Claude</h2></div>
          <Recently />
        </section>

        <section className="sec" aria-labelledby="cl-agents-h">
          <div className="sec-h"><h2 className="label" id="cl-agents-h">For agents</h2></div>
          <ForAgents />
        </section>
      </div>
    </div>
  );
}

/* ====================================================================================================
   AVA and Claude: two kinds of help, said once, side by side
   ==================================================================================================== */
function TwoKinds() {
  const s = useAppState();
  const phone = usePhone();
  const connected = visibleSessions(s).length > 0;
  const toConnect = () => {
    const el = document.getElementById('cl-connect');
    el?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    el?.focus({ preventScroll: true });
  };
  return (
    <section className="cl-duo" aria-label="AVA and Claude Code">
      <article className="cl-who">
        <div className="cl-who-h">
          <span className="cl-who-mark ava" aria-hidden="true"><AvaGlyph size={22} /></span>
          <h2 className="cl-ava-word">AVA</h2>
        </div>
        <p>
          Your copilot inside AIVideo. {phone ? <>Open it anywhere from the AVA tab.</> : <>Open it anywhere with <kbd>⌘J</kbd>.</>}{' '}
          It reads notes, generates on the Canvas and edits the cut.
        </p>
        {s.viewer.role !== 'guest' ? (
          <div className="cl-who-f">
            <button type="button" className="btn sm cl-who-ava" onClick={() => actions.avaToggle(!s.avaOpen)}>
              <AvaGlyph size={16} filled={s.avaOpen} />{s.avaOpen ? 'Close AVA' : 'Open AVA'}
            </button>
          </div>
        ) : null}
      </article>
      <article className="cl-who">
        <div className="cl-who-h">
          <span className="cl-who-mark claude" aria-hidden="true"><ClaudeGlyph size={20} /></span>
          <h2>Claude Code</h2>
        </div>
        <p>On your computer. Hand off notes or a brief; the next version comes back here for review.</p>
        <div className="cl-who-f">
          <button type="button" className="btn sm" onClick={toConnect}>{connected ? 'Connection details' : 'Connect Claude Code'}</button>
          <span className="cl-who-st">
            <span className={`cl-dot${connected ? ' on' : ''}`} aria-hidden="true" />
            {connected ? 'Connected' : 'Not connected yet'}
          </span>
        </div>
      </article>
    </section>
  );
}

/* ====================================================================================================
   Connect
   ==================================================================================================== */
function Connect() {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const ws = sel.workspace(s);
  // a phone can't open Claude Code or the desktop app, so it starts on claude.ai
  const fallback: AppKey = phone ? 'web' : s.claudeTarget === 'chat' ? 'desktop' : s.claudeTarget === 'web' ? 'web' : 'code';
  const q = query.get('app');
  const app: AppKey = q === 'code' || q === 'desktop' || q === 'web' ? q : fallback;
  // what this viewer can see: a client isn't told "connected" because of another client's sessions
  const connected = visibleSessions(s).length > 0;
  const tryPrompt = `Using AIVideo, what needs me in ${ws.name} today? List open notes with timecodes and links.`;

  return (
    <div className="panel cl-connect" id="cl-connect" tabIndex={-1}>
      <p className="cl-status">
        <span className={`cl-dot${connected ? ' on' : ''}`} aria-hidden="true" />
        {connected ? 'Connected through the AIVideo MCP' : 'Not connected yet'}
      </p>

      <div className="cl-addr">
        <label className="t-small mute" htmlFor="cl-mcp">MCP address</label>
        <div className="cl-addr-row">
          <input id="cl-mcp" className="input mono" readOnly value={MCP_URL} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn pri" onClick={() => void copyText(MCP_URL, 'MCP address copied')}>
            <Icon name="copy" />Copy
          </button>
        </div>
      </div>

      <div className="cl-how">
        <Segmented value={app} options={APPS} onChange={(v) => setQuery({ app: v })} label="Where you use Claude" />
        {app === 'code' ? (
          <div className="cl-how-b">
            <div className="cl-code">
              <pre className="mono" tabIndex={0} aria-label="Command to add the AIVideo MCP"><code>{CLI}</code></pre>
              <button type="button" className="ib sm" aria-label="Copy the command" title="Copy" onClick={() => void copyText(CLI, 'Command copied. Paste it into your terminal.')}>
                <Icon name="copy" />
              </button>
            </div>
            <p>
              Run <code>/mcp</code> in Claude Code and sign in with your AIVideo account. Claude registers itself; there’s no API key.
            </p>
          </div>
        ) : (
          <div className="cl-how-b">
            <ol className="cl-steps">
              <li>{app === 'desktop' ? 'In the Claude app' : 'On claude.ai'}, open <b>Settings</b> → <b>Connectors</b>.</li>
              <li>Choose <b>Add custom connector</b>.</li>
              <li>Name it AIVideo and paste the address above.</li>
              <li>Choose <b>Connect</b>, then sign in with your AIVideo account.</li>
            </ol>
            <p>Claude registers itself when you sign in; there’s no API key.</p>
          </div>
        )}

        <div className="cl-try">
          <div className="cl-try-t">
            <span className="t-micro mute">Then try</span>
            <q>{tryPrompt}</q>
          </div>
          <button type="button" className="btn claude sm" onClick={() => void ask(app, tryPrompt)}>
            <ClaudeGlyph />{APP_TARGET[app].ask}
          </button>
        </div>
      </div>
    </div>
  );
}

async function ask(app: AppKey, prompt: string) {
  const { target } = APP_TARGET[app];
  const result = await openInClaude(target, prompt);
  // claude:// links fail silently when the app isn't installed; a new claude.ai tab is its own confirmation
  if (result === 'opened' && target !== 'web') {
    const name = APPS.find((a) => a.value === app)?.label ?? 'Claude';
    toast(`Sent to ${name}. Nothing opened?`, { action: { label: 'Copy the question', run: () => void copyText(prompt, 'Question copied') } });
  }
}

/* ====================================================================================================
   Working now
   ==================================================================================================== */

/** Studio sees every session. Clients see their own people, and studio sessions working on their projects. */
function visibleSessions(s: State): ClaudeSession[] {
  const mine = new Set(sel.myWorkspaces(s).map((w) => w.id));
  const list = s.viewer.role === 'studio'
    ? s.sessions
    : s.sessions.filter((x) => {
        if (mine.has(sel.person(s, x.personId).org)) return true;
        const p = x.projectId ? sel.project(s, x.projectId) : undefined;
        return x.status === 'active' && !!p && mine.has(p.workspaceId);
      });
  return [...list].sort((a, b) => (a.status === b.status ? b.lastActive.localeCompare(a.lastActive) : a.status === 'active' ? -1 : 1));
}

function idleFor(iso: string): string {
  const m = /^(\d+)([mhd])$/.exec(fmtAgo(iso));
  if (!m) return fmtAgo(iso) === 'now' ? '' : `since ${fmtAgo(iso)}`;
  const n = Number(m[1]);
  return m[2] === 'm' ? `${n} min` : m[2] === 'h' ? `${n} h` : `${n} ${n === 1 ? 'day' : 'days'}`;
}

function lastSeen(iso: string): string {
  const d = new Date(iso);
  const age = Date.now() - d.getTime();
  if (age < 86_400_000) return fmtAgoLong(iso);
  if (age < 7 * 86_400_000) return d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Sessions() {
  const s = useAppState();
  const list = useMemo(() => visibleSessions(s), [s]);
  const working = list.filter((x) => x.status === 'active').length;
  return (
    <>
      <div className="sec-h">
        <h2 className="label" id="cl-now-h">Working now</h2>
        {list.length ? <span className="t-small mute">{working} working · {list.length} connected</span> : null}
      </div>
      {list.length ? (
        <ul className="panel cl-rows">
          {list.map((x) => <SessionRow key={x.id} x={x} />)}
        </ul>
      ) : (
        <div className="empty">
          <b>No one has connected Claude yet</b>
          <span>Follow the steps above. Sessions show up here as soon as someone signs in.</span>
        </div>
      )}
    </>
  );
}

function SessionRow({ x }: { x: ClaudeSession }) {
  const s = useAppState();
  const person = sel.person(s, x.personId);
  const p = x.projectId ? sel.project(s, x.projectId) : undefined;
  const canOpen = !!p && sel.myWorkspaces(s).some((w) => w.id === p.workspaceId);
  const active = x.status === 'active';
  const idle = idleFor(x.lastActive);
  return (
    <li className="cl-ses" data-id={x.id}>
      <Avatar person={person} size="lg" online={active} />
      <div className="cl-ses-who">
        <span className="cl-ses-name ellipsis">{person.short}’s {x.app}</span>
        <span className="t-small mute ellipsis">{x.device}</span>
      </div>
      <div className="cl-ses-st">
        {active ? (
          <>
            <span className="cl-dot live" aria-hidden="true" />
            {p ? (
              <span className="ellipsis">
                Working in{' '}
                {canOpen ? (
                  <Link to={routes.project(p.id)} data-id={p.id} onClick={enterWorkspace(p.workspaceId)}>{p.title}</Link>
                ) : <b>{p.title}</b>}
              </span>
            ) : <span>Active</span>}
          </>
        ) : (
          <>
            <span className="cl-dot" aria-hidden="true" />
            <span className="mute">Idle{idle ? ` · ${idle}` : ''}</span>
          </>
        )}
      </div>
      <time className="cl-ses-t t-small mute" dateTime={x.lastActive} title="Last active">{lastSeen(x.lastActive)}</time>
    </li>
  );
}

/* ====================================================================================================
   What Claude may do
   ==================================================================================================== */
function PermissionsPanel() {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const perm = sel.permissions(s);
  const [limit, setLimit] = useState(String(perm.generateLimit));
  useEffect(() => { setLimit(String(perm.generateLimit)); }, [perm.generateLimit]);

  const commitLimit = () => {
    const n = Math.round(Number(limit));
    if (!Number.isFinite(n) || n < 1) { setLimit(String(perm.generateLimit)); return; }
    const v = Math.min(n, 1000);
    setLimit(String(v));
    if (v !== perm.generateLimit) {
      actions.setPermissions({ generateLimit: v });
      toast(`Claude can now spend up to ${v} credits a request without asking`);
    }
  };

  const allowed = (v: boolean) => <span className="cl-val">{v ? 'Allowed' : 'Not allowed'}</span>;

  return (
    <ul className="panel cl-rows">
      <li className="cl-perm">
        <div className="cl-perm-t">
          <h3>Generate media</h3>
          <p>
            {perm.generate === 'ask'
              ? 'Claude checks the cost and asks before it makes images, video or voice.'
              : 'Claude makes images, video and voice without asking, up to the limit. Bigger requests still ask.'}
          </p>
        </div>
        <div className="cl-perm-c">
          {studio ? (
            <>
              <Segmented
                size="sm"
                label="Generate media"
                value={perm.generate}
                options={[{ value: 'ask', label: 'Ask first' }, { value: 'allow', label: 'Allowed' }]}
                onChange={(v) => actions.setPermissions({ generate: v })}
              />
              {perm.generate === 'allow' ? (
                <label className="cl-limit">
                  up to
                  <input
                    className="input mono"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    step={1}
                    value={limit}
                    aria-label="Credit limit for each request"
                    onChange={(e) => setLimit(e.target.value)}
                    onBlur={commitLimit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') { setLimit(String(perm.generateLimit)); }
                    }}
                  />
                  credits a request
                </label>
              ) : null}
            </>
          ) : (
            <span className="cl-val">{perm.generate === 'ask' ? 'Ask first' : `Allowed, up to ${perm.generateLimit} credits a request`}</span>
          )}
        </div>
      </li>
      <PermRow
        title="Deliver new versions"
        desc="Claude can render a new version into a project. It never sends it to the client."
        studio={studio}
        value={perm.deliverVersions}
        onChange={(v) => actions.setPermissions({ deliverVersions: v })}
        readOnly={allowed(perm.deliverVersions)}
      />
      <PermRow
        title="Resolve notes"
        desc="Usually the person who wrote a note resolves it."
        studio={studio}
        value={perm.resolveNotes}
        onChange={(v) => actions.setPermissions({ resolveNotes: v })}
        readOnly={allowed(perm.resolveNotes)}
      />
      <PermRow
        title="Share with clients"
        desc="Sending a version for review stays with people."
        studio={studio}
        value={perm.shareWithClient}
        onChange={(v) => actions.setPermissions({ shareWithClient: v })}
        readOnly={allowed(perm.shareWithClient)}
      />
    </ul>
  );
}

function PermRow({ title, desc, studio, value, onChange, readOnly }: {
  title: string; desc: string; studio: boolean; value: boolean; onChange: (v: boolean) => void; readOnly: ReactNode;
}) {
  return (
    <li className="cl-perm">
      <div className="cl-perm-t">
        <h3>{title}</h3>
        <p>{desc}</p>
      </div>
      <div className="cl-perm-c">
        {studio ? <Switch checked={value} onChange={onChange} label={title} /> : readOnly}
      </div>
    </li>
  );
}

/* ====================================================================================================
   What Claude can reach
   ==================================================================================================== */
function Reach({ permissions: perm }: { permissions: Permissions }) {
  const off = new Set<string>();
  if (!perm.deliverVersions) off.add('render_project_video');
  if (!perm.resolveNotes) off.add('resolve_comment');
  return (
    <>
      <div className="cl-reach">
        {TOOL_GROUPS.map((g) => (
          <article className="cl-tg" key={g.name}>
            <h3>{g.name}</h3>
            <p>{g.desc}</p>
            <ul className="cl-tools" aria-label={`${g.name} tools`}>
              {g.tools.map((t) => {
                const isOff = off.has(t);
                const asks = t === 'generate_media' && perm.generate === 'ask';
                return (
                  <li key={t}>
                    <code className={`tag mono cl-tool${isOff ? ' off' : ''}`} title={isOff ? 'Turned off for this workspace' : asks ? 'Asks before spending credits' : undefined}>
                      {isOff ? <Icon name="lock" /> : null}
                      {t}
                      {isOff ? <span className="vh"> (turned off)</span> : asks ? <span className="vh"> (asks first)</span> : null}
                    </code>
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
      {off.size ? (
        <p className="cl-foot t-small mute"><Icon name="lock" size={13} />Turned off above, under What Claude may do.</p>
      ) : null}
    </>
  );
}

/* ====================================================================================================
   Recently, Claude
   ==================================================================================================== */
type RecentItem = {
  key: string;
  dataId: string;
  at: string;
  workspaceId: string;
  verb: string;
  object: string;
  quote?: string;
  t?: number;
  tEnd?: number;
  studioOnly?: boolean;
  to: string;
};

/** What Claude did, across every client the viewer can see. Clients never see unsent versions or studio-only notes. */
function claudeRecently(s: State): RecentItem[] {
  const mine = new Set(sel.myWorkspaces(s).map((w) => w.id));
  const studio = s.viewer.role === 'studio';
  const canSee = (projectId: string, versionId?: string) =>
    studio || !versionId || sel.visibleVersions(s, projectId).some((v) => v.id === versionId);
  const out: RecentItem[] = [];

  s.activity.forEach((a) => {
    if (a.actorId !== 'claude' || !mine.has(a.workspaceId)) return;
    if (a.projectId && !canSee(a.projectId, a.versionId)) return;
    const v = sel.version(s, a.versionId);
    out.push({
      key: a.id, dataId: a.versionId ?? a.projectId ?? a.id, at: a.createdAt, workspaceId: a.workspaceId,
      verb: VERB[a.verb], object: a.text, quote: a.quote, t: a.t,
      to: a.projectId ? routes.project(a.projectId, { v: v?.n, t: a.t, note: a.noteId }) : routes.home(),
    });
  });

  s.notes.forEach((n) => {
    const p = sel.project(s, n.projectId);
    if (!p || !mine.has(p.workspaceId)) return;
    if (!studio && (n.visibility !== 'everyone' || !canSee(n.projectId, n.versionId))) return;
    const v = sel.version(s, n.versionId);
    const author = sel.person(s, n.authorId);
    n.replies.forEach((r) => {
      if (r.authorId !== 'claude') return;
      out.push({
        key: r.id, dataId: n.id, at: r.createdAt, workspaceId: p.workspaceId,
        verb: `Replied to ${author.short}’s note on`, object: p.title, quote: r.body, t: n.t, tEnd: n.tEnd,
        studioOnly: n.visibility === 'studio',
        to: routes.project(p.id, { v: v?.n, t: n.t, note: n.id }),
      });
    });
  });

  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
}

function Recently() {
  const s = useAppState();
  const items = useMemo(() => claudeRecently(s), [s]);
  if (!items.length) {
    return (
      <div className="empty">
        <b>Nothing from Claude yet</b>
        <span>When Claude delivers a version or replies to a note, it shows up here.</span>
      </div>
    );
  }
  return (
    <ul className="cl-acts">
      {items.map((it) => {
        const other = it.workspaceId !== s.workspaceId ? sel.workspace(s, it.workspaceId).name : '';
        return (
          <li key={it.key} data-id={it.dataId}>
            <Link to={it.to} className="cl-act" onClick={enterWorkspace(it.workspaceId)}>
              <ClaudeAvatar size="sm" />
              <span className="cl-act-b">
                <span className="cl-act-s">
                  {it.verb} <b>{it.object}</b>
                  {it.t !== undefined ? <> at <Timecode t={it.t} tEnd={it.tEnd} /></> : null}
                </span>
                {it.quote ? <span className="cl-act-q">{it.quote}</span> : null}
              </span>
              <span className="cl-act-m">
                <time dateTime={it.at}>{fmtAgoLong(it.at)}</time>
                {other ? <span>{other}</span> : null}
                {it.studioOnly ? <span>Studio only</span> : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ====================================================================================================
   For agents
   ==================================================================================================== */
function ForAgents() {
  return (
    <div className="cl-agents">
      <div className="cl-agents-t">
        <h3>What agents read</h3>
        <p>
          <code>llms.txt</code> describes every page and object in AIVideo and the MCP tool that reaches it. Projects,
          versions, notes and Library items each have a stable ID and a link, so an agent driving a browser finds them by name.
        </p>
      </div>
      <a className="btn line" href="/llms.txt" target="_blank" rel="noopener">Open llms.txt<Icon name="external" /></a>
    </div>
  );
}
