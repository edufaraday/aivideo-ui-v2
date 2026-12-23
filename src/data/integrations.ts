/* What an organization can connect, and what each connection gives.

   A connection is made once, for the organization (State.connections). From then on every folder and project can
   draw on it, and anything that needs its data (a widget, a line of context, an answer of AVA's) asks here first:
   what is not connected is never shown as if it were. In this prototype connecting is a press (there is no
   backend): the account names and every number that follows are samples. */
import type { IntegrationId, State } from './types';
import type { MetricId } from './metrics';
import { METRICS } from './metrics';

export interface Integration {
  id: IntegrationId;
  name: string;
  /** what kind of source it is, in a word */
  kind: 'Ads' | 'Channels' | 'Messages' | 'Files' | 'Code';
  /** what AVA knows once it is connected, in a line */
  gives: string;
  /** what is read, as short nouns */
  reads: string[];
  /** the account the demo offers */
  account: string;
  /** the places it reads, each one can be switched off */
  channels?: string[];
  /** what one of its places is called */
  place: string;
}

export const INTEGRATIONS: Integration[] = [
  { id: 'discord', name: 'Discord', kind: 'Messages', gives: 'Client feedback and creative direction from your servers, kept with the project it is about', reads: ['Channels you choose', 'Threads and replies', 'Files and links shared'], account: 'Studio server', place: 'channel', channels: ['#client-feedback', '#dailies', '#creative-direction', '#announcements'] },
  { id: 'slack', name: 'Slack', kind: 'Messages', gives: 'Decisions the team makes in channels, so they are not made twice', reads: ['Channels you choose', 'Threads about a project'], account: 'Studio workspace', place: 'channel', channels: ['#client-feedback', '#edits', '#approvals', '#general'] },
  { id: 'meta', name: 'Meta Ads', kind: 'Ads', gives: 'How each video does as an ad: spend, results, the frames people stop on', reads: ['Spend and results per ad', 'Creative performance', 'Audiences'], account: 'Greenlight on Meta', place: 'ad account', channels: ['Main ad account', 'Family Hub launch'] },
  { id: 'tiktok', name: 'TikTok Ads', kind: 'Ads', gives: 'Spend and results of the videos that run on TikTok', reads: ['Spend and results per ad', 'Hook and hold rates'], account: 'Business center', place: 'ad account', channels: ['Greenlight ads'] },
  { id: 'youtube', name: 'YouTube', kind: 'Channels', gives: 'What happens after a video is published: views, retention, comments', reads: ['Views and watch time', 'Retention per video', 'Public comments'], account: 'Brand channel', place: 'channel', channels: ['Greenlight'] },
  { id: 'whatsapp', name: 'WhatsApp', kind: 'Messages', gives: 'What clients say outside the review link, kept with the project it is about', reads: ['Messages from client groups', 'Voice notes, transcribed', 'Files sent in chat'], account: 'Studio number', place: 'group', channels: ['Greenlight × Studio', 'Family Hub review'] },
  { id: 'drive', name: 'Google Drive', kind: 'Files', gives: 'Briefs, scripts and brand documents, read where they already live', reads: ['Folders you choose', 'Docs, Sheets and PDFs'], account: 'Shared drive', place: 'folder', channels: ['Briefs', 'Brand'] },
  { id: 'notion', name: 'Notion', kind: 'Files', gives: 'Guidelines, calendars and briefs kept in your workspace', reads: ['Pages you choose', 'Databases'], account: 'Team workspace', place: 'page', channels: ['Guidelines', 'Content calendar'] },
  { id: 'github', name: 'GitHub', kind: 'Code', gives: 'The product itself: what shipped, what is coming, how it really works', reads: ['Repositories you choose', 'Releases and changelogs', 'README and docs'], account: 'greenlight', place: 'repository', channels: ['greenlight/app', 'greenlight/web'] },
];
export const integration = (id: IntegrationId) => INTEGRATIONS.find((i) => i.id === id)!;

export const isConnected = (s: State, id: IntegrationId) => (s.connections ?? []).some((c) => c.id === id);
/** connected for the organization and not switched off at this level (`key`: a project's or a folder's id) */
export const isOnAt = (s: State, id: IntegrationId, key?: string | null) => isConnected(s, id) && !(key && s.context?.[key]?.off?.includes(`int:${id}`));

/** the connection a number comes from; null for what the product knows by itself */
export function metricNeeds(id: MetricId): IntegrationId | null {
  return METRICS[id].group === 'Ad account' ? 'meta' : null;
}
/** the connections a set of numbers is waiting for */
export function missingFor(s: State, ids: (MetricId | undefined)[]): IntegrationId[] {
  const need = new Set<IntegrationId>();
  ids.forEach((m) => { const n = m ? metricNeeds(m) : null; if (n && !isConnected(s, n)) need.add(n); });
  return [...need];
}

/* ---------- what a place holds, read where it is used ----------
   The console can point at one place of a connection ("#client-feedback", an ad account) and AVA reads it there.
   These are the samples behind that: the last things said in a channel, and how the ads are doing. */
export const sourceId = (id: IntegrationId, place: string) => `${id}:${place}`;
export function sourceOf(refId: string): { id: IntegrationId; place: string } | null {
  const at = refId.indexOf(':');
  const id = refId.slice(0, at) as IntegrationId;
  return at > 0 && INTEGRATIONS.some((i) => i.id === id) ? { id, place: refId.slice(at + 1) } : null;
}
/** the places of a connection that are read (not switched off) */
export function placesOf(s: State, id: IntegrationId): string[] {
  const off = new Set(s.context?.[`org:${s.workspaceId}`]?.off ?? []);
  return (integration(id).channels ?? []).filter((ch) => !off.has(`ch:${id}:${ch}`));
}
export const isMessages = (id: IntegrationId) => integration(id).kind === 'Messages';
export const isAds = (id: IntegrationId) => integration(id).kind === 'Ads';

export interface FeedMessage { id: string; who: string; minutesAgo: number; text: string; projectId?: string; t?: number }
/* What clients wrote in the channel and never put on the render: the corrections AVA can fetch and apply. */
const FEEDBACK: FeedMessage[] = [
  { id: 'fm1', who: 'laura', minutesAgo: 38, text: 'Can the title card at 0:03 hold half a second longer? It is gone before I finish reading it.', projectId: 'prj_money_lesson', t: 3 },
  { id: 'fm2', who: 'mark', minutesAgo: 52, text: '0:31: say “each month”, not “monthly fee”. Same wording as in the app.', projectId: 'prj_money_lesson', t: 31 },
  { id: 'fm3', who: 'maya', minutesAgo: 95, text: 'The end card needs the App Store badge next to the logo, like the Spend smarter ad has.', projectId: 'prj_money_lesson', t: 71 },
  { id: 'fm4', who: 'laura', minutesAgo: 140, text: 'Love the pie. Can the last slice come in a beat later, so the narrator lands first?', projectId: 'prj_money_lesson', t: 68 },
];
const SAID: Record<string, [string, string][]> = {
  '#edits': [['marco', 'v3 of the money lesson is rendering, 74 seconds. Trimming four more.'], ['ana', 'New end card is in the Library, the one with the wider clear space.'], ['sofia', 'Hold the UGC cut until Maya signs off the hook.']],
  '#approvals': [['mark', 'Claim “save up to $40 a month” is approved as written. Not “save 40%”.'], ['laura', 'Fixed costs lesson: approved once the pie is recoloured.'], ['sofia', 'Family Hub teaser goes out Thursday if legal is done by noon.']],
  '#general': [['eduardo', 'Brand book 2026 is in the organization context now.'], ['ana', 'Reminder: captions stay above the lower third on every vertical.']],
  '#dailies': [['marco', 'Kitchen interview, take two is the keeper.'], ['ana', 'Three options for the opening frame are on the Canvas.']],
  '#creative-direction': [['laura', 'Warmer, slower, less like an ad. Think a friend explaining it.'], ['maya', 'Open on the question, not on the logo.']],
  '#announcements': [['laura', 'Spring savings launches on the 14th.']],
};
/** the last things said in a place, newest first */
export function feed(id: IntegrationId, place: string): FeedMessage[] {
  if (place === '#client-feedback') return FEEDBACK;
  return (SAID[place] ?? [['sofia', 'Nothing new here since the last render.']]).map(([who, text], i) => ({ id: `${id}:${place}:${i}`, who, minutesAgo: 60 * (i + 2) * (i + 3), text }));
}

export interface AdResult { id: string; projectId: string; name: string; spend: number; hook: number; hold: number; ctr: number; results: number; why: string }
/** how the ads of an account did in the last 30 days, best first */
export const ADS: AdResult[] = [
  { id: 'ad1', projectId: 'prj_hub_ugc', name: 'Family Hub: creator UGC', spend: 1840, hook: 0.46, hold: 0.31, ctr: 0.021, results: 412, why: 'Opens on a question, a face by second one' },
  { id: 'ad2', projectId: 'prj_spend', name: 'Spend smarter: host explainer', spend: 2210, hook: 0.39, hold: 0.27, ctr: 0.017, results: 371, why: 'The number is on screen before it is said' },
  { id: 'ad3', projectId: 'prj_safekids', name: 'Safe Kids: teen hook', spend: 1135, hook: 0.42, hold: 0.22, ctr: 0.015, results: 188, why: 'Captions carry it with the sound off' },
];

/* ---------- a source, named in a sentence ----------
   "…the latest client feedback in our Slack channel…", "…our best-performing Meta ads…": the console hears the
   name and offers the place it most likely means. */
const SAYS: [IntegrationId, RegExp][] = [
  ['slack', /\bslack\b/i], ['discord', /\bdiscord\b/i], ['whatsapp', /\bwhats ?app\b/i],
  ['meta', /\b(?:meta|facebook|instagram)(?: ads?)?\b/i], ['tiktok', /\btiktok ads?\b/i], ['youtube', /\byoutube\b/i],
  ['drive', /\b(?:google )?drive\b/i], ['notion', /\bnotion\b/i], ['github', /\bgithub\b/i],
];
export interface SaidSource { id: IntegrationId; place?: string; connected: boolean; start: number; end: number }
const plain = (place: string) => place.replace(/^#/, '').replace(/[-/×]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
/** the place of a connection a sentence means: one it names, else one a word of it points at, else the first */
export function placeSaid(s: State, id: IntegrationId, text: string): string | undefined {
  const lower = text.toLowerCase();
  const places = placesOf(s, id);
  return places.find((p) => lower.includes(p.toLowerCase()) || lower.includes(plain(p)))
    ?? places.find((p) => plain(p).split(' ').some((w) => w.length > 4 && lower.includes(w)))
    ?? places[0];
}
export function sourceSaid(s: State, text: string): SaidSource | null {
  for (const [id, re] of SAYS) {
    const m = re.exec(text);
    if (!m) continue;
    const connected = isConnected(s, id);
    return { id, place: connected ? placeSaid(s, id, text) : undefined, connected, start: m.index, end: m.index + m[0].length };
  }
  // a channel named by itself ("#client-feedback")
  const tag = /#[a-z][\w-]{2,}/i.exec(text);
  if (tag) {
    const i = INTEGRATIONS.find((x) => isConnected(s, x.id) && placesOf(s, x.id).some((p) => p.toLowerCase() === tag[0].toLowerCase()));
    if (i) return { id: i.id, place: placesOf(s, i.id).find((p) => p.toLowerCase() === tag[0].toLowerCase()), connected: true, start: tag.index, end: tag.index + tag[0].length };
  }
  return null;
}
