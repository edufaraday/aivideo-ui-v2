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
}

export const INTEGRATIONS: Integration[] = [
  { id: 'discord', name: 'Discord', kind: 'Messages', gives: 'Client feedback and creative direction from your servers, kept with the project it is about', reads: ['Channels you choose', 'Threads and replies', 'Files and links shared'], account: 'Studio server', channels: ['#client-feedback', '#dailies', '#creative-direction', '#announcements'] },
  { id: 'slack', name: 'Slack', kind: 'Messages', gives: 'Decisions the team makes in channels, so they are not made twice', reads: ['Channels you choose', 'Threads about a project'], account: 'Studio workspace', channels: ['#client-feedback', '#edits', '#approvals', '#general'] },
  { id: 'meta', name: 'Meta Ads', kind: 'Ads', gives: 'How each video does as an ad: spend, results, the frames people stop on', reads: ['Spend and results per ad', 'Creative performance', 'Audiences'], account: 'Main ad account' },
  { id: 'tiktok', name: 'TikTok Ads', kind: 'Ads', gives: 'Spend and results of the videos that run on TikTok', reads: ['Spend and results per ad', 'Hook and hold rates'], account: 'Business center' },
  { id: 'youtube', name: 'YouTube', kind: 'Channels', gives: 'What happens after a video is published: views, retention, comments', reads: ['Views and watch time', 'Retention per video', 'Public comments'], account: 'Brand channel' },
  { id: 'whatsapp', name: 'WhatsApp', kind: 'Messages', gives: 'What clients say outside the review link, kept with the project it is about', reads: ['Messages from client groups', 'Voice notes, transcribed', 'Files sent in chat'], account: 'Studio number' },
  { id: 'drive', name: 'Google Drive', kind: 'Files', gives: 'Briefs, scripts and brand documents, read where they already live', reads: ['Folders you choose', 'Docs, Sheets and PDFs'], account: 'Shared drive' },
  { id: 'notion', name: 'Notion', kind: 'Files', gives: 'Guidelines, calendars and briefs kept in your workspace', reads: ['Pages you choose', 'Databases'], account: 'Team workspace' },
  { id: 'github', name: 'GitHub', kind: 'Code', gives: 'The product itself: what shipped, what is coming, how it really works', reads: ['Repositories you choose', 'Releases and changelogs', 'README and docs'], account: 'Organization' },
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
