/* Folders of a project's media are places you go into, and they hold folders. A folder is its path: the names from
   the top down, joined by "/" ("Scenes/Alternates"). Things keep the path of the folder they are in, so a folder
   exists as soon as something names it, and moving or renaming a folder is rewriting the start of those paths. */
const SEP = '/';

/** the folder a folder is in (null at the top) */
export const parentOf = (f: string): string | null => { const i = f.lastIndexOf(SEP); return i < 0 ? null : f.slice(0, i); };
/** its own name, the last part of the path */
export const nameOf = (f: string): string => f.slice(f.lastIndexOf(SEP) + 1);
export const join = (parent: string | null, name: string): string => (parent ? parent + SEP + name : name);
/** is `f` the folder `at`, or anywhere inside it */
export const isIn = (f: string, at: string): boolean => f === at || f.startsWith(at + SEP);
/** how a path is said: Scenes › Alternates */
export const pathLabel = (f: string): string => f.split(SEP).join(' › ');
/** the folders above a folder, from the top down */
export function above(f: string): string[] {
  const out: string[] = [];
  for (let p = parentOf(f); p; p = parentOf(p)) out.unshift(p);
  return out;
}
/** a name someone typed, made safe to be one part of a path */
export const cleanName = (raw: string | null | undefined): string => (raw ?? '').replace(/[/\\]+/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 40);

/** every folder a list of paths means: each path and the folders above it, in the order they first appear, a folder
    always before what is inside it */
export function withParents(paths: string[]): string[] {
  const out: string[] = [];
  for (const f of paths) for (const p of [...above(f), f]) if (!out.includes(p)) out.push(p);
  return out;
}
/** the folders directly inside one (null: at the top) */
export const childrenOf = (all: string[], at: string | null): string[] => all.filter((f) => parentOf(f) === at);
