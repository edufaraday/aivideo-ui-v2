/* AVA's plans for ads: a campaign is prepared, reviewed, launched, read and changed from a conversation.

   The engine (ava/engine.ts) hands a line here first when it is not said inside a project. If the line is about
   a campaign, one of the plans below answers it and returns true. A plan reads the store, shows the steps it
   takes, says what it found and what it decided in a few sentences, and puts the campaign under its words (the
   'campaign' part, drawn by Card.tsx). It changes things only through actions.ts.

   What a sentence can carry, and is understood together:
   - which creatives ("these five", the selection, the folder, "the first three")
   - where they go ("a new campaign", "into the instant form campaign")
   - what to start from ("the same configuration as our best lead campaign from last month", a campaign's name,
     "from scratch")
   - what to change ("a daily budget of $200", "test them evenly", "start Monday")
   Afterwards any setting can be changed by saying so, and every question about what was decided has an answer.

   No model and no ad account are behind this in the prototype: the account is ads/account.ts, and the numbers
   after a launch come from ads/model.ts. */
import { actions, getState, sel, update } from '@/data/store';
import { isConnected, sourceId } from '@/data/integrations';
import { routes } from '@/app/router';
import { pick, pickedNow } from '@/screens/library/drops';
import type { AvaMessage, AvaPart, AvaStepKind, Library, LibraryItem, Place, State, Talk } from '@/data/types';
import {
  ALL_PLACEMENTS, ATTRIBUTIONS, CAPS, CTAS, DEFAULT_CAP, FORM_CTAS, GOALS, LEARN, LIMITS, MAX_ADS, OBJECTIVES, PLACEMENTS, SPECIALS, VERDICT, WHERES,
  accountCampaign, adName, adsOfAccount, audienceName, audienceText, bare, bidText, campaignOf, campaigns, capOf, checksOf, copyOfAd, costOf, dailyNow, dayName, dayText, destinationText, differences, existingOf,
  folderOf, formLine, formOf, formsOf, fullUrl, isVideo, learningOf, lessonOf, listOf, mayManage, monthName, nameOf, num, pageOf, pct, pct1, perAd, placementsText, plural, productFor, propose, questionLabel, rankCampaigns, referenceOf,
  resultsText, scheduleText, settingsOfAccount, shorten, standings, startOf, stateOf, statsOf, summaryOf, targetCost, tellsQuality, totalOf, usd, usd2, videosIn, weekly,
  type Metric, type Proposal, type Ranking,
} from './model';
import { ads, advance, done, freezeEarlier, keepLesson } from './actions';
import { review, type Section } from './ui';
import { explain } from './explain';
import {
  ACT_RE, AD_NOUN, APPLY_RE, ASK_RE, AUTO_OFF, AUTO_ON, BUDGET_RE, CANCEL_RE, DAY_RE, DO_WORD, LATER_RE, LAUNCH_WORD, LIMIT_RE, ONLY_ADS, OTHER_THING, OTHER_WORK, SET_TO, PAUSED_RE, PAUSE_RE, RESUME_RE, RULE_RE, SHOW_RE, STATE_Q, THANKS_RE, THESE,
  UNDO_RE, WEAK_RE, YES_RE, AGREE, NO_RE, OTHER_NET, SEND_TO, VIDEO_WORK, bareAmount, budgetSaid, goSaid, isProposal, isQuestion, making, moneyIn, plain, proposalIn,
} from './read';
import type { AccountCampaign, AdSetCfg, Campaign, CtaId, LeadForm, Objective, PlacementId, QuestionType, SpecialCategory } from './types';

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
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n: number) => (n >= 0 && n <= 12 ? WORDS[n] : String(n));
const Cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const link = (label: string, to: string) => `[${label}](${to})`;
const folderLink = (l: Library) => link(l.name, routes.library(l.id));
const jitter = (a: number, b: number) => a + Math.random() * (b - a);
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUM = `(\\d{1,4}|${WORDS.slice(1).join('|')}|a|an)`;
const toNum = (x: string): number => (/^\d/.test(x) ? Number(x) : x === 'a' || x === 'an' ? 1 : WORDS.indexOf(x));
const STOP = new Set(['the', 'and', 'in', 'at', 'of', 'a', 'an', 'as', 'with', 'one', 'to', 'for', 'on', 'new', 'ad', 'ads', 'video', 'opener', 'version', 'where', 'what', 'when', 'how', 'why', 'this', 'that', 'them', 'they', 'all', 'now', 'not', 'out', 'before', 'after', 'then', 'month', 'week', 'day', 'first', 'last', 'goes', 'money', 'test', 'campaign', 'winner', 'rule', 'our', 'use', 'same']);
const tokens = (name: string) => name.toLowerCase().split(/[^a-z0-9$+]+/).filter((w) => w.length > 2 && !STOP.has(w));
/** the creatives a line names: by the whole name, by a word only that name has, or by its place ("the second one") */
function adsSaid(s: State, c: Campaign, said: string, order: string[]): string[] {
  const lib = folderOf(s, c);
  const product = c.productId ? sel.libraryItem(s, c.productId) : undefined;
  const L = [lib?.name, product?.name].reduce<string>((t, n) => (n ? t.split(n.toLowerCase()).join(' ') : t), said);
  const names = c.ads.map((ad) => ({ id: ad.id, name: adName(s, ad).toLowerCase() }));
  const count = new Map<string, number>();
  names.forEach((n) => new Set(tokens(n.name)).forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
  const hit = names.filter((n) => L.includes(n.name) || tokens(n.name).some((t) => count.get(t) === 1 && new RegExp(`\\b${esc(t)}\\b`).test(L))).map((n) => n.id);
  if (hit.length) return hit;
  const ord = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const at = ord.findIndex((o) => new RegExp(`\\b${o}\\b`).test(L));
  if (at >= 0 && order[at]) return [order[at]];
  if (/\blast (one|creative|ad|video)\b/.test(L) && order.length) return [order[order.length - 1]];
  return [];
}
function folderSaid(s: State, L: string): Library | undefined {
  return s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId) && l.name.length > 3 && L.includes(l.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)[0];
}
/** The campaigns of the ad account a phrase names. `one`: by its whole name, or by the words that tell it from
    the others. `tied`: words of their names fit several of them equally ("the Parents campaign" where two
    campaigns are for parents), so AVA has to ask which. */
function campaignHits(s: State, phrase: string, among?: AccountCampaign[]): { one?: AccountCampaign; tied: AccountCampaign[] } {
  const all = among ?? s.adAccount?.campaigns ?? [];
  const L = phrase.toLowerCase();
  const whole = all.filter((c) => L.includes(c.cfg.name.toLowerCase())).sort((a, b) => b.cfg.name.length - a.cfg.name.length)[0];
  if (whole) return { one: whole, tied: [] };
  // the words of its name count in full; what is only true of it (where it converts) counts a little
  const inName = (c: AccountCampaign) => new Set(tokens(c.cfg.name));
  const about = (c: AccountCampaign) => new Set([...tokens(WHERES[c.adsets[0].cfg.where]), ...(c.adsets[0].cfg.where === 'form' ? ['form', 'forms'] : ['landing', 'page', 'site']), ...(c.status === 'active' ? ['running', 'active', 'live'] : ['paused'])]);
  const count = new Map<string, number>();
  all.forEach((c) => inName(c).forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
  const said = new Set(tokens(L));
  const scored = all.map((c) => {
    const n = inName(c), o = about(c);
    return { c, named: [...said].some((t) => n.has(t)), score: [...said].reduce((a, t) => a + (n.has(t) ? 1 / (count.get(t) ?? 1) : o.has(t) ? 0.2 : 0), 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  if (!scored.length) return { tied: [] };
  const top = scored.filter((x) => x.score === scored[0].score);
  if (top.length > 1) return { tied: top.every((x) => x.named) ? top.map((x) => x.c) : [] };
  return scored[0].score >= 0.5 ? { one: scored[0].c, tied: [] } : { tied: [] };
}
const campaignSaid = (s: State, phrase: string, among?: AccountCampaign[]): AccountCampaign | undefined => campaignHits(s, phrase, among).one;
/** the words of a phrase that several campaigns carry in their names: what AVA quotes when it asks which one */
const sharedWords = (phrase: string, tied: AccountCampaign[]): string => tokens(phrase).filter((t) => tied.every((c) => tokens(c.cfg.name).includes(t))).join(' ') || phrase.replace(/^(?:the|our|my|that|this)\s+/, '').replace(/\s+(?:campaign|one)$/, '');
const OBJ_WORDS: [Objective, RegExp][] = [['leads', /\b(lead(?:s| gen(?:eration)?)?|sign-?ups?|registrations?)\b/], ['sales', /\b(sales?|purchases?|conversions?|e-?commerce)\b/], ['traffic', /\b(traffic|clicks?|visits?)\b/], ['awareness', /\b(awareness|video views?|reach|brand)\b/]];
const objectiveIn = (L: string): Objective | undefined => OBJ_WORDS.find(([, re]) => re.test(L))?.[0];

/* ---------- what a line asks ---------- */
const META = /\b(meta|facebook|instagram|ads? ?manager)\b/;
const MAKE_RE = /\b(make|create|generate|produce|write|design|build)\b[^.?!]*\b(ads?|ad creatives?|creatives?)\b/;
const DROP_RE = /\b(drop|remove|without|leave out|take out|skip|exclude)\b/;
const ADD_RE = /\b(add|include|also use|put back|bring back)\b/;
const LIST_RE = /\b(which|what|list|show|all|any|how many)\b[^.?!]*\bcampaigns\b|\bwhat (?:is|do we have) (?:running|live)\b/;
const HELP_RE = /\bwhat can (?:you|i|we) (?:do|change|ask|say)\b|\bhow (?:does|do) (?:this|it|ads|these|that) work\b|\bwhat is possible\b|^help\b|\bhow do i (?:start|begin|use)\b|\bwhat are my options\b|\bwhat now\b|\bwhat next\b/;
/** looking, not doing: a line with one of these is a question about ads, never a request for a campaign */
const INSPECT = /\b(see|check|show|look|read|view|review|find|list|tell|explain|why|how|what|which|where|when|who|did|does|is|are|was|were)\b/;
const REF_END = String.raw`(?=,|;|\.(?:\s|$)|\bbut\b|\binstead\b|$)`;
/** "copy" is also what the ads say, so as a verb it must not follow "the", "write", "same"… or lead into "for each" */
const REF_RE = new RegExp([
  String.raw`\b(?:same|identical)\s+(?:configuration|config|set-?up|settings|structure|targeting)\s+(?:as|of|from)\s+(.+?)(?=,|;|\.(?:\s|$)|\bbut\b|\bwith a\b|\band (?:create|make|launch)\b|$)`,
  String.raw`\b(?:based on|modell?ed on|use|take|copy|clone|duplicate|start from)\s+(.+?)\s+as (?:a |the |my )?(?:reference|template|base|model|starting point)\b`,
  String.raw`\b(?:based on|start from|just like|the same (?:way )?as|use the (?:configuration|settings|set-?up) (?:of|from))\s+(.+?)${REF_END}`,
  String.raw`(?<!\b(?:write|rewrite|the|ad|new|own|same|shared|different|separate|its|their|my|our|your|that|this|of|primary|a|what|which|shorter|better)\s)\b(?:copy|clone|duplicate|mirror)\s+(?!(?:for|on|per|is|was|to|in|and|each|every|shorter|too|that|which|says?|reads?)\b)(.+?)${REF_END}`,
].join('|'));
const WHEN_RE = /\b(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d{4}-\d\d-\d\d|in \w+ (?:days?|weeks?)|for \w+ (?:days?|weeks?))\b/;
const FRESH_RE = /\b(from scratch|no reference|without a reference|your own (?:settings|defaults|choices)|start(?:ing)? fresh|don'?t copy)\b/;
const INTO_RE = /\b(?:add|put|launch|run|place|drop|move)\b[^.?!]*?\b(?:in|into|to|inside)\s+(?:the |our |my )?(.+?)(?:\s+campaign)?(?=\s+instead\b|,|;|\.(?:\s|$)|$)/;
const EVEN_RE = /\b(against each other|a\/?b|split.?test|evenly|even(?:ly)? split|equal(?:ly)?|fair test|same budget each)\b/;

/* ---------- which folder, which videos ---------- */
const canUse = (s: State, l: Library) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId);
/** every folder that holds at least one video: any of them can become a campaign */
export function adFolders(s: State): Library[] {
  return s.libraries.filter((l) => canUse(s, l) && videosIn(s, l.id).length >= 1).sort((x, y) => (x.updatedAt < y.updatedAt ? 1 : -1));
}
const FOLDER_STOP = new Set(['ads', 'ad', 'videos', 'video', 'creatives', 'creative', 'folder', 'folders', 'files', 'the', 'for', 'and', 'new', 'meta', 'campaign', 'campaigns', 'launch', 'with', 'from', 'our', 'my', 'all', 'these', 'this', 'that', 'them', 'into', 'facebook', 'instagram', 'day', 'budget', 'test', 'run', 'start', 'best', 'last', 'month', 'same', 'lead', 'leads', 'use', 'make', 'set', 'get', 'put', 'one', 'two', 'three', 'four', 'five', 'six']);
const nameWords = (name: string) => [...new Set(name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !FOLDER_STOP.has(w)))];
/** a folder named loosely ("the card ads", "hub folder"): the one whose own words the line uses */
function folderLoose(s: State, L: string, among = adFolders(s)): Library | undefined {
  const count = new Map<string, number>();
  among.forEach((l) => nameWords(l.name).forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
  const said = new Set(L.split(/[^a-z0-9]+/));
  const scored = among.map((l) => ({ l, score: nameWords(l.name).reduce((x, t) => x + (said.has(t) ? 1 / (count.get(t) ?? 1) : 0), 0) })).filter((x) => x.score > 0).sort((x, y) => y.score - x.score);
  if (!scored.length || (scored[1] && scored[1].score === scored[0].score)) return undefined;
  return scored[0].score >= 0.5 ? scored[0].l : undefined;
}
/** videos the line names, or that were attached to it: the folder most of them sit in, and which they are */
function videosSaid(s: State, a: AdsAsk, L: string): { lib: Library; ids: string[] } | undefined {
  const named = s.library.filter((i) => i.libraryId && isVideo(i) && i.name.length > 3 && L.includes(i.name.toLowerCase()));
  const attached = a.refs.filter((i) => i.libraryId && isVideo(i));
  const hits = [...new Set([...named, ...attached])];
  if (!hits.length) return undefined;
  const by = new Map<string, string[]>();
  hits.forEach((i) => by.set(i.libraryId!, [...(by.get(i.libraryId!) ?? []), i.id]));
  const [libId, ids] = [...by.entries()].sort((x, y) => y[1].length - x[1].length)[0];
  const lib = s.libraries.find((l) => l.id === libId);
  return lib && canUse(s, lib) ? { lib, ids } : undefined;
}
/** words that say nothing about what a line is about */
const FILLER = new Set('the a an to in on at from of for my our your please launch go live now all videos video ones one these those them this that it and with as ads ad i we want need can you could lets just run start begin test up out there here today tomorrow new stuff everything whole thing things some again too also is are be so ok okay hey ava'.split(' '));
/** A board, a project or a document is named, and nothing beside the name speaks of ads: the line is about that
    ("start the Spring campaign", where Spring campaign is a board). */
function aboutOther(s: State, L: string): boolean {
  const names = [...s.boards.filter((b) => b.workspaceId === s.workspaceId).map((b) => b.name), ...s.projects.filter((p) => p.workspaceId === s.workspaceId).map((p) => p.title)]
    .map((n) => n.toLowerCase()).filter((n) => n.length > 3 && L.includes(n)).sort((x, y) => y.length - x.length);
  if (!names.length || folderSaid(s, L)) return false;
  const rest = names.reduce((t, n) => t.split(n).join(' '), L);
  return !AD_NOUN.test(rest) && !/\b(creatives?|lead forms?)\b/.test(rest);
}
const NETS: Record<string, string> = { youtube: 'YouTube', tiktok: 'TikTok', 'tik tok': 'TikTok', linkedin: 'LinkedIn', twitter: 'X', 'x.com': 'X', pinterest: 'Pinterest', snapchat: 'Snapchat', vimeo: 'Vimeo', reddit: 'Reddit', 'google ads': 'Google Ads', 'google ad': 'Google Ads' };
/** the network a line names, when it is not Meta's */
const otherNet = (L: string): string | undefined => { const m = OTHER_NET.exec(L); return m && !/\b(meta|facebook|instagram)\b/.test(L) ? NETS[m[1]] ?? m[1] : undefined; };
/** AVA launches on Meta only, and says so instead of preparing a Meta campaign nobody asked for */
async function elsewhere(k: AdsKit, net: string, vids: number): Promise<boolean> {
  await answer(k, `From here I launch ads on Meta, which is Facebook and Instagram. ${net} is not something I can launch on yet, so nothing was started.${vids ? ` Shall I prepare ${vids === 1 ? 'this video' : 'these videos'} for Meta instead?` : ''}`, { suggestions: vids ? ['Publish these ads on Meta'] : [] });
  return true;
}
/** the last thing AVA said in a conversation before the line being answered */
function lastAva(s: State, thread: string): AvaMessage | undefined {
  const m = s.ava[thread] ?? [];
  let i = m.length - 1;
  while (i >= 0 && m[i].role === 'ava' && m[i].streaming) i -= 1; // the answer being written
  if (i >= 0 && m[i].role === 'user') i -= 1; // the line itself
  return i >= 0 && m[i].role === 'ava' ? m[i] : undefined;
}
/** the line before the one AVA answered with `at`: the request that was waiting for a folder */
function askedBefore(s: State, thread: string, at: AvaMessage): string {
  const m = s.ava[thread] ?? [];
  for (let i = m.indexOf(at) - 1; i >= 0; i -= 1) if (m[i].role === 'user') return m[i].text;
  return '';
}

/** For the rest of AVA: the line asks for a video to be made, not for ads to be run or read (read.ts). */
export const adsMaking = (typed: string): boolean => making(typed);

/** the campaign a line is about, and the folder it means */
interface About { cur?: Campaign; mine?: Campaign; folder?: Library; named?: Library; here?: Library; loose: boolean; only?: string[] }
function about(s: State, a: AdsAsk, L: string, prev?: AvaMessage): About {
  const all = campaigns(s);
  const mine = a.talk ? [...all].reverse().find((c) => c.talkId === a.talk!.id) : undefined;
  const here = a.place?.kind === 'library' ? sel.libraryById(s, a.place.id) : undefined;
  const vids = videosSaid(s, a, L);
  // A folder's whole name wins. A loose one ("the card ads") counts when nothing else says which folder, or the
  // line says "folder"; a campaign's or a product's name is not a folder's ("add them to Card | Leads…").
  const context = here ?? (mine ? folderOf(s, mine) : undefined);
  const others = [...(s.adAccount?.campaigns ?? []).map((c) => c.cfg.name), ...all.map((c) => c.cfg.name), ...(MAKE_RE.test(L) ? sel.library(s, 'product').map((p) => p.name) : [])].map((n) => n.toLowerCase()).sort((x, y) => y.length - x.length);
  const bare = others.reduce((t, n) => t.split(n).join(' '), L);
  const mayLoose = /\bfolder\b/.test(bare) || (!context && (AD_NOUN.test(L) || THESE.test(L) || LAUNCH_WORD.test(L)));
  let guess = mayLoose ? folderLoose(s, bare) : undefined;
  // found only by a word like "ship" or "run": the line may say little else, or it is about something else
  // ("ship the Family Hub teaser to the client" is not the Family Hub ads folder)
  if (guess && !/\bfolder\b/.test(bare) && !AD_NOUN.test(L)) {
    const own = new Set(nameWords(guess.name));
    if (bare.split(/[^a-z0-9']+/).filter((w) => w && !own.has(w) && !FILLER.has(w)).length > 1) guess = undefined;
  }
  const named = folderSaid(s, L) ?? vids?.lib ?? guess;
  const folder = named ?? context;
  const running = all.filter((c) => c.status === 'live' || c.status === 'paused');
  // the campaign whose card AVA put up last in this conversation is the one "it" means
  const up = prev?.parts?.find((p): p is Extract<AvaPart, { k: 'campaign' }> => p.k === 'campaign' && !p.was);
  const shown = up ? all.find((c) => c.id === up.id) : undefined;
  // the folder on screen wins over what the conversation was about earlier, when it has a campaign of its own
  const hereC = here ? campaignOf(s, here.id) : undefined;
  const sure = named ? campaignOf(s, named.id) : (hereC && mine && hereC.id !== mine.id ? hereC : mine ?? hereC) ?? shown;
  // asked with no folder and no conversation of a campaign: the one campaign that runs from here is meant,
  // but only to be read. Nothing is changed on a campaign that was not named.
  const loose = !sure && !named && !here && running.length === 1;
  return { cur: sure ?? (loose ? running[0] : undefined), mine, folder, named, here, loose, only: vids && vids.lib.id === folder?.id ? vids.ids : undefined };
}
/** the line without what is only a name or a quote in it, so "the weekly limit" (a video) is not read as a limit */
function withoutNames(s: State, c: Campaign | undefined, folder: Library | undefined, L: string): string {
  const names = [...(c ? c.ads.map((ad) => adName(s, ad)) : []), ...(folder ? [folder.name, ...videosIn(s, folder.id).map((v) => v.name)] : [])].map((n) => n.toLowerCase()).filter((n) => n.length > 3).sort((x, y) => y.length - x.length);
  return names.reduce((t, n) => t.split(n).join(' '), L.replace(/"[^"]*"/g, ' ')).replace(/\s+/g, ' ').trim();
}
/** the review's own Launch button was pressed: that press is the yes */
const pressed = new Set<string>();
export const launchPressed = (id: string) => { pressed.add(id); };
/** this conversation has shown this campaign: launching it by a sentence is a yes to something that was seen */
const shownHere = (s: State, thread: string, id: string) => (s.ava[thread] ?? []).some((m) => m.role === 'ava' && m.parts?.some((p) => p.k === 'campaign' && p.id === id));
/** counted so a check can tell a question AVA had to ask from an answer */
export const reads = { unsure: 0 };
const OFF_RE = /\b(stop|pause|kill|turn off|switch off|drop|remove|cut|disable|end|axe|ditch|get rid of|take down|pull)\b/;
const ON_RE = /\b(?:turn|switch|put|bring)\b[^.?!]*\bon\b|\bre-?enable\b|\brestart\b|\bresume\b|\bbring back\b|\breactivate\b/;
const STRONG_YES = /^(?:yes|yep|yeah|yup|ya|y|sure|please do|do it|do that|go ahead|go for it|go|apply(?: it| that| this| the change)?|approved?|make the change|let'?s do (?:it|that)|absolutely|definitely|of course|why not)(?: please| thanks| thank you)?[.! ]*$/;

/** Conversations where the last thing AVA changed was a campaign. There "undo" means that change, not something
    AVA did earlier in the conversation (a folder it put in order). The engine clears it when it does something
    of its own that can be undone. */
export const adsLast = new Set<string>();
/** read a line and do what it says; remember when that changed a campaign */
async function act1(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const was = marks(getState());
  const ok = await read(a, k);
  if (ok && marks(getState()) !== was) adsLast.add(a.thread);
  return ok;
}

/* ---------- a question never changes anything ---------- */
/** how AVA opens when a question would have changed a campaign: the next "yes" does it */
const WOULD = 'Nothing is changed.';
const WHAT_IF = /\bwhat (?:happens|would happen|will happen|changes|would change)\b|\bwhat if\b/;
const DO_IT = /^(?:yes,? )?(?:do|apply|make) (?:it|that|this|the change)\b|^yes,? please\b|^please do\b/;
/** what a dry reading may not leave different: the campaigns, the ad account, what AVA may do, the Library */
const marks = (s: State): string => JSON.stringify([(s.campaigns ?? []).map((c) => ({ ...c, talkId: undefined })), s.adAccount, s.connections, s.libraries.length, s.library.length]);

/** Answer a line about ads. False when the line is not about a campaign, so the engine goes on. */
export async function adsPlan(a0: AdsAsk, k: AdsKit): Promise<boolean> {
  if (!a0.lower.trim()) return false;
  const s = getState();
  const L = plain(a0.lower);
  const prev = lastAva(s, a0.thread);
  // AVA said what a question would do and asked "shall I?": a yes does it, a no leaves everything as it is
  if (prev?.text.startsWith(WOULD)) {
    const before = askedBefore(s, a0.thread, prev);
    if (before && (YES_RE.test(L) || DO_IT.test(L) || AGREE.test(L))) return act1({ ...a0, text: before, lower: before.toLowerCase() }, k);
    if (NO_RE.test(L)) { await answer(k, 'Left as it is.'); return true; }
  }
  if (!isQuestion(L)) return act1(a0, k);
  const ab = about(s, a0, L, prev);
  // how advertising works, in plain words, with this campaign's or the account's own numbers
  const c = ab.cur && !ab.loose && (ab.cur === ab.mine || (!!ab.here && ab.cur.libraryId === ab.here.id) || !!ab.named) ? ab.cur : undefined;
  const e = explain(s, L, a0.lower, c);
  if (e) {
    if (c && e.card) return changed(a0, k, c, summaryOf(s, c), e.text, e.suggestions ?? []);
    await answer(k, e.text, { suggestions: e.suggestions });
    return true;
  }
  // a change put as a question is a request while nothing is launched ("how about $200 a day?")
  if (isProposal(L) && (!ab.cur || ab.cur.status === 'draft')) {
    // read as the request it holds ("how about $200 a day?" is "$200 a day"), in the person's own letters
    const inner = proposalIn(a0.text);
    if (inner && await act1({ ...a0, text: inner, lower: inner.toLowerCase() }, k)) return true;
    return act1(a0, k);
  }
  return aside(a0, k);
}

/** A question is read the way any line is, but on the side. When reading it left everything as it was, or only
    prepared a campaign (nothing exists on Meta until it is launched), AVA says what it found. When it would have
    changed a campaign, everything is put back, and AVA says what doing it would give and asks. */
async function aside(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const before = getState();
  const open = review.get();
  const edits = new Map(lastEdit), presses = new Set(pressed), unsure0 = reads.unsure;
  const calls: (() => void | Promise<void>)[] = [];
  const said: string[] = [];
  const side: AdsKit = {
    say: async (t) => { said.push(t); calls.push(() => k.say(t)); },
    step: async (kind, running, done, o) => { const got = o?.work ? await o.work(() => {}) : undefined; calls.push(() => k.step(kind, running, done, o ? { ...o, work: got ? async () => got : undefined } : o)); },
    show: (part) => { calls.push(() => k.show(part)); },
    finish: (extra) => { calls.push(() => k.finish(extra)); },
    wait: async () => {},
    alive: () => {},
  };
  const handled = await read(a, side);
  const after = getState();
  const was = before.campaigns ?? [], is = after.campaigns ?? [];
  // only a campaign that is not launched was added: that is an answer too ("can I run these as ads?")
  const onlyPrepared = is.length === was.length + 1 && is[is.length - 1].status === 'draft'
    && marks({ ...after, campaigns: is.slice(0, -1), libraries: before.libraries, library: before.library }) === marks(before);
  if (marks(after) === marks(before) || onlyPrepared) {
    if (!handled) return false;
    k.alive();
    for (const f of calls) await f();
    return true;
  }
  // it would have changed something: put everything back, and say what it would do
  update((d) => { for (const key of Object.keys(d)) delete (d as unknown as Record<string, unknown>)[key]; Object.assign(d, before); });
  lastEdit.clear(); edits.forEach((v, key) => lastEdit.set(key, v));
  pressed.clear(); presses.forEach((x) => pressed.add(x));
  reads.unsure = unsure0;
  if (!open) review.close(); else if (review.get()?.id !== open.id) review.open(open.id, { section: open.section, screen: open.screen, ad: open.ad });
  k.alive();
  const what = said.join('\n\n').trim().split('\n').map((x) => `> ${x}`).join('\n');
  await answer(k, `${WOULD} Doing it would give you this:\n\n${what}\n\nShall I do it?`, { suggestions: ['Yes, do it'] });
  return true;
}

/** Read one line about ads and do what it says. */
async function read(a0: AdsAsk, k: AdsKit): Promise<boolean> {
  const s = getState();
  if (!a0.lower.trim()) return false;
  let a = a0;
  let L = plain(a0.lower);
  const prev = lastAva(s, a0.thread);
  // a bare yes answers the question AVA asked last: it means the first thing AVA offered
  if (YES_RE.test(L) && prev?.suggestions?.length && /\?\s*$/.test(prev.text.trim())) {
    a = { ...a0, text: prev.suggestions[0], lower: prev.suggestions[0].toLowerCase() };
    L = plain(a.lower);
  }
  // a folder chosen from the ones AVA showed: the request that was waiting goes on with it
  const shown = prev?.parts?.find((p): p is Extract<AvaPart, { k: 'folders' }> => p.k === 'folders');
  if (shown && prev) {
    const among = shown.ids.map((id) => s.libraries.find((l) => l.id === id)).filter((l): l is Library => !!l);
    const ord = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].findIndex((o) => new RegExp(`\\b${o}\\b`).test(L));
    const hit = among.find((l) => L.includes(l.name.toLowerCase())) ?? folderLoose(s, L, among) ?? (ord >= 0 ? among[ord] : undefined) ?? (among.length === 1 && YES_RE.test(L) ? among[0] : undefined);
    const rest = hit ? L.split(hit.name.toLowerCase()).join(' ').trim().split(/\s+/).filter(Boolean).length : 0;
    // only the folder was said: the earlier request stands. More than that is a request of its own.
    if (hit && rest <= 3) {
      const before = askedBefore(s, a.thread, prev);
      return fresh({ ...a, text: `${before} ${a.text}`.trim(), place: { kind: 'library', id: hit.id } }, k, hit, plain(before.toLowerCase()), false);
    }
  }
  // a figure typed after AVA asked how high its own limit should be
  if (prev && /\blimit\b[^?]*\?\s*$/.test(prev.text) && bareAmount(L) !== undefined) return limit(a, k, undefined, `set the limit to $${bareAmount(L)}`);

  // a board or a project named in the line, or something sent to a person: not about ads
  if (aboutOther(s, L)) return false;
  const ab = about(s, a, L, prev);
  const { mine, folder, named, here, loose } = ab;
  // a video to be made is not an ad to be run. Where this conversation or the folder on screen has a campaign,
  // the line may be about that campaign, so it is read on.
  if (making(a.lower) && !mine && !(here && campaignOf(s, here.id))) return false;
  let cur = ab.cur;
  let draft = cur?.status === 'draft' ? cur : undefined;
  const Lx = withoutNames(s, cur, folder, L);
  if (SEND_TO.test(Lx) && !AD_NOUN.test(L) && !/\bleads?\b/.test(L)) return false;
  // another network than Meta: said plainly, and nothing is prepared
  const net = otherNet(L);
  if (net && !OTHER_THING.test(Lx) && !VIDEO_WORK.test(Lx)) {
    if (/\b(launch|go live)\b/.test(L) || (LAUNCH_WORD.test(L) && AD_NOUN.test(L))) return elsewhere(k, net, folder ? videosIn(s, folder.id).length : 0);
    return false;
  }
  const isQ = /\?\s*$/.test(L);
  // a question, with or without its mark: "what am i launching", "walk me through it", "anything to worry about"
  const asking = isQ || /^(?:(?:so|and|ok(?:ay)?|wait|hey|ava|please)[, ]+)*(?:what|which|who|whom|where|when|how|why|is|are|was|were|does|do|did|has|have|can|could|will|would|should|any|anything|tell|explain|describe|walk|talk|show|give|summari[sz]e|recap|remind)\b/.test(L);
  const adWord = AD_NOUN.test(L) || /\b(creatives?|lead forms?)\b/.test(L);
  let inContext = !!cur && (cur === mine || (!!here && cur.libraryId === here.id) || !!named || adWord);

  // what AVA may change by itself: asked about or set from anywhere, with or without a campaign
  if (LIMIT_RE.test(Lx)) return limit(a, k, inContext ? cur : undefined, L);
  // which campaigns are there: the account's own and the ones run from here
  if (LIST_RE.test(L) && !draft) return list(a, k);
  // which campaign did best: asked about the account, never a request to launch or to copy
  if (BEST_Q.test(L) && asking && !LAUNCH_WORD.test(L) && !REF_RE.test(L) && !/\b(?:use|copy|same|like|based on|start from|into|add|put)\b/.test(L)) return bestCampaigns(a, k, L, ab);
  if (HELP_RE.test(L) && (adWord || (!!cur && cur === mine) || (!!here && videosIn(s, here.id).length > 0 && (/\bads?\b/.test(L) || !!campaignOf(s, here.id))))) return help(a, k, ab);

  const products = sel.library(s, 'product');
  const productSaid = a.refs.some((r) => r.kind === 'product') || products.some((p) => L.includes(p.name.toLowerCase()) && !(folder && folder.name.toLowerCase().includes(p.name.toLowerCase())));
  const vidsHere = folder ? videosIn(s, folder.id).length : 0;
  const pointing = /\b(these|those|them|this folder|the folder|selected)\b/.test(L);
  // creatives that do not exist yet: "make ads for Family Hub and launch them"
  const wantsMade = MAKE_RE.test(L) && !/\bform\b/.test(L) && (productSaid ? !(vidsHere && pointing) : !vidsHere && /\b(generate|produce|design|come up with)\b/.test(L));
  // a campaign from videos that exist, said any way: "publish these", "run these as ads", "meta ads", "a campaign"
  const stateQ = STATE_Q.test(L);
  const asksResults = ASK_RE.test(L) && !LAUNCH_WORD.test(L);
  // how long the line is without the words people open with ("I want to", "can you", "let's")
  const core = L.replace(/^(?:(?:please|ok(?:ay)?|hey|hi|ava|so|now|just|and|i (?:want|need|would like|wanna)(?: you)? to|i'?d like to|can (?:you|we|i)|could (?:you|we|i)|let'?s|time to|we (?:need|want|should)(?: to)?|help me|go ahead and)[, ]+)*/, '').replace(/[.!?]+$/, '');
  const few = core.split(' ').length <= 3;
  // "publish" by itself means ads wherever it is said; "run" or "start" by themselves only where videos are
  const bareGo = few && /\b(launch|go live)\b/.test(L) && a0.place?.kind !== 'board';
  const launchy = LAUNCH_WORD.test(L) && !/\brun (?:through|over|down|into|out)\b|\bstart (?:over|again)\b/.test(L) && (adWord || THESE.test(L) || !!ab.only || !!named || bareGo || (few && (vidsHere > 0 || (!!cur && !loose))));
  const makey = adWord && DO_WORD.test(L) && !INSPECT.test(L) && !/\b(pause|stop|resume|undo|budget|headline|copy|text|form|audience|placements?|button|turn|switch|limit|results?|leads)\b/.test(Lx);
  // "ads from greenlight card ads": a folder was named and all that is said beside it is "ads"
  const beside = named ? L.split(named.name.toLowerCase()).join(' ') : '';
  const namedAds = !!named && /\b(ads?|campaigns?)\b/.test(beside) && !INSPECT.test(beside) && !ASK_RE.test(beside) && !OFF_RE.test(beside) && !ON_RE.test(beside) && !BUDGET_RE.test(beside) && beside.trim().split(/\s+/).length <= 6;
  // work on the videos or the folder themselves, or on something else in the workspace
  const otherWork = OTHER_WORK.test(Lx) || VIDEO_WORK.test(Lx) || (OTHER_THING.test(Lx) && !adWord);
  const newish = !stateQ && !OTHER_THING.test(Lx) && !VIDEO_WORK.test(Lx) && !(OTHER_WORK.test(Lx) && !adWord) && !asksResults && !RULE_RE.test(L) && (launchy || makey || namedAds || ONLY_ADS.test(L));
  // "these", "this folder", "here" point at the screen; "it" and "them" point back at what was said
  const deictic = /\b(these|those|this folder|the folder|this one|selected|here)\b/.test(L);
  // so in another folder, a line that does not point at the screen is about the campaign this conversation prepared
  const back = !!mine && mine.status === 'draft' && !named && !deictic && mine.libraryId !== folder?.id;
  // saying where the ads go, or which campaign to copy, asks for one too, where these videos have none yet
  // (a prepared campaign is changed instead, and a question is answered). A campaign's name may hold a word
  // that otherwise asks for results ("leads"), so that test is left out here.
  const aims = !newish && !back && !!folder && vidsHere > 0 && !campaignOf(s, folder.id) && !stateQ && !otherWork && !isQuestion(L) && aimsAt(s, L);
  const wantsNew = (newish || aims) && (!!folder || adWord || !!ab.only || bareGo);
  // The person has moved to another folder than the one this conversation's campaign came from. "These" and
  // "publish" mean the videos on screen now, never the campaign prepared earlier; a bare "launch it" could mean
  // either, so AVA asks which. The wrong campaign must never go live.
  const moved = !!here && !!mine && !named && cur === mine && mine.libraryId !== here.id && vidsHere > 0;
  if (moved && mine!.status === 'draft' && goSaid(L) && !deictic) {
    const from = folderOf(s, mine!);
    await answer(k, `Which one? You are in **${here!.name}** now, and the campaign prepared in this conversation is from ${from ? `**${from.name}**` : 'another folder'}. Nothing is launched yet.`, { suggestions: [...(from ? [`Launch the ${from.name} campaign`] : []), `Prepare a campaign with ${vidsHere === 1 ? 'this video' : 'these videos'}`] });
    return true;
  }
  if (moved && (deictic || newish)) {
    cur = campaignOf(s, here!.id);
    draft = cur?.status === 'draft' ? cur : undefined;
    inContext = !!cur;
    ab.cur = cur;
  }
  // a whole request (it names creatives, and says what to copy or where to put them) starts a campaign of its
  // own, whatever else this conversation was about
  const names = pointing || /\b(creatives in|videos in)\b/.test(L) || new RegExp(`\\b(?:the|my)\\s+${NUM}\\s+(?:new\\s+)?(?:creatives?|videos?)\\b`).test(L);
  const startsOver = (wantsNew || wantsMade) && (wantsMade || !cur || loose || (names && (REF_RE.test(L) || /\bnew campaign\b/.test(L) || INTO_RE.test(L) || cur.status !== 'draft')));
  // a campaign that was only read stays in the conversation it was launched in
  if (loose && !startsOver) a = { ...a, talk: undefined };
  // a campaign nobody named may be read, not changed
  if (cur && loose && !startsOver && cur.status !== 'draft' && !isQ && (PAUSE_RE.test(L) || RESUME_RE.test(L) || ACT_RE.test(L) || APPLY_RE.test(L) || AUTO_ON.test(L) || AUTO_OFF.test(L) || YES_RE.test(L) || UNDO_RE.test(L) || DAY_RE.test(L) || goSaid(L) || (BUDGET_RE.test(L) && budgetSaid(L, dailyNow(cur)) !== undefined))) {
    if (!adWord || YES_RE.test(L) || UNDO_RE.test(L) || DAY_RE.test(L)) return false;
    await answer(k, `Which campaign? The one I run from here is ${link(nameOf(s, cur), cur.talkId ? routes.talk(cur.talkId) : routes.library(cur.libraryId))}. Open it, or say its folder’s name, and I will do that. I do not change a campaign that was not named.`);
    return true;
  }

  if (cur && inContext && !startsOver) {
    if (DAY_RE.test(L) && cur.status !== 'draft') return day(a, k, cur, L);
    if (UNDO_RE.test(L) && cur.status !== 'draft') {
      if (cur.undo) return undo(a, k, cur);
      if (cur === mine || !!named || !!here) { await answer(k, 'There is nothing to undo: nothing was changed today.'); return true; }
    }
    if (cur === mine && (THANKS_RE.test(L) || LATER_RE.test(L))) return ack(a, k, cur, LATER_RE.test(L));
    if (draft) {
      if (CANCEL_RE.test(L)) return cancel(a, k, draft);
      if (UNDO_RE.test(L)) return undoDraft(a, k, draft);
      if (await ask(a, k, draft, L)) return true;
      if (await edit(a, k, draft, L)) return true;
      if (await openAt(a, k, draft, L)) return true;
      if (goSaid(L) || (newish && /\b(launch|go live|run|start|begin)\b/.test(L))) {
        // launching by a sentence is a yes to something this conversation has shown
        if (pressed.delete(draft.id) || shownHere(s, a.thread, draft.id)) return launch(a, k, draft, L);
        return again(a, k, draft, 'Before anything goes live, this is what would launch.');
      }
      if (newish) return again(a, k, draft);
      if (SHOW_RE.test(L)) { own(a, draft); review.open(draft.id); await answer(k, 'It is open. Everything on it can be changed in place, or tell me what to change.'); return true; }
      if (YES_RE.test(L)) { await answer(k, `${existingOf(s, draft) ? (existingOf(s, draft)!.campaign.status === 'active' ? `It adds ${word(draft.ads.length)} ${plural(draft.ads.length, 'ad')} to a campaign that is running` : `It adds ${word(draft.ads.length)} ${plural(draft.ads.length, 'ad')} to a campaign that is paused, and switches that campaign back on`) : `It will spend up to ${usd(draft.cfg.daily)} a day until you stop it`}. Launch it now?`, { suggestions: ['Launch it', 'Show me the review first'] }); return true; }
      if (ASK_RE.test(L) && (cur === mine || adWord)) return again(a, k, draft, 'It is not launched, so there are no results yet.');
      if ((cur === mine || !!here) && asking && !otherWork) return whole(a, k, draft);
      if (cur === mine && !otherWork) return unsure(a, k, ab);
    } else {
      const order = standings(s, cur).map((x) => x.ad.id);
      const said = adsSaid(s, cur, L, order);
      if (AUTO_OFF.test(Lx)) return auto(a, k, cur, false);
      if (AUTO_ON.test(Lx) && !RULE_RE.test(L)) return auto(a, k, cur, true);
      if (cur.status === 'paused' && (RESUME_RE.test(Lx) || goSaid(Lx))) return resume(a, k, cur);
      if (said.length && (/\bwhy\b|\bwhat is wrong with\b|\bwhat happened (?:to|with)\b|\bexplain\b|\bhow (?:is|did|does)\b|\btell me about\b/.test(L) || isQ)) return why(a, k, cur, said[0]);
      if (said.length && cur.status === 'live') {
        const off = OFF_RE.test(L) && !/\bback on\b/.test(L);
        if (off) return stopOne(a, k, cur, said);
        if (ON_RE.test(L)) return startOne(a, k, cur, said);
      }
      // "what happens if I pause it?" asks about pausing: it is not a rule to keep
      if (RULE_RE.test(L) && !WHAT_IF.test(L) && /\b(pause|stop|turn off|switch off|kill|raise|lower|increase|scale|cut|notify|tell me|alert|let me know)\b/.test(L)) return rule(a, k, cur);
      if (APPLY_RE.test(L)) return apply(a, k, cur);
      if (ACT_RE.test(Lx)) return act(a, k, cur, Lx);
      if (cur === mine && cur.status === 'live' && YES_RE.test(L)) return STRONG_YES.test(L) && propose(s, cur).p && prev?.parts?.some((p) => p.k === 'campaign') ? apply(a, k, cur) : ack(a, k, cur, false);
      if (PAUSE_RE.test(Lx)) {
        if (cur.status === 'live') return pause(a, k, cur);
        await answer(k, 'It is already paused: nothing is being spent.', { suggestions: ['Switch it back on'] });
        return true;
      }
      if (RESUME_RE.test(Lx) && cur.status === 'live') { await answer(k, 'It is running. Nothing was switched off.'); return true; }
      const to = isQ ? undefined : budgetSaid(Lx, dailyNow(cur) || cur.cfg.daily);
      if (to !== undefined && (BUDGET_RE.test(Lx) || bareAmount(Lx) !== undefined || /\b(?:double|triple|halve|half|twice|2x|3x)\b|\b\d{1,3}\s?(?:%|percent)/.test(Lx) || /\b(raise|increase|lower|reduce|bump)\b/.test(Lx) || SET_TO.test(Lx))) return budget(a, k, cur, to, Lx);
      if (/\b(save|keep|remember)\b[^.?!]*\b(lesson|learned|learnt|context)\b|\bwhat did (?:this|it|we) (?:teach|learn)\b/.test(L)) return learn(a, k, cur);
      if (/\b(where|who)\b[^.?!]*\bleads\b|\blead quality\b|\bqualified\b|\b(export|download)\b[^.?!]*\bleads\b|\bleads?\b[^.?!]*\b(any good|good|real|worth|quality)\b/.test(L)) return leads(a, k, cur);
      if (await ask(a, k, cur, L)) return true;
      if (await liveEdit(a, k, cur, Lx)) return true;
      if (goSaid(L) || newish) return status(a, k, cur, false, cur.status === 'paused' ? '' : `It is already on Meta, as **${nameOf(s, cur)}**. `);
      const ofAccount = /\b(ad )?account\b/.test(L) || /\b(best|top)\b[^.?!]*\bads\b[^.?!]*\b(account|ever|all time)\b/.test(L);
      if ((ASK_RE.test(L) || stateQ) && !ofAccount && !otherWork) return status(a, k, cur, false);
      if (SHOW_RE.test(L)) { own(a, cur); review.open(cur.id); await answer(k, 'It is open: the results by ad first, then every setting it runs with.'); return true; }
      // any other question in the campaign's own conversation is about how it stands
      if ((cur === mine || !!here) && asking && !ofAccount && !otherWork) return status(a, k, cur, false);
      if (cur === mine && !otherWork) return unsure(a, k, ab);
    }
  }

  // a new campaign: from a folder's videos, or from a product (the creatives are made first)
  if (wantsMade) return make(a, k, L);
  if (wantsNew) {
    const lib = folder ?? guessFolder(s, L);
    if (!lib) return which(a, k);
    const c = campaignOf(s, lib.id);
    if (c && c.status !== 'draft' && stateOf(c) !== 'ended' && !REF_RE.test(L) && !/\bnew campaign\b/.test(L) && !INTO_RE.test(L)) return status(a, k, c, false, `The videos in ${lib.name} are already on Meta, as **${nameOf(s, c)}**. `);
    return fresh(a, k, lib, L, !folder, ab.only);
  }

  if (cur && inContext && ASK_RE.test(L) && !/\b(ad )?account\b/.test(L) && !/\b(best|top)\b[^.?!]*\bads\b/.test(L) && cur.status !== 'draft') return status(a, k, cur, false);
  if (cur && cur === mine && adWord && !otherWork) return cur.status === 'draft' ? again(a, k, cur) : status(a, k, cur, false);
  return false;
}

/** The last word on a line nothing else could read: when it is about ads (a folder of videos is on screen, a
    campaign is in this conversation, or it says so), AVA asks one short question. It never refuses. */
export async function adsUnclear(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const s = getState();
  if (!a.lower.trim()) return false;
  const L = plain(a.lower);
  if (aboutOther(s, L)) return false;
  const ab = about(s, a, L);
  if (making(a.lower) && !ab.mine && !(ab.here && campaignOf(s, ab.here.id))) return false;
  const adWord = AD_NOUN.test(L) || /\b(creatives?|lead forms?)\b/.test(L);
  const hereVids = ab.here ? videosIn(s, ab.here.id).length : 0;
  const ofCampaign = !!ab.cur && (ab.cur === ab.mine || (!!ab.here && ab.cur.libraryId === ab.here.id));
  const Lx = withoutNames(s, ab.cur, ab.folder, L);
  // Work on the videos or the folder ("add captions to these", "rename this folder"), another thing in the
  // workspace, or something sent to a person: not about ads, even beside a folder of videos. Pointing at the
  // videos ("these") is not enough either; the line has to speak of ads or of launching.
  const launching = LAUNCH_WORD.test(L);
  if ((OTHER_THING.test(Lx) || VIDEO_WORK.test(Lx) || OTHER_WORK.test(Lx) || SEND_TO.test(Lx)) && !(adWord && launching)) return false;
  // "are these live?", "how are these doing?": asked of the videos on screen, it is about their ads
  const asksState = hereVids > 0 && THESE.test(L) && /\b(live|running|launched|on meta|doing|performing|working|results?|ran|spen[dt]|leads)\b/.test(L);
  if (!adWord && !ofCampaign && !(hereVids && launching) && !asksState) return false;
  // any other question that names no ads, where no campaign is: not for this reader
  if (isQuestion(L) && !adWord && !ofCampaign && !asksState && !(hereVids && launching)) return false;
  const net = otherNet(L);
  if (net) return elsewhere(k, net, hereVids);
  if (!isConnected(s, 'meta') || !s.adAccount) return notConnected(k);
  return unsure(a, k, ab);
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
function own(a: AdsAsk, c: Campaign) {
  if (a.talk && c.talkId !== a.talk.id) ads.setTalk(c.id, a.talk.id);
  if (a.talk) actions.talkConnect(a.talk.id, { kind: 'source', id: sourceId('meta', getState().adAccount?.name ?? 'Main ad account') });
}
function nameTalk(a: AdsAsk, lib: Library) {
  const s = getState();
  if (a.talk && (s.ava[a.thread] ?? []).filter((m) => m.role === 'user').length <= 1) actions.renameTalk(a.talk.id, `${lib.name} on Meta`);
}
async function notConnected(k: AdsKit): Promise<boolean> {
  await answer(k, 'I cannot run ads yet: **Meta Ads** is not connected. Connect it once for the organization, and I can read the campaigns you have, prepare new ones from any folder of videos, and launch them when you say so.', {
    link: { label: 'Connect Meta Ads', to: '/context?tab=sources&at=meta' },
  });
  return true;
}
/** say what changed, and show the campaign as it now stands */
async function changed(a: AdsAsk, k: AdsKit, c: Campaign, was: string, text: string, suggestions: string[] = []) {
  own(a, c);
  await k.say(text);
  card(a, k, c.id, was);
  k.finish({ suggestions });
  return true;
}
/** a folder nobody named: the only one that holds as many videos as the line says, and is not running */
function guessFolder(s: State, L: string): Library | undefined {
  const m = new RegExp(`\\b(?:these|the|those|my)\\s+${NUM}\\s+(?:new\\s+)?(?:creatives?|videos?|ads?)\\b`).exec(L);
  if (!m) return undefined;
  const n = toNum(m[1]);
  const fit = s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId) && videosIn(s, l.id).length === n && (!campaignOf(s, l.id) || campaignOf(s, l.id)!.status === 'draft'));
  return fit.length === 1 ? fit[0] : undefined;
}

/** the form the reference campaign sends people to, when it uses one */
function refFormId(s: State, c: Campaign): string | undefined {
  const ref = referenceOf(s, c);
  const d = ref ? settingsOfAccount(ref).destination : undefined;
  return d?.kind === 'form' ? d.formId : undefined;
}

/* ---------- the product the videos are for ---------- */
/** the organization's products: not someone's own sketches, and not a variant of one ("Family Hub, wrapped") */
function mainProducts(s: State): LibraryItem[] {
  const personal = new Set(s.libraries.filter((l) => l.ownerId).map((l) => l.id));
  const all = sel.library(s, 'product').filter((p) => !(p.libraryId && personal.has(p.libraryId)));
  return all.filter((p) => !all.some((q) => q !== p && p.name.toLowerCase().startsWith(`${q.name.toLowerCase()},`)));
}
const shortName = (p: LibraryItem) => p.name.replace(/^greenlight\s+/i, '').toLowerCase();
/** the product a line names: by its name, or the short form people use ("the hub", "card") */
function productIn(s: State, L: string): LibraryItem | undefined {
  const all = [...mainProducts(s)].sort((x, y) => y.name.length - x.name.length);
  const hit = all.find((p) => L.includes(p.name.toLowerCase())) ?? all.find((p) => new RegExp(`\\b${esc(shortName(p))}\\b`).test(L));
  if (hit) return hit;
  // "the hub": the last word of a name, when only one product ends in it
  const last = all.filter((p) => new RegExp(`\\b${esc(shortName(p).split(' ').pop() ?? '')}\\b`).test(L));
  return last.length === 1 ? last[0] : undefined;
}
/** the videos, the ads or the campaign are said to be for something: "these are for family hub", "wrong product" */
const FOR_PRODUCT = /\b(?:these|those|they|it|this|that|the (?:ads?|videos?|creatives?|clips?|campaign|folder))(?: (?:are|is|were|was)|'re|'s)(?: all| actually| really| not)? (?:for|about|ads? for|promoting|selling|advertising)\b|\bthe product is\b|\b(?:wrong|another|a different|other) product\b|\b(?:switch|change) (?:the )?product\b|\bmake (?:it|them|this|these) (?:for|about)\b|\bnot (?:for |about )?the \w+(?: \w+)?[,;]? (?:it'?s|they'?re|they are|it is|but)\b/;

/* ---------- which campaign did best ---------- */
const BEST_Q = /\b(?:best|top|strongest|winning|most successful|best[- ]performing)\b[^.?!]*\bcampaigns?\b|\bcampaigns?\b[^.?!]*\b(?:did|does|do|performed|performs|worked|works|went|doing|is|was) (?:the )?best\b|\bwhich campaign (?:won|wins|is winning|is ahead)\b/;
/** The best campaign of a month, goal by goal: what a result costs says nothing between goals. */
async function bestCampaigns(a: AdsAsk, k: AdsKit, L: string, ab: About): Promise<boolean> {
  const s = getState();
  const period = /\bthis month\b|\bso far\b|\bright now\b|\bcurrently\b|\b(?:is|are) (?:doing|performing|working|winning|ahead|the best|best)\b|\bwhich campaign (?:wins|is winning|is ahead)\b/.test(L) ? 'now' as const : 'last' as const;
  const when = period === 'last' ? `in ${monthName()}` : 'this month so far';
  const crm = s.adAccount?.crm?.name ?? 'the CRM';
  const said = objectiveIn(L);
  const spend = (o: Objective) => (s.adAccount?.campaigns ?? []).filter((c) => c.cfg.objective === o).reduce((n, c) => n + statsOf(c, period).spend, 0);
  const goals = (said ? [said] : (Object.keys(OBJECTIVES) as Objective[])).filter((o) => spend(o) > 0).sort((x, y) => spend(y) - spend(x));
  const line = (o: Objective, alone: boolean): string => {
    const r = rankCampaigns(s, { objective: o, period });
    const top = r.ranked[0], one = OBJECTIVES[o];
    if (!top) return '';
    const quality = r.metric === 'quality' && top.rate !== undefined && top.costQualified !== undefined;
    const sep = alone ? ':' : ',';
    const cheaper = quality ? r.ranked.slice(1).filter((x) => x.cost < top.cost).sort((x, y) => x.cost - y.cost)[0] : undefined;
    const what = quality
      ? `**${top.name}**${sep} ${usd2(top.costQualified!)} per qualified ${one.one} (${num(top.results)} ${one.many} at ${usd2(top.cost)}, ${pct(top.rate!)} of them qualified in ${crm})${cheaper ? `. ${cheaper.name} had cheaper ${one.many} (${usd2(cheaper.cost)}), but only ${pct(cheaper.rate ?? 0)} qualified` : ''}`
      : `**${top.name}**${sep} ${num(top.results)} ${one.many} at ${usd2(top.cost)}${r.ranked.length > 1 ? `, the lowest cost of the ${word(r.ranked.length)}` : ''}`;
    return alone ? `Your best ${one.one === 'lead' ? 'lead' : one.label.toLowerCase()} campaign ${when} was ${what}.` : `- ${one.label}: ${what}.`;
  };
  if (!goals.length) { await answer(k, said ? `No ${OBJECTIVES[said].label.toLowerCase()} campaign spent anything ${when}.` : `No campaign spent anything ${when}.`); return true; }
  const folder = ab.here ?? ab.folder;
  const free = folder && videosIn(s, folder.id).length > 0 && !campaignOf(s, folder.id);
  const next = free ? [`Publish these ads`] : !ab.cur ? ['Publish ads'] : [];
  if (goals.length === 1) { await answer(k, line(goals[0], true), { suggestions: next }); return true; }
  await answer(k, `One for each goal, because what a result costs cannot be compared between goals (a view costs cents, a lead dollars). ${when[0].toUpperCase()}${when.slice(1)}:\n${goals.map((o) => line(o, false)).filter(Boolean).join('\n')}\n\nMost of the budget went to ${OBJECTIVES[goals[0]].label.toLowerCase()}.`, { suggestions: next });
  return true;
}

/* ---------- what a sentence says about where to start and where to go ---------- */
interface Start { ref?: AccountCampaign; how?: string; ranking?: Ranking; fresh?: boolean; unknown?: string; tied?: AccountCampaign[]; said?: string }
/** the campaign to start from: named, or described ("our best lead campaign from last month") */
function startSaid(s: State, L: string, productId?: string): Start | undefined {
  if (FRESH_RE.test(L)) return { fresh: true };
  const m = REF_RE.exec(L);
  const phrase = (m?.[1] ?? m?.[2] ?? m?.[3] ?? m?.[4] ?? '').trim();
  if (!m || !phrase) {
    // "like the broad one", "like our website campaign": a reference only when it is a campaign of the account
    const soft = /\blike\s+(?:the |our |my |that |this )?(.+?)\s+(?:campaign|one)\b/.exec(L);
    const hit = soft ? campaignHits(s, soft[1]) : undefined;
    if (hit?.one) return { ref: hit.one, how: 'The campaign you named' };
    if (soft && hit?.tied.length && /\bcampaigns?\b/.test(L)) return { tied: hit.tied, said: sharedWords(soft[1], hit.tied) };
    return undefined;
  }
  const named = campaignSaid(s, phrase);
  const described = /\b(best|top|strongest|cheapest|most|highest|lowest|winning)\b/.test(phrase);
  if (named && !described) return { ref: named, how: 'The campaign you named' };
  if (described || /\b(last|this|previous) month\b/.test(phrase)) {
    const objective = objectiveIn(phrase);
    const period = /\bthis month\b/.test(phrase) ? 'now' as const : 'last' as const;
    const metric: Metric | undefined = /\b(cheapest|lowest cost)\b/.test(phrase) ? 'cost' : /\bmost\b/.test(phrase) ? 'volume' : undefined;
    const product = (s.library.filter((i) => i.kind === 'product' && phrase.includes(i.name.toLowerCase()))[0]?.id) ?? (objective ? undefined : productId);
    const ranking = rankCampaigns(s, { objective, productId: product, period, metric });
    const top = accountCampaign(s, ranking.ranked[0]?.id);
    const goal = objective ?? ranking.narrowed?.objective;
    const kind = goal ? `${OBJECTIVES[goal].one === 'lead' ? 'lead generation' : OBJECTIVES[goal].label.toLowerCase()} campaign` : 'campaign';
    if (!top) return { unknown: `No ${kind} spent anything ${period === 'last' ? `in ${monthName()}` : 'this month'}` };
    return { ref: top, ranking, how: `Your best ${kind} ${period === 'last' ? `in ${monthName()}` : 'this month'}, by ${ranking.label}` };
  }
  if (named) return { ref: named, how: 'The campaign you named' };
  // the words fit several campaigns equally: asked about, never guessed (only when the line speaks of a campaign)
  const tied = /\bcampaigns?\b/.test(L) ? campaignHits(s, phrase).tied : [];
  if (tied.length) return { tied, said: sharedWords(phrase, tied) };
  return { unknown: `I could not find a campaign called “${phrase}” in the ad account` };
}
/** a campaign that exists, as the place to put the ads */
function intoPhrase(s: State, L: string): string | undefined {
  if (/\bnew campaign\b/.test(L) && !/\binstead of a new campaign\b/.test(L)) return undefined;
  const m = INTO_RE.exec(L);
  if (!m) return undefined;
  const phrase = m[1].trim();
  // a campaign's whole name may hold any word ("… | Website | …"): then it is that campaign and nothing else
  if ((s.adAccount?.campaigns ?? []).some((c) => phrase.includes(c.cfg.name.toLowerCase()))) return phrase;
  if (/\b(folder|library|plan|test|review|website|site|page|meta|facebook|instagram)\b/.test(phrase) && !/\bcampaign\b/.test(L)) return undefined;
  if (/\b(configuration|settings|set-?up|budget)\b/.test(phrase)) return undefined;
  return phrase;
}
/** "add them to the Parents campaign" where two campaigns are for parents: the ones it could be */
function intoTied(s: State, L: string): { tied: AccountCampaign[]; said: string } | undefined {
  const phrase = /\bcampaigns?\b/.test(L) ? intoPhrase(s, L) : undefined;
  const tied = phrase ? campaignHits(s, phrase).tied.filter((x) => x.status !== 'ended') : [];
  return tied.length > 1 ? { tied, said: sharedWords(phrase!, tied) } : undefined;
}
function intoSaid(s: State, L: string, c?: Campaign, productId?: string): AccountCampaign | undefined {
  const phrase = intoPhrase(s, L);
  if (!phrase) return undefined;
  if (c && /^(?:that|it|the (?:running|existing|same|reference|original) (?:one|campaign)?|the reference|the one that is running)\b/.test(phrase)) return referenceOf(s, c) ?? existingOf(s, c)?.campaign;
  const hits = campaignHits(s, phrase);
  if (hits.one) return hits.one;
  const open = hits.tied.filter((x) => x.status !== 'ended');
  if (hits.tied.length && open.length === 1) return open[0];
  // "the campaign that is running", "our existing lead campaign": the active one for this product and objective
  if (/\b(running|active|existing|current|live)\b/.test(phrase) || /\b(?:existing|running|current) campaign\b/.test(L)) {
    const o = objectiveIn(phrase);
    let pool = (s.adAccount?.campaigns ?? []).filter((x) => x.status === 'active' && (!o || x.cfg.objective === o));
    const same = productId ? pool.filter((x) => x.productId === productId) : [];
    if (same.length) pool = same;
    if (pool.length === 1) return pool[0];
  }
  return undefined;
}
/** A name that fits several campaigns: AVA says which ones and asks. Nothing is prepared or changed until it knows. */
async function whichCampaign(k: AdsKit, tied: AccountCampaign[], said: string, option: (c: AccountCampaign) => string, more: string[], nothing: string): Promise<boolean> {
  const line = (c: AccountCampaign) => `**${c.cfg.name}** (${c.status === 'active' ? `running at ${usd(c.cfg.daily)} a day` : c.status})`;
  await answer(k, `Which one? ${Cap(word(tied.length))} campaigns in the ad account have “${said}” in their name: ${listOf(tied.map(line))}. ${nothing}`, { suggestions: [...tied.slice(0, 3).map(option), ...more].slice(0, 4) });
  return true;
}
/** The line names a campaign of the ad account as the place for the ads, or as the one to copy: that asks for
    a campaign even with no word for launching ("add these to the instant form campaign", "same setup as the
    quick form campaign but $100 a day"). It has to say "campaign" or carry a campaign's whole name. */
function aimsAt(s: State, L: string): boolean {
  if (!/\bcampaigns?\b/.test(L) && !(s.adAccount?.campaigns ?? []).some((c) => L.includes(c.cfg.name.toLowerCase()))) return false;
  if (intoSaid(s, L) || intoTied(s, L)) return true;
  if (!REF_RE.test(L)) return false;
  const start = startSaid(s, L);
  return !!start && (!!start.ref || !!start.tied?.length);
}
const dailyIn = (L: string): number | undefined => {
  const m = moneyIn(L);
  if (m === undefined) return undefined;
  return /\b(a|per|each|every) day\b|\bdaily\b|\/\s?day\b|\bbudget\b/.test(L) ? m : undefined;
};

/** the videos a line means, in a folder */
function creativesFor(s: State, lib: Library, L: string, only?: string[]): { vids: LibraryItem[]; note: string } {
  const all = videosIn(s, lib.id);
  // videos named in the line, or attached to it
  if (only?.length && only.length < all.length) {
    const vids = all.filter((v) => only.includes(v.id)).slice(0, MAX_ADS);
    return { vids, note: ` I took the ${vids.length === 1 ? 'video' : `${word(vids.length)} videos`} you named; the other ${all.length - vids.length === 1 ? 'one' : word(all.length - vids.length)} in ${lib.name} can be added in the review.` };
  }
  const picked = [...pickedNow()].filter((id) => all.some((v) => v.id === id));
  const few = new RegExp(`\\b(first|last)\\s+${NUM}\\b`).exec(L);
  if (picked.length >= 1 && (/\b(selected|picked|chosen|these)\b/.test(L) || picked.length < all.length)) {
    const vids = all.filter((v) => picked.includes(v.id)).slice(0, MAX_ADS);
    pick.clear();
    return { vids, note: picked.length > MAX_ADS ? ` You selected ${word(picked.length)}; I took the first ${word(MAX_ADS)}, which is as many as I put in one ad set.` : vids.length < all.length ? ` I took the ${word(vids.length)} you selected.` : '' };
  }
  if (few) {
    const n = Math.max(1, Math.min(MAX_ADS, toNum(few[2])));
    const vids = few[1] === 'last' ? all.slice(-n) : all.slice(0, n);
    return { vids, note: vids.length < all.length ? ` I took the ${few[1]} ${word(vids.length)}; the others can be added in the review.` : '' };
  }
  if (all.length > MAX_ADS) return { vids: all.slice(0, MAX_ADS), note: ` ${lib.name} holds ${word(all.length)} videos. I took the first ${word(MAX_ADS)}: more than that in one ad set and most never get shown. Name others if you want them instead.` };
  return { vids: all, note: '' };
}
/** what a folder holds besides videos, in a few words */
function othersIn(s: State, lib: Library): string {
  let left = s.library.filter((i) => i.libraryId === lib.id && !isVideo(i));
  const kinds: [string, (i: LibraryItem) => boolean][] = [['image', (i) => i.kind === 'file' && i.file?.type === 'image'], ['sound', (i) => i.kind === 'file' && i.file?.type === 'audio'], ['file', (i) => i.kind === 'file'], ['Library item', () => true]];
  const parts: string[] = [];
  kinds.forEach(([name, is]) => { const n = left.filter(is).length; if (n) parts.push(`${word(n)} ${plural(n, name)}`); left = left.filter((i) => !is(i)); });
  return listOf(parts);
}

/* ---------- a new campaign from a folder ---------- */
/** why this campaign was the one to start from, with the numbers that decided it */
function rankingLine(s: State, c: Campaign): string {
  const ref = referenceOf(s, c);
  const r = c.reference;
  if (!ref || !r) return '';
  const o = OBJECTIVES[ref.cfg.objective];
  const rows = r.ranked ?? [];
  const top = rows[0];
  const crm = s.adAccount?.crm?.name ?? 'the CRM';
  const month = monthName();
  // no goal was named and the account runs several: say which campaigns were compared, and why not all of them
  const things = [o.one, ...(r.others ?? []).map((x) => OBJECTIVES[x].one)].map((x) => `a ${x}`);
  const why = r.others?.length ? `You named no goal, and ${listOf(things)} cannot be compared on cost, so I compared your ${o.one} campaigns: most of ${month}’s budget went to them. ` : '';
  if (top && r.metric?.includes('qualified') && top.rate !== undefined && top.costQualified !== undefined) {
    const cheaper = rows.slice(1).filter((x) => x.cost < top.cost).sort((x, y) => x.cost - y.cost)[0];
    return why + `Your best ${o.one} campaign in ${month} was **${top.name}**: ${num(top.results)} ${o.many} at ${usd2(top.cost)}, and ${pct(top.rate)} of them became qualified in ${crm}. That is ${usd2(top.costQualified)} per qualified ${o.one}, the lowest of the ${word(rows.length)} ${o.one} campaigns.${cheaper ? ` **${cheaper.name}** had cheaper ${o.many} (${usd2(cheaper.cost)}), but only ${pct(cheaper.rate ?? 0)} qualified.` : ''}`;
  }
  if (top) return why + `Your best ${o.one === 'lead' ? 'lead' : o.label.toLowerCase()} campaign in ${month} was **${top.name}**: ${num(top.results)} ${o.many} at ${usd2(top.cost)}${rows.length > 1 ? `, ${r.metric?.startsWith('number') ? 'the most' : 'the lowest cost'} of the ${word(rows.length)}` : ''}.`;
  const t = statsOf(ref, 'last');
  return `I started from **${ref.cfg.name}**${t.results ? `: ${num(t.results)} ${o.many} at ${usd2(t.spend / t.results)} in ${month}` : ''}.`;
}
/** what the prepared campaign keeps and what it changes, in two sentences */
function preparedLine(s: State, c: Campaign): string {
  const ex = existingOf(s, c);
  const n = c.ads.length;
  if (ex) return `The ${word(n)} ${plural(n, 'video')} go into **${ex.campaign.cfg.name}**, in its ad set “${ex.set.cfg.name}”. ${ex.campaign.status === 'active' ? 'Nothing about that campaign changes' : 'None of its settings change'}: its audience, its budget of ${usd(ex.campaign.cfg.daily)} a day and its ${c.destination.kind === 'form' ? 'form' : 'landing page'} stay as they are, and the new ads run with the words of its best ad.`;
  const ref = referenceOf(s, c);
  if (!ref) return `I prepared a new campaign for the ${word(n)} ${plural(n, 'video')}: ${OBJECTIVES[c.cfg.objective].label.toLowerCase()}, ${usd(c.cfg.daily)} a day, ${audienceText(s, c.adset.audience, c.cfg.special)}. It does not start from an existing campaign, so each choice is mine, with its reason next to it.`;
  const diff = differences(s, c);
  const said = c.sources.budget?.from === 'you';
  const others = diff.filter((d) => d.key !== 'budget').map((d) => low(d.label));
  return `I prepared a new campaign with its configuration${said ? ` and your ${usd(c.cfg.daily)} a day` : ''}. The audience, the placements, ${c.destination.kind === 'form' ? 'the form' : 'the landing page'} and the words of its best ad are the same. What differs: ${listOf([...(diff.some((d) => d.key === 'budget') ? [`the budget (it runs at ${usd(ref.cfg.daily)})`] : []), ...others, `the ${word(n)} ${plural(n, 'video')}`, 'the name'])}.`;
}
function worryLine(s: State, c: Campaign): string {
  const w = checksOf(s, c).find((x) => x.level === 'warn');
  return w ? `One thing to know before you launch: ${/^I\b/.test(w.text) ? w.text : low(w.text)}` : '';
}
function suggestionsFor(s: State, c: Campaign): string[] {
  const out: string[] = [];
  const checks = checksOf(s, c);
  checks.filter((x) => x.fix).slice(0, 2).forEach((x) => out.push(x.fix!.say));
  if (c.destination.kind === 'form') out.push('Show me the form'); else out.push('Where does the click go?');
  if (!perAd(c) && c.ads.length > 1) out.push('Write copy for each video');
  return out.slice(0, 3);
}

async function fresh(a: AdsAsk, k: AdsKit, lib0: Library, L: string, guessed = false, only?: string[]): Promise<boolean> {
  const s = getState();
  if (!isConnected(s, 'meta') || !s.adAccount) return notConnected(k);
  let lib = lib0;
  let inside = '';
  if (!videosIn(s, lib.id).length) {
    // a folder of folders: the videos are one level down
    const subs = s.libraries.filter((l) => l.parentId === lib0.id && canUse(s, l) && videosIn(s, l.id).length > 0);
    if (subs.length > 1) return which(a, k, subs, `${lib0.name} has no video of its own, and ${word(subs.length)} folders inside it do. Which one?`);
    if (subs.length === 1) { lib = subs[0]; inside = `${lib0.name} has no video of its own, so I took the folder inside it, ${folderLink(lib)}.`; }
    else {
      const rest = othersIn(s, lib0);
      const able = adFolders(s).filter((l) => !campaignOf(s, l.id)).slice(0, 6);
      const product = sel.library(s, 'product')[0];
      await k.say(`${lib0.name} has no video in it${rest ? `: it holds ${rest}` : ' yet'}. An ad here is built from a video${/image/.test(rest) ? ' (image ads are not something I build yet)' : ''}. Upload the creatives to this folder${able.length ? ', or pick a folder that has some' : product ? ', or name a product and I will make them first' : ''}.`);
      if (able.length) k.show({ k: 'folders', ids: able.map((l) => l.id) });
      k.finish({ suggestions: !able.length && product ? [`Make Meta ads for ${product.name} and launch them`] : [] });
      return true;
    }
  }
  const { vids, note } = creativesFor(s, lib, L, only);
  const acc = s.adAccount;
  const product = productFor(s, lib, vids, a.text);
  const into = intoSaid(s, L, undefined, product?.id);
  const start = into ? undefined : startSaid(s, L, product?.id);
  // the folder is on screen ("these"), or it has to be named again in what AVA offers
  const onScreen = a.place?.kind === 'library' && a.place.id === lib.id;
  const these = onScreen ? 'these' : `the videos in ${lib.name}`;
  if (into?.status === 'ended') {
    await answer(k, `**${into.cfg.name}** has ended, so ads added to it would not run. I can start a new campaign with its configuration instead. Nothing is prepared yet.`, { suggestions: [onScreen ? `Use the same configuration as ${into.cfg.name}` : `Launch the videos in ${lib.name} with the same configuration as ${into.cfg.name}`] });
    return true;
  }
  const maybe = into ? undefined : intoTied(s, L);
  if (maybe) return whichCampaign(k, maybe.tied, maybe.said, (c) => `Add ${these} to ${c.cfg.name}`, [onScreen ? 'Make it a new campaign' : `Make a new campaign from ${lib.name}`], 'Nothing is prepared yet.');
  if (start?.tied?.length) return whichCampaign(k, start.tied, start.said ?? '', (c) => (onScreen ? `Use the same configuration as ${c.cfg.name}` : `Launch the videos in ${lib.name} with the same configuration as ${c.cfg.name}`), [], 'Nothing is prepared yet.');
  if (start?.unknown) {
    await answer(k, `${start.unknown}. These are the ones I can see: ${listOf(acc.campaigns.map((c) => `**${c.cfg.name}**`))}. Name one, or say “from scratch” and I will choose every setting myself.`);
    return true;
  }
  const daily = dailyIn(L);
  const delivery: AdSetCfg['delivery'] | undefined = EVEN_RE.test(L) ? 'even' : undefined;
  const secs = vids.map((i) => Math.round(i.file?.duration ?? 0)).filter((x) => x > 0);
  const lo = Math.min(...secs), hi = Math.max(...secs);
  const len = secs.length === vids.length && secs.length ? (lo === hi ? `${lo} seconds` : `${lo} to ${hi} seconds`) : '';
  await k.step('library', `Looking at the videos in ${lib.name}`, `Looked at ${vids.length} ${plural(vids.length, 'video')} in ${lib.name}`, { ms: jitter(600, 900), detail: len ? `${Cap(len)}. Upright video fills Reels and Stories` : 'Upright video fills Reels and Stories; anything wider gets bars there' });
  k.alive();
  const id = ads.draft({ libraryId: lib.id, itemIds: vids.map((v) => v.id), talkId: a.talk?.id, said: a.text, referenceId: start?.ref?.id, how: start?.how, ranking: start?.ranking, fresh: start?.fresh, into: into ? { campaignId: into.id } : undefined, daily, delivery, newSaid: /\bnew campaign\b/.test(L) });
  if (!id) return false;
  const c = now(id);
  own(a, c);
  nameTalk(a, lib);
  const ref = referenceOf(getState(), c);
  const ex = existingOf(getState(), c);
  const o = OBJECTIVES[c.cfg.objective];
  const lead = acc.campaigns.filter((x) => x.cfg.objective === c.cfg.objective).length;
  await k.step('search', `Reading ${monthName()}’s campaigns in the ad account`, `Read ${monthName()}’s campaigns in the ad account`, { ms: jitter(700, 1000), detail: `${acc.campaigns.length} campaigns, ${lead} of them for ${o.many}` });
  if (c.reference?.ranked && c.reference.ranked.length > 1) await k.step('think', `Comparing the ${word(c.reference.ranked.length)} ${o.one} campaigns`, `Compared the ${word(c.reference.ranked.length)} ${o.one} campaigns`, { ms: jitter(650, 950), detail: `Best by ${c.reference.metric}: ${ref?.cfg.name}` });
  const from = ex?.campaign ?? ref;
  if (from) {
    const n = adsOfAccount(from).length;
    await k.step('search', `Reading the configuration of ${from.cfg.name}`, `Read the configuration of ${from.cfg.name}`, { ms: jitter(650, 950), detail: `${from.adsets.length} ad ${plural(from.adsets.length, 'set')}, ${n} ${plural(n, 'ad')}, ${c.destination.kind === 'form' ? `form “${destinationText(getState(), c.destination)}”` : `leading to ${destinationText(getState(), c.destination)}`}` });
  }
  await k.step('edit', ex ? 'Preparing the ads' : 'Preparing the campaign', ex ? `Prepared ${vids.length} ${plural(vids.length, 'ad')}` : 'Prepared the campaign', { ms: jitter(500, 800), detail: 'Nothing is created on Meta yet' });
  const s2 = getState();
  const rest = othersIn(s2, lib);
  const parts = [
    inside,
    guessed ? `I took the ${word(vids.length)} videos in ${folderLink(lib)}, the only folder with ${word(vids.length)} creatives that are not running.` : '',
    // nothing was said about what to start from: say plainly that the choice was AVA's, and that it can be another
    ex ? '' : rankingLine(s2, c),
    `${preparedLine(s2, c)}${note}${rest ? ` ${lib.name} also holds ${rest}; ${/ and |,/.test(rest) || !/^one /.test(rest) ? 'they stay' : 'it stays'} out, because an ad here is built from a video.` : ''}`,
    worryLine(s2, c),
  ].filter(Boolean);
  await k.say(parts.join('\n\n'));
  card(a, k, id, '');
  k.finish({ suggestions: suggestionsFor(s2, c) });
  return true;
}

/** the campaign that is waiting, shown again */
async function again(a: AdsAsk, k: AdsKit, c: Campaign, lead = ''): Promise<boolean> {
  const lib = folderOf(getState(), c);
  own(a, c);
  await k.say(lead ? `${lead} Nothing is created on Meta until you launch it.` : `${lib ? lib.name : 'This folder'} has a campaign that is prepared and not launched. Here it is.`);
  card(a, k, c.id, summaryOf(getState(), c));
  k.finish({ suggestions: suggestionsFor(getState(), c) });
  return true;
}

/** no folder was named and none is on screen: the folders that hold videos, to pick from by eye */
async function which(a: AdsAsk, k: AdsKit, among?: Library[], lead?: string): Promise<boolean> {
  const s = getState();
  if (!isConnected(s, 'meta') || !s.adAccount) return notConnected(k);
  const all = among ?? adFolders(s);
  const free = (l: Library) => { const c = campaignOf(s, l.id); return !c || c.status === 'draft' || c.status === 'ended'; };
  // folders whose videos are not running come first; six is what a glance takes in
  const able = [...all.filter(free), ...all.filter((l) => !free(l))].slice(0, 6);
  const product = sel.library(s, 'product')[0];
  if (!able.length) {
    await answer(k, `There is no folder with videos in the Library yet. Upload the creatives to a folder${product ? ', or name a product and I will make them first' : ''}.`, { suggestions: product ? [`Make Meta ads for ${product.name} and launch them`] : [] });
    return true;
  }
  await k.say(lead ?? `Which videos? Pick a folder and I prepare the campaign from it: every video in it becomes one ad.${all.length > able.length ? ` These are the ${word(able.length)} you touched last; name another and I use that.` : ''}`);
  k.show({ k: 'folders', ids: able.map((l) => l.id) });
  k.finish({});
  return true;
}
/** what can be asked, by where the person is */
async function help(a: AdsAsk, k: AdsKit, ab: About): Promise<boolean> {
  const s = getState();
  if (!isConnected(s, 'meta') || !s.adAccount) return notConnected(k);
  const c = ab.cur && (ab.cur === ab.mine || (!!ab.here && ab.cur.libraryId === ab.here.id)) ? ab.cur : undefined;
  if (c?.status === 'draft') {
    await answer(k, 'Anything on it, in your own words:\n- the budget, the schedule, who sees it and where it runs\n- the words, the headline and the button, the same on every ad or written for each video\n- what a tap opens: a form that exists on the Page, a new form, or the website\n- which campaign it copies, or a campaign that is running to add the ads to\n\nAsk why I chose something and I will say. When it reads right, say “launch it” or use the button in the review.', { suggestions: ['Show me the review', 'Why this campaign?'] });
    return true;
  }
  if (c) {
    await answer(k, 'Ask how it is doing, or about one ad by name. Tell me to turn an ad off or back on, to change the budget (“$300 a day”, “20% more”), to pause it or switch it back on. Say “manage it for me” and I make each morning’s change myself, within the limit you set. Anything I change can be undone until the next day.', { suggestions: ['How is it doing?', ...(c.status === 'live' && !c.auto ? ['Manage it for me'] : [])] });
    return true;
  }
  const n = ab.here ? videosIn(s, ab.here.id).length : 0;
  await answer(k, `${n ? `Say “publish these” and I prepare a campaign from the ${n === 1 ? 'video' : `${word(n)} videos`} in this folder` : 'Say “launch ads” and pick a folder of videos, or name the folder, and I prepare a campaign from it'}: copied from a campaign of yours that worked, or built from scratch, with the words, the button and the form for you to check. Nothing is created on Meta until you launch it. After that I read the results every morning, say which ad to stop and when to raise the budget, and do it when you say so.`, { suggestions: n ? ['Publish these'] : ['Launch ads', 'Which campaigns are running?'] });
  return true;
}
/** A line about ads that fits nothing: one short question, with the likely answers one press away. */
async function unsure(a: AdsAsk, k: AdsKit, ab: About): Promise<boolean> {
  const s = getState();
  reads.unsure += 1;
  const c = ab.cur && (ab.cur === ab.mine || !!ab.named || (!!ab.here && ab.cur.libraryId === ab.here.id)) ? ab.cur : undefined;
  if (c?.status === 'draft') {
    await answer(k, 'I did not follow that. Is it something to change on the campaign (the budget, the words, what a tap opens), or shall I launch it?', { suggestions: ['Show me the review', 'What can I change?', 'Launch it'] });
    return true;
  }
  if (c) {
    await answer(k, `I did not follow that. On ${nameOf(s, c)}, do you want the results, a change to the budget, or to stop something?`, { suggestions: ['How is it doing?', 'What can I change?'] });
    return true;
  }
  const lib = ab.folder;
  const n = lib ? videosIn(s, lib.id).length : 0;
  if (lib && n) {
    const here = ab.here?.id === lib.id;
    await answer(k, `Nothing in ${lib.name} is on Meta yet. Shall I prepare a campaign with ${n === 1 ? 'its video' : `its ${word(n)} videos`}?`, { suggestions: [here ? `Prepare a campaign with ${n === 1 ? 'this video' : 'these videos'}` : `Prepare a campaign with the ${lib.name} folder`, 'Which campaigns are running?'] });
    return true;
  }
  await answer(k, 'What would you like to do with ads: put a folder of videos on Meta, or see how what is running is doing?', { suggestions: ['Launch ads from a folder', 'Which campaigns are running?'] });
  return true;
}
/** "thanks", "not now": nothing is asked for, and nothing is thrown away */
async function ack(a: AdsAsk, k: AdsKit, c: Campaign, later: boolean): Promise<boolean> {
  const st = stateOf(c);
  await answer(k, st === 'draft' ? (later ? 'No hurry. It stays here as it is, and nothing is created on Meta until you launch it.' : 'It stays here, ready, until you launch it.')
    : st === 'paused' ? 'It stays paused until you switch it back on.'
      : later ? 'Nothing changes. I keep reading the results every morning.' : 'I read the results every morning and write here when something should change.');
  return true;
}

/** the campaigns of the account, with last month's result, and what is run from here */
async function list(a: AdsAsk, k: AdsKit): Promise<boolean> {
  const s = getState();
  const acc = s.adAccount;
  if (!isConnected(s, 'meta') || !acc) return notConnected(k);
  await k.step('search', 'Reading the ad account', `Read the campaigns in ${acc.name}`, { ms: jitter(600, 900) });
  const line = (c: AccountCampaign) => {
    const t = statsOf(c, 'last');
    const o = OBJECTIVES[c.cfg.objective];
    const q = t.qualified !== undefined && t.results ? `, ${pct(t.qualified / t.results)} qualified` : '';
    return `- **${c.cfg.name}** · ${c.status === 'active' ? `running at ${usd(c.cfg.daily)} a day` : c.status} · ${monthName()}: ${t.results ? `${num(t.results)} ${o.many} at ${usd2(t.spend / t.results)}${q}` : 'nothing spent'}`;
  };
  const mine = campaigns(s);
  const here = mine.map((c) => `- ${link(nameOf(s, c), c.talkId ? routes.talk(c.talkId) : routes.library(c.libraryId))} · ${low(summaryOf(s, c))}`);
  await answer(k, `${Cap(word(acc.campaigns.length))} campaigns in the ad account:\n${acc.campaigns.map(line).join('\n')}${here.length ? `\n\nRun from here:\n${here.join('\n')}` : ''}`, {
    suggestions: ['Which lead campaign was best last month?', 'What needs me today?'],
  });
  return true;
}

/* ---------- questions about what was decided ---------- */
function formText(f: LeadForm): string {
  const steps = [
    f.intro ? `- First screen: “${f.intro.headline}”${f.intro.lines.length ? ` with ${word(f.intro.lines.length)} short ${plural(f.intro.lines.length, 'line')}` : ''}` : '',
    `- Questions: ${listOf(f.questions.map((q) => (q.type === 'CUSTOM' ? `“${questionLabel(q)}” (${(q.options ?? []).join(', ') || 'typed answer'})` : low(questionLabel(q)))))}. Name, email and phone come filled in from the person’s profile`,
    `- Privacy: a link to ${bare(f.privacy.url)}`,
    f.kind === 'intent' ? '- A review step, where the person confirms what they are sending' : '',
    `- Last screen: “${f.thanks.headline}”${f.thanks.button !== 'NONE' && f.thanks.url ? `, with a button “${f.thanks.label}” to ${bare(f.thanks.url)}` : ''}`,
  ].filter(Boolean);
  return steps.join('\n');
}
/** A question about the campaign that changes nothing: which campaign, what configuration, the words, the click. */
async function ask(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const isDraft = c.status === 'draft';
  const q = /\?/.test(L) || /^(?:(?:so|and|ok(?:ay)?|wait|hey|ava|please)[, ]+)*(?:can i |could i |let me |i want to |i'?d like to |can you |could you )?(?:which|what|where|who|when|how|why|did|does|do|is|are|was|will|would|should|can|any|anything|show|tell|explain|describe|walk|talk|summari[sz]e|recap|open|see|view|preview|read|look|check)\b/.test(L);
  if (!q) return false;
  const ex = existingOf(s, c), ref = referenceOf(s, c);
  // what it will cost and bring, before a cent is spent
  if (isDraft && /\b(how much|what (?:will|would|does|is) (?:it|this|that|the) (?:going to )?cost|cost me|expect\w*|estimate\w*|forecast|how many (?:leads|sales|results|purchases)|what (?:do|will|would) (?:i|we) get|worth it|is (?:that|it) enough)\b/.test(L)) {
    const o = OBJECTIVES[c.cfg.objective];
    const cost = targetCost(s, c), wk = weekly(s, c);
    await answer(k, ex ? `Nothing more than today: the ads share the ${usd(ex.campaign.cfg.daily)} a day that **${ex.campaign.cfg.name}** already spends.` : `Up to ${usd(c.cfg.daily)} a day until you stop it, so about ${usd(c.cfg.daily * 7)} a week. ${ref ? `**${ref.cfg.name}** pays ${usd2(cost)} a ${o.one}` : `A ${o.one} usually costs about ${usd2(cost)} in this account`}, which would make about ${num(wk)} ${o.many} a week${wk >= LEARN ? ', enough for Meta’s learning to settle' : `. Meta’s learning wants about ${LEARN}, so expect it to swing`}. New creatives can land well above or below that; the first three or four days tell. Meta may spend up to 75% more on a single day and evens it out over the week.`);
    return true;
  }
  // what the campaign advertises, and how AVA knows
  if (/\b(?:which|what) product\b|\bwhat (?:is|are|am|will) (?:this|these|it|they|i|we)(?: be)? (?:for|about|advertising|promoting|selling)\b|\bwhat (?:does|do) (?:it|this|they|these) (?:advertise|promote|sell)\b/.test(a.lower)) {
    const p = s.library.find((i) => i.id === c.productId);
    const lib = folderOf(s, c);
    const how = c.productFrom === 'you' ? 'You said so.' : c.productFrom === 'folder' ? `I read it from ${lib ? `**${lib.name}**` : 'the folder'} and the names of its videos.` : c.productFrom === 'reference' || ex ? `It is the product of **${(ref ?? ex?.campaign)?.cfg.name}**, the campaign you ${ex ? 'are adding to' : 'chose to copy'}.` : `That is a guess: nothing in the folder says what the videos advertise, so I took the product of **${ref?.cfg.name ?? 'the campaign I started from'}**. If they are for something else, say what, and the words, the form and the audience change with it.`;
    const others = mainProducts(s).filter((x) => x.id !== c.productId && (s.adAccount?.campaigns ?? []).some((y) => y.productId === x.id));
    await answer(k, p ? `For **${p.name}**. ${how}` : 'I could not tell what these videos advertise, so the words are general. Say what they are for and I write them for it.', { suggestions: isDraft && c.productFrom !== 'you' ? others.slice(0, 2).map((x) => `These are for ${x.name}`) : [] });
    return true;
  }
  // what else there is to choose from
  if (isDraft && /\b(?:can|could|may) (?:i|we|you)\b[^.?!]*\b(?:pick|choose|select|use|change|switch|have)\b[^.?!]*\bforms?\b|\b(?:what|which) (?:other |existing )?forms\b|\b(?:other|existing|any) forms\b/.test(L)) {
    const forms = formsOf(s, c.pageId);
    const cur = c.destination.kind === 'form' ? c.destination.formId : undefined;
    review.open(c.id, { section: 'click', screen: 'click' });
    await answer(k, `Yes. The Page has ${word(forms.length)} ${plural(forms.length, 'form')}:\n${forms.map((f) => `- **${f.name}**${f.id === cur ? ' (the one it uses now)' : ''}: ${low(formLine(f))}`).join('\n')}\n\nSay which one, or I write a new form for this campaign. They are in the review too, under “After the click”.`, { suggestions: [...forms.filter((f) => f.id !== cur).slice(0, 1).map((f) => `Use the ${f.name.split('|')[0].trim()} form`), 'Create a new form'] });
    return true;
  }
  if (isDraft && /\b(?:can|could|may) (?:i|we|you)\b[^.?!]*\b(?:pick|choose|select|use|launch|put|add)\b[^.?!]*\b(?:existing|another|a different|other|running|current)\b[^.?!]*\bcampaigns?\b|\bwhich campaigns? can\b|\b(?:other|existing) campaigns\b/.test(L)) {
    const acc = s.adAccount?.campaigns ?? [];
    const active = acc.filter((x) => x.status !== 'ended');
    review.open(c.id, { section: 'campaign' });
    await answer(k, `Yes, both ways. As the place to put the ads: any campaign that has not ended (${listOf(active.map((x) => `**${x.cfg.name}**${x.status === 'paused' ? ' (paused)' : ''}`))}); the new ads then share its budget, audience and form, and a paused one comes back on when you launch into it. Or as the reference a new campaign copies: any of the ${word(acc.length)} in the account. Say which, or choose in the first two lines of the review.`, { suggestions: active[0] ? [`Add them to ${active[0].cfg.name} instead`] : [] });
    return true;
  }
  if (/\b(?:what is|what'?s|how much is|how big is) (?:the |my |our |its )?(?:a day |daily )?(?:budget|spend)\b|\bhow much (?:is it|are we|does it|will it) spend\w*\b|^(?:the )?budget\??$/.test(L)) {
    const daily = ex ? ex.campaign.cfg.daily : isDraft ? c.cfg.daily : dailyNow(c) || c.cfg.daily;
    if (isDraft) review.open(c.id, { section: 'campaign' });
    await answer(k, ex ? `${usd(daily)} a day, and it is **${ex.campaign.cfg.name}**’s: the ads share it with the ones already in that campaign.` : `${usd(daily)} a day${c.status === 'paused' ? ', and nothing is spent while it is paused' : ''}. ${c.sources.budget?.from === 'you' ? 'You set it.' : c.sources.budget?.why ? `${c.sources.budget.why}.` : ''}${isDraft ? ' Say another figure and I change it.' : ''}`.trim());
    return true;
  }
  if (isDraft && /\b(?:when (?:does|will|do|would|is) (?:it|this|they|the (?:campaign|ads?))|how long|what (?:is the |are the )?(?:schedule|dates?)|start date|end date|when (?:does|will) it (?:start|end|stop|run)|until when|does it (?:end|stop))\b/.test(L)) {
    review.open(c.id, { section: 'adset' });
    await answer(k, ex ? `The new ads start when you launch. The schedule is the ad set’s (“${ex.set.cfg.name}”), which is already running.` : `${scheduleText(c.adset)}. ${c.adset.start ? `I create it when you launch, and Meta holds it until ${dayName(c.adset.start)}.` : 'It starts when you launch: Meta reviews the ads first, usually within a day.'}${c.adset.end ? '' : ` It has no end date, so it spends up to ${usd(c.cfg.daily)} a day until you stop it.`} Say “start it on Monday” or “run it for ten days” and I set that.`, { suggestions: ex ? [] : ['Run it for 10 days', 'Start it on Monday'] });
    return true;
  }
  if (isDraft && /\b(worr\w+|risks?|concerns?|wrong|problems?|issues?|warnings?|safe|careful|good (?:setup|set-?up|idea|plan|configuration)|recommend\w*|suggest\w*|advice|advise|would you (?:change|do)|should i (?:launch|change|worry|do)|ready (?:to (?:go|launch))?|missing|anything (?:else|i should|to (?:check|know|fix))|what (?:should|do) i (?:check|know|fix)|before (?:i|we) launch|does it look (?:ok|okay|good|right)|is (?:it|this|that|everything) (?:ok|okay|good|right|fine|correct))\b/.test(L)) {
    const checks = checksOf(s, c);
    const warn = checks.filter((x) => x.level === 'warn'), info = checks.filter((x) => x.level === 'info');
    review.open(c.id);
    await answer(k, `${warn.length ? `${warn.length === 1 ? 'One thing' : `${Cap(word(warn.length))} things`} I would look at before launching:\n${warn.map((x) => `- ${x.text}`).join('\n')}` : 'Nothing stands in the way of launching it.'}${info.length ? `\n\nGood to know:\n${info.map((x) => `- ${x.text}`).join('\n')}` : ''}\n\nThe same list is at the top of the review, under “Before you launch”. Nothing is created on Meta until you launch.`, { suggestions: [...warn.filter((x) => x.fix).slice(0, 2).map((x) => x.fix!.say), 'Launch it'] });
    return true;
  }
  // 3.1 which campaign, new or not, what configuration and why
  if (/\b(which|what) campaign\b|\bdid (?:you|it) (?:create|make|select|pick|choose|use)\b|\bwhy (?:that|this|did you (?:pick|choose|select|use))\b|\bnew campaign\?|\bwhat (?:did you|was) (?:pick|select|choose|use)\b|\bwhat reference\b/.test(L)) {
    const head = ex ? `Nothing new is created: the ads go into **${ex.campaign.cfg.name}**, in its ad set “${ex.set.cfg.name}”.` : `It is a new campaign, **${c.cfg.name}**${isDraft ? ', and it does not exist on Meta until you launch' : ''}.`;
    const why = ref && !ex ? `${rankingLine(s, c) || `I started from **${ref.cfg.name}** because you named it.`}\n\nYou can start from another campaign, or put the ads into one that exists: say which, or use the first two lines of the review.` : ex ? 'You can make it a new campaign instead: say “make it a new campaign”.' : 'I did not start from an existing campaign, so every setting is my own choice with its reason beside it.';
    if (isDraft) review.open(c.id, { section: 'campaign' });
    await answer(k, `${head}\n\n${why}`, { suggestions: isDraft ? [ex ? 'Make it a new campaign instead' : 'Use the website campaign as the reference', 'What is different from the reference?'] : [] });
    return true;
  }
  if (/\b(what(?:'s| is| did you)? (?:different|change|changed)|differences?|compared (?:to|with) the reference)\b/.test(L)) {
    const d = differences(s, c);
    await answer(k, !ref || ex ? 'There is no reference to compare with here.' : d.length ? `Against **${ref.cfg.name}**, apart from the creatives and the name:\n${d.map((x) => `- ${x.label}: ${x.now} (it has ${low(x.was)})`).join('\n')}` : `Nothing but the creatives and the name: every other setting is the same as **${ref.cfg.name}**.`);
    return true;
  }
  if (/\b(what|which) (?:configuration|settings|set-?up|objective|goal|bid|strategy)\b|\bhow is it (?:configured|set up)\b|\bconfiguration\?|\b(?:objective|optimi[sz]\w+|bid strategy)\b|\b(?:explain|describe|summari[sz]e|recap|walk me through|talk me through|tell me about|show me) (?:the |this |my |our |your )?(?:set-?up|configuration|settings|campaign|plan|whole thing|it|this|everything|decisions?|choices)\b|\bwhat (?:am i|are we|will i be|would i be) (?:launching|running|publishing|creating|about to)\b|\bwhat (?:did|have) you (?:decide|decided|choose|chosen|set|set up|prepare|prepared|do|done)\b|\bwhat (?:will|would|is going to) happen\b|\bwhat is (?:in|on) it\b/.test(L)) {
    return whole(a, k, c);
  }
  // 3.3 what happens on a tap, the form
  if (/\b(click|tap)s?\b|\bwhere (?:do|does|are|is)\b[^.?!]*\b(?:go|sent|redirect\w*|land|lead)\b|\bdestination\b|\blanding page\b|\bredirect\w*\b|\b(?:show|see|review|open|what(?:'s| is) (?:in|on))\b[^.?!]*\bform\b|\bwhich form\b|\bwhat (?:does the )?form\b|\bform (?:ask|look|say)\b|\bis (?:it|the ad) connected\b|\b(?:is|are) there\b[^.?!]*\bforms?\b|\b(?:lead|instant) form\b|\bthe form\??$/.test(L)) {
    if (c.destination.kind === 'form') {
      const f = formOf(s, c.destination.formId);
      const others = formsOf(s, c.pageId).filter((x) => x.id !== f?.id);
      if (isDraft) review.open(c.id, { section: 'click', screen: 'click' });
      await answer(k, f ? `A tap opens an instant form inside the app; nobody leaves Instagram or Facebook. It is **${f.name}**${f.isNew ? ', a new form that is created on the Page when you launch' : `, a form that already exists on the Page (${num(f.leads)} leads so far)`}.\n${formText(f)}\n\n${s.adAccount?.crm ? `Each lead goes to ${s.adAccount.crm.name} within a minute.` : 'No CRM is connected, so leads wait on Meta.'}${isDraft ? ` ${others.length ? `The Page has ${word(others.length)} other ${plural(others.length, 'form')} (${listOf(others.map((x) => `“${x.name}”`))}), or I can write a new one.` : 'I can write a new one.'} The review shows every screen as people will see it.` : ''}` : 'The form it pointed to is gone. Choose one in the review, or ask me to write a new one.', { suggestions: isDraft ? [...(others[0] ? [`Use the ${others[0].name.split('|')[0].trim()} ${others[0].kind === 'volume' ? 'quick' : ''} form`.replace(/\s+/g, ' ')] : []), 'Create a new form', 'Send them to the website instead'] : [] });
    } else {
      const url = fullUrl(c.destination.url, c.urlTags, nameOf(s, c), c.ads[0] ? adName(s, c.ads[0]) : 'ad');
      if (isDraft) review.open(c.id, { section: 'click', screen: 'click' });
      await answer(k, `A tap opens **${bare(c.destination.url)}** in the app’s own browser. Each ad adds its parameters, so your analytics can tell the ads apart:\n> ${url}\n\nMeta counts a ${OBJECTIVES[c.cfg.objective].one} when the ${c.adset.event ?? 'Lead'} event reaches ${s.adAccount?.dataset.name ?? 'the dataset'}, within ${low(ATTRIBUTIONS[c.adset.attribution])}.`, { suggestions: isDraft && c.cfg.objective === 'leads' ? ['Use an instant form instead'] : [] });
    }
    return true;
  }
  // 3.2 the words, the button, the preview
  if (/\b(primary text|headlines?|descriptions?|copy|captions?|call to action|cta|button|what (?:does|do) the ads? say|the words|wording|what (?:text|words)|the text|texts?\b[^.?!]*\b(?:videos?|ads?)|preview|how (?:will|does|do) (?:it|they|the ads?) look)\b/.test(L) && (!/\b(change|set|make|use|write|shorten|rewrite|add|remove)\b/.test(L) || (/^(?:what|which|where|how|why|who|did|does|do|is|are|show|tell)\b/.test(L) && !/"/.test(L)))) {
    const each = perAd(c);
    const lines = each ? c.ads.map((ad) => `- ${adName(s, ad)}: “${copyOfAd(c, ad).primary}” · headline “${copyOfAd(c, ad).headline}”`).join('\n') : `> ${c.copy.primary}\n\n- Headline: “${c.copy.headline}”\n- Description: ${c.copy.description ? `“${c.copy.description}”` : 'none'}\n- Button: “${CTAS[c.copy.cta]}”`;
    if (isDraft) review.open(c.id, { section: 'ads', screen: 'ad' });
    await answer(k, `${each ? 'Each ad has its own words:' : `All ${word(c.ads.length)} ads run with the same words${c.sources.copy?.why ? ` (${low(c.sources.copy.why)})` : ''}, so the video is the only thing being compared:`}\n${lines}\n\n${each ? `The button on all of them is “${CTAS[c.copy.cta]}”. ` : ''}${isDraft ? 'The review shows each ad as it will look in Reels, Stories and Feed, where the text is cut at different lengths.' : ''}`, { suggestions: isDraft ? [each ? 'Use the same copy on all of them' : 'Write copy for each video', 'Shorten the primary text'] : [] });
    return true;
  }
  if (/\b(who (?:sees|is seeing|will see|gets to see|are we (?:showing|targeting)|is it (?:for|shown to|aimed at))|audiences?|shown to|targeting|targeted|placements?|countr(?:y|ies)|where (?:will|do|does) (?:it|they|the ads?) (?:run|show|appear))\b/.test(L) && !/\b(change|set|make|use|add|remove|exclude|include|only|also)\b/.test(L)) {
    if (isDraft) review.open(c.id, { section: 'adset' });
    await answer(k, `${audienceText(s, c.adset.audience, c.cfg.special)}. ${c.adset.audience.advantage ? 'With Advantage+ audience Meta may look beyond any suggestion; the country and the people kept out still hold. ' : ''}${c.cfg.special !== 'none' ? `Because it is declared as ${low(SPECIALS[c.cfg.special].label)}, it cannot be aimed by age, gender or ZIP code. ` : ''}Placements: ${placementsText(c.adset.placements)}${c.adset.placements === 'advantage' ? ', which means Meta chooses among Reels, Stories and Feed on Instagram and Facebook' : ''}.`);
    return true;
  }
  if (/\b(track\w*|attribution|pixel|dataset|utm|url parameters?|conversions? api|how (?:is|are) (?:it|leads|results|conversions) (?:counted|measured))\b/.test(L)) {
    const ds = s.adAccount?.dataset;
    if (isDraft) review.open(c.id, { section: 'click' });
    await answer(k, `${c.adset.where === 'form' ? `A lead is counted when the form is sent, so nothing depends on the website. Each lead carries its ad, ad set, campaign and form.${s.adAccount?.crm ? ` ${s.adAccount.crm.name} sends back which ones reach “${s.adAccount.crm.stage}”, and that is the number I judge campaigns by.` : ''}` : `A ${OBJECTIVES[c.cfg.objective].one} is counted when the ${c.adset.event ?? 'Lead'} event reaches ${ds?.name}${ds?.capi ? ', from the browser and from your server' : ''}.`} Attribution is ${low(ATTRIBUTIONS[c.adset.attribution])}. URL parameters: ${c.urlTags || 'none'}.`);
    return true;
  }
  return false;
}

/** Everything that will happen, in one answer: for "what am I launching?" and for any question nothing narrower fits. */
async function whole(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const isDraft = c.status === 'draft';
  const ex = existingOf(s, c), ref = referenceOf(s, c);
  const d = ref && !ex ? differences(s, c) : [];
  const lines = [
    `- Campaign: ${ex ? `no new one. The ads go into **${ex.campaign.cfg.name}**` : `a new one, **${c.cfg.name}**`}. ${OBJECTIVES[c.cfg.objective].label}, ${ex ? (ex.campaign.status === 'active' ? `sharing its ${usd(ex.campaign.cfg.daily)} a day` : `paused now, and switched back on at ${usd(ex.campaign.cfg.daily)} a day when you launch`) : `${usd(c.cfg.daily)} a day`}, ${low(bidText(c.cfg))}${c.cfg.special !== 'none' ? `, declared as ${low(SPECIALS[c.cfg.special].label)}` : ''}`,
    `- Who sees it: ${audienceText(s, c.adset.audience, c.cfg.special)}; ${placementsText(c.adset.placements)}`,
    `- Ads: ${word(c.ads.length)} ${plural(c.ads.length, 'video')}, ${perAd(c) ? 'each with its own words' : `all with the same words (“${c.copy.headline}”)`}, button “${CTAS[c.copy.cta]}”`,
    `- After the click: ${c.destination.kind === 'form' ? `the form “${destinationText(s, c.destination)}”, inside the app` : destinationText(s, c.destination)}`,
    ...(ex ? [] : [`- Schedule: ${low(scheduleText(c.adset))}`]),
  ];
  const warn = isDraft ? checksOf(s, c).filter((x) => x.level === 'warn') : [];
  if (isDraft) { own(a, c); review.open(c.id); }
  await answer(k, `${isDraft ? 'This is what launching does' : 'This is what runs'}${ref && !ex ? `, copied from **${ref.cfg.name}** with ${d.length ? `${word(d.length)} ${plural(d.length, 'difference')}` : 'no difference but the creatives and the name'}` : ''}:\n${lines.join('\n')}${warn.length ? `\n\nBefore you launch: ${warn[0].text}` : ''}\n\n${isDraft ? 'The review is open: each line says where it came from and can be changed there, or tell me. Nothing is created on Meta until you launch.' : 'Each line in the review says where it came from.'}`, { suggestions: isDraft ? ['What would you change?', 'Where does the click go?', 'Launch it'] : [] });
  return true;
}

/* ---------- changing a campaign that is not launched ---------- */
const COUNTRY: [string, RegExp][] = [['United States', /\b(?:the )?(?:us|usa|u\.s\.|united states|america)\b/], ['Canada', /\bcanada\b/], ['United Kingdom', /\b(?:the )?(?:uk|united kingdom|britain)\b/], ['Australia', /\baustralia\b/], ['Mexico', /\bmexico\b/], ['Spain', /\bspain\b/], ['Germany', /\bgermany\b/], ['France', /\bfrance\b/], ['Brazil', /\bbrazil\b/]];
const AUD_WORDS: [string, RegExp][] = [['aud_customers', /\b(?:existing )?customers\b/], ['aud_leads', /\b(?:past |existing |previous )?leads\b/], ['aud_site', /\b(?:website |site )?visitors\b/], ['aud_engaged', /\b(?:instagram )?(?:engagers|engaged)\b/]];
const CTA_WORDS: [CtaId, RegExp][] = (Object.keys(CTAS) as CtaId[]).map((id) => [id, new RegExp(`\\b${CTAS[id].toLowerCase().replace(/ /g, '[ -]?')}\\b`)]);
const Q_WORDS: [QuestionType, RegExp][] = [['PHONE', /\bphone(?: number)?\b/], ['EMAIL', /\be-?mail\b/], ['FULL_NAME', /\b(?:full )?name\b/], ['ZIP', /\bzip(?: code)?\b|\bpostcode\b/], ['CITY', /\bcity\b/], ['COMPANY_NAME', /\bcompany\b/], ['JOB_TITLE', /\bjob(?: title)?\b|\brole\b/]];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** a day a phrase names: tomorrow, a weekday, "Jan 15", "in 3 days" */
function dateSaid(phrase: string): string | undefined {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  const L = phrase.toLowerCase();
  const full = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(L);
  if (full) return full[0];
  if (/\btoday\b|\bnow\b/.test(L)) return iso(d);
  if (/\btomorrow\b/.test(L)) { d.setDate(d.getDate() + 1); return iso(d); }
  const inN = new RegExp(`\\bin ${NUM} (day|week)s?\\b`).exec(L);
  if (inN) { d.setDate(d.getDate() + toNum(inN[1]) * (inN[2] === 'week' ? 7 : 1)); return iso(d); }
  if (/\bnext week\b/.test(L)) { d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return iso(d); }
  const wd = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].findIndex((x) => new RegExp(`\\b${x}\\b`).test(L));
  if (wd >= 0) { d.setDate(d.getDate() + (((wd - d.getDay()) + 7) % 7 || 7)); return iso(d); }
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/.exec(L) ?? /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(L);
  if (md) {
    const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(/^\d/.test(md[1]) ? md[2] : md[1]);
    const dayN = Number(/^\d/.test(md[1]) ? md[1] : md[2]);
    const out = new Date(d.getFullYear(), mon, dayN, 12);
    if (out.getTime() < d.getTime() - 86_400_000) out.setFullYear(out.getFullYear() + 1);
    return iso(out);
  }
  return undefined;
}
function placementsSaid(L: string): PlacementId[] | 'advantage' | undefined {
  if (/\b(advantage\+? placements|all placements|automatic placements|every placement)\b/.test(L)) return 'advantage';
  const shapes = (['reels', 'stories', 'feed'] as const).filter((x) => new RegExp(`\\b${x === 'stories' ? 'stor(?:y|ies)' : x === 'reels' ? 'reels?' : 'feeds?'}\\b`).test(L));
  const ig = /\binstagram\b/.test(L), fb = /\bfacebook\b/.test(L);
  if (!shapes.length && !ig && !fb) return undefined;
  if (!/\b(placements?|only|just|run (?:it|them) (?:in|on)|show (?:it|them) (?:in|on)|no|without|remove|drop|not (?:in|on))\b/.test(L)) return undefined;
  const hit = ALL_PLACEMENTS.filter((id) => (!shapes.length || shapes.includes(PLACEMENTS[id].shape)) && (ig === fb || (ig && id.startsWith('ig')) || (fb && id.startsWith('fb'))));
  const neg = /\b(no|without|remove|drop|not (?:in|on))\b/.test(L) && !/\b(only|just)\b/.test(L);
  const list = neg ? ALL_PLACEMENTS.filter((x) => !hit.includes(x)) : hit;
  return list.length ? list : undefined;
}
const quoted = (text: string): string | undefined => /[“"]([^”"]{2,})[”"]/.exec(text)?.[1] ?? /(?:\bto\b|:)\s+(.{3,})$/.exec(text.trim())?.[1]?.replace(/[.\s]+$/, '');

async function edit(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const ex = existingOf(s, c);
  const n = c.ads.length;
  const Lq = L.replace(/"[^"]*"/g, ' ');
  const snap = structuredClone(c);
  const fin = async (text: string, sug: string[] = []) => {
    const r = await changed(a, k, now(c.id), was, text, sug.length ? sug : suggestionsFor(getState(), now(c.id)));
    lastEdit.set(c.id, { before: snap, after: JSON.stringify(now(c.id)) });
    return r;
  };

  // where the ads go
  const into = intoSaid(s, L, c);
  if (into?.status === 'ended') {
    await answer(k, `**${into.cfg.name}** has ended, so ads added to it would not run. It can be the reference for this campaign instead. Nothing is changed.`, { suggestions: [`Use ${into.cfg.name} as the reference`] });
    return true;
  }
  if (into && (!ex || ex.campaign.id !== into.id)) {
    ads.rebuild(c.id, { into: { campaignId: into.id } });
    return fin(`Done. ${preparedLine(getState(), now(c.id))}\n\n${worryLine(getState(), now(c.id))}`, ['Make it a new campaign instead', 'Show me the form']);
  }
  const maybe = into ? undefined : intoTied(s, L);
  if (maybe) return whichCampaign(k, maybe.tied, maybe.said, (x) => `Add them to ${x.cfg.name} instead`, [], 'Nothing is changed yet.');
  if (ex && /\bnew campaign\b/.test(L)) {
    ads.rebuild(c.id, { referenceId: ex.campaign.id, how: 'The campaign the ads were going into', newSaid: true, ...(dailyIn(L) ? { daily: dailyIn(L) } : null) });
    return fin(`It is a new campaign again, **${now(c.id).cfg.name}**, with the configuration of ${ex.campaign.cfg.name}. ${worryLine(getState(), now(c.id))}`);
  }
  // what to start from
  const start = startSaid(s, L, c.productId) ?? (/\b(reference|start from|base it on)\b/.test(L) ? (() => { const hit = campaignSaid(s, L); return hit ? { ref: hit, how: 'The campaign you named' } as Start : undefined; })() : undefined);
  if (start?.tied?.length) return whichCampaign(k, start.tied, start.said ?? '', (x) => `Use ${x.cfg.name} as the reference`, [], 'Nothing is changed yet.');
  if (start?.unknown) { await answer(k, `${start.unknown}. I can see ${listOf((s.adAccount?.campaigns ?? []).map((x) => `**${x.cfg.name}**`))}.`); return true; }
  if (start?.fresh) {
    ads.rebuild(c.id, { fresh: true });
    return fin(`Started over without a reference. ${preparedLine(getState(), now(c.id))}`);
  }
  if (start?.ref && start.ref.id !== c.reference?.campaignId) {
    ads.rebuild(c.id, { referenceId: start.ref.id, how: start.how, ranking: start.ranking, newSaid: c.sources.target?.from === 'you' });
    const c2 = now(c.id);
    return fin(`${rankingLine(getState(), c2)}\n\n${preparedLine(getState(), c2)}\n\n${worryLine(getState(), c2)}`.trim());
  }

  // what the videos are for, said in words: the words, the form, the audience and the page follow the product
  if (FOR_PRODUCT.test(L) || FOR_PRODUCT.test(a.lower)) {
    const p = productIn(s, a.lower);
    const cur = s.library.find((i) => i.id === c.productId);
    if (!p) {
      const others = mainProducts(s).filter((x) => x.id !== c.productId);
      const known = others.filter((x) => (s.adAccount?.campaigns ?? []).some((y) => y.productId === x.id));
      await answer(k, `Which product are they for? ${cur ? `Now it is set up for **${cur.name}**. ` : ''}I know ${listOf(others.map((x) => `**${x.name}**`))}.`, { suggestions: [...known, ...others.filter((x) => !known.includes(x))].slice(0, 3).map((x) => `These are for ${x.name}`) });
      return true;
    }
    if (p.id === c.productId) {
      if (c.productFrom !== 'you') ads.productSaid(c.id);
      const from = referenceOf(s, c);
      await answer(k, `Then it is set up right: the words${c.destination.kind === 'form' ? ', the form' : ''} and the audience are the ones ${from ? `**${from.cfg.name}** uses` : 'I chose'} for ${p.name}.`, { suggestions: ['Show me the review'] });
      return true;
    }
    ads.rebuild(c.id, { said: p.name, newSaid: c.sources.target?.from === 'you' });
    const c2 = now(c.id);
    const ref2 = referenceOf(getState(), c2);
    return fin(`For **${p.name}**, then. ${ref2 ? rankingLine(getState(), c2) : `No campaign in the ad account is for ${p.name} yet.`}\n\n${preparedLine(getState(), c2)}\n\n${worryLine(getState(), c2)}`.trim());
  }

  // the form
  if (c.adset.where === 'form' || /\bform\b/.test(L)) {
    if (/\b(create|make|write|build|draft|new)\b[^.?!]*\b(?:lead |instant )?form\b/.test(L) && !/\buse\b[^.?!]*\b(existing|other|quick)\b/.test(L)) {
      const fid = ads.newForm(c.id, /\b(more volume|quick|short|simple)\b/.test(L) ? 'volume' : 'intent');
      const f = formOf(getState(), fid);
      review.open(c.id, { section: 'click', screen: 'click' });
      return fin(f ? `I wrote a new form, **${f.name}**:\n${formText(f)}\n\nIt is open in the review, where every screen can be edited. It is created on the Page when you launch; a form cannot be deleted from Meta afterwards, only archived.` : 'I could not write the form.', ['Add a question about how many kids they have', 'Ask for the ZIP code too', 'Use the existing waitlist form']);
    }
    const forms = formsOf(s, c.pageId);
    const cur = c.destination.kind === 'form' ? formOf(s, c.destination.formId) : undefined;
    if (/\b(use|switch to|choose|pick|select|go back to)\b[^.?!]*\bform\b/.test(L) || /\bthe other form\b/.test(L)) {
      const others = forms.filter((f) => f.id !== cur?.id);
      const count = new Map<string, number>();
      forms.forEach((f) => new Set(tokens(f.name)).forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
      const saidT = new Set([...tokens(L), ...(/\b(quick|short|two taps)\b/.test(L) ? ['volume', 'quick'] : []), ...(/\b(existing|original|waitlist)\b/.test(L) ? ['waitlist'] : [])]);
      const scored = others.map((f) => ({ f, score: tokens(f.name).reduce((x, t) => x + (saidT.has(t) ? 1 / (count.get(t) ?? 1) : 0), 0) })).sort((x, y) => y.score - x.score);
      // "go back to the form" after a detour to the website means the form the reference uses
      const before = !cur ? formsOf(s, c.pageId).find((f) => f.id === refFormId(s, c)) : undefined;
      const hit = scored[0]?.score > 0 ? scored[0].f : before ?? (others.length === 1 || /\bthe other form\b/.test(L) ? others[0] : undefined);
      if (!hit) { await answer(k, `Which form? The Page has ${listOf(forms.map((f) => `**${f.name}** (${low(formLine(f))})`))}. Or I can write a new one.`); return true; }
      if (c.adset.where !== 'form') ads.setWhere(c.id, 'form');
      ads.change(c.id, 'destination', (x) => { x.destination = { kind: 'form', formId: hit.id }; });
      review.open(c.id, { section: 'click', screen: 'click' });
      return fin(`The ads now open **${hit.name}** (${low(formLine(hit))}).\n${formText(hit)}${hit.kind === 'volume' && cur?.kind === 'intent' ? '\n\nIt has no review step and fewer questions: expect more leads, and fewer of them worth a call.' : ''}`, ['Show me the form', 'Create a new form']);
    }
    if (cur && /\b(add|ask(?: for)?|include)\b/.test(L) && /\b(question|ask)\b/.test(L) || (cur && /\bask (?:for|them)\b/.test(L))) {
      const type = Q_WORDS.find(([t, re]) => re.test(L) && !cur!.questions.some((q) => q.type === t))?.[0];
      const about2 = /\b(?:question|ask)\b\s+(?:them\s+)?(?:about|on|for)?\s*(.+?)[.?!]*$/.exec(a.text.trim())?.[1];
      if (!type && !about2) return false;
      const fid = ads.editableForm(c.id);
      if (!fid) return false;
      const copied = fid !== cur!.id;
      if (type) ads.addQuestion(fid, { type });
      else {
        const kids = /\bkids?|children\b/.test(L);
        ads.addQuestion(fid, { type: 'CUSTOM', label: kids ? 'How many kids do you have?' : `${Cap(about2!.replace(/^(?:how|what|which)\b/i, (m) => m).replace(/\?$/, ''))}?`, options: kids ? ['1', '2', '3 or more'] : [] });
      }
      const f = formOf(getState(), fid)!;
      review.open(c.id, { section: 'click', screen: 'click' });
      return fin(`Added. ${copied ? `A published form cannot be changed on Meta, so this is a copy, **${f.name}**, created when you launch; the original keeps collecting for the ads that use it. ` : ''}The form now asks ${word(f.questions.length)} questions: ${listOf(f.questions.map((q) => low(questionLabel(q))))}.${f.questions.length >= 5 ? ' Every question after the third costs some leads; the ones who finish are usually better.' : ''}`, ['Show me the form']);
    }
    if (cur && /\b(remove|drop|delete|without|don'?t ask)\b/.test(L) && /\b(question|phone|email|zip|name|city|company|job)\b/.test(L)) {
      const type = Q_WORDS.find(([t, re]) => re.test(L) && cur.questions.some((q) => q.type === t))?.[0];
      const custom = !type ? cur.questions.find((q) => q.type === 'CUSTOM' && tokens(q.label ?? '').some((t) => L.includes(t))) : undefined;
      if (!type && !custom) return false;
      const fid = ads.editableForm(c.id);
      if (!fid) return false;
      const copied = fid !== cur.id;
      ads.patchForm(fid, (f) => { f.questions = f.questions.filter((q) => (type ? q.type !== type : q.label !== custom!.label)); });
      const f = formOf(getState(), fid)!;
      review.open(c.id, { section: 'click', screen: 'click' });
      return fin(`Removed. ${copied ? `It is a copy, **${f.name}**, because a published form cannot be changed. ` : ''}The form now asks for ${listOf(f.questions.map((q) => low(questionLabel(q))))}.${type === 'PHONE' ? ' Without a phone number more people finish it, and nobody can be called.' : ''}`, ['Show me the form']);
    }
    if (cur && /\b(higher intent|review step|more volume|fewer taps|no review)\b/.test(L)) {
      const kind: LeadForm['kind'] = /\b(higher intent|review step)\b/.test(L) && !/\bno review\b/.test(L) ? 'intent' : 'volume';
      const fid = ads.editableForm(c.id);
      if (!fid) return false;
      ads.patchForm(fid, (f) => { f.kind = kind; });
      const f = formOf(getState(), fid)!;
      return fin(`**${f.name}** is now ${kind === 'intent' ? 'higher intent: a review step before it is sent, so fewer leads and better ones' : 'more volume: no review step, so more leads and more of them idle'}.${fid !== cur.id ? ' It is a copy, created when you launch.' : ''}`);
    }
  }
  // where the result happens
  if (/\b(website|landing page|site)\b/.test(L) && /\b(send\w*|us(?:e|ing)|instead|switch\w*|go(?:ing)? to|driv\w+|point\w*|direct\w*|try(?:ing)?|take (?:them|people))\b/.test(L) && c.adset.where !== 'website') {
    if (ex) { await answer(k, `That is set on ${ex.campaign.cfg.name}, whose ads all open the form. A different destination needs its own campaign: say “make it a new campaign”.`); return true; }
    ads.setWhere(c.id, 'website');
    const c2 = now(c.id);
    return fin(`The ads now send people to **${destinationText(getState(), c2.destination)}**, and Meta optimizes for the ${c2.adset.event} event on the website instead of form submissions. Expect fewer leads at a higher price, and usually better ones: in ${monthName()} the website campaign paid ${usd2(24.05)} a lead against ${usd2(14.21)} for the form, and more of them qualified.`, ['Where does the click go?', 'Use an instant form instead']);
  }
  if (/\b(instant|lead) form\b/.test(L) && /\b(use|instead|switch|back)\b/.test(L) && c.adset.where !== 'form') {
    ads.setWhere(c.id, 'form');
    const c2 = now(c.id);
    return fin(`The ads now open the form **${destinationText(getState(), c2.destination)}** inside the app, and a lead is counted when it is sent.`, ['Show me the form']);
  }
  if (/\b(conversion leads|qualified leads|lead quality|quality leads)\b/.test(L) && /\b(optimi[sz]e|goal|aim|go for|maximi[sz]e)\b/.test(L)) {
    const formLeads = (s.adAccount?.campaigns ?? []).filter((x) => x.adsets[0].cfg.where === 'form').reduce((t, x) => t + statsOf(x, 'last').results, 0);
    if (c.adset.where !== 'form' || !s.adAccount?.crm) { await answer(k, 'Conversion leads only works with instant forms, and it needs your CRM to send lead stages back to Meta.'); return true; }
    ads.change(c.id, 'goal', (x) => { x.adset.goal = 'conversion_leads'; });
    return fin(`The performance goal is now conversion leads: Meta looks for people likely to reach “${s.adAccount.crm.stage}” in ${s.adAccount.crm.name}, not just to send the form. The account qualifies: ${num(formLeads)} form leads in ${monthName()} (Meta asks for 200 a month) and the stages already come back. Expect it to take two to four weeks to settle.`);
  }
  // the budget and the bid
  const asked = budgetSaid(Lq, c.cfg.daily);
  const daily = dailyIn(Lq) ?? (asked !== undefined && (BUDGET_RE.test(Lq) || bareAmount(Lq) !== undefined || /\b(?:double|triple|halve|half|twice|2x|3x|raise|increase|lower|reduce|bump)\b|\b\d{1,3}\s?(?:%|percent)/.test(Lq) || SET_TO.test(Lq)) ? asked : undefined);
  if (daily !== undefined && !/\b(cost cap|cost per (?:result|lead|purchase)|bid cap|goal of)\b/.test(Lq) && !/\?\s*$/.test(L)) {
    if (ex) { await answer(k, `The budget belongs to ${ex.campaign.cfg.name}: ${usd(ex.campaign.cfg.daily)} a day, shared by all its ads. Adding ads does not change it, and I leave that campaign’s budget alone unless you ask for that by name.`, { suggestions: ['Make it a new campaign instead'] }); return true; }
    ads.change(c.id, 'budget', (x) => { x.cfg.daily = Math.max(1, Math.round(daily)); }, { from: 'you', why: referenceOf(s, c) ? `The reference runs at ${usd(referenceOf(s, c)!.cfg.daily)} a day` : undefined });
    const c2 = now(c.id);
    const wk = weekly(getState(), c2);
    return fin(`${usd(daily)} a day. At about ${usd2(targetCost(getState(), c2))} a ${OBJECTIVES[c2.cfg.objective].one} that is about ${num(wk)} ${OBJECTIVES[c2.cfg.objective].many} a week${wk >= LEARN ? `, enough for the ad set to leave learning` : `, under the ${LEARN} Meta’s learning wants, so expect results to swing`}.`);
  }
  if (/\b(cost cap|cost per (?:result|lead|purchase) (?:goal|cap)|goal of|bid cap)\b/.test(Lq) && moneyIn(Lq) !== undefined) {
    if (ex) { await answer(k, `The bid strategy is set on ${ex.campaign.cfg.name} and applies to every ad in it.`); return true; }
    const amt = moneyIn(Lq)!;
    ads.change(c.id, 'bid', (x) => { x.cfg.bid = 'cost'; x.cfg.bidAmount = amt; });
    return fin(`The bid strategy is now a cost per result goal of ${usd2(amt)}. Meta spends only where it expects to stay near that, so on some days it will not spend the whole budget.${amt < targetCost(s, c) * 0.8 ? ` The reference pays ${usd2(targetCost(s, c))}; a goal this far below it may hardly spend at all.` : ''}`);
  }
  if (/\b(highest volume|lowest cost|no (?:cost )?cap|remove the cap)\b/.test(L)) {
    if (ex) return false;
    ads.change(c.id, 'bid', (x) => { x.cfg.bid = 'volume'; delete x.cfg.bidAmount; });
    return fin('The bid strategy is highest volume again: Meta spends the whole budget for as many results as it can get.');
  }
  // how the budget is shared between the ads
  if (EVEN_RE.test(L) && c.adset.delivery !== 'even' && !ex) {
    ads.change(c.id, 'delivery', (x) => { x.adset.delivery = 'even'; });
    return fin(`For the first seven days each of the ${word(n)} ads gets the same share (${usd(c.cfg.daily / Math.max(1, n))} a day), so every creative is judged on the same money. After that Meta decides.${n > 5 ? ' An even test compares up to five ads at a time.' : ''}`);
  }
  if (EVEN_RE.test(L) && c.adset.delivery === 'even' && !ex && !/\?\s*$/.test(L)) { await answer(k, `It is already an even test: each of the ${word(n)} ads gets the same share for the first seven days.`); return true; }
  if (/\b(let meta decide|meta decides|no (?:even )?test|don'?t split|optimi[sz]e (?:the )?delivery)\b/.test(L) && c.adset.delivery === 'meta' && !ex) { await answer(k, 'Meta already decides how the budget is shared between the ads. Say “test them evenly” if every video should get the same money for the first week.', { suggestions: ['Test them evenly for the first 7 days'] }); return true; }
  if (/\b(let meta decide|meta decides|no (?:even )?test|don'?t split|optimi[sz]e (?:the )?delivery)\b/.test(L) && c.adset.delivery !== 'meta' && !ex) {
    ads.change(c.id, 'delivery', (x) => { x.adset.delivery = 'meta'; });
    return fin('Meta decides how the budget is shared between the ads. It usually settles on one or two of them within two days.');
  }
  // the name
  const named = /\b(?:call|name|rename)\s+(?:it|the campaign)\s+(.+?)[.\s]*$/i.exec(a.text.trim());
  if (named && !ex) {
    const name = named[1].replace(/^["“]|["”]$/g, '').trim();
    ads.change(c.id, 'name', (x) => { x.cfg.name = name; });
    return fin(`The campaign is called **${name}**. Its name is what fills utm_campaign in every link.`);
  }
  // the schedule
  // a day in the sentence makes it a schedule, never a launch: "start it on Monday" must not start it now
  if (/\b(start|begin|launch|go live|schedule|end|until|through|stop on|run (?:it )?(?:for|until))\b/.test(L) && (WHEN_RE.test(L) || (/\btoday\b/.test(L) && !goSaid(L)))) {
    if (ex) { await answer(k, `The schedule belongs to the ad set “${ex.set.cfg.name}”, which is already running. The new ads start when you launch.`); return true; }
    const endAt = /\b(?:end(?:s|ing)?|until|through|stop(?:s|ping)? on)\b(.*)$/.exec(L);
    const startPart = endAt ? L.slice(0, endAt.index) : L;
    const startDay = /\b(start|begin|launch|go live|schedule)\w*\b/.test(startPart) ? dateSaid(startPart.replace(/\bfor \w+ (?:days?|weeks?)\b/, '')) : undefined;
    const span = new RegExp(`\\bfor ${NUM} (day|week)s?\\b`).exec(L);
    let endDay = endAt ? dateSaid(endAt[1]) : undefined;
    if (!endDay && span) { const d = new Date(`${startDay ?? iso(new Date())}T12:00:00`); d.setDate(d.getDate() + toNum(span[1]) * (span[2] === 'week' ? 7 : 1)); endDay = iso(d); }
    if (!startDay && !endDay) return false;
    ads.change(c.id, 'schedule', (x) => { if (startDay) x.adset.start = startDay === iso(new Date()) ? undefined : startDay; if (endDay) x.adset.end = endDay; });
    const c2 = now(c.id);
    return fin(`${scheduleText(c2.adset)}.${c2.adset.start ? ` I create it when you launch, and Meta holds it until ${dayName(c2.adset.start)}.` : ''}${c2.adset.end ? ` With an end date and a daily budget, the most it can spend is ${usd(c2.cfg.daily * Math.max(1, Math.round((new Date(`${c2.adset.end}T12:00:00`).getTime() - new Date(`${c2.adset.start ?? iso(new Date())}T12:00:00`).getTime()) / 86_400_000)))}.` : ''}`);
  }
  if (/\b(no end date|until i stop|open.?ended|remove the end)\b/.test(L) && c.adset.end && !ex) {
    ads.change(c.id, 'schedule', (x) => { delete x.adset.end; });
    return fin(`${scheduleText(now(c.id).adset)}.`);
  }
  // placements
  const pl = placementsSaid(L);
  if (pl) {
    if (ex) { await answer(k, `Placements are set on the ad set “${ex.set.cfg.name}” and apply to every ad in it.`); return true; }
    ads.change(c.id, 'placements', (x) => { x.adset.placements = pl; });
    return fin(pl === 'advantage' ? 'Advantage+ placements: Meta chooses among Reels, Stories and Feed on Instagram and Facebook, wherever a result is cheapest.' : pl.length === ALL_PLACEMENTS.length ? 'The ads run in all six placements, chosen by hand: Reels, Stories and Feed on Instagram and Facebook.' : `The ads run only in ${placementsText(pl)}. Fewer placements usually means a higher cost: Meta has fewer places to find a cheap result.`);
  }
  // who sees it
  // a country said by itself is about who sees it ("add canada"); the bare word "us" is not a country
  const countryCue = /\b(add|include|also|only|just|remove|drop|and|plus|in)\b/.test(L) && !/\b(form|question|headline|copy|text)\b/.test(L) && COUNTRY.some(([name, re]) => re.test(L) && (name !== 'United States' || /\b(?:the us|usa|u\.s\.|united states|america)\b/.test(L)));
  if (countryCue || /\b(audience|target\w*|show (?:it|them|the ads?) (?:only )?(?:to|in)|aim|exclude|keep out|retarget|people (?:in|aged)|women|men|moms|mothers|dads|fathers|ages?|aged|advantage\+? audience|broad|also in|only in)\b/.test(L)) {
    const said = a.lower;
    const countries = COUNTRY.filter(([, re]) => re.test(said)).map(([name]) => name);
    const ageRange = /\b(\d{2})\s*(?:to|-|–|and)\s*(\d{2})\b/.exec(said);
    const ageMin = /\b(?:over|above) (\d{2})\b|\b(\d{2})\s*(?:\+|and (?:older|up|over))/.exec(said);
    const gender = /\b(women|woman|female|moms|mothers)\b/.test(said) ? 'women' as const : /\b(men|male|dads|fathers)\b/.test(said) ? 'men' as const : undefined;
    const outWords = /\b(exclude|keep out|leave out|don'?t show (?:it|them) to|not to|without)\b/.test(said);
    const inWords = /\b(retarget|include|start (?:from|with)|show (?:it|them) to|target)\b/.test(said);
    const lists = AUD_WORDS.filter(([, re]) => re.test(said)).map(([id]) => id);
    const adv = /\b(turn off|no|without|disable)\b[^.?!]*\badvantage\+? audience\b/.test(said) ? false : /\badvantage\+? audience\b|\bbroad\b/.test(said) ? true : undefined;
    if (!countries.length && !ageRange && !ageMin && !gender && !lists.length && adv === undefined) return false;
    if (ex) { await answer(k, `The audience is set on the ad set “${ex.set.cfg.name}” and applies to every ad in it. A different audience needs its own ad set: say “make it a new campaign”.`); return true; }
    const blocked = c.cfg.special !== 'none' && c.cfg.special !== 'politics' && (!!ageRange || !!ageMin || !!gender);
    ads.change(c.id, 'audience', (x) => {
      const au = x.adset.audience;
      if (countries.length) au.countries = /\b(also|add|and)\b/.test(said) && !/\bonly\b/.test(said) ? [...new Set([...au.countries, ...countries])] : countries;
      if (!blocked) {
        if (ageRange) { au.ageMin = Math.max(18, Number(ageRange[1])); au.ageMax = Math.min(65, Number(ageRange[2])); }
        else if (ageMin) { au.ageMin = Math.max(18, Number(ageMin[1] ?? ageMin[2])); au.ageMax = 65; }
        if (gender) au.gender = gender;
      }
      if (lists.length && outWords) au.exclude = [...new Set([...au.exclude, ...lists])];
      else if (lists.length && inWords) { au.include = [...new Set([...au.include, ...lists])]; au.exclude = au.exclude.filter((id) => !lists.includes(id)); }
      if (adv !== undefined) au.advantage = adv;
    });
    const c2 = now(c.id);
    return fin(`${blocked ? `I could not narrow it by ${listOf([...(ageRange || ageMin ? ['age'] : []), ...(gender ? ['gender'] : [])])}: the campaign is declared as ${low(SPECIALS[c.cfg.special].label)}, and Meta does not allow that for this category. ` : ''}${countries.length || lists.length || adv !== undefined || !blocked ? 'The audience is now' : 'The audience stays'}: ${audienceText(getState(), c2.adset.audience, c2.cfg.special)}.${lists.length && inWords && !outWords ? ` With Advantage+ audience on, ${listOf(lists.map((id) => audienceName(getState(), id)))} is where Meta starts, not a fence.` : ''}`);
  }
  if (/\b(special (?:ad )?categor\w+|not a financial|isn'?t a financial|declare)\b/.test(L) && !ex) {
    const to: SpecialCategory | undefined = /\b(not a|isn'?t a|no special|none|remove)\b/.test(L) ? 'none' : /\bhousing\b/.test(L) ? 'housing' : /\bemployment|jobs?\b/.test(L) ? 'employment' : /\bfinanc\w+|credit\b/.test(L) ? 'financial' : /\bpolitic\w+|election\b/.test(L) ? 'politics' : undefined;
    if (!to) return false;
    ads.setSpecial(c.id, to);
    return fin(to === 'none' ? 'No special category is declared. If Meta decides the ads are about a financial product after all, it rejects them in review, so only do this when you are sure.' : `Declared as ${low(SPECIALS[to].label)}. ${SPECIALS[to].limits}.`);
  }
  // the words
  if (/\b(write|different|own|separate|unique|new)\b[^.?!]*\b(copy|text|words|captions?)\b[^.?!]*\b(each|every|per)\b|\b(copy|text|words)\b[^.?!]*\b(for|per) (?:each|every)\b/.test(L)) {
    ads.setPerAd(c.id, true);
    const c2 = now(c.id);
    review.open(c.id, { section: 'ads', screen: 'ad' });
    return fin(`Each ad now has words written for its own video:\n${c2.ads.map((ad) => `- ${adName(getState(), ad)}: “${copyOfAd(c2, ad).primary}”`).join('\n')}\n\nOne thing changes with this: when an ad wins you will not know whether it was the video or the words. Each one can be edited in the review.`, ['Use the same copy on all of them']);
  }
  if (/\b(same|one|shared)\b[^.?!]*\b(copy|text|words)\b[^.?!]*\b(all|every|each)\b|\bback to the (?:same|shared|reference(?:'s)?) (?:copy|text|words)\b/.test(L) && !perAd(c) && !/\?\s*$/.test(L)) { await answer(k, `They already do: all ${word(n)} ads run with the same words, so the video is the only thing being compared.`, { suggestions: ['Write copy for each video'] }); return true; }
  if (/\b(same|one|shared)\b[^.?!]*\b(copy|text|words)\b[^.?!]*\b(all|every|each)\b|\bback to the (?:same|shared|reference(?:'s)?) (?:copy|text|words)\b/.test(L) && perAd(c)) {
    ads.setPerAd(c.id, false, { from: 'you' });
    return fin(`All ${word(n)} ads run with the same words again:\n> ${now(c.id).copy.primary}`);
  }
  if (/\b(shorten|shorter|tighten|trim|cut)\b[^.?!]*\b(primary text|copy|text|words|caption)\b|\b(primary text|copy|text)\b[^.?!]*\b(shorter|too long)\b/.test(L)) {
    const each = perAd(c);
    if (each) c.ads.forEach((ad) => ads.setCopy(c.id, { primary: shorten(copyOfAd(c, ad).primary) }, ad.id));
    else ads.setCopy(c.id, { primary: shorten(c.copy.primary) });
    const c2 = now(c.id);
    review.open(c.id, { section: 'ads', screen: 'ad' });
    return fin(each ? `Each primary text now fits in the ${LIMITS.reels} characters Reels shows before “more”.` : `Shortened to ${c2.copy.primary.length} characters, so Reels shows all of it:\n> ${c2.copy.primary}`);
  }
  const field = /\bheadline\b/.test(L) ? 'headline' as const : /\bdescription\b/.test(L) ? 'description' as const : /\b(primary text|copy|caption|the text)\b/.test(L) ? 'primary' as const : undefined;
  if (field && (/\b(change|set|make|use|rewrite|write|update|should (?:be|say|read))\b/.test(L) || (!!quoted(a.text) && !/\?\s*$/.test(L)))) {
    const to = quoted(a.text);
    if (!to) { review.open(c.id, { section: 'ads', screen: 'ad' }); await answer(k, `What should the ${field === 'primary' ? 'primary text' : field} say? Type it in quotes, or edit it in the review, which is open.`); return true; }
    const ids = adsSaid(s, c, L, c.ads.map((x) => x.id));
    if (ids.length && perAd(c)) ids.forEach((id) => ads.setCopy(c.id, { [field]: to }, id)); else ads.setCopy(c.id, { [field]: to });
    const lim = field === 'primary' ? LIMITS.primary : field === 'headline' ? LIMITS.headline : LIMITS.description;
    return fin(`The ${field === 'primary' ? 'primary text' : field} is now “${to}”${ids.length && perAd(c) ? ` on ${listOf(ids.map((id) => adName(s, c.ads.find((x) => x.id === id)!)))}` : ` on ${n === 1 ? 'the ad' : `all ${word(n)} ads`}`}.${to.length > lim ? ` It is ${to.length} characters, and ${field === 'primary' ? 'Feed' : 'Meta'} cuts it at about ${lim}.` : ''}`);
  }
  const cta = CTA_WORDS.find(([, re]) => re.test(L))?.[0];
  if (cta && /\b(use|make|change|set|switch|button|cta|call to action)\b/.test(L) && cta === c.copy.cta && !/\?\s*$/.test(L)) { await answer(k, `The button already says “${CTAS[cta]}” on ${n === 1 ? 'the ad' : `all ${word(n)} ads`}.`); return true; }
  if (cta && /\b(use|make|change|set|switch|button|cta|call to action)\b/.test(L) && cta !== c.copy.cta) {
    if (c.adset.where === 'form' && !FORM_CTAS.includes(cta)) { await answer(k, `“${CTAS[cta]}” cannot open an instant form. Meta allows ${listOf(FORM_CTAS.map((x) => `“${CTAS[x]}”`))}.`); return true; }
    ads.setCopy(c.id, { cta });
    return fin(`The button on ${n === 1 ? 'the ad' : `all ${word(n)} ads`} now says “${CTAS[cta]}”.`);
  }
  if (/\b(advantage\+? creative|enhancements?)\b/.test(L) && /\b(turn|switch|on|off|enable|disable|allow)\b/.test(L)) {
    const on = /\b(on|enable|allow)\b/.test(L) && !/\boff\b/.test(L);
    ads.change(c.id, 'enhance', (x) => { x.enhance = on; });
    return fin(on ? 'Advantage+ creative is on: Meta may add music, crop the video per placement and vary the text per person. What runs can differ from the preview.' : 'Advantage+ creative is off: every ad runs exactly as previewed.');
  }
  // which creatives
  const order = c.ads.map((x) => x.id);
  if (DROP_RE.test(L)) {
    const ids = adsSaid(s, c, L, order);
    if (ids.length) {
      if (ids.length >= n) { await answer(k, 'That would leave it with no ad at all.'); return true; }
      const names = ids.map((id) => adName(s, c.ads.find((x) => x.id === id)!));
      ads.exclude(c.id, ids);
      return fin(`Left out ${listOf(names.map((x) => `“${x}”`))}. ${Cap(word(n - ids.length))} ${plural(n - ids.length, 'ad')} now.`);
    }
  }
  if (ADD_RE.test(L)) {
    const lib = folderOf(s, c);
    const rest = lib ? videosIn(s, lib.id).filter((v) => !c.ads.some((x) => x.itemId === v.id)) : [];
    const hit = rest.filter((v) => L.includes(v.name.toLowerCase()) || tokens(v.name).some((t) => new RegExp(`\\b${esc(t)}\\b`).test(L) && !c.ads.some((x) => tokens(adName(s, x)).includes(t))));
    const take = /\b(the rest|all of them|everything|the others)\b/.test(L) ? rest : hit;
    if (take.length) {
      ads.include(c.id, take.map((v) => v.id));
      return fin(`Added ${listOf(take.map((v) => `“${v.name}”`))}. ${Cap(word(now(c.id).ads.length))} ads now.`);
    }
  }
  return false;
}

/** A change was asked for without saying what it should be: that part of the review opens, and AVA asks. */
async function openAt(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const ex = existingOf(s, c);
  const n = c.ads.length;
  const Lq = L.replace(/"[^"]*"/g, ' ');
  if (/\b(change|edit|update|fix|adjust|tweak|different|another|modify|rework|redo|improve|set|pick|choose)\b/.test(L)) {
    const tap = `what a tap opens: ${c.destination.kind === 'form' ? `the form “${destinationText(s, c.destination)}”` : destinationText(s, c.destination)}`;
    const at: [RegExp, Section, 'ad' | 'click' | undefined, string][] = [
      [/\b(headline|primary text|copy|caption|description|the text|the words|wording|button)\b/, 'ads', 'ad', `the words: “${c.copy.primary}”, headline “${c.copy.headline}”, button “${CTAS[c.copy.cta]}”`],
      [/\b(form|questions?)\b/, 'click', 'click', tap],
      [/\b(landing page|website|url|link|destination|click|tap)\b/, 'click', 'click', tap],
      [/\b(audience|target\w*|who sees|countr\w+)\b/, 'adset', undefined, `who sees it: ${audienceText(s, c.adset.audience, c.cfg.special)}`],
      [/\bplacements?\b/, 'adset', undefined, `where it runs: ${placementsText(c.adset.placements)}`],
      [/\b(budget|spend|bid)\b/, 'campaign', undefined, ex ? `the budget, which is ${ex.campaign.cfg.name}’s: ${usd(ex.campaign.cfg.daily)} a day` : `the budget: ${usd(c.cfg.daily)} a day, ${low(bidText(c.cfg))}`],
      [/\b(schedule|start date|end date|dates?)\b/, 'adset', undefined, `the schedule: ${low(scheduleText(c.adset))}`],
      [/\b(creatives?|videos?)\b/, 'ads', 'ad', `the ${word(n)} ${plural(n, 'creative')}`],
      [/\b(objective|goal|campaign|reference|name)\b/, 'campaign', undefined, `the campaign: ${c.cfg.name}`],
    ];
    const hit = at.find(([re]) => re.test(Lq));
    if (hit) {
      own(a, c);
      review.open(c.id, { section: hit[1], screen: hit[2] });
      await answer(k, `The review is open at ${hit[3]}. What should it be? Change it there, or tell me.`);
      return true;
    }
  }
  return false;
}

async function cancel(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const lib = folderOf(getState(), c);
  freezeEarlier(a.thread, c.id, 'A campaign that was prepared and not launched.');
  ads.discard(c.id);
  review.close();
  await answer(k, `Forgotten. Nothing was created on Meta, and the videos are still in ${lib ? folderLink(lib) : 'their folder'}.`);
  return true;
}
/** the campaign as it was before AVA's last change to it, and as that change left it */
const lastEdit = new Map<string, { before: Campaign; after: string }>();
async function undoDraft(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const e = lastEdit.get(c.id);
  if (!e) { await answer(k, 'I have not changed anything on it yet, so there is nothing to take back.'); return true; }
  if (JSON.stringify(c) !== e.after) { await answer(k, 'It was changed by hand after my last change, so I leave it as it is. Tell me what it should be and I set it.'); return true; }
  const was = summaryOf(getState(), c);
  ads.restore(e.before);
  lastEdit.delete(c.id);
  return changed(a, k, now(c.id), was, 'Taken back. It is as it was before my last change.');
}

async function launch(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  if (!c.ads.length) { await answer(k, 'There is no creative in it. Add at least one video from the folder first.'); return true; }
  const paused = PAUSED_RE.test(L);
  const ex = existingOf(s, c);
  const n = c.ads.length;
  const form = c.destination.kind === 'form' ? formOf(s, c.destination.formId) : undefined;
  if (form?.status === 'archived' || (c.destination.kind === 'form' && !form)) { await answer(k, 'The ads have no form to open: the one they pointed to is archived or gone. Choose another in the review, or ask me to write one.', { suggestions: ['Create a new form'] }); return true; }
  own(a, c);
  review.close();
  if (ex) await k.step('search', `Reading the ad set ${ex.set.cfg.name}`, `Read the ad set ${ex.set.cfg.name}`, { ms: jitter(450, 700), detail: `${ex.set.ads.filter((x) => x.status === 'active').length} ads running` });
  else await k.step('edit', 'Creating the campaign and its ad set, switched off', 'Created the campaign and its ad set, switched off', { ms: jitter(700, 1000), detail: c.cfg.name });
  if (form?.isNew) await k.step('edit', `Creating the form ${form.name}`, `Created the form ${form.name} on the Page`, { ms: jitter(500, 800), detail: `${form.questions.length} questions` });
  await k.step('edit', `Uploading ${word(n)} ${plural(n, 'video')} and creating the ${plural(n, 'ad')}`, `Uploaded ${word(n)} ${plural(n, 'video')} and created ${word(n)} ${plural(n, 'ad')}`, { ms: jitter(900, 1300), detail: 'Each one switched off' });
  await k.step('search', 'Checking each ad against Meta’s rules', 'Checked each ad against Meta’s rules', { ms: jitter(600, 900), detail: 'Nothing to fix' });
  // a campaign that was paused comes back on with the ads launched into it (said on the card before the launch)
  const off = !!ex && ex.campaign.status !== 'active';
  const had = ex ? ex.set.ads.length : 0;
  if (!paused) await k.step('edit', 'Switching it on', ex ? (off ? 'Switched the campaign and the new ads on' : 'Switched the new ads on') : 'Switched it on', { ms: jitter(400, 650) });
  k.alive();
  if (!ads.launch(c.id, { paused })) return false;
  const c2 = now(c.id);
  const daily = ex ? ex.campaign.cfg.daily : c2.cfg.daily;
  const where = c2.adset.start ? ` It is scheduled for ${dayName(c2.adset.start)}.` : '';
  await k.say(paused
    ? `Created on Meta and left switched off: ${ex ? `${word(n)} ${plural(n, 'ad')} in **${ex.campaign.cfg.name}**${off ? ', which stays paused' : ''}` : `**${c2.cfg.name}**, with its ad set and ${word(n)} ${plural(n, 'ad')}`}. Nothing is spent until it is switched on. You can look at it in Ads Manager first, or say “switch it on”.`
    : ex && off ? `Added, and **${ex.campaign.cfg.name}** is switched back on: the ${word(n)} new ${plural(n, 'ad')} and the ${word(had)} it already had share its ${usd(daily)} a day. Meta reviews new ads first, usually within a day, and the ad set learns again for a few days.`
    : ex ? `Added. The ${word(n)} new ${plural(n, 'ad')} are in **${ex.campaign.cfg.name}** and share its ${usd(daily)} a day. Meta reviews new ads first, usually within a day, and the ad set learns again for a few days.`
      : `Launched: **${c2.cfg.name}**, ${usd(daily)} a day.${where} Meta reviews new ads first, usually within a day. I read the results every morning; when something should change, it is written on the campaign with one button, and nothing changes without your yes.`);
  card(a, k, c.id, was);
  k.finish({ suggestions: !paused && c2.cfg.objective === 'leads' ? ['Where do the leads go?'] : [] });
  return true;
}

/* ---------- once it runs ---------- */
function analysis(s: State, c: Campaign): string {
  const st = standings(s, c).filter((x) => x.n.spend > 0);
  const t = totalOf(s, c);
  const cost = costOf(t);
  const o = OBJECTIVES[c.cfg.objective];
  const target = targetCost(s, c);
  const best = st.find((x) => x.verdict === 'winning') ?? st.find((x) => x.cost !== null);
  const learn = learningOf(s, c);
  const top = [...st].sort((x, y) => y.share - x.share)[0];
  const lines = [
    `${dayText(c)}: ${usd(t.spend)} spent, ${resultsText(c.cfg.objective, t.results)}${cost !== null ? ` at ${usd2(cost)}` : ''}. ${cost !== null ? `The reference pays ${usd2(target)}, so this is ${cost <= target ? `${pct(1 - cost / target)} cheaper` : `${pct(cost / target - 1)} more expensive`} so far. ` : ''}${tellsQuality(s, c) && t.results >= 5 ? `${t.qualified} of them are marked qualified in ${s.adAccount?.crm?.name} (a lead takes about two days to be marked).` : ''}`,
    `The ad set is ${learn.done ? 'out of learning' : `still learning: ${learn.got} of about ${LEARN} ${o.many} in the last 7 days`}.${c.adset.delivery === 'meta' && top && st.length > 1 ? ` Meta is putting ${pct(top.share)} of the budget on “${top.name}”.` : ''}`,
    best && best.cost !== null ? `“${best.name}” is ${best.verdict === 'winning' ? 'ahead' : 'the cheapest'} at ${usd2(best.cost)} a ${o.one}: ${low(best.why)}.` : '',
  ];
  return lines.filter(Boolean).join('\n\n');
}
async function status(a: AdsAsk, k: AdsKit, c: Campaign, act: boolean, lead = ''): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  own(a, c);
  const st = stateOf(c);
  await k.step('search', 'Reading today’s results', 'Read today’s results', { ms: jitter(600, 900), detail: nameOf(s, c) });
  if (st === 'draft') return again(a, k, c);
  if (st === 'review') return changed(a, k, c, was, 'It is launched and Meta is still reviewing the ads. They usually start within a day, and the first numbers come with the first full day.');
  const { p, wait } = propose(s, c);
  const text = `${lead}${analysis(s, c)}\n\n${st === 'paused' ? 'It is paused: nothing is being spent.' : p ? `What I would do today: ${low(p.text)}` : wait ?? ''}`;
  // the card under the answer carries Apply; what it cannot say is why an ad is weak
  const weak = standings(s, c).find((x) => x.verdict === 'weak' && !x.off && x.n.spend > 0);
  return changed(a, k, c, was, text.trim(), p ? (weak ? [`Why is “${weak.name}” weak?`] : []) : []);
}
async function apply(a: AdsAsk, k: AdsKit, c: Campaign, lead = ''): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const { p, wait } = propose(s, c);
  if (!p) { await answer(k, wait ?? 'There is nothing waiting to be applied.'); return true; }
  own(a, c);
  await k.step('edit', p.kind === 'raise' ? 'Changing the budget' : 'Turning the ads off', p.kind === 'raise' ? 'Changed the budget' : p.all ? 'Paused the campaign' : `Turned off ${word(p.stop.length)} ${plural(p.stop.length, 'ad')}`, { ms: jitter(500, 800) });
  ads.apply(c.id, p);
  return changed(a, k, now(c.id), was, `${lead ? `${lead}\n\n` : ''}${done(p)} It takes effect from tomorrow, and you can undo it until then.`);
}
async function undo(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  const text = ads.undo(c.id);
  if (!text) { await answer(k, 'There is nothing to undo: the last change already shows in today’s results.'); return true; }
  return changed(a, k, now(c.id), was, 'Undone. It is as it was before the change.');
}
async function stopOne(a: AdsAsk, k: AdsKit, c: Campaign, ids: string[]): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const rows = standings(s, c);
  const on = rows.filter((x) => ids.includes(x.ad.id) && !x.off);
  if (!on.length) { await answer(k, `${ids.length === 1 ? `“${adName(s, c.ads.find((x) => x.id === ids[0])!)}” is` : 'They are'} switched off already.`); return true; }
  if (on.length >= rows.filter((x) => !x.off).length) {
    await answer(k, `${on.length === 1 ? 'That is the last ad' : 'Those are the last ads'} running, so turning ${on.length === 1 ? 'it' : 'them'} off stops the campaign. Pause the campaign instead?`, { suggestions: ['Pause the campaign'] });
    return true;
  }
  ads.stopAd(c.id, on.map((x) => x.ad.id));
  return changed(a, k, now(c.id), was, `Turned off ${listOf(on.map((x) => `“${x.name}”`))} from tomorrow. Meta gives ${on.length === 1 ? 'its' : 'their'} share to the others; the budget stays ${usd(dailyNow(now(c.id)))} a day.`);
}
async function startOne(a: AdsAsk, k: AdsKit, c: Campaign, ids: string[]): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const off = standings(s, c).filter((x) => ids.includes(x.ad.id) && x.off);
  if (!off.length) { await answer(k, `${ids.length === 1 ? `“${adName(s, c.ads.find((x) => x.id === ids[0])!)}” is` : 'They are'} running already.`); return true; }
  ads.startAd(c.id, off.map((x) => x.ad.id));
  return changed(a, k, now(c.id), was, `Turned ${listOf(off.map((x) => `“${x.name}”`))} back on from tomorrow. ${off.length === 1 ? 'It shares' : 'They share'} the ${usd(dailyNow(now(c.id)))} a day with the others again.`);
}
/** "kill the weak ones", "scale the winners": an order to do what the numbers say */
async function act(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  if (c.status !== 'live') return status(a, k, c, false);
  const { p } = propose(s, c);
  const stop = WEAK_RE.test(L) && /\b(kill|cut|stop|pause|turn off|switch off|drop|remove|axe|ditch|get rid of|disable|end)\b/.test(L);
  const scale = /\bscale\b|\bdouble down\b|\bback the winners?\b|\bmove (?:the )?(?:money|budget)\b/.test(L);
  if (!p) return status(a, k, c, false, stop || scale ? 'I changed nothing. ' : '');
  // said plainly, and it is what today's numbers ask for: done, and it can be undone until tomorrow
  if ((p.kind === 'stop' && stop) || (p.kind === 'raise' && scale && !stop)) return apply(a, k, c, analysis(s, c));
  if (p.kind === 'stop' && scale) return status(a, k, c, false, 'Before more budget, one thing is costing money. ');
  if (p.kind === 'raise' && stop) return status(a, k, c, false, 'No ad is failing, so there is nothing to turn off. ');
  return status(a, k, c, false);
}
/** a standing rule was asked for: what AVA does every morning instead, and how to let it act alone */
async function rule(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const cap = capOf(s) || DEFAULT_CAP;
  const o = OBJECTIVES[c.cfg.objective];
  await answer(k, `I do not keep a rule written that way, and Meta’s own rules cannot pause on a cost condition. What I do every morning covers it: an ad that has spent ${usd(2 * targetCost(s, c))} (twice what a ${o.one} should cost) without earning it gets turned off, and the budget goes up 20% at a time once the ad set has left learning and a ${o.one} costs no more than the reference. ${c.auto ? `I am already making those changes myself, up to ${usd(cap)} a day.` : 'Each change waits here for your yes. Say “manage it for me” and I make them myself.'}`, { suggestions: c.auto || c.status !== 'live' ? [] : ['Manage it for me'] });
  return true;
}
/** A change to something Meta does not let a running ad change in place: the honest answer, and what works. */
async function liveEdit(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  if (!/\b(change|edit|rewrite|update|fix|set|make|use|add|remove|switch|swap|replace|new|different|another|shorten|shorter|longer|rename|call|target|exclude|include|only|also|try|test|narrow|widen|expand)\b/.test(L)) return false;
  const ex = existingOf(s, c);
  const n = c.ads.length;
  const words = /\b(headline|primary text|copy|caption|description|the text|the words|wording|button)\b/.test(L);
  const form = /\b(form|questions?)\b/.test(L);
  const who = /\b(audience|target\w*|countr\w+|ages?|aged|women|men|people in|placements?|reels|stories|feed)\b/.test(L);
  const where = /\b(landing page|website|url|link|destination)\b/.test(L);
  const more = /\b(add|include)\b[^.?!]*\b(videos?|creatives?|ads?)\b|\bnew (?:videos?|creatives?)\b/.test(L);
  const when = /\b(end date|schedule|until|end it on|stop it on)\b/.test(L);
  if (!words && !form && !who && !where && !more && !when) return false;
  const lib = folderOf(s, c);
  const fresh2 = lib ? videosIn(s, lib.id).filter((v) => !c.ads.some((x) => x.itemId === v.id)) : [];
  const text = words ? `The words of an ad that is running cannot be edited in place: on Meta a changed ad is a new ad. It goes through review again, loses its likes and comments, and the ad set starts learning over. With ${word(n)} ads being compared it would also spoil the comparison, because the words are the same on all of them on purpose.\n\nWhat I would do: let this run to a result, then test the new words as a campaign of their own with the winning video. If the words are wrong and cannot stay, pause it and say what they should be; I prepare it again.`
    : form ? `The form cannot be swapped under ads that are running: each ad is tied to its form, and a published form cannot be edited on Meta, only copied. Changing it means new ads, a new review and learning again.\n\nLeads keep arriving through “${c.destination.kind === 'form' ? destinationText(s, c.destination) : 'the website'}” meanwhile. If the form is asking the wrong thing, pause the campaign and tell me what it should ask; I prepare it again with a new form.`
      : who ? `The audience and the placements belong to the ad set${ex ? ` “${ex.set.cfg.name}”` : ''}, and changing them on a running one is what Meta calls a significant edit: delivery starts learning again, and the days so far stop being comparable with the days after.\n\nIt runs with ${audienceText(s, c.adset.audience, c.cfg.special)}, in ${placementsText(c.adset.placements)}. To try another audience without losing this test, I would run it as a second campaign once this one has a winner.`
        : where ? `Where a tap leads is part of each ad, so changing it means new ads, a new review and learning again. It leads to ${c.destination.kind === 'form' ? `the form “${destinationText(s, c.destination)}”` : destinationText(s, c.destination)} now. If that is wrong, pause the campaign and tell me where it should lead; I prepare it again.`
          : more ? `${fresh2.length ? `${Cap(word(fresh2.length))} ${plural(fresh2.length, 'video')} in ${lib?.name} ${fresh2.length === 1 ? 'is' : 'are'} not in the campaign: ${listOf(fresh2.slice(0, 4).map((v) => `“${v.name}”`))}. ` : ''}Adding ads to an ad set that is running sends it back into learning, and Meta tends to keep spending on the ads it already knows, so new ones rarely get a fair share.\n\nNew videos do better as a test of their own: put them in a folder and say “publish these”, with this campaign as the reference.`
            : `The schedule belongs to the ad set. It ${c.adset.end ? `ends ${dayName(c.adset.end)}` : 'has no end date: it runs until you pause it'}, and I can pause it for you on any day you say.`;
  await answer(k, text, { suggestions: c.status === 'live' && (words || form || where) ? ['Pause the campaign'] : [] });
  return true;
}
async function pause(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  ads.pause(c.id);
  return changed(a, k, now(c.id), was, `Paused. ${existingOf(getState(), c) ? 'The ads added here stop spending from tomorrow; the rest of that campaign goes on.' : 'Nothing is spent from tomorrow.'} Everything is kept, and it can go on as it was.`);
}
async function resume(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const was = summaryOf(getState(), c);
  const first = !!c.createdPaused;
  const ex = existingOf(getState(), c);
  const woke = ex && ex.campaign.status === 'paused' ? `, and **${ex.campaign.cfg.name}** with it (it was paused)` : '';
  ads.resume(c.id);
  return changed(a, k, now(c.id), was, first ? `Switched on${woke}. Meta reviews the ads first, usually within a day, and then it spends up to ${usd(dailyNow(now(c.id)))} a day.` : `Back on at ${usd(dailyNow(now(c.id)))} a day. After a pause the ad set usually learns again for a few days.`);
}
async function budget(a: AdsAsk, k: AdsKit, c: Campaign, to: number, L: string): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const ex = existingOf(s, c);
  if (ex) { await answer(k, `The budget is **${ex.campaign.cfg.name}**’s: ${usd(ex.campaign.cfg.daily)} a day, shared with the ads that were already in it. I only change the budget of campaigns launched from here, so that one stays as it is.`); return true; }
  const paused = c.status === 'paused';
  const nowDaily = paused ? c.cfg.daily : dailyNow(c);
  const next = Math.max(5, Math.round(to));
  if (next === Math.round(nowDaily)) { await answer(k, `It is ${usd(nowDaily)} a day already.`); return true; }
  ads.setDaily(c.id, next);
  const jump = nowDaily ? next / nowDaily - 1 : 0;
  const stepped = moneyIn(L) === undefined && bareAmount(L) === undefined;
  const cap = capOf(s);
  return changed(a, k, now(c.id), was, `${paused ? `The budget will be ${usd(next)} a day when it is switched back on (it was ${usd(nowDaily)}).` : `The budget is ${usd(next)} a day from tomorrow (it was ${usd(nowDaily)}).`}${stepped && Math.abs(jump) <= 0.25 ? ` That is ${pct(Math.abs(jump))} ${jump > 0 ? 'more' : 'less'}, a step small enough not to disturb Meta’s learning.` : ''}${jump > 0.25 ? ` That is ${pct(jump)} more in one step: Meta treats a jump this size as a significant edit, so the ad set learns again for a few days. Steps of about 20% avoid that.` : ''}${jump < -0.25 ? ' A cut this size also sends the ad set back into learning.' : ''}${c.auto && cap && next > cap ? ` It is above the ${usd(cap)} a day I go to by myself, so from here I leave the budget to you.` : ''} You can undo it until tomorrow.`);
}
async function auto(a: AdsAsk, k: AdsKit, c: Campaign, on: boolean): Promise<boolean> {
  const was = summaryOf(getState(), c);
  if (c.status === 'draft') { await answer(k, 'It is not launched yet. Once it runs, say “manage it for me” and I make each morning’s change myself.'); return true; }
  ads.setAuto(c.id, on);
  const cap = capOf(getState()) || DEFAULT_CAP;
  const daily = dailyNow(now(c.id)) || c.cfg.daily;
  return changed(a, k, now(c.id), was, on
    ? `I will manage it: each morning I make the one change the results ask for (turn off what is failing, raise the budget 20% at a time once it has left learning) and write here what I did. By myself I never take the budget above ${usd(cap)} a day${daily >= cap ? `, and this campaign is at ${usd(daily)} already, so raises will wait for your yes` : ''}; I never touch the audience or the form, and you can undo a change until the next day.`
    : 'I will ask first again: changes wait here for your yes.', on && daily >= cap ? [`Set the limit to ${usd(CAPS.find((x) => x > daily) ?? daily * 2)} a day`] : []);
}
async function why(a: AdsAsk, k: AdsKit, c: Campaign, adId: string): Promise<boolean> {
  const s = getState();
  const x = standings(s, c).find((r) => r.ad.id === adId);
  if (!x) return false;
  const o = OBJECTIVES[c.cfg.objective];
  await answer(k, `“${x.name}” is ${low(VERDICT[x.verdict])}${x.off ? ' and switched off' : ''}: ${low(x.why)}. It has spent ${usd(x.n.spend)} for ${resultsText(c.cfg.objective, x.n.results)}${x.cost !== null ? ` (${usd2(x.cost)} a ${o.one})` : ''}. Of the people it was shown to, ${pct(x.hook)} watched past three seconds, ${pct(x.hold)} watched to the end and ${pct1(x.ctr)} tapped.${tellsQuality(s, c) && x.n.results >= 3 ? ` ${x.n.qualified} of its ${o.many} are qualified so far.` : ''}`);
  return true;
}
async function leads(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const s = getState();
  const t = totalOf(s, c);
  const crm = s.adAccount?.crm;
  if (c.cfg.objective !== 'leads') { await answer(k, `This campaign counts ${OBJECTIVES[c.cfg.objective].many}, not leads.`); return true; }
  const f = c.destination.kind === 'form' ? formOf(s, c.destination.formId) : undefined;
  const st = standings(s, c).filter((x) => x.n.results >= 3).sort((x, y) => y.n.qualified / y.n.results - x.n.qualified / x.n.results);
  await answer(k, `${resultsText('leads', t.results)} so far${f ? `, through the form “${f.name}”` : ''}. ${crm ? `Each one reaches ${crm.name} within a minute, with the ad it came from. ${t.qualified} have reached “${crm.stage}” (${t.results ? pct(t.qualified / t.results) : '0%'}); a lead takes about two days to be marked, so the last two days are not in that yet.${st[0] ? ` The best leads come from “${st[0].name}”: ${pct(st[0].n.qualified / st[0].n.results)} qualified.` : ''}` : 'No CRM is connected, so they wait on Meta for 90 days. I can export them as a file.'} I do not show names or phone numbers here: they stay in ${crm?.name ?? 'Meta'}.`);
  return true;
}
/** What AVA may change by itself. It bounds only that: what the person launches, applies or types is theirs. */
async function limit(a: AdsAsk, k: AdsKit, c: Campaign | undefined, L: string): Promise<boolean> {
  const s = getState();
  if (!isConnected(s, 'meta') || !s.adAccount) return notConnected(k);
  const cap = capOf(s) || DEFAULT_CAP;
  const m = moneyIn(L) ?? bareAmount(L);
  const more = /\b(raise|increase|lift|higher|bigger|up|more)\b/.test(L), less = /\b(lower|reduce|decrease|smaller|less|down)\b/.test(L);
  const sets = /\b(set|make|change|raise|increase|lift|lower|reduce|put|allow|let|can spend|may spend|up to)\b/.test(L) || /^(?:the |my |your )?limit (?:of |to |is |at |= ?)?\$?\d/.test(L.trim());
  const mine = `What you launch, apply or type yourself is your own decision and is never held to it.`;
  if (m !== undefined && sets && !/\?\s*$/.test(L)) {
    const to = Math.max(5, Math.round(m));
    ads.allow(to);
    const held = c && c.status === 'live' ? propose(getState(), c).p : undefined;
    await answer(k, `Done. By myself I now change budgets up to ${usd(to)} a day in total (it was ${usd(cap)}). ${mine}${held?.kind === 'raise' && c?.auto ? ` That makes room for the raise to ${usd(held.to)} I was holding: it goes in with tomorrow’s change.` : ''}`);
    return true;
  }
  if (/\b(no|remove|without|unlimited|lift the)\b/.test(L) && !/\?\s*$/.test(L)) {
    const top = CAPS[CAPS.length - 1];
    await answer(k, `I keep a limit on what I change by myself, so a mistake of mine can only cost so much. The highest it goes is ${usd(top)} a day. Set it to that?`, { suggestions: [`Set the limit to ${usd(top)} a day`] });
    return true;
  }
  if ((more || less) && !/\?\s*$/.test(L)) {
    const steps = more ? CAPS.filter((x) => x > cap) : CAPS.filter((x) => x < cap).reverse();
    if (!steps.length) { await answer(k, `It is ${usd(cap)} a day, the ${more ? 'highest' : 'lowest'} step there is. Name a figure and I set it to that.`); return true; }
    await answer(k, `It is ${usd(cap)} a day now. To how much a day should the limit go?`, { suggestions: steps.slice(0, 3).map((x) => `Set the limit to ${usd(x)} a day`) });
    return true;
  }
  const uses = c && c.status !== 'draft' ? ` ${nameOf(s, c)} runs at ${usd(dailyNow(c) || c.cfg.daily)} a day.` : '';
  await answer(k, `${mayManage(s) ? `By myself I change budgets up to ${usd(cap)} a day in total: that is how far “Manage it for me” goes.` : 'So far I only read the ad account. Launching a campaign from here lets me create it.'} ${mine}${uses}`, { suggestions: CAPS.filter((x) => x > cap).slice(0, 2).map((x) => `Set the limit to ${usd(x)} a day`) });
  return true;
}
async function learn(a: AdsAsk, k: AdsKit, c: Campaign): Promise<boolean> {
  const text = keepLesson(c.id);
  await answer(k, text ? `Saved to what the organization knows, so the next brief starts from it:\n> ${text}` : 'No ad has come out ahead yet, so there is nothing worth keeping.', text ? { link: { label: 'Open Context', to: '/context' } } : {});
  return true;
}
/** DEMO ONLY: the sample account moves on */
async function day(a: AdsAsk, k: AdsKit, c: Campaign, L: string): Promise<boolean> {
  const s = getState();
  const was = summaryOf(s, c);
  const m = DAY_RE.exec(L);
  const to = m?.[1] ?? m?.[2] ? startOf(c) + Number(m?.[1] ?? m?.[2]) : /\bweek\b/.test(L) ? c.day + 7 : undefined;
  if (c.status === 'paused') { await answer(k, 'It is paused, so another day changes nothing. Say “switch it on” first.'); return true; }
  const out = advance(c.id, to, true);
  const c2 = now(c.id);
  const { p, wait } = propose(getState(), c2);
  const did = out.applied.length ? `\n\nI made ${out.applied.length === 1 ? 'one change' : `${word(out.applied.length)} changes`} on the way: ${out.applied.map((t) => done({ kind: 'stop', stop: [], text: t })).join(' ')}` : '';
  return changed(a, k, c2, was, `${analysis(getState(), c2)}${did}\n\n${p ? `What I would do today: ${low(p.text)}` : wait ?? ''}\n\nThe sample account moved on to day ${c2.day - startOf(c2)}.`.trim());
}

/* ---------- from a product: the creatives are made first ---------- */
interface Clip { name: string; about: string; video: string; img: string; duration: number }
const FX = '/media/fx';
const clip = (n: string, name: string, about: string): Clip => ({ name, about, video: `${FX}/${n}.mp4`, img: `${FX}/${n}.jpg`, duration: 3.8 });
const MADE: Clip[] = [
  clip('kinetic_captions', 'Question first', 'Opens on a question, said to camera.'),
  clip('photo_collage', 'The month, counted', 'One month of small moments, counted on screen.'),
  clip('headline_match_ugc', 'Sound off', 'The whole story in captions, no voice needed.'),
  clip('before_after', 'Before and after', 'The same week twice, split down the middle.'),
  clip('clone_chorus', 'Three at once', 'The product shown three ways at once.'),
  clip('comic_panel', 'The comic', 'The key line drawn as a comic panel.'),
];
async function make(a: AdsAsk, k: AdsKit, L: string): Promise<boolean> {
  let s = getState();
  if (!isConnected(s, 'meta') || !s.adAccount) return notConnected(k);
  const products = sel.library(s, 'product');
  const product = a.refs.find((r) => r.kind === 'product') ?? products.filter((p) => L.includes(p.name.toLowerCase())).sort((x, y) => y.name.length - x.name.length)[0];
  if (!product) {
    await answer(k, products.length ? `For which product? I read it from the Library and make the creatives from what it says: ${listOf(products.slice(0, 4).map((p) => p.name))}.` : 'For which product? Add it to the Library, or describe it here, and I make the creatives from that.', {
      suggestions: products.slice(0, 2).map((p) => `Make Meta ads for ${p.name} and launch them`),
    });
    return true;
  }
  const asked = new RegExp(`\\b(${WORDS.slice(2, 7).join('|')}|[2-6])\\b`).exec(L)?.[1];
  const n = Math.max(2, Math.min(6, asked ? toNum(asked) : 4));
  const clips = MADE.slice(0, n);
  if (!a.refs.includes(product)) await k.step('library', `Reading product: ${product.name}`, `Read product: ${product.name}`, { ms: jitter(450, 750) });
  const best = rankCampaigns(s, { productId: product.id }).ranked[0];
  await k.step('search', 'Reading what your best ads share', best ? `Read the ads of ${best.name}` : 'Read the ad account', { ms: jitter(650, 950), detail: 'A face or a question in the first second' });
  await k.step('think', `Writing ${word(n)} ways to open it`, `Wrote ${word(n)} ways to open it`, { ms: jitter(700, 1000), detail: clips.map((c) => c.name).join(' · ') });
  await k.step('generate', `Making ${word(n)} creatives`, `Made ${word(n)} creatives`, {
    detail: 'Muse Video 2 · 9:16',
    work: async (set) => {
      const media: string[] = [];
      for (const c of clips) { await k.wait(jitter(700, 1000)); media.push(c.img); set({ media: [...media] }); }
      await k.wait(350);
      return { media };
    },
  });
  k.alive();
  s = getState();
  const base = `${product.name} ads`;
  const taken = new Set(s.libraries.filter((l) => l.workspaceId === s.workspaceId).map((l) => l.name));
  const dated = `${base}, ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  let name = taken.has(base) ? dated : base;
  for (let i = 2; taken.has(name); i++) name = `${dated} (${i})`;
  const sectionId = s.spaceSections?.[`${s.workspaceId}:team`]?.find((x) => /production|work|ads/i.test(x.title))?.id;
  const libId = actions.createLibrary(name, `${Cap(word(n))} ways to open the ${product.name} ad.`, sectionId ? { sectionId } : undefined);
  const secId = actions.addSection(libId, { kind: 'custom', title: 'Creatives', x: 0, y: 0, w: 1000, h: 620 });
  const ids = clips.map((c) => actions.addLibraryItem({ kind: 'file', name: c.name, description: c.about, images: [c.img], video: c.video, tags: ['ad', 'made by AVA'], libraryId: libId, sectionId: secId, by: 'ava', file: { type: 'video', ext: 'mp4', duration: c.duration } }));
  const lib = sel.libraryById(getState(), libId)!;
  await k.step('library', 'Keeping them in a new folder', `Kept them in ${name}`, { ms: jitter(450, 700) });
  k.alive();
  const start = startSaid(getState(), L, product.id);
  const id = ads.draft({ libraryId: libId, itemIds: ids, talkId: a.talk?.id, said: `${a.text} ${product.name}`, referenceId: start?.ref?.id, how: start?.how, ranking: start?.ranking, fresh: start?.fresh, daily: dailyIn(L), delivery: EVEN_RE.test(L) || /\btest\b/.test(L) ? 'even' : undefined });
  if (!id) return false;
  const c = now(id);
  own(a, c);
  nameTalk(a, lib);
  if (a.talk) actions.talkConnect(a.talk.id, { kind: 'thing', id: product.id });
  await k.step('edit', 'Preparing the campaign', 'Prepared the campaign', { ms: jitter(450, 700), detail: 'Nothing is created on Meta yet' });
  const s2 = getState();
  await k.say([`${Cap(word(n))} creatives for **${product.name}**, each opening a different way. They are in ${folderLink(lib)}.`, rankingLine(s2, c), preparedLine(s2, c), 'These are sample clips: Muse Video 2 is not connected in this prototype.'].filter(Boolean).join('\n\n'));
  card(a, k, id, '');
  k.finish({ suggestions: suggestionsFor(s2, c) });
  return true;
}

/** what a conversation offers first, by where it is asked */
export function adStarter(s: State, place?: Place): string | null {
  if (s.viewer.role !== 'studio' || !isConnected(s, 'meta')) return null;
  if (place?.kind === 'library') {
    const c = campaignOf(s, place.id);
    if (c) { const st = stateOf(c); return st === 'draft' ? 'Show me the campaign you prepared' : 'Analyze these creatives and scale the winners'; }
    const n = videosIn(s, place.id).length;
    return n >= 1 ? `Publish ${n === 1 ? 'this video' : `these ${word(n)} videos`} as ads on Meta` : null;
  }
  if (place) return null;
  const product = sel.library(s, 'product')[0];
  return product ? `Make Meta ads for ${product.name} and launch them` : null;
}
export type { Proposal };
