/* Formats: a project saved so the team can make it again. Shared helpers for the Home row, the preview and the
   "Save as a format" dialog. Everything here reads the store; changes go through actions. */
import { actions, getState, sel } from '@/data/store';
import type { Format, LibraryItem, Project, ProjectKind, State, Version } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { toast } from '@/ui/toast';

/** the first words of a format's meta line, by the kind of project it came from (matches the store) */
export const KIND_NAME: Record<ProjectKind, string> = {
  ugc: 'UGC review',
  explainer: 'Explainer',
  ad: 'Ad',
  concept: 'Key art',
  music: 'Music video',
  podcast: 'Podcast clip',
};

/** where a project of each kind usually belongs when nobody has said otherwise */
export const KIND_CATEGORY: Record<ProjectKind, string> = {
  ugc: 'UGC',
  explainer: 'Lessons',
  ad: 'Hooks',
  concept: 'Statics',
  music: 'Music videos',
  podcast: 'Shorts',
};

/** Scenes, the way the store counts them when it saves: from the cut's length, or the directions of a concept. */
export function scenesFor(s: State, projectId: string, v?: Version): number {
  const dur = v?.duration;
  return dur ? Math.max(2, Math.min(9, Math.round(dur / 10) + 2)) : Math.max(1, sel.directions(s, projectId).length);
}

export function summaryFor(kind: ProjectKind, scenes: number, duration?: number): string {
  return `${KIND_NAME[kind] ?? 'Video'}, ${scenes} ${scenes === 1 ? 'scene' : 'scenes'}${duration ? `, ${Math.round(duration)} s` : ''}`;
}

/** Categories in use, most recent first, each once. */
export function categoriesOf(formats: Format[]): string[] {
  const out: string[] = [];
  formats.forEach((f) => { if (f.category && !out.includes(f.category)) out.push(f.category); });
  return out;
}

/** The Library items a project uses (characters, voices, skills…). */
export function madeWith(s: State, projectId?: string): LibraryItem[] {
  if (!projectId) return [];
  return sel.library(s).filter((i) => i.usedIn.includes(projectId));
}

/** The first paragraph of a brief: what the "What makes it work" box starts from. */
export function briefLine(brief?: string): string {
  return (brief ?? '').split(/\n\s*\n/)[0]?.trim() ?? '';
}

/** Projects worth saving as a format, most recently touched first: anything with a cut or a poster. */
export function savableProjects(s: State): Project[] {
  const all = sel.projects(s);
  const rank = (id: string) => { const i = s.recent.indexOf(id); return i < 0 ? 999 : i; };
  return all
    .filter((p) => p.versionIds.length > 0 || !!p.poster)
    .sort((a, b) => rank(a.id) - rank(b.id) || b.updatedAt.localeCompare(a.updatedAt));
}

/** Deterministic scene lengths for the segment bars: the same format always draws the same bars. */
export function sceneWeights(id: string, n: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return Array.from({ length: Math.max(1, n) }, (_, i) => {
    h = Math.imul(h ^ (i + 1) * 2654435761, 16777619);
    return 0.7 + ((h >>> 0) % 100) / 100; // 0.7 – 1.7
  });
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** "Use template": start a new project from a format and open it. A client's becomes a brief to the studio. */
export function startFromFormat(formatId: string) {
  const before = getState();
  const f = before.formats.find((x) => x.id === formatId);
  if (!f) return;
  const id = actions.useFormat(formatId);
  if (!id) return;
  if (before.viewer.role !== 'studio') {
    navigate(routes.project(id));
    toast(`Sent to AIVideo Studio as a brief from “${f.name}”. They’ll reply in the project.`);
    return;
  }
  navigate(routes.canvas(id));
  toast(`New project from the “${f.name}” template`);
}

/** Where "See it" goes after saving: Home, scrolled to the formats, with the new one lit. */
export const formatsHref = (formatId?: string) => `/#formats${formatId ? '/' + formatId : ''}`;
