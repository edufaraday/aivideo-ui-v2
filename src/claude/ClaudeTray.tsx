/* The Claude tray: one dark bar that appears whenever something is waiting to go to Claude.
   Anything can be added to it (notes, directions, library items, a project); it always sends one message. */
import { useMemo, useState } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import { navigate, routes } from '@/app/router';
import { ClaudeGlyph, Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { buildPrompt, openInClaude, TARGETS, trayLabel } from './handoff';
import './claude.css';

export function ClaudeTray() {
  const s = useAppState();
  const [msg, setMsg] = useState('');
  const [expanded, setExpanded] = useState(false);
  const items = s.tray;
  const on = items.length > 0 && s.viewer.role !== 'guest';
  const label = trayLabel(s, items);
  const prompt = useMemo(() => buildPrompt(s, items, msg), [s, items, msg]);
  const target = TARGETS.find((t) => t.value === s.claudeTarget) ?? TARGETS[0];

  const send = async () => {
    const st = getState();
    const me = sel.me(st);
    const via = `${me.short}’s ${target.value === 'copy' ? 'Claude' : target.label}`;
    const sent = [...st.tray];
    const result = await openInClaude(target.value, prompt);
    const noteProjects = [...new Set(sent.filter((i) => i.kind === 'note').map((i) => st.notes.find((n) => n.id === i.id)?.projectId).filter(Boolean))] as string[];
    actions.handedOff(sent, via);
    setMsg('');
    setExpanded(false);
    if (result === 'opened') toast(`Handed off to ${target.label}. Notes show “With Claude” until the next version lands here.`);
    // DEMO ONLY: stands in for Claude finishing the job through the MCP a little later.
    noteProjects.forEach((pid) => {
      window.setTimeout(() => {
        const id = actions.simulateDelivery(pid, via);
        const v = id ? sel.version(getState(), id) : undefined;
        const p = sel.project(getState(), pid);
        if (v && p) toast(`Claude delivered v${v.n} of ${p.title}`, { action: { label: 'Watch', run: () => navigate(routes.project(pid, { v: v.n })) }, ms: 8000 });
      }, 9000);
    });
  };

  return (
    <section className={`ctray${on ? ' on' : ''}${expanded ? ' full' : ''}`} aria-label="Hand off to Claude Code" aria-hidden={!on}>
      {expanded ? (
        <div className="ctray-pv">
          <div className="ctray-pv-h">
            <span>This continues the work in Claude on your computer. Claude gets this message, reads the rest through the AIVideo MCP, and the next version comes back here for review.</span>
            <button className="btn xs ghost" onClick={() => void openInClaude('copy', prompt)}>Copy</button>
          </div>
          <div className="ctray-items">
            {items.map((it) => (
              <span className="ctray-item" key={it.kind + it.id}>
                {trayLabel(s, [it]).names || it.id}
                <button aria-label="Remove" onClick={() => actions.trayRemove(it)}><Icon name="close" size={12} /></button>
              </span>
            ))}
          </div>
          <pre tabIndex={0} aria-label="Message for Claude">{prompt}</pre>
        </div>
      ) : null}
      <div className="ctray-bar">
        <button className="ib" aria-expanded={expanded} aria-label={expanded ? 'Hide the message' : 'Show the message'} onClick={() => setExpanded((e) => !e)}>
          <Icon name={expanded ? 'chevronDown' : 'chevronUp'} />
        </button>
        <span className="ctray-mark" aria-hidden="true"><ClaudeGlyph /></span>
        <div className="ctray-n">
          <b>{label.title}</b>
          <span>{label.names}</span>
        </div>
        <input
          className="ctray-msg"
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          placeholder="Anything to add? (optional)"
          aria-label="Your message for Claude"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send(); }}
        />
        <Menu
          placement="top"
          align="end"
          items={TARGETS.map((t) => ({ label: t.label, checked: t.value === s.claudeTarget, onSelect: () => actions.setClaudeTarget(t.value) }))}
          trigger={(p) => (
            <button className="ctray-tg" {...p} aria-label={`Send to: ${target.label}`}>
              {target.label}<Icon name="chevronDown" size={14} />
            </button>
          )}
        />
        <button className="btn ctray-go" onClick={() => void send()}>{target.open}</button>
        <button className="ib" aria-label="Clear" title="Clear" onClick={() => actions.trayClear()}><Icon name="close" /></button>
      </div>
    </section>
  );
}
