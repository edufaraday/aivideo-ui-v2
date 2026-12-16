/* What a link holds. There are two kinds, and they never mix:
   - one draft: this version of this video and nothing else (routes.draft);
   - all videos: the project's videos in their folders, each at the version last put in the link (routes.share).
   No React here, so the dialog that makes a link and the pages that open from one agree. */
import { sel } from '@/data/store';
import type { Project, State, Version } from '@/data/types';
import { notesFor } from '@/screens/project/video/model';

export { folderCount, inFolders, type Group } from '@/screens/project/video/model';

/** "6 videos in 3 folders", "1 video" */
export function tally(videos: number, folders: number): string {
  const v = `${videos} ${videos === 1 ? 'video' : 'videos'}`;
  return folders > 1 ? `${v} in ${folders} folders` : folders === 1 && videos > 1 ? `${v} in 1 folder` : v;
}

/** the notes a link shows on a version: the ones written for everyone */
export const notesOn = (s: State, p: Project, v?: Version) => (v ? notesFor(s, p, v, 'share') : []);

/** a new folder's name that no folder of the project has yet */
export function freshFolderName(s: State, projectId: string): string {
  const taken = new Set(sel.timelines(s, projectId).map((t) => t.folder).filter(Boolean));
  let name = 'New folder';
  for (let i = 2; taken.has(name); i++) name = `New folder ${i}`;
  return name;
}
