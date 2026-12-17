/* "@" reaches the Library.

   A thing in the Library is not a file in a folder: it has a name people use ("Dana", "Glossy frame", "Family Hub")
   and a job (a character is cast, a product is placed, a style is applied, a voice speaks, a skill runs). So it
   is reached the way a person is: type @ and the first letters, wherever you are writing. The prompt box takes it
   as a reference to follow, the Doc keeps it as a link in the sentence, Home carries it into the new project. Every
   use is remembered on the thing itself (usedIn), which is how the Library knows where it works. */
import { KIND_LABEL } from '@/data/store';
import type { LibraryItem, LibraryKind, State } from '@/data/types';
import { sel } from '@/data/store';
import { atMatch, type AtOption } from '@/ui/AtMenu';

/** what the thing does when it is used, in one word */
export const VERB: Record<LibraryKind, string> = {
  character: 'Cast', voice: 'Speak', product: 'Place', style: 'Apply', brand: 'Follow', skill: 'Run', file: 'Use',
};

/** Library things for an "@" list: what this project already uses first, then what is used most. */
export function libraryAt(s: State, query: string, o: { workspaceId?: string; projectId?: string; kinds?: LibraryKind[]; max?: number } = {}): AtOption[] {
  const all = sel.library(s, undefined, o.workspaceId ?? s.workspaceId)
    .filter((i) => (!o.kinds || o.kinds.includes(i.kind)) && atMatch(query, i.name, KIND_LABEL[i.kind].one));
  const here = (i: LibraryItem) => (o.projectId && i.usedIn.includes(o.projectId) ? 1 : 0);
  return all
    .sort((a, b) => here(b) - here(a) || b.usedIn.length - a.usedIn.length || a.name.localeCompare(b.name))
    .slice(0, o.max ?? (query ? 8 : 6))
    .map((i) => ({ id: i.id, label: i.name, hint: KIND_LABEL[i.kind].one, image: i.images[0], icon: KIND_LABEL[i.kind].icon, group: 'Library' }));
}
