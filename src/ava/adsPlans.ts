/* AVA's plans for ads: a campaign is planned, launched, read and changed from a conversation.

   The engine (engine.ts) hands a line here first when it is not said inside a project. If the line is about a
   campaign, one of the plans below answers it and returns true. Each plan reads the store, shows the steps it
   takes, says what it found in a sentence or two, and puts the campaign under its words (the 'campaign' part,
   drawn by AdCard.tsx). It changes things only through data/adsActions.ts.

   Which campaign a line is about: the one this conversation runs, else the folder on screen, else a folder
   named in the line, else the only campaign that is running. A line that names nothing and finds none of
   these is not for this file.

   No model and no ad account are behind this in the prototype. The videos AVA "makes" are sample clips, and
   the numbers come from data/ads.ts. */
import { actions, getState, sel } from '@/data/store';
import { ADS, isConnected, sourceId } from '@/data/integrations';
import { routes } from '@/app/router';
import { pick, pickedNow } from '@/screens/library/drops';
import type { AdGoal, AvaMessage, AvaPart, AvaStepKind, Campaign, Library, LibraryItem, Place, State, Talk } from '@/data/types';
import {
  DEFAULT_CAP, GOALS, MAX_ADS, MIN_ADS, VERDICT, adName, campaignOf, campaigns, capOf, changeBought, costOf, dailyNow, dailyTotal, dayText, enoughOf, folderOf, isOver, lessonOf, listOf,
  mayManage, moreText, perAdFor, propose, readPlan, resultsText, standings, startOf, stateOf, summaryOf, totalOf, usd, usd2, usualOf, videosIn, winnerOf, pct, pct1, itemOf,
  type Proposal, type Standing,
} from '@/data/ads';
import { ads, advance, done, freezeEarlier } from '@/data/adsActions';

type StepPatch = { label?: string; detail?: string; media?: string[] };
export interface AdsKit {
  say: (text: string) => Promise<void>;
  step: (kind: AvaStepKind, running: string, done: string, o?: { detail?: string; doneDetail?: string; media?: string[]; ms?: number; work?: (set: (p: StepPatch) => void) => Promise<StepPatch | void> }) => Promise<void>;
  show: (part: AvaPart) => void;
  finish: (extra: Pick<AvaMessage, 'link' | 'suggestions'>) => void;
  wait: (ms: number) => Promise<void>;
  alive: () => void;
}
export interface AdsAsk { thread: string; text: string; lower: string; talk?: Talk; place?: Place; refs: LibraryItem[] }

/* ---------- words ---------- */
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen'];
const num = (n: number) => (n >= 0 && n <= 12 ? WORDS[n] : String(n));
const Cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
const link = (label: string, to: string) => `[${label}](${to})`;
const folderLink = (l: Library) => link(l.name, routes.library(l.id));
const jitter = (a: number, b: number) => a + Math.random() * (b - a);
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const NUM = `(\\d{1,4}|${WORDS.slice(1).join('|')}|a|an)`;
const toNum = (x: string): number => (/^\d/.test(x) ? Number(x) : x === 'a' || x === 'an' ? 1 : WORDS.indexOf(x));
/** "$90", "90 dollars" */
function moneyIn(L: string): number | undefined {
  const m = /\$\s?(\d[\d,]*)/.exec(L) ?? /\b(\d[\d,]*)\s*(?:dollars|usd|bucks)\b/.exec(L);
  return m ? Number(m[1].replace(/,/g, '')) : undefined;
}
/** "for 10 days", "two weeks", "5 days"; never the "a day" of "$60 a day" */
function daysIn(L: string): number | undefined {
  const m = new RegExp(`\\b${NUM}[\\s-]*(days|day|weeks|week)\\b`).exec(L.replace(/\$\s?\d[\d,]*\s*(?:a|per|each|every|\/)\s*day/g, ' '));
  if (!m) return undefined;
  const n = toNum(m[1]) * (m[2].startsWith('week') ? 7 : 1);
  return n >= 1 ? n : undefined;
}
function goalIn(L: string): AdGoal | undefined {
  if (!/\b(goal|optimi[sz]e|aim|count|for|about|want|get)\b/.test(L)) return undefined;
  if (/\b(purchases?|sales|orders|buy(?:ers|ing)?)\b/.test(L)) return 'purchases';
  if (/\b(sign-?ups?|leads?|registrations?|trials?)\b/.test(L)) return 'signups';
  if (/\b(visits?|traffic|clicks)\b/.test(L)) return 'visits';
  return undefined;
}

const STOP = new Set(['the', 'and', 'in', 'at', 'of', 'a', 'an', 'as', 'with', 'one', 'to', 'for', 'on', 'new', 'ad', 'ads', 'video', 'opener', 'version', 'where', 'what', 'when', 'how', 'why', 'this', 'that', 'them', 'they', 'all', 'now', 'not', 'out', 'before', 'after', 'then', 'month', 'week', 'day', 'first', 'last', 'goes', 'money', 'test', 'campaign', 'winner']);
const tokens = (name: string) => name.toLowerCase().split(/[^a-z0-9$]+/).filter((w) => w.length > 2 && !STOP.has(w));
/** the creatives a line names: by the whole name, by a word only that name has, or by its place ("the second one") */
function adsSaid(s: State, c: Campaign, said: string, order: string[]): string[] {
  // the folder and the product are named in many lines about a campaign: their words do not point at a creative
  const lib = folderOf(s, c);
  const product = c.productId ? sel.libraryItem(s, c.productId) : undefined;
  const L = [lib?.name, product?.name].reduce<string>((t, n) => (n ? t.split(n.toLowerCase()).join(' ') : t), said);
  const names = c.ads.map((ad) => ({ id: ad.id, name: adName(s, ad).toLowerCase() }));
  const count = new Map<string, number>();
  names.forEach((n) => new Set(tokens(n.name)).forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
  const hit = names.filter((n) => L.includes(n.name) || tokens(n.name).some((t) => count.get(t) === 1 && new RegExp(`\\b${esc(t)}\\b`).test(L))).map((n) => n.id);
  if (hit.length) return hit;
  const ord = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
  const at = ord.findIndex((o) => new RegExp(`\\b${o}\\b`).test(L));
  if (at >= 0 && order[at]) return [order[at]];
  if (/\blast (one|creative|ad|video)\b/.test(L) && order.length) return [order[order.length - 1]];
  return [];
}
/** a Library folder a line names */
function folderSaid(s: State, L: string): Library | undefined {
  return s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId) && l.name.length > 3 && L.includes(l.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)[0];
}

/* ---------- what a line asks ---------- */
const META = /\b(meta|facebook|instagram|ads? ?manager)\b/;
const NEW_RE = /\b(launch|start|run|create|set up|build|test|put|advertise|promote)\b[^.?!]*\b(campaign|ads?|creatives?|videos?|these|them|this folder|folder|selected)\b/;
const NEW_HOW = /\b(campaign|against each other|a\/?b|split.?test|as ads|on meta|on facebook|on instagram)\b/;
const MAKE_RE = /\b(make|create|generate|produce|write|design|build)\b[^.?!]*\b(ads?|ad creatives?|creatives?)\b/;
const GO_RE = /^(?:ok(?:ay)?,? |yes,? |sure,? |please )*(?:allow and launch|launch(?: it| them| the (?:campaign|test|round|ads))?|go live|start (?:it|the (?:test|campaign|round))|run it|put (?:it|them) live)\b/;
const YES_RE = /^(?:yes|yep|ok|okay|sure|do it|go ahead|go|apply|approve|approved|make the change|sounds good)\b|\bapply (?:it|that|this|the change)\b/;
const ACT_RE = /\b(scale|kill|cut|stop|pause|turn off|switch off|move (?:the )?(?:money|budget))\b[^.?!]*\b(winners?|winning|weak|losers?|losing|under-?perform\w*|worst|bad ones|best|ones that)\b/;
const ASK_RE = /\b(analy[sz]e|how (?:is|are|did|does|do|much|many)|perform\w*|results?|doing|working|winning|winners?|under-?perform\w*|which (?:one|ad|creative|video)s?|status|update|report|numbers|stand(?:s|ing)?|going|spen[dt]\w*|cost\w*|purchases|sales|sign-?ups|leads|visits)\b/;
const VARY_RE = /\b(variations?|versions?|more like|iterat\w*|remix\w*|new (?:hooks?|openings?)|double down)\b/;
const PAUSE_RE = /\b(pause|stop|turn off|switch off|halt|kill)\b[^.?!]*\b(campaign|everything|all(?: of (?:it|them))?|the ads|the test|it)\b/;
const RESUME_RE = /\b(resume|unpause|restart|(?:turn|switch) (?:it |them |everything )?(?:back )?on|start (?:it |them )?again)\b/;
const KEEP_RE = /\bkeep\b[^.?!]*\b(running|going|winner|it on|it live)\b|\blet (?:it|the winner) run\b/;
const AUTO_ON = /\b(manage|handle|run|look after|take care of)\b[^.?!]*\b(for me|yourself|by yourself|on your own|automatically)\b|\bautopilot\b|\byou decide\b/;
const AUTO_OFF = /\b(ask me first|stop managing|i(?:'| wi)ll decide|check with me|no autopilot|turn off autopilot)\b/;
const DAY_RE = /^(?:next day|a day later|tomorrow|the next morning|(?:skip|jump|go|fast.?forward)(?: ahead)?(?: to)? (?:day (\d{1,2})|the end|the next day|tomorrow)|day (\d{1,2}))\b/;
const UNDO_RE = /^(?:undo|put it back|take (?:it|that) back|revert|change it back)\b/;
const LIMIT_RE = /\b(limit|cap|ceiling|most you (?:can|may) spend)\b/;
const DROP_RE = /\b(drop|remove|without|leave out|take out|skip|exclude|not)\b/;
const ADD_RE = /\b(add|include|also use|put back|bring back|with)\b/;
/** who sees it, said in a sentence: "show it to new parents in Canada", "target the UK" */
const AUD_RE = /\b(show (?:it|them|this|these|the ads?|the campaign|the test) (?:only )?(?:to|in)|aim (?:it|them|the ads?) at|target(?:ing)?|(?:change|set|make) the audience(?: to)?|the audience (?:is|should be))\s+(.+?)[.?!\s]*$/i;
const PLACES = ['the United States', 'the US', 'the USA', 'the United Kingdom', 'the UK', 'Canada', 'Mexico', 'Australia', 'New Zealand', 'Ireland', 'Spain', 'France', 'Germany', 'Italy', 'Portugal', 'the Netherlands', 'Brazil', 'Argentina', 'Colombia', 'Chile', 'India', 'Japan', 'Europe', 'Latin America', 'North America'];
const placeSaid = (t: string) => PLACES.find((x) => x.replace(/^the /i, '').toLowerCase() === t.replace(/^the /i, '').trim().toLowerCase());
/** the people and the place a sentence names for the ads; nothing when it is not about who sees them */
function audSaid(text: string): { who: string; where: string } | undefined {
  const m = AUD_RE.exec(text.trim());
  if (!m) return undefined;
  const said = m[2].replace(/\s+(?:instead|only|please|too)$/i, '').trim();
  const split = /^(?:(.*?)\s+)?in\s+(.+)$/i.exec(said);
  const where = split ? split[2].trim() : placeSaid(said) ? said : '';
  const who = (split ? split[1] ?? '' : placeSaid(said) ? '' : said).replace(/^(?:only|just)\s+/i, '').trim();
  // "show them in the Library" is not about people: after "in", only a place counts
  if (/\bin$/i.test(m[1]) && !placeSaid(said)) return undefined;
  if (!who && !where) return undefined;
  return { who, where: where ? placeSaid(where) ?? where : '' };
}
const LIST_RE = /\b(which|what|list|show|all|any|how many)\b[^.?!]*\bcampaigns\b/;
const CANCEL_RE = /^(?:forget it|cancel|never mind|discard|scrap)\b|\bdon'?t launch\b/;
const BUDGET_RE = /\b(raise|increase|lower|reduce|set|change|make|spend|bump|budget)\b/;

/** the campaign a line is about, and the folder it means */
function about(s: State, a: AdsAsk): { cur?: Campaign; mine?: Campaign; folder?: Library; named?: Library } {
  const all = campaigns(s);
  const mine = a.talk ? [...all].reverse().find((c) => c.talkId === a.talk!.id) : undefined;
  const named = folderSaid(s, a.lower);
  const here = a.place?.kind === 'library' ? sel.libraryById(s, a.place.id) : undefined;
  const folder = named ?? here ?? (mine ? folderOf(s, mine) : undefined);
  const running = all.filter((c) => c.status === 'live' || c.status === 'paused');
  const cur = (named ? campaignOf(s, named.id) : undefined) ?? mine ?? (here ? campaignOf(s, here.id) : undefined) ?? (running.length === 1 ? running[0] : undefined);
  return { cur, mine, folder, named };
}

/** Answer a line about ads. False when the line is not about a campaign, so the engine goes on. */
export async function adsPlan(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const s = getState();
  const L = a.lower;
  if (!L) return false;
  const { cur, mine, folder, named } = about(s, a);
  const st = cur ? stateOf(cur) : undefined;
  const planned = cur?.plan ? cur : undefined;
  const adWord = /\b(ads?|campaigns?|creatives?|test|meta|facebook|instagram)\b/.test(L);
  // a line is "about it" when this conversation runs the campaign, or it is asked beside the folder, or it says so
  const inContext = !!cur && (cur === mine || (a.place?.kind === 'library' && cur.libraryId === a.place.id) || !!named || adWord);

  // asked which campaigns there are: one line each when there is more than one to tell apart
  if (LIST_RE.test(L) && campaigns(s).length !== 1) return campaigns(s).length ? list(a, k) : which(a, k);

  if (cur && inContext) {
    if (DAY_RE.test(L)) return day(a, k, cur, L);
    if (audSaid(a.text)) return audience(a, k, cur);
    if (/\b(who (?:sees|is seeing|will see|gets to see|are we (?:showing|targeting))|audience|shown to|targeting)\b/.test(L)) {
      await answer(k, `${Cap(folderOf(s, cur)?.name ?? 'It')} is shown to ${low(cur.audience)}, in Reels, Stories and Feed. A tap leads to the ${cur.page}.${cur.special ? ` Meta has it declared under ${low(cur.special)}, so it cannot be aimed by age, gender or ZIP code.` : ''}${cur.plan ? ' Tell me who should see it and I will change the plan.' : ''}`);
      return true;
    }
    if (UNDO_RE.test(L) && cur.undo) return undo(a, k, cur);
    if (LIMIT_RE.test(L)) return limit(a, k, cur, L);
    if (planned) {
      if (GO_RE.test(L) || (YES_RE.test(L) && !/^apply\b/.test(L))) return launch(a, k, planned, L);
      if (CANCEL_RE.test(L) && planned.status === 'draft') return cancel(a, k, planned);
      if (await edit(a, k, planned, L)) return true;
    }
    if (st === 'live' || st === 'review' || st === 'paused' || st === 'ended') {
      if (AUTO_OFF.test(L)) return auto(a, k, cur, false);
      if (AUTO_ON.test(L)) return auto(a, k, cur, true);
      if (VARY_RE.test(L)) return vary(a, k, cur);
      if (KEEP_RE.test(L)) return keep(a, k, cur);
      if (RESUME_RE.test(L) && cur.status === 'paused') return resume(a, k, cur);
      if (ACT_RE.test(L)) return status(a, k, cur, true);
      if (YES_RE.test(L) && cur.status === 'live') return apply(a, k, cur);
      if (/\bwhy\b/.test(L)) { const ids = adsSaid(s, cur, L, standings(s, cur).map((x) => x.ad.id)); if (ids.length) return why(a, k, cur, ids[0]); }
      if (/\b(stop|pause|kill|turn off|switch off)\b/.test(L) && cur.status === 'live') {
        const ids = adsSaid(s, cur, L, standings(s, cur).map((x) => x.ad.id));
        if (ids.length) return stopOne(a, k, cur, ids);
        if (PAUSE_RE.test(L)) return pause(a, k, cur);
      }
      if (BUDGET_RE.test(L) && moneyIn(L) !== undefined && cur.status === 'live') return budget(a, k, cur, moneyIn(L)!);
      if (/\b(save|keep|remember)\b[^.?!]*\b(lesson|learned|learnt|context)\b/.test(L)) return learn(a, k, cur);
    }
  }

  // a new campaign: from a folder's videos, or from a product (the creatives are made first)
  const wantsNew = NEW_RE.test(L) && (META.test(L) || NEW_HOW.test(L));
  const wantsMade = MAKE_RE.test(L) && (META.test(L) || /\b(test|launch|campaign)\b/.test(L));
  if (wantsMade && !(wantsNew && folder && !/\b(make|create|generate|produce|design)\b/.test(L))) return make(a, k, L);
  if (wantsNew) {
    if (!folder) return which(a, k);
    const c = campaignOf(s, folder.id);
    if (c && stateOf(c) !== 'ended') return c.plan ? again(a, k, c) : status(a, k, c, false);
    return fresh(a, k, folder, L);
  }

  // asked how it is doing: the campaign's numbers, and the change that is waiting
  if (cur && inContext && ASK_RE.test(L) && !/\b(ad )?account\b/.test(L) && !/\b(best|top)\b[^.?!]*\bads\b/.test(L)) return status(a, k, cur, false);
  if (cur && cur === mine && adWord) return status(a, k, cur, false);
  return false;
}

/* ---------- pieces every plan uses ---------- */
/** put the campaign under the words; an earlier card of it in this conversation keeps only what it said */
function card(a: AdsAsk, k: AdsKit, id: string, was: string) {
  k.alive();
  freezeEarlier(a.thread, id, was);
  k.show({ k: 'campaign', id });
}
async function answer(k: AdsKit, text: string, extra: Pick<AvaMessage, 'link' | 'suggestions'> = {}) { await k.say(text); k.finish(extra); }
const now = (id: string): Campaign => (getState().campaigns ?? []).find((c) => c.id === id)!;
/** this conversation runs the campaign from here on */
function own(a: AdsAsk, c: Campaign) {
  if (a.talk && c.talkId !== a.talk.id) ads.setTalk(c.id, a.talk.id);
  if (a.talk) actions.talkConnect(a.talk.id, { kind: 'source', id: sourceId('meta', c.account) });
}
/** a conversation that began by asking for a campaign is found again by the campaign's name */
function nameTalk(a: AdsAsk, lib: Library) {
  const s = getState();
  if (a.talk && (s.ava[a.thread] ?? []).filter((m) => m.role === 'user').length <= 1) actions.renameTalk(a.talk.id, `${lib.name} on Meta`);
}
async function notConnected(k: AdsKit): Promise<boolean> {
  await answer(k, 'I cannot run ads yet: **Meta Ads** is not connected. Connect it once for the organization, and I can launch a campaign from any folder of videos, read what each one brings, and stop what is not working.', {
    link: { label: 'Connect Meta Ads', to: '/context?tab=sources&at=meta' },
  });
  return true;
}
const secondsOf = (items: LibraryItem[]): string => {
  const d = items.map((i) => Math.round(i.file?.duration ?? 0)).filter((x) => x > 0);
  if (!d.length) return '';
  const lo = Math.min(...d), hi = Math.max(...d);
  return lo === hi ? `${lo} seconds each` : `${lo} to ${hi} seconds`;
};

/* ---------- a new campaign from a folder ---------- */
async function fresh(a: AdsAsk, k: AdsKit, lib: Library, L: string): Promise<boolean> {
  const s = getState();
  if (!isConnected(s, 'meta')) return notConnected(k);
  const all = videosIn(s, lib.id);
  let vids = all;
  let note = '';
  const picked = [...pickedNow()].filter((id) => all.some((v) => v.id === id));
  const few = new RegExp(`\\b(first|last)\\s+${NUM}\\b`).exec(L);
  if (picked.length >= MIN_ADS && (/\b(selected|picked|chosen|these)\b/.test(L) || picked.length < all.length)) {
    vids = all.filter((v) => picked.includes(v.id)).slice(0, MAX_ADS);
    note = picked.length > MAX_ADS ? ` You selected ${num(picked.length)} and a fair test takes up to seven, so I took the first seven.` : ` I took the ${num(vids.length)} you selected.`;
    pick.clear();
  } else if (few) {
    // "the first three", "the last two"
    const n = Math.max(MIN_ADS, Math.min(MAX_ADS, toNum(few[2])));
    vids = few[1] === 'last' ? all.slice(-n) : all.slice(0, n);
    note = vids.length < all.length ? ` I took the ${few[1]} ${num(vids.length)}; the others can join from the plan.` : '';
  } else if (all.length > MAX_ADS) {
    const secs = [...lib.sections].sort((x, y) => x.y - y.y || x.x - y.x);
    const said = secs.find((sec) => L.includes(sec.title.toLowerCase()));
    const fits = (id: string) => { const n = all.filter((v) => v.sectionId === id).length; return n >= MIN_ADS && n <= MAX_ADS; };
    const sec = said && all.some((v) => v.sectionId === said.id) ? said : secs.find((x) => fits(x.id));
    vids = sec ? all.filter((v) => v.sectionId === sec.id).slice(0, MAX_ADS) : all.slice(0, 6);
    note = ` ${lib.name} holds ${num(all.length)} videos and a fair test takes up to seven, so I took ${sec ? `the ${num(vids.length)} in ${sec.title}` : 'the first six'}. Name others if you want them instead.`;
  }
  if (vids.length < MIN_ADS) {
    await answer(k, `A test needs at least two videos to compare, and ${lib.name} has ${vids.length === 1 ? 'one' : 'none'}.${vids.length === 1 ? ' I can make versions of it to test against it.' : ' Put the creatives in this folder, or ask me to make them.'}`, {
      suggestions: [sel.library(s, 'product')[0] ? `Make Meta ads for ${sel.library(s, 'product')[0].name} and test them` : 'What needs me today?'],
    });
    return true;
  }
  const was = '';
  await k.step('library', `Looking at the videos in ${lib.name}`, `Looked at ${vids.length} videos in ${lib.name}`, { ms: jitter(600, 900), detail: [secondsOf(vids), 'they fit Reels, Stories and Feed'].filter(Boolean).join(': ') });
  k.alive();
  const id = ads.draft({ libraryId: lib.id, itemIds: vids.map((v) => v.id), talkId: a.talk?.id, goal: goalIn(L), said: a.text });
  if (!id) return false;
  let c = now(id);
  own(a, c);
  nameTalk(a, lib);
  const product = c.productId ? sel.libraryItem(getState(), c.productId) : undefined;
  if (product) await k.step('library', `Reading product: ${product.name}`, `Read product: ${product.name}`, { ms: jitter(450, 750) });
  await k.step('search', 'Reading 30 days of the ad account', 'Read 30 days of the ad account', { ms: jitter(650, 950), detail: `A ${GOALS[c.goal].one} usually costs about ${usd(usualOf(c.goal))}` });
  // what was asked for in the same breath: the money, the days
  const money = moneyIn(L), days = daysIn(L);
  if (money !== undefined || days !== undefined) ads.setPlan(id, { ...(days ? { days } : null), ...(money !== undefined ? { daily: /\beach\b/.test(L) ? money * vids.length : money } : days ? { daily: Math.min(capOf(getState()) || DEFAULT_CAP, perAdFor(c.goal, days) * vids.length) } : null) });
  c = now(id);
  const read = readPlan(c, c.plan!, capOf(getState()) || DEFAULT_CAP);
  await k.step('think', 'Sizing the test', 'Sized the test', { ms: jitter(500, 800), detail: `${usd(read.each)} a day for each creative` });
  const special = c.special ? ` Meta wants ${product?.name ?? 'this product'} declared as a financial product, so it cannot be aimed by age, gender or ZIP code.` : '';
  const text = product ? 'Press a creative to see the ad I wrote for it.' : 'I could not tell which product these sell, so the text is plain: name the product and I will rewrite it.';
  await k.say(`Here is the test. Each creative runs as its own ad with its own money, so Meta cannot feed one and starve the others.${note}${special} ${text}`);
  card(a, k, id, was);
  k.finish({ suggestions: [`Run it for ${c.plan!.days === 7 ? 10 : 7} days instead`] });
  return true;
}

/** the plan that is waiting, shown again */
async function again(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const lib = folderOf(getState(), c);
  own(a, c);
  await k.say(`${lib ? lib.name : 'This folder'} already has a plan that was not launched. Here it is.`);
  card(a, k, c.id, summaryOf(getState(), c));
  k.finish({});
  return true;
}

/** no folder was named and none is on screen */
async function which(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const s = getState();
  if (!isConnected(s, 'meta')) return notConnected(k);
  const able = s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId) && videosIn(s, l.id).length >= MIN_ADS && !campaignOf(s, l.id));
  const product = sel.library(s, 'product')[0];
  await answer(k, able.length
    ? `Which creatives? A campaign runs from a Library folder: every video in it becomes one ad. ${listOf(able.slice(0, 3).map(folderLink))} ${able.slice(0, 3).length === 1 ? 'has' : 'have'} videos ready. Or name a product and I will make the creatives first.`
    : 'Which creatives? A campaign runs from a Library folder: every video in it becomes one ad. Name a folder, or name a product and I will make the creatives first.', {
    suggestions: [...able.slice(0, 2).map((l) => `Launch a Meta Ads campaign with the ${l.name} folder`), ...(product ? [`Make Meta ads for ${product.name} and test them`] : [])],
  });
  return true;
}

/** every campaign in a line, each leading to its folder */
async function list(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const s = getState();
  const all = campaigns(s);
  const lines = all.map((c) => {
    const lib = folderOf(s, c);
    const waits = !c.auto && propose(s, c).p ? ' One change is waiting for your yes.' : '';
    return `- ${lib ? folderLink(lib) : 'A campaign'}: ${low(summaryOf(s, c)).replace(': ', ', ')}.${waits}`;
  });
  await answer(k, `${Cap(num(all.length))} ${plural(all.length, 'campaign')}, each one a folder in the Library:\n\n${lines.join('\n')}`, {
    suggestions: all.slice(0, 2).flatMap((c) => { const lib = folderOf(s, c); return lib ? [`How is ${lib.name} doing?`] : []; }),
  });
  return true;
}

/** who sees the ads, changed by a sentence. It moves only between tests, so every creative is judged on the same people. */
async function audience(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const { who: whoSaid, where: whereSaid } = audSaid(a.text) ?? { who: '', where: '' };
  const cur = /^(.*?) in (.+)$/.exec(c.audience);
  const where = whereSaid || (cur?.[2] ?? 'the United States');
  if (!c.plan) {
    await answer(k, `Who sees it stays the same until this test ends, so every creative is judged on the same people. Today it is ${low(c.audience)}. Say it again when I plan the next round.`);
    return true;
  }
  // a product declared as a financial product can be aimed by place and by little else
  if (c.special && whoSaid) {
    const product = c.productId ? sel.libraryItem(s, c.productId) : undefined;
    if (whereSaid) ads.setAudience(c.id, `Adults in ${where}`);
    const was = summaryOf(s, c);
    await k.say(`Meta does not let me choose that for ${product?.name ?? 'this product'}: it is declared as a financial product, so an ad cannot be aimed by age, gender, family or ZIP code. ${whereSaid ? `I changed the place: it is shown to adults in ${where}.` : `It stays with ${low(c.audience)}; I can change the country.`}`);
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  const who = whoSaid || (cur?.[1] ?? c.audience);
  const line = `${Cap(who)} in ${where}`;
  const was = summaryOf(s, c);
  ads.setAudience(c.id, line);
  await k.say(`Done: the ads are shown to ${low(line)}.`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

/* ---------- changing the plan by a sentence ---------- */
async function edit(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const plan = c.plan!;
  const was = summaryOf(s, c);
  const cap = capOf(s) || DEFAULT_CAP;
  const said: string[] = [];
  const patch: { ads?: string[]; days?: number; daily?: number } = {};
  const ids = adsSaid(s, c, L, plan.ads);
  if (ids.length && DROP_RE.test(L) && !ADD_RE.test(L.replace(/\bwithout\b/g, ''))) {
    const left = plan.ads.filter((x) => !ids.includes(x));
    if (left.length < 1) { await answer(k, 'That would leave nothing to run. Say “forget it” to drop the whole plan.'); return true; }
    patch.ads = left;
    said.push(`${listOf(ids.map((x) => adName(s, c.ads.find((ad) => ad.id === x)!)))} ${ids.length === 1 ? 'is' : 'are'} out`);
  } else if (ids.length && ADD_RE.test(L)) {
    const more = ids.filter((x) => !plan.ads.includes(x));
    if (more.length) { patch.ads = [...plan.ads, ...more].slice(0, MAX_ADS); said.push(`${listOf(more.map((x) => adName(s, c.ads.find((ad) => ad.id === x)!)))} ${more.length === 1 ? 'is' : 'are'} back in`); }
  } else if (/\ball (of them|creatives|videos|seven|six|five|four|three)\b|\beverything\b/.test(L) && ADD_RE.test(L)) {
    patch.ads = c.ads.map((x) => x.id).slice(0, MAX_ADS);
    said.push(`all ${num(patch.ads.length)} are in`);
  }
  // a video of the folder that is not in the plan yet can be named into it
  if (c.status === 'draft' && ADD_RE.test(L)) {
    const more = videosIn(s, c.libraryId).filter((v) => !c.ads.some((ad) => ad.itemId === v.id) && L.includes(v.name.toLowerCase())).slice(0, MAX_ADS - (patch.ads ?? plan.ads).length);
    if (more.length) {
      if (patch.ads) ads.setPlan(c.id, { ads: patch.ads });
      ads.include(c.id, more.map((v) => v.id));
      patch.ads = now(c.id).plan!.ads;
      said.push(`${listOf(more.map((v) => v.name))} ${more.length === 1 ? 'joins' : 'join'} the test`);
    }
  }
  const n = (patch.ads ?? plan.ads).length;
  const days = daysIn(L);
  if (days !== undefined && days !== plan.days) { patch.days = Math.min(30, days); said.push(`${patch.days} days`); }
  const money = moneyIn(L);
  if (money !== undefined) {
    const daily = /\beach\b|\bper (creative|ad|video)\b/.test(L) ? money * n : /\b(total|in all|altogether|overall)\b/.test(L) && !/\b(a|per) day\b/.test(L) ? Math.round(money / (patch.days ?? plan.days)) : money;
    if (daily !== plan.daily) { patch.daily = daily; said.push(`${usd(daily)} a day`); }
  } else if (patch.ads || patch.days) {
    // the money follows the test: each creative keeps what it takes to be judged, inside the limit
    const fit = Math.min(cap, perAdFor(c.goal, patch.days ?? plan.days) * n);
    if (fit !== plan.daily) patch.daily = fit;
  }
  const goal = c.status === 'draft' ? goalIn(L) : undefined;
  if (goal && goal !== c.goal) { ads.setGoal(c.id, goal); said.push(`counting ${GOALS[goal].many}`); }
  if (!said.length) {
    // a creative was named and nothing moved: say where it stands instead of not understanding
    if (!ids.length || !(DROP_RE.test(L) || ADD_RE.test(L))) return false;
    const names = listOf(ids.map((x) => adName(s, c.ads.find((ad) => ad.id === x)!)));
    const inside = ids.every((x) => plan.ads.includes(x));
    await k.say(`${names} ${ids.length === 1 ? 'is' : 'are'} ${inside ? 'already in the test' : 'not in the test'}.`);
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  ads.setPlan(c.id, patch);
  const c2 = now(c.id);
  const read = readPlan(c2, c2.plan!, cap);
  const over = read.over ? ` That is over the ${usd(cap)} a day you allow me, so it cannot launch as it is.` : '';
  await k.say(`Done: ${listOf(said)}. ${patch.daily !== undefined && money === undefined ? `I moved the money to ${usd(c2.plan!.daily)} a day so each creative still gets enough to be judged. ` : ''}${read.line}${over}`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function cancel(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  freezeEarlier(a.thread, c.id, `${was}. Dropped`);
  ads.discard(c.id);
  await answer(k, 'Dropped. Nothing was created and nothing was spent.');
  return true;
}

/* ---------- launch ---------- */
async function launch(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  let s = getState();
  const plan = c.plan!;
  const was = summaryOf(s, c);
  const first = c.status === 'draft';
  if (!isConnected(s, 'meta')) return notConnected(k);
  if (!mayManage(s)) {
    if (!/\ballow\b/.test(L)) {
      await answer(k, `One thing before the first launch: I need your permission to create and change ads in **${c.account}**. Meta asks for it once. I will never plan more than ${usd(DEFAULT_CAP)} a day unless you raise that limit.`, { suggestions: ['Allow and launch'] });
      return true;
    }
    await k.step('edit', 'Asking Meta for permission to manage ads', `Allowed to create and change ads in ${c.account}`, { ms: jitter(700, 1000), detail: `Never more than ${usd(DEFAULT_CAP)} a day` });
    k.alive();
    ads.allow(DEFAULT_CAP);
    s = getState();
  }
  const cap = capOf(s);
  if (plan.daily > cap) {
    await k.say(`This plan spends ${usd(plan.daily)} a day and the limit you gave me is ${usd(cap)}. Lower the plan, or raise the limit: say “set my limit to ${usd(Math.ceil(plan.daily / 50) * 50)} a day”.`);
    card(a, k, c.id, was);
    k.finish({ suggestions: [`Make it ${usd(cap)} a day`] });
    return true;
  }
  const n = plan.ads.length;
  await k.step('edit', `Creating ${first ? 'the campaign and ' : ''}${n} ${plural(n, 'ad')}, all paused`, `Created ${first ? 'the campaign and ' : ''}${n} ${plural(n, 'ad')}, all paused`, { ms: jitter(800, 1100), detail: c.special ? 'Declared as a financial product' : undefined });
  await k.step('search', 'Checking each ad against Meta’s rules', 'Checked each ad against Meta’s rules', { ms: jitter(700, 1000), detail: 'Nothing to fix' });
  await k.step('edit', 'Switching them on', 'Switched them on', { ms: jitter(500, 800), detail: c.account });
  k.alive();
  if (!ads.launch(c.id)) return false;
  own(a, now(c.id));
  await k.say(first
    ? 'Launched. Meta reviews new ads first, usually within a day. I read the results every morning, and the numbers below are always today’s. When something should change, it is written under them with one button.'
    : `The next round is on: ${num(n)} creatives for ${plan.days} days. The numbers below are always today’s.`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

/* ---------- how it is doing, and the change that follows ---------- */
function analysis(s: State, c: Campaign): string {
  const g = GOALS[c.goal];
  const st = standings(s, c).filter((x) => x.n.spend > 0);
  const t = totalOf(c), cost = costOf(t);
  const head = `${isOver(c) ? 'The test is over' : dayText(c)}: ${usd(t.spend)} spent, ${resultsText(c.goal, t.results)}${cost !== null ? `, ${usd2(cost)} each` : ''}. A ${g.one} usually costs you about ${usd(usualOf(c.goal))}.`;
  const on = st.filter((x) => !x.off || isOver(c));
  const win = on.filter((x) => x.verdict === 'winning'), weak = on.filter((x) => x.verdict === 'weak'), early = on.filter((x) => x.verdict === 'early'), avg = on.filter((x) => x.verdict === 'average');
  const lines: string[] = [];
  win.forEach((x) => lines.push(`**${x.name}** is ${isOver(c) ? 'the winner' : 'winning'} at ${usd2(x.cost ?? 0)} a ${g.one}: ${low(x.why)}.`));
  weak.forEach((x) => lines.push(`**${x.name}** ${isOver(c) ? 'spent' : 'has spent'} ${usd(x.n.spend)} for ${x.n.results ? resultsText(c.goal, x.n.results) : `no ${g.one}`}: ${low(x.why)}.`));
  if (avg.length) lines.push(`${listOf(avg.map((x) => x.name))} ${avg.length === 1 ? 'is' : 'are'} close to the average.`);
  if (early.length) lines.push(`${listOf(early.map((x) => x.name))} ${early.length === 1 ? 'has' : 'have'} not spent the ${usd(enoughOf(c.goal))} it takes to be judged.`);
  const stopped = st.filter((x) => x.off && !isOver(c));
  if (stopped.length) lines.push(`${listOf(stopped.map((x) => x.name))} ${stopped.length === 1 ? 'is' : 'are'} stopped.`);
  return `${head}\n\n${lines.map((l) => `- ${l}`).join('\n')}`;
}

async function status(a: AdsAsk, k: AdsKit, c: Campaign, act: boolean): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const lib = folderOf(s, c);
  own(a, c);
  const state = stateOf(c);
  if (state === 'draft' || state === 'round') return again(a, k, c);
  if (state === 'review') {
    await k.say(`${lib ? lib.name : 'The campaign'} was launched today and Meta is still reviewing the ads. There is nothing to read yet: the first numbers come with the first full day.`);
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  const ran = c.ads.filter((ad) => ad.pay.some((p) => p.daily > 0)).length;
  await k.step('search', `Reading the results of ${lib?.name ?? 'the campaign'}`, `Read ${ran} ${plural(ran, 'ad')} over ${c.day} ${plural(c.day, 'day')}`, { ms: jitter(700, 1000), detail: c.account });
  await k.step('think', 'Comparing each creative with the others', 'Compared each creative with the others', { ms: jitter(600, 900), detail: 'Cost, and how each video is watched' });
  if (state === 'ended') {
    const win = winnerOf(s, c);
    const bought = changeBought(c);
    const extra = bought && bought.more > 0 ? ` Moving the money on the way bought ${moreText(c.goal, bought.more)} than leaving it spread evenly would have.` : '';
    await k.say(`${analysis(s, c)}\n\n${win ? `Nothing is running now.${extra} The next step is to build on **${win.name}**: new versions of it, tested against the original.` : 'Nothing is running now, and no creative came out clearly ahead.'}`);
    card(a, k, c.id, was);
    k.finish({ suggestions: win ? [] : ['What needs me today?'] });
    return true;
  }
  if (state === 'paused') {
    await k.say(`${analysis(s, c)}\n\nThe campaign is paused: nothing is being spent.`);
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  const { p, wait } = propose(s, c);
  if (!p) {
    await k.say(`${analysis(s, c)}\n\n${wait ?? 'Nothing to change today.'}${act ? ' I did not change anything.' : ''}`);
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  if (!act) {
    await k.say(`${analysis(s, c)}\n\nWhat I would do: ${low(p.text)}`);
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  await k.say(analysis(s, c));
  return change(a, k, c, p, was);
}

/** make the change, say it, show the campaign as it is now */
async function change(a: AdsAsk, k: AdsKit, c: Campaign, p: Proposal, was: string): Promise<boolean> {
  const s = getState();
  const name = (id: string) => adName(s, c.ads.find((ad) => ad.id === id)!);
  await k.step('edit', `Pausing ${p.stop.length} ${plural(p.stop.length, 'ad')}`, `Paused ${listOf(p.stop.map(name))}`, { ms: jitter(600, 900), detail: c.account });
  if (p.scale.length) await k.step('edit', 'Moving their money to the winners', `${listOf(p.scale.map((x) => name(x.id)))} now ${p.scale.length === 1 ? 'gets' : 'get'} ${listOf([...new Set(p.scale.map((x) => usd(x.to)))])} a day`, { ms: jitter(500, 800) });
  k.alive();
  ads.apply(c.id, p);
  await k.say(`Done. ${done(p)} You can undo it until tomorrow’s results are in.`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function apply(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const { p, wait } = propose(s, c);
  if (!p) {
    await k.say(wait ?? 'There is nothing to change right now.');
    card(a, k, c.id, was);
    k.finish({});
    return true;
  }
  return change(a, k, c, p, was);
}

async function undo(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  await k.step('edit', 'Putting it back', 'Put it back', { ms: jitter(500, 800), detail: c.account });
  k.alive();
  const text = ads.undo(c.id);
  await k.say(text ? 'Undone. Every creative runs with the money it had before.' : 'That change has a day of results on it now, so it cannot be undone. Say what you want changed and I will change it from tomorrow.');
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function stopOne(a: AdsAsk, k: AdsKit, c: Campaign, ids: string[]): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const live = ids.filter((id) => { const ad = c.ads.find((x) => x.id === id); return ad && dailyNow(c, ad) > 0; });
  if (!live.length) { await k.say(`${listOf(ids.map((id) => adName(s, c.ads.find((x) => x.id === id)!)))} ${ids.length === 1 ? 'is' : 'are'} not running.`); card(a, k, c.id, was); k.finish({}); return true; }
  const names = listOf(live.map((id) => adName(s, c.ads.find((x) => x.id === id)!)));
  const saved = live.reduce((n, id) => n + dailyNow(c, c.ads.find((x) => x.id === id)!), 0);
  await k.step('edit', `Pausing ${names}`, `Paused ${names}`, { ms: jitter(500, 800), detail: c.account });
  k.alive();
  live.forEach((id) => ads.stopAd(c.id, id));
  await k.say(`Stopped ${names}. That saves ${usd(saved)} a day; the others keep what they had.`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function pause(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  await k.step('edit', 'Pausing every ad', 'Paused every ad', { ms: jitter(500, 800), detail: c.account });
  k.alive();
  ads.pause(c.id);
  await k.say('Paused. Nothing is spent from now on, and every number stays where it is. Say the word and it goes on as it was.');
  card(a, k, c.id, was);
  k.finish({});
  return true;
}
async function resume(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  await k.step('edit', 'Switching the ads back on', 'Switched the ads back on', { ms: jitter(500, 800), detail: c.account });
  k.alive();
  ads.resume(c.id);
  await k.say(`It is running again, at ${usd(dailyTotal(now(c.id)))} a day, shared out as before.`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function budget(a: AdsAsk, k: AdsKit, c: Campaign, to: number): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const cap = capOf(s);
  const from = dailyTotal(c);
  if (!from) return false;
  if (to > cap) {
    await answer(k, `${usd(to)} a day is over the ${usd(cap)} a day you allow me. Say “set my limit to ${usd(Math.ceil(to / 50) * 50)} a day” first, or pick a number under it.`);
    return true;
  }
  if (to === from) { await answer(k, `It already runs at ${usd(from)} a day.`); return true; }
  await k.step('edit', `Changing the money to ${usd(to)} a day`, `Changed the money from ${usd(from)} to ${usd(to)} a day`, { ms: jitter(500, 800), detail: c.account });
  k.alive();
  ads.setDaily(c.id, to);
  const jump = to > from * 1.3 ? ' That is a big step at once: the cost of a result usually rises for a few days after one.' : '';
  await k.say(`Done: ${usd(to)} a day from tomorrow, shared between the running creatives as before.${jump}`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function keep(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const win = winnerOf(s, c);
  if (!win) { await answer(k, 'No creative has come out ahead yet, so there is no winner to keep running.'); return true; }
  await k.step('edit', `Keeping ${win.name} on`, `Kept ${win.name} on, with no end date`, { ms: jitter(500, 800), detail: c.account });
  k.alive();
  ads.keep(c.id);
  await k.say(`**${win.name}** keeps running by itself at ${usd(dailyTotal(now(c.id)))} a day, until you stop it. Everything else is off.`);
  card(a, k, c.id, was);
  k.finish({ suggestions: [`Make three versions of ${win.name}`] });
  return true;
}

async function auto(a: AdsAsk, k: AdsKit, c: Campaign, on: boolean): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  ads.setAuto(c.id, on);
  // a change that was waiting for a yes is made with it
  const { p } = on && c.status === 'live' ? propose(s, c) : { p: undefined };
  if (p) {
    await k.step('edit', 'Making today’s change', 'Made today’s change', { ms: jitter(600, 900), detail: c.account });
    k.alive();
    ads.apply(c.id, p, 'ava');
  }
  await k.say(on
    ? `I will manage it. Each morning I stop what is failing and move its money to what is winning, and I write here what I did. I never add money: the total stays ${usd(dailyTotal(c) || 0)} a day, under your limit of ${usd(capOf(s))}.${p ? ` ${done(p)}` : ''}`
    : 'I will ask first from now on. When something should change, it is written under the numbers with one button.');
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

async function why(a: AdsAsk, k: AdsKit, c: Campaign, adId: string): Promise<boolean> {
  const s = getState();
  const st = standings(s, c);
  const x = st.find((r) => r.ad.id === adId);
  if (!x) return false;
  const ran = st.filter((r) => r.n.spend > 0);
  const mean = (f: (r: Standing) => number) => (ran.length ? ran.reduce((n, r) => n + f(r), 0) / ran.length : 0);
  const g = GOALS[c.goal];
  await k.step('search', `Reading how ${x.name} is watched`, `Read how ${x.name} is watched`, { ms: jitter(600, 900) });
  const cost = x.cost !== null ? `${usd2(x.cost)} a ${g.one}` : `no ${g.one} for ${usd(x.n.spend)}`;
  await answer(k, `**${x.name}** is ${VERDICT[x.verdict].toLowerCase()}${x.off ? ' and stopped' : ''}: ${cost}.\n\n- ${pct(x.hook)} watch past 3 seconds (the campaign: ${pct(mean((r) => r.hook))})\n- ${pct(x.hold)} watch to the end (${pct(mean((r) => r.hold))})\n- ${pct1(x.ctr)} tap through (${pct1(mean((r) => r.ctr))})\n\n${Cap(x.why)}.`);
  return true;
}

async function limit(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const to = moneyIn(L);
  if (to === undefined) {
    await answer(k, mayManage(s) ? `You allow me up to ${usd(capOf(s))} a day across the account. I never plan above it. Say “set my limit to $200 a day” to change it.` : 'I may only read the ad account so far. The first launch asks for permission to manage ads, with a limit per day.');
    return true;
  }
  ads.allow(to);
  await answer(k, `Your limit for me is now ${usd(to)} a day. ${dailyTotal(c) > to ? `The campaign runs at ${usd(dailyTotal(c))} a day, which is over it: I will not add to it.` : 'I never plan above it.'}`);
  return true;
}

async function learn(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const text = lessonOf(s, c);
  if (!text) { await answer(k, 'There is no clear lesson yet: no creative has come out ahead.'); return true; }
  const have = s.context?.[sel.orgKey(s)]?.entries.some((e) => e.text === text);
  if (!have) actions.addContext(sel.orgKey(s), { text, source: 'ads', by: 'ava' });
  await answer(k, `${have ? 'It is already in Context' : 'Saved to the organization’s Context'}, so the next brief starts from it:\n\n> ${text}`, { link: { label: 'Open Context', to: '/context?tab=knowledge' } });
  return true;
}

/* ---------- the sample account moves on (DEMO ONLY) ---------- */
async function day(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const was = summaryOf(getState(), c);
  const m = DAY_RE.exec(L);
  const said = m?.[1] ?? m?.[2];
  // "day 5" is the day the card shows: the fifth day of the test that is running
  const to = /\bthe end\b/.test(L) && c.until !== undefined ? c.until : said ? Math.max(c.day + 1, startOf(c) + Number(said)) : undefined;
  if (c.status === 'draft' || c.status === 'ended') { await answer(k, c.status === 'draft' ? 'It is not launched, so there are no days to move through yet.' : 'The test is over: there are no more days in it.'); return true; }
  const out = advance(c.id, to, true);
  const c2 = now(c.id);
  await k.say(`Sample account: it is now ${dayText(c2).toLowerCase()}.${out.applied.length ? ` I made ${out.applied.length === 1 ? 'one change' : `${out.applied.length} changes`} on the way.` : ''}${out.ended ? ' The test has run its days.' : ''}`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

/* ---------- making creatives ---------- */
const FX = '/media/fx', VID = '/media/video', POSTER = '/media/poster';
interface Clip { name: string; about: string; video: string; img: string; duration: number }
const fx = (n: string, name: string, about: string): Clip => ({ name, about, video: `${FX}/${n}.mp4`, img: `${FX}/${n}.jpg`, duration: 3.8 });
/** DEMO ONLY: what Muse Video 2 "makes" here. Each opens a different way, so a test has something to tell apart. */
const MADE: Clip[] = [
  fx('kinetic_captions', 'Question first', 'Opens on a question, said to camera.'),
  fx('photo_collage', 'The month, counted', 'One month of small moments, counted on screen.'),
  fx('headline_match_ugc', 'Sound off', 'The whole story in captions, no voice needed.'),
  fx('before_after', 'Before and after', 'The same week twice, split down the middle.'),
  fx('clone_chorus', 'Three at once', 'The product shown three ways at once.'),
  fx('comic_panel', 'The comic', 'The key line drawn as a comic panel.'),
];
/** versions of a winner: the same person where the sample clips allow it */
function versionsOf(src: string): Clip[] {
  const who = /creator|comic_panel|kinetic_captions|paper_cut/.test(src) ? 'creator' : /teen|headline_match|photo_collage|clone_chorus/.test(src) ? 'teen' : 'host';
  const sets: Record<string, [string, string, string]> = { creator: ['kinetic_captions', 'comic_panel', 'creator'], teen: ['photo_collage', 'headline_match_ugc', 'teen'], host: ['phone_mockup', 'checklist', 'host'] };
  const [x, y, z] = sets[who];
  return [
    fx(x, 'new opening', 'The same ad with a new first second.'),
    fx(y, 'tighter middle', 'The same ad with the middle cut shorter.'),
    { name: 'offer first', about: 'The same ad with the offer moved to the front.', video: `${VID}/${z}.mp4`, img: `${POSTER}/${z}.jpg`, duration: 15.04 },
  ];
}
/** videos land one after another while the step runs */
async function making(k: AdsKit, clips: Clip[], label: string, doneLabel: string) {
  await k.step('generate', label, doneLabel, {
    detail: 'Muse Video 2 · 9:16',
    work: async (set) => {
      const media: string[] = [];
      for (const c of clips) { await k.wait(jitter(700, 1000)); media.push(c.img); set({ media: [...media] }); }
      await k.wait(350);
      return { media };
    },
  });
}

async function make(a: AdsAsk, k: AdsKit, L: string): Promise<boolean> {
  let s = getState();
  if (!isConnected(s, 'meta')) return notConnected(k);
  const products = sel.library(s, 'product');
  const product = a.refs.find((r) => r.kind === 'product') ?? products.filter((p) => L.includes(p.name.toLowerCase())).sort((x, y) => y.name.length - x.name.length)[0];
  if (!product) {
    await answer(k, products.length ? `For which product? I read it from the Library and make the creatives from what it says: ${listOf(products.slice(0, 4).map((p) => p.name))}.` : 'For which product? Add it to the Library, or describe it here, and I make the creatives from that.', {
      suggestions: products.slice(0, 2).map((p) => `Make Meta ads for ${p.name} and test them`),
    });
    return true;
  }
  const asked = new RegExp(`\\b(${WORDS.slice(2, 8).join('|')}|[2-7])\\b`).exec(L)?.[1];
  const n = Math.max(2, Math.min(6, asked ? toNum(asked) : 4));
  const clips = MADE.slice(0, n);
  if (!a.refs.includes(product)) await k.step('library', `Reading product: ${product.name}`, `Read product: ${product.name}`, { ms: jitter(450, 750) });
  await k.step('search', 'Reading what your best ads share', `Read your ${num(ADS.length)} best ads of the last 30 days`, { ms: jitter(650, 950), detail: 'A face or a question in the first second' });
  await k.step('think', `Writing ${num(n)} ways to open it`, `Wrote ${num(n)} ways to open it`, { ms: jitter(700, 1000), detail: clips.map((c) => c.name).join(' · ') });
  await making(k, clips, `Making ${num(n)} creatives`, `Made ${num(n)} creatives`);
  k.alive();
  // they are kept in a folder of their own: the folder is the campaign
  s = getState();
  const base = `${product.name} ads`;
  const taken = new Set(s.libraries.filter((l) => l.workspaceId === s.workspaceId).map((l) => l.name));
  // a product that already has a folder of ads gets one named by the day these were made
  const dated = `${base}, ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  let name = taken.has(base) ? dated : base;
  for (let i = 2; taken.has(name); i++) name = `${dated} (${i})`;
  const sectionId = s.spaceSections?.[`${s.workspaceId}:team`]?.find((x) => /production|work|ads/i.test(x.title))?.id;
  const libId = actions.createLibrary(name, `${Cap(num(n))} ways to open the ${product.name} ad, made to be tested against each other.`, sectionId ? { sectionId } : undefined);
  const secId = actions.addSection(libId, { kind: 'custom', title: 'Creatives', x: 0, y: 0, w: 1000, h: 620 });
  const ids = clips.map((c) => actions.addLibraryItem({ kind: 'file', name: c.name, description: c.about, images: [c.img], video: c.video, tags: ['ad', 'made by AVA'], libraryId: libId, sectionId: secId, by: 'ava', file: { type: 'video', ext: 'mp4', duration: c.duration } }));
  const lib = sel.libraryById(getState(), libId)!;
  await k.step('library', 'Keeping them in a new folder', `Kept them in ${name}`, { ms: jitter(450, 700) });
  k.alive();
  // the Library lists newest first; the campaign keeps the order they were written in
  const id = ads.draft({ libraryId: libId, itemIds: ids, talkId: a.talk?.id, productId: product.id, goal: goalIn(L), said: a.text });
  if (!id) return false;
  const c = now(id);
  own(a, c);
  nameTalk(a, lib);
  if (a.talk) actions.talkConnect(a.talk.id, { kind: 'thing', id: product.id });
  const read = readPlan(c, c.plan!, capOf(getState()) || DEFAULT_CAP);
  await k.step('think', 'Sizing the test', 'Sized the test', { ms: jitter(450, 700), detail: `${usd(read.each)} a day for each creative` });
  const special = c.special ? ' It will be declared as a financial product, which Meta requires: such ads cannot be aimed by age, gender or ZIP code.' : '';
  await k.say(`${Cap(num(n))} creatives for **${product.name}**, each opening a different way, so the test shows which opening works. They are in ${folderLink(lib)}, and here is the test I would run.${special} Nothing is spent until you launch.\n\nThese are sample clips: Muse Video 2 is not connected in this prototype.`);
  card(a, k, id, '');
  k.finish({ suggestions: [`Run it for ${c.plan!.days === 7 ? 10 : 7} days`] });
  return true;
}

/** new versions of the winner, as a next round against it */
async function vary(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const win = winnerOf(s, c);
  const lib = folderOf(s, c);
  if (!win || !lib) { await answer(k, 'No creative has come out ahead yet, so there is nothing to build on. Once one is winning I can make versions of it.'); return true; }
  if (c.plan) return again(a, k, c);
  const item = itemOf(s, win.ad);
  const clips = versionsOf(item?.video ?? '').map((x) => ({ ...x, name: `${win.name}, ${x.name}` }));
  own(a, c);
  await k.step('think', `Reading why ${win.name} works`, `Read why ${win.name} works`, { ms: jitter(600, 900), detail: Cap(win.why) });
  await making(k, clips, `Making three versions of ${win.name}`, `Made three versions of ${win.name}`);
  k.alive();
  const ids = clips.map((x) => actions.addLibraryItem({ kind: 'file', name: x.name, description: x.about, images: [x.img], video: x.video, tags: ['ad', 'made by AVA'], libraryId: lib.id, sectionId: item?.sectionId, by: 'ava', file: { type: 'video', ext: 'mp4', duration: x.duration } }));
  await k.step('library', `Keeping them in ${lib.name}`, `Kept them in ${lib.name}`, { ms: jitter(450, 700) });
  k.alive();
  if (!ads.round(c.id, ids)) return false;
  await k.say(`Three versions of **${win.name}**, each changing one thing: the opening, the middle, or where the offer comes. The next round runs them against ${win.name} itself, so we learn whether a change beats the original.\n\nThese are sample clips: Muse Video 2 is not connected in this prototype.`);
  card(a, k, c.id, was);
  k.finish({});
  return true;
}

/* ---------- what a conversation can offer before anything is said ---------- */
/** the first thing to offer beside a folder: its campaign, or the campaign it could be */
export function adStarter(s: State, place?: Place): string | null {
  if (s.viewer.role !== 'studio' || !isConnected(s, 'meta')) return null;
  if (place?.kind === 'library') {
    const c = campaignOf(s, place.id);
    if (c) { const st = stateOf(c); return st === 'draft' || st === 'round' ? 'Show me the plan for these ads' : st === 'ended' ? 'What did this test teach us?' : 'Analyze these creatives and scale the winners'; }
    return videosIn(s, place.id).length >= MIN_ADS ? 'Launch a Meta Ads campaign with the creatives in this folder' : null;
  }
  if (place) return null;
  const product = sel.library(s, 'product')[0];
  return product ? `Make Meta ads for ${product.name} and test them` : null;
}
