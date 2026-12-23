/* Everything AIVideo hands to Claude goes through here.
   - buildPrompt(): a short, exact message naming objects by ID so Claude can fetch the rest over the AIVideo MCP.
   - openInClaude(): Claude Code / Claude desktop deep links (the same ones the AIVideo Brain uses), or the clipboard.
   This is the handoff to the person's own Claude. AVA, the in-app copilot, lives in src/ava. */
import type { ClaudeTarget, State, TrayItem } from '@/data/types';
import { fmtTime, KIND_LABEL, sel } from '@/data/store';
import { copyText, toast } from '@/ui/toast';
import { siteRoot } from '@/app/router';

export const MCP_URL = 'https://mcp.aivideo.com';
export const TARGETS: { value: ClaudeTarget; label: string; open: string }[] = [
  { value: 'code', label: 'Claude Code', open: 'Hand off to Claude Code' },
  { value: 'chat', label: 'Claude app', open: 'Hand off to Claude' },
  { value: 'web', label: 'claude.ai', open: 'Hand off on claude.ai' },
  { value: 'copy', label: 'Copy the message', open: 'Copy the message' },
];

const origin = () => siteRoot();

export function trayLabel(s: State, items: TrayItem[]): { title: string; names: string } {
  const by = (k: TrayItem['kind']) => items.filter((i) => i.kind === k);
  const parts: string[] = [];
  const notes = by('note'), lib = by('library'), dirs = by('direction'), projs = by('project'), vers = by('version');
  if (notes.length) parts.push(`${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`);
  if (vers.length) parts.push(`${vers.length} ${vers.length === 1 ? 'version' : 'versions'}`);
  if (dirs.length) parts.push(`${dirs.length} ${dirs.length === 1 ? 'direction' : 'directions'}`);
  if (lib.length) parts.push(`${lib.length} from the Library`);
  if (projs.length) parts.push(`${projs.length} ${projs.length === 1 ? 'project' : 'projects'}`);
  const names = items.slice(0, 3).map((i) => nameOf(s, i)).filter(Boolean).join(', ');
  return { title: parts.join(' · ') || 'Nothing yet', names };
}

function nameOf(s: State, i: TrayItem): string {
  switch (i.kind) {
    case 'note': { const n = s.notes.find((x) => x.id === i.id); return n ? `${fmtTime(n.t)} ${sel.person(s, n.authorId).short}` : ''; }
    case 'library': return sel.libraryItem(s, i.id)?.name ?? '';
    case 'direction': { const d = s.directions.find((x) => x.id === i.id); return d ? `${d.code} ${d.title}` : ''; }
    case 'project': return sel.project(s, i.id)?.title ?? '';
    case 'version': { const v = sel.version(s, i.id); return v ? `v${v.n}` : ''; }
  }
}

/** The message Claude receives. Short, specific, every object with its ID and link. */
export function buildPrompt(s: State, items: TrayItem[], message = ''): string {
  const L: string[] = [];
  const notes = items.filter((i) => i.kind === 'note').map((i) => s.notes.find((n) => n.id === i.id)!).filter(Boolean);
  const projectIds = new Set<string>();
  notes.forEach((n) => projectIds.add(n.projectId));
  items.filter((i) => i.kind === 'project').forEach((i) => projectIds.add(i.id));
  items.filter((i) => i.kind === 'direction').forEach((i) => { const d = s.directions.find((x) => x.id === i.id); if (d) projectIds.add(d.projectId); });
  items.filter((i) => i.kind === 'version').forEach((i) => { const v = sel.version(s, i.id); if (v) projectIds.add(v.projectId); });
  if (notes.length) {
    const p = sel.project(s, notes[0].projectId);
    const latest = p ? sel.latest(s, p.id) : undefined;
    L.push(`Make v${(latest?.n ?? 0) + 1} of “${p?.title}”, addressing ${notes.length === 1 ? 'this note' : `these ${notes.length} notes`} on v${latest?.n ?? ''}.`);
  } else {
    L.push('From AIVideo.');
  }
  if (message.trim()) L.push('', message.trim());

  projectIds.forEach((pid) => {
    const p = sel.project(s, pid); if (!p) return;
    const latest = sel.latest(s, pid);
    L.push('', `## Project: ${p.title}`, `- project_id: \`${p.id}\``, `- Link: ${origin()}/p/${p.id}${latest ? `?v=${latest.n}` : ''}`);
    if (latest) L.push(`- Latest version: v${latest.n} (\`${latest.id}\`), ${fmtTime(latest.duration)}, ${latest.aspect ?? sel.timeline(s, latest.timelineId)?.aspect ?? p.aspect}`);
    L.push(`- Brief: ${p.brief}`);
  });

  if (notes.length) {
    L.push('', '## Notes to address');
    notes.forEach((n, i) => {
      const a = sel.person(s, n.authorId);
      const org = a.org === 'studio' ? 'Studio' : a.org === 'guest' ? 'Guest' : 'Reviewer';
      L.push(`${i + 1}. **${n.tEnd !== undefined ? `${fmtTime(n.t)}–${fmtTime(n.tEnd)}` : fmtTime(n.t)}** — ${a.name} (${org}${n.visibility === 'studio' ? ', studio only' : ''}): ${n.body}${n.drawing ? ' _(has a drawing: call render_frame with this review_comment_id to see it)_' : ''}`);
      L.push(`   - review_comment_id: \`${n.id}\``);
      n.replies.forEach((r) => L.push(`   - ${sel.person(s, r.authorId).short} replied: ${r.body}`));
    });
  }

  const dirs = items.filter((i) => i.kind === 'direction').map((i) => s.directions.find((d) => d.id === i.id)!).filter(Boolean);
  if (dirs.length) {
    L.push('', '## Directions');
    dirs.forEach((d) => L.push(`- ${d.code} ${d.title} (\`${d.id}\`, ${d.status}): ${d.rationale}`));
  }

  const lib = items.filter((i) => i.kind === 'library').map((i) => sel.libraryItem(s, i.id)!).filter(Boolean);
  if (lib.length) {
    L.push('', '## From the Library');
    lib.forEach((it) => L.push(`- ${KIND_LABEL[it.kind].one}: **${it.name}** (\`${it.id}\`). ${it.description}`));
  }

  L.push('', '## How');
  L.push(`Use the AIVideo MCP (${MCP_URL}).`);
  if (notes.length) {
    L.push('- `list_comments(project_id)` for the full thread; `render_frame` for any note with a drawing.');
    L.push('- Follow the workspace skills in the Library (`get_context(types=["skill"])`), especially the brand rules.');
    L.push('- When the new version is rendered, reply to each note with what you changed (`reply_to_comment`). Don’t resolve notes; the person who wrote them does.');
    L.push('- Studio-only notes stay internal. Never quote them to the client.');
  } else {
    L.push('- `get_context` with the IDs above for anything you need.');
  }
  return L.join('\n');
}

/** Open the prompt in Claude. Long prompts go through the clipboard. Returns what happened, for the UI. */
export async function openInClaude(target: ClaudeTarget, prompt: string): Promise<'opened' | 'copied' | 'pasted'> {
  if (target === 'copy') { await copyText(prompt, 'Copied. Paste it into Claude.'); return 'copied'; }
  const enc = encodeURIComponent(prompt);
  const long = enc.length > 7000;
  const base = target === 'code' ? 'claude://code/new' : target === 'chat' ? 'claude://claude.ai/new' : 'https://claude.ai/new';
  if (long) await copyText(prompt, 'The message is long, so it’s on your clipboard. Paste it into Claude.');
  const url = long ? base : `${base}?q=${enc}`;
  if (target === 'web') window.open(url, '_blank', 'noopener');
  else window.location.href = url;
  return long ? 'pasted' : 'opened';
}

export function claudeDone(note: string) { toast(note); }
