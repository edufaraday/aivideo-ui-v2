/* What a new chat offers before anything is said (Start.tsx draws it).

   A starting point is a sentence the person could say, with the thing in their own workspace it is about: its
   pictures, its people or a week of its numbers, and one fact that is true today. Nothing here is a canned
   example: every sentence is one AVA answers in full, the fact beside it is the one its answer opens with, and a
   source that is not connected is offered as the way to connect it, not as a question that would be refused.

   "Today" holds the few that matter now, across everything. The other sets hold what there is to ask or hand over,
   by area: the ads, the team, the Library, ideas for what to make next. "Recent" picks a conversation up again. */
import { fmtAgoLong, fmtDue, sel } from '@/data/store';
import type { IntegrationId, Project, State } from '@/data/types';
import { figure, fmtMetric, series } from '@/data/metrics';
import { ADS, integration, isConnected, placesOf } from '@/data/integrations';
import { routes } from '@/app/router';
import { teamOf } from '@/screens/tasks/read';
import { messyFolders, planOrganize } from '@/ava/organize';
import { adLine } from '@/ava/engine';
import { campaignOf, campaigns, summaryOf } from '@/ads/model';

/** the small picture of the thing a starting point is about */
export type Token =
  /** up to three videos or pictures, as frames */
  | { k: 'shots'; pics: string[] }
  /** one thing from the Library */
  | { k: 'pic'; src: string }
  /** a week of a number, one bar a day */
  | { k: 'bars'; values: number[] }
  | { k: 'faces'; ids: string[] }
  /** a board: how many cards each column holds */
  | { k: 'cols'; cols: { n: number; done: boolean }[] }
  /** something the organization connected */
  | { k: 'source'; id: IntegrationId }
  | { k: 'icon'; name: string };

export interface StartTile {
  id: string;
  /** what is said when it is pressed */
  say: string;
  /** one fact about the thing, true now */
  fact?: string;
  token: Token;
  /** it needs the person's own detail: it is written into the field to be finished, not sent */
  edit?: boolean;
  /** it leads somewhere instead of saying something: a conversation to pick up, a source to connect */
  to?: string;
}
export type StartSetId = 'today' | 'ads' | 'team' | 'library' | 'ideas' | 'recent';
export interface StartSet { id: StartSetId; name: string; tiles: StartTile[] }

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function startSets(s: State): StartSet[] {
  const ws = s.workspaceId;
  const me = s.viewer.personId;
  const poster = (p?: Project) => (p ? sel.latest(s, p.id)?.poster ?? p.poster : undefined);
  const shots = (xs: (string | undefined)[], or: string): Token => {
    const pics = xs.filter((x): x is string => !!x).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
    return pics.length ? { k: 'shots', pics } : { k: 'icon', name: or };
  };
  const connect = (id: IntegrationId): StartTile => ({ id: `connect-${id}`, say: `Connect ${integration(id).name}`, fact: 'Not connected yet', token: { k: 'source', id }, to: `/context?tab=sources&at=${id}` });

  /* ---------- what waits for this person ---------- */
  const tasks = sel.needs(s).flatMap((n) => (n.kind === 'task' ? [n] : []));
  const needing = sel.needsMe(s);
  const needs: StartTile = {
    id: 'needs', say: 'What needs me today?',
    fact: [tasks.length ? count(tasks.length, 'task') : '', needing.length ? count(needing.length, 'project') : ''].filter(Boolean).join(' · ') || 'Nothing is waiting',
    token: shots([...needing, ...tasks.map((n) => n.project)].map(poster), 'inbox'),
  };

  /* ---------- the ads ---------- */
  const meta = isConnected(s, 'meta');
  const items = sel.library(s);
  const inside = (id: string) => { const ids = new Set([id, ...s.libraries.filter((l) => l.parentId === id).map((l) => l.id)]); return items.filter((i) => i.libraryId && ids.has(i.libraryId)).map((i) => i.images[0]); };
  const best = ADS.map((a) => sel.project(s, a.projectId)).filter((p): p is Project => !!p);
  const product = sel.library(s, 'product')[0];
  const spend = series('spend', 7, ws);
  // starting ads is one plain line: AVA answers it with the folders to choose from. The fact is where they would run
  const publish: StartTile = { id: 'publish', say: 'Publish ads', fact: s.adAccount?.name, token: { k: 'source', id: 'meta' } };
  // a campaign that runs is asked about first, with where it stands
  const running = campaigns(s).filter((c) => c.status === 'live' && c.day > 0).at(-1);
  const results: StartTile | null = running ? { id: 'results', say: 'How are my ads doing?', fact: summaryOf(s, running).split(/: |, /).slice(0, 2).join(' · '), token: shots(inside(running.libraryId), 'chart') } : null;
  const account: StartTile = {
    id: 'account', say: 'How is the ad account doing this week?',
    fact: `${fmtMetric('spend', figure('spend', spend))} spent · ROAS ${fmtMetric('roas', figure('roas', series('roas', 7, ws)))}`,
    token: { k: 'bars', values: spend },
  };
  const line = meta ? adLine(s) : null;
  const make: StartTile | null = line ? { id: 'make-ads', say: line, token: product?.images[0] && line.includes(product.name) ? { k: 'pic', src: product.images[0] } : { k: 'icon', name: 'sparkle' } } : null;
  const share: StartTile | null = best.length ? { id: 'best', say: 'What do our best ads have in common?', fact: `${count(best.length, 'ad')} · last 30 days`, token: shots(best.map(poster), 'chart') } : null;
  const concepts: StartTile | null = meta && best.length ? { id: 'concepts', say: 'Develop three new concepts from our best ads', token: shots(best.map(poster).reverse(), 'sparkle') } : null;
  const pinAds: StartTile = { id: 'pin-ads', say: 'Add the ad account to my Home', token: { k: 'icon', name: 'widget' } };
  const ads: (StartTile | null)[] = meta ? [publish, results, account, make, share, pinAds] : [connect('meta')];

  /* ---------- the team and its boards ---------- */
  const team = teamOf(s.people);
  const delivered = figure('delivered', series('delivered', 7, ws));
  const teamTile: StartTile = { id: 'team', say: 'How is the team doing this week?', fact: `${count(delivered, 'video')} delivered`, token: { k: 'faces', ids: team.slice(0, 4).map((x) => x.id) } };
  const board = sel.boards(s)[0];
  const cards = board ? sel.cards(s, board.id) : [];
  const done = new Set((board?.columns ?? []).filter((c) => c.done).map((c) => c.id));
  const open = cards.filter((p) => !done.has(p.task!.col));
  const late = open.filter((p) => fmtDue(p.task!.due)?.late);
  const having = open.map((p) => p.task!.assigneeId).filter((x): x is string => !!x).filter((x, i, a) => a.indexOf(x) === i);
  // the board is drawn as its columns; what is late, as the late things themselves; the people stay with the team's own question
  const columns: Token | null = board ? { k: 'cols', cols: board.columns.map((c) => ({ n: cards.filter((p) => p.task!.col === c.id).length, done: !!c.done })) } : null;
  const who: StartTile | null = board && columns ? { id: 'who', say: `Who has what on ${board.name}?`, fact: `${count(open.length, 'task')} open · ${count(having.length, 'person', 'people')}`, token: columns } : null;
  const stand: StartTile | null = !board || !columns ? null
    : late.length ? { id: 'late', say: `What is late on ${board.name}?`, fact: `${late.length} past ${late.length === 1 ? 'its' : 'their'} day`, token: shots(late.map(poster), 'task') }
      : { id: 'stand', say: `Where does ${board.name} stand?`, fact: `${count(open.length, 'task')} open · nothing late`, token: columns };
  const other = team.find((x) => x.id !== me);
  const task: StartTile = { id: 'task', say: `Create a task for ${other?.short ?? 'me'} to cut a teaser by Friday`, fact: board?.name, edit: true, token: other ? { k: 'faces', ids: [other.id] } : { k: 'icon', name: 'task' } };

  /* ---------- what was said where the organization talks ---------- */
  const channel = isConnected(s, 'slack') ? placesOf(s, 'slack')[0] : undefined;
  const feedback: StartTile | null = channel ? { id: 'feedback', say: 'What did the client say in Slack?', fact: channel, token: { k: 'source', id: 'slack' } } : null;

  /* ---------- the Library ---------- */
  // a folder that runs as a campaign is left as it is here: its videos are the campaign's ads
  const organize: StartTile[] = messyFolders(s, 6).filter((l) => !campaignOf(s, l.id)).slice(0, 3).map((l) => ({ id: `organize-${l.id}`, say: `Organize ${l.name}`, fact: `${planOrganize(s, l.id)?.count ?? 0} waiting to be filed`, token: shots(inside(l.id), 'folder') }));
  const voices = sel.library(s, 'voice');
  const voice: StartTile = { id: 'voice', say: 'Find a calm voice for an explainer', fact: voices.length ? `${count(voices.length, 'voice')} in the Library` : undefined, token: { k: 'icon', name: 'voice' } };

  /* ---------- what to make next ---------- */
  const about = product?.name ?? 'the next video';
  const pic: Token = product?.images[0] ? { k: 'pic', src: product.images[0] } : { k: 'icon', name: 'sparkle' };
  const ideas: StartTile = { id: 'ideas', say: `Give me ideas for ${about}`, token: pic };
  const brief: StartTile = { id: 'brief', say: product ? `Draft a brief for a 30-second ${product.name} ad` : 'Draft a brief for a 30-second ad', token: { k: 'icon', name: 'doc' } };

  /* ---------- conversations to pick up ---------- */
  const recent: StartTile[] = sel.talks(s).filter((t) => !t.projectId).slice(0, 6).map((t) => {
    const lib = t.place?.kind === 'library' ? sel.libraryById(s, t.place.id) : undefined;
    const brd = t.place?.kind === 'board' ? sel.board(s, t.place.id) : undefined;
    return { id: t.id, say: t.title, fact: [fmtAgoLong(t.updatedAt), lib?.name ?? brd?.name].filter(Boolean).join(' · '), to: routes.talk(t.id), token: { k: 'icon', name: lib ? 'folder' : brd ? 'board' : 'chat' } };
  });

  /* Today: what waits for them first, then what moved (the ads, what the client said), then what is untidy, then
     the standing questions. Six at most, and never fewer than three. */
  const any = (xs: (StartTile | null | false | undefined)[]) => xs.filter((x): x is StartTile => !!x);
  const today = any([
    tasks.length + needing.length > 0 && needs,
    meta && (results ?? account),
    meta && publish,
    feedback,
    organize[0],
    teamTile,
    who, ideas, brief,
  ]).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).slice(0, 6);

  const sets: StartSet[] = [
    { id: 'today', name: 'Today', tiles: today },
    { id: 'ads', name: 'Ads', tiles: any(ads) },
    { id: 'team', name: 'Team', tiles: any([teamTile, who, stand, task, needs, feedback ?? (isConnected(s, 'slack') ? null : connect('slack'))]) },
    { id: 'library', name: 'Library', tiles: [...organize, voice] },
    { id: 'ideas', name: 'Ideas', tiles: any([ideas, concepts, brief]) },
    { id: 'recent', name: 'Recent', tiles: recent },
  ];
  return sets.filter((x) => x.tiles.length);
}
