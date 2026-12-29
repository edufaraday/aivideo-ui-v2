/* Reading a task out of a sentence, the same way wherever it is written: on a board, or to AVA. */
import { parseDue } from '@/data/store';
import type { Person } from '@/data/types';

/** the people a task can be given to */
export const teamOf = (people: Person[]) => people.filter((x) => x.org === 'studio' && x.role === 'studio' && x.id !== 'claude' && x.id !== 'ava');

/** "Cut the teaser @Marco by Friday": the name and the day leave the sentence and become who has it and when */
export function readTask(text: string, people: Person[]): { title: string; assigneeId?: string; due?: string } {
  let t = text.trim();
  let assigneeId: string | undefined;
  const m = /(^|\s)@([\p{L}]+)/u.exec(t);
  if (m) {
    const who = people.find((x) => x.short.toLowerCase() === m[2].toLowerCase());
    if (who) { assigneeId = who.id; t = (t.slice(0, m.index) + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim(); }
  }
  const due = parseDue(t);
  if (due) t = t.slice(0, t.length - due.match.length).replace(/[\s,]+$/, '').trim() || t;
  return { title: t.charAt(0).toUpperCase() + t.slice(1), assigneeId, due: due?.day };
}
