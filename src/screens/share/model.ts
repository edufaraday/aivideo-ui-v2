/* What a link holds. There are two kinds, and they never mix:
   - one draft: this version of this video and nothing else (routes.draft);
   - all videos: the project's videos, each at the version last put in the link (routes.share).
   No React here, so the dialog that makes a link and the pages that open from one agree. */
import type { Project, State, Version } from '@/data/types';
import { notesFor } from '@/screens/project/video/model';

/** "6 videos", "1 video" */
export const tally = (videos: number): string => `${videos} ${videos === 1 ? 'video' : 'videos'}`;

/** the notes a link shows on a version: the ones written for everyone */
export const notesOn = (s: State, p: Project, v?: Version) => (v ? notesFor(s, p, v, 'share') : []);
