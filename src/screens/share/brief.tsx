/* The brief on a review link: where it lives, whether there is one to read, and the quiet way to it. */
import { docText, sel } from '@/data/store';
import type { Project, State } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';

export const BRIEF = 'brief';

/** is there anything on the project's page for a reviewer to read? (the studio's own to-dos don't count) */
export const hasBrief = (s: State, projectId: string) =>
  !!sel.doc(s, projectId)?.blocks.some((b) => b.type !== 'task' && (docText(b.html) || b.type === 'media' || b.type === 'frame'));

/** The way from a video to what it is for. Quiet: most people come to watch. */
export function BriefLink({ project: p, phone }: { project: Project; phone: boolean }) {
  if (!p.shareId) return null;
  return (
    <Link to={routes.share(p.shareId, { tl: BRIEF })} className={phone ? 'ib sh-brief' : 'btn ghost sm sh-brief'} aria-label="Read the brief" title="Read the brief">
      <Icon name="doc" size={16} />{phone ? null : 'Brief'}
    </Link>
  );
}
