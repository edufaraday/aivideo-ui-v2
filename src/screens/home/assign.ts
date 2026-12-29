/* What a message written on Home becomes on the project's page.

   The words are the brief, as they were said. Files that came with them show on the page as the project's footage.
   If the message names someone ("… @Marco by Friday"), the sentence that carries the name is their task, with its
   day; everything else is the context they will read above it. Nothing is asked: the sentence is the form. */
import { docHtml, libraryLink, parseDue } from '@/data/store';
import type { DocBlock, LibraryItem, Person, State } from '@/data/types';
import { UPLOADS } from '@/screens/project/media/local';
import { sameName } from '@/ui/AtMenu';
import { titleFrom } from './intents';

type Block = Omit<DocBlock, 'id'>;
export interface Page {
  blocks: Block[];
  /** the person the message gave the work to, if it named one */
  assignee?: Person;
  members?: string[];
  title?: string;
}

const MENTION = /(^|[\s(])@([\p{L}]+)[,:]?/gu;
/* A question about someone is not work for them: "Show me the tasks assigned to @Marco", "What is @Ana working on?",
   "the styles created by @Ana". The name is then only a name, and the sentence goes to AVA as it is. */
const LOOKS = /^(?:show me|list|what|which|who|whose|how many|how much|where|when|find|search|look up|give me|tell me|display|see)\b/i;
const ABOUT = /\b(?:assigned to|created by|made by|uploaded by|rendered by|written by|owned by|belonging to|sent by|delivered by)\s*$/i;
const ASK = /^(?:please|can you|could you|would you|will you)\b[\s,]*/i;
const EDIT = /\b(cut|edit|trim|teaser|assemble|subtitles?|captions?|sound|mix|grade|render|export|version)\b/i;
const BOARD = /\b(explore|directions?|moodboard|design|visuals?|storyboard|key art|look|frames?|sketch|concepts?|ideas?)\b/i;

const tidy = (t: string) => {
  const out = t.replace(/\s+/g, ' ').replace(ASK, '').replace(/[\s,;:]+$/, '').replace(/^[\s,;:]+/, '').replace(/\s+([,.;:!?])/g, '$1').trim();
  return out.charAt(0).toUpperCase() + out.slice(1);
};

/** A page does not say its title twice. The words that became the title leave the first paragraph: the whole
    line when that is all it said, or its opening clause ("Brief for the spring campaign: three videos for
    parents" keeps "Three videos for parents"). Anything else stays as it was said. */
export function withoutTitle(paras: string[], title: string): string[] {
  if (!paras.length || !title) return paras;
  const bare = (t: string) => t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
  const [first, ...rest] = paras;
  if (bare(first) === bare(title)) return rest;
  const m = first.match(/^(.{2,80}?)\s*(?:[:;]|\s[–—-])\s+(\S.*)$/su);
  if (m && bare(m[1]) === bare(title)) return [m[2].charAt(0).toUpperCase() + m[2].slice(1), ...rest];
  return paras;
}

/** `named` is the title the project is about to carry, when the caller already knows it: the page then starts
    after it instead of repeating it. */
export function pageFrom(s: State, body: string, files: { type: string }[], named?: string): Page {
  const me = s.viewer.personId;
  const team = s.people.filter((x) => x.org === 'studio');
  const paras = body.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const media: Block[] = files.length ? [{ type: 'media', html: '', folder: UPLOADS }] : [];
  const plain = (): Page => ({ blocks: [...(named ? withoutTitle(paras, named) : paras).map((p): Block => ({ type: 'p', html: docHtml(p) })), ...media] });

  const sentences = paras.flatMap((p, para) => p.split(/(?<=[.!?])\s+/).map((text) => ({ text, para })));
  let who: Person | undefined;
  let at = -1;
  let mention = '';
  let lead = '';
  sentences.some((sn, i) => {
    for (const m of sn.text.matchAll(MENTION)) {
      if (LOOKS.test(sn.text.trim()) || ABOUT.test(sn.text.slice(0, (m.index ?? 0) + m[1].length))) continue;
      const p = team.find((x) => sameName(x.short, m[2]));
      if (p) { who = p; at = i; mention = m[0]; lead = m[1]; return true; }
    }
    return false;
  });
  if (!who || at < 0) return plain();
  const person: Person = who;

  // the sentence with the name, without the name and without its day
  let task = sentences[at].text.replace(mention, lead).trim().replace(/[.!]+$/, '').trim();
  const due = parseDue(task);
  if (due) task = task.slice(0, task.length - due.match.length);
  task = tidy(task);
  const taken = new Set([at]);
  // "@Marco by Friday" on its own points at what was said just before it
  if (task.replace(/[^\p{L}]/gu, '').length < 3) {
    const before = at > 0 ? at - 1 : -1;
    if (before >= 0) { task = tidy(sentences[before].text.replace(/[.!]+$/, '')); taken.add(before); }
    else task = files.length ? 'Take a look at this' : 'Take this on';
  }
  const context = paras.map((_, para) => sentences.filter((sn, i) => sn.para === para && !taken.has(i)).map((sn) => sn.text).join(' ')).filter(Boolean);
  const footage = files.some((f) => f.type.startsWith('video/'));
  const target: Block['target'] = footage || EDIT.test(task) ? { view: 'editor' } : BOARD.test(task) ? { view: 'canvas' } : undefined;

  // the first clause names the work: "Cut a 30-second teaser, keep it warm" is "Cut a 30-second teaser". A task
  // that only points ("cut it from this footage") is not a name: what was said before it is
  const pointing = context.length > 0 && /\b(it|this|these|those|that|them)\b/i.test(task);
  const title = titleFrom(pointing ? context[0] : task.split(/[,;:(]| [–—-] /)[0], 'Untitled');
  const said = pointing ? withoutTitle(context, title) : context;

  return {
    assignee: person,
    members: [...new Set([me, person.id])],
    title,
    blocks: [
      ...said.map((p): Block => ({ type: 'p', html: docHtml(p) })),
      ...media,
      { type: 'task', html: docHtml(task), assigneeId: person.id, due: due?.day, by: me, target },
    ],
  };
}

const list = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const rx = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Library things that came with the message stay on the page as names that lead to themselves. A name that was
    written in the sentence becomes the link where it stands; a thing that was attached without being named gets
    a line of its own, right under what was said and above the footage and the task. */
export function withLibrary(page: Page, things: LibraryItem[]): Page {
  if (!things.length) return page;
  const blocks = page.blocks.map((b) => ({ ...b }));
  const loose: LibraryItem[] = [];
  things.forEach((thing) => {
    const name = new RegExp(`(^|[^\\p{L}\\p{N}])${rx(docHtml(thing.name))}(?![\\p{L}\\p{N}])`, 'iu');
    const placed = blocks.some((b) => {
      if (b.type === 'media' || b.type === 'frame') return false;
      // only the words between links: a name that is already a link stays as it is
      const parts = b.html.split(/(<a [^>]*>.*?<\/a>)/);
      const at = parts.findIndex((part, i) => i % 2 === 0 && name.test(part));
      if (at < 0) return false;
      parts[at] = parts[at].replace(name, (_m, lead: string) => `${lead}${libraryLink(thing)}`);
      b.html = parts.join('');
      return true;
    });
    if (!placed) loose.push(thing);
  });
  if (loose.length) {
    const at = blocks.findIndex((b) => b.type !== 'p');
    blocks.splice(at < 0 ? blocks.length : at, 0, { type: 'p', html: `With ${list(loose.map(libraryLink))}.` });
  }
  return { ...page, blocks };
}

/** The same for anything else the sentence pointed at (a project, a board, a folder, a conversation): its name
    becomes the way to it where it stands in the words, or it gets the line of its own. */
export function withRefs(page: Page, refs: { name: string; link: string }[]): Page {
  if (!refs.length) return page;
  const blocks = page.blocks.map((b) => ({ ...b }));
  const loose: string[] = [];
  refs.forEach((ref) => {
    const name = new RegExp(`(^|[^\\p{L}\\p{N}])${rx(docHtml(ref.name))}(?![\\p{L}\\p{N}])`, 'iu');
    const placed = blocks.some((b) => {
      if (b.type === 'media' || b.type === 'frame') return false;
      const parts = b.html.split(/(<a [^>]*>.*?<\/a>)/);
      const at = parts.findIndex((part, i) => i % 2 === 0 && name.test(part));
      if (at < 0) return false;
      parts[at] = parts[at].replace(name, (_m, lead: string) => `${lead}${ref.link}`);
      b.html = parts.join('');
      return true;
    });
    if (!placed) loose.push(ref.link);
  });
  if (loose.length) {
    const at = blocks.findIndex((b) => b.type !== 'p');
    blocks.splice(at < 0 ? blocks.length : at, 0, { type: 'p', html: `With ${list(loose)}.` });
  }
  return { ...page, blocks };
}
