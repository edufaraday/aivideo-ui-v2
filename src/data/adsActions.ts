/* What can be done to a campaign. Each is one named change to the store, so AVA (ava/adsPlans.ts) and the card
   (ava/AdCard.tsx) do the same things the same way. The model and its rules are in ads.ts.

   Nothing here reaches Meta: the ad account of this prototype is a sample. Where a real connection would create,
   switch on or pause something, the change is only written down. */
import { actions, getState, sel, update } from './store';
import { placesOf } from './integrations';
import {
  DEFAULT_CAP, GOALS, MAX_ADS, capOf, copyFor, dailyNow, dayText, dealQuality, isOver, lessonOf, listOf, payAt, productFor, propose, sizePlan, standings, startOf, summaryOf, usd, variantQuality, winnerOf,
  type Proposal,
} from './ads';
import type { AdGoal, AvaMessage, Campaign, CampaignAd, CampaignEvent, CampaignPlan, LibraryItem, State } from './types';

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();
const find = (s: State, id: string): Campaign | undefined => (s.campaigns ?? []).find((c) => c.id === id);
const say = (c: Campaign, s: State, what: CampaignEvent['what'], text: string, by = s.viewer.personId) => { c.log.push({ day: c.day, at: nowIso(), by, what, text }); };
/** an ad gets a new amount from tomorrow on */
const pay = (c: Campaign, ad: CampaignAd, daily: number) => {
  const from = c.day + 1;
  ad.pay = [...ad.pay.filter((p) => p.from < from), { from, daily }];
};
/** the test that ended leaves nothing running behind it */
const close = (c: Campaign) => {
  if (c.until === undefined) return;
  c.ads.forEach((ad) => { if (payAt(ad, c.until! + 1) > 0) ad.pay = [...ad.pay.filter((p) => p.from <= c.until!), { from: c.until! + 1, daily: 0 }]; });
};
const remember = (c: Campaign, text: string) => { c.undo = { day: c.day, ads: structuredClone(c.ads), status: c.status, until: c.until, plan: c.plan ? structuredClone(c.plan) : undefined, text }; };

function change(s: State, c: Campaign, p: Proposal, by?: string) {
  remember(c, p.text);
  p.stop.forEach((id) => { const ad = c.ads.find((a) => a.id === id); if (ad) pay(c, ad, 0); });
  p.scale.forEach((x) => { const ad = c.ads.find((a) => a.id === x.id); if (ad) pay(c, ad, x.to); });
  const names = (ids: string[]) => listOf(ids.map((id) => s.library.find((i) => i.id === c.ads.find((a) => a.id === id)?.itemId)?.name ?? 'a creative'));
  if (p.all) { c.status = 'ended'; c.until = c.day; say(c, s, 'ended', 'Stopped every creative: none was working', by); return; }
  say(c, s, 'changed', `Stopped ${names(p.stop)}${p.scale.length ? `; ${names(p.scale.map((x) => x.id))} now ${p.scale.length === 1 ? 'gets' : 'get'} ${listOf([...new Set(p.scale.map((x) => `${usd(x.to)}`))])} a day` : ''}`, by);
}

export const ads = {
  /** A folder becomes a campaign that is not launched: its videos (or the ones named), a plan sized for them,
      text for each. Nothing is created anywhere and nothing is spent. */
  draft(input: { libraryId: string; itemIds: string[]; talkId?: string; productId?: string; goal?: AdGoal; said?: string }): string | null {
    const s0 = getState();
    const lib = s0.libraries.find((l) => l.id === input.libraryId);
    const items = input.itemIds.map((id) => s0.library.find((i) => i.id === id)).filter((i): i is LibraryItem => !!i).slice(0, MAX_ADS);
    if (!lib || !items.length) return null;
    const product = (input.productId ? s0.library.find((i) => i.id === input.productId) : undefined) ?? productFor(s0, lib, items, input.said);
    const goal: AdGoal = input.goal ?? (product?.tags.includes('hardware') ? 'purchases' : 'signups');
    const money = product && /\b(card|invest|bank|loan|credit|savings)\b/i.test(`${product.name} ${product.tags.join(' ')}`);
    const id = uid('cmp');
    const q = dealQuality(id, items.length);
    const made: CampaignAd[] = items.map((it, i) => ({ id: uid('ad'), itemId: it.id, ...copyFor(product, i, goal), pay: [], q: q[i] }));
    update((s) => {
      // one campaign per folder at a time: a draft that was never launched makes room
      s.campaigns = (s.campaigns ?? []).filter((c) => !(c.libraryId === lib.id && c.status === 'draft'));
      s.campaigns.push({
        id, workspaceId: s.workspaceId, libraryId: lib.id, talkId: input.talkId, by: s.viewer.personId, createdAt: nowIso(),
        account: placesOf(s, 'meta')[0] ?? 'Main ad account', productId: product?.id, goal, page: product ? `${product.name} page` : 'your page', cta: GOALS[goal].cta,
        audience: money ? 'Adults in the United States' : 'Parents in the United States', ...(money ? { special: 'Financial products and services' } : null),
        ads: made, plan: { ads: made.map((a) => a.id), ...sizePlan(goal, made.length, capOf(s) || DEFAULT_CAP) },
        status: 'draft', day: 0, log: [],
      });
    });
    return id;
  },
  /** change the plan before it is launched: the days, the money, which creatives */
  setPlan(id: string, patch: Partial<CampaignPlan>) {
    update((s) => {
      const c = find(s, id);
      if (!c?.plan) return;
      const ids = patch.ads ? patch.ads.filter((x) => c.ads.some((a) => a.id === x)).slice(0, MAX_ADS) : c.plan.ads;
      c.plan = { ads: ids, days: Math.max(1, Math.min(30, Math.round(patch.days ?? c.plan.days))), daily: Math.max(ids.length, Math.round(patch.daily ?? c.plan.daily)) };
    });
  },
  /** more videos of the folder join a plan that is not launched yet */
  include(id: string, itemIds: string[]) {
    update((s) => {
      const c = find(s, id);
      if (!c?.plan || c.status !== 'draft') return;
      const product = c.productId ? s.library.find((i) => i.id === c.productId) : undefined;
      const q = dealQuality(`${c.id}:more`, MAX_ADS);
      itemIds.filter((x) => !c.ads.some((a) => a.itemId === x) && s.library.some((i) => i.id === x)).forEach((itemId) => {
        if (c.plan!.ads.length >= MAX_ADS) return;
        const ad: CampaignAd = { id: uid('ad'), itemId, ...copyFor(product, c.ads.length, c.goal), pay: [], q: q[c.ads.length % q.length] };
        c.ads.push(ad);
        c.plan!.ads.push(ad.id);
      });
    });
  },
  setGoal(id: string, goal: AdGoal) {
    update((s) => { const c = find(s, id); if (!c || c.status !== 'draft') return; c.goal = goal; c.cta = GOALS[goal].cta; });
  },
  /** who sees it, in a line. Only a plan can change it: a running test keeps the people it began with. */
  setAudience(id: string, line: string) { update((s) => { const c = find(s, id); if (c?.plan && line.trim()) c.audience = line.trim(); }); },
  setTalk(id: string, talkId: string) { update((s) => { const c = find(s, id); if (c) c.talkId = talkId; }); },
  /** the words that run with one ad */
  setCopy(id: string, adId: string, patch: { text?: string; headline?: string }) {
    update((s) => { const ad = find(s, id)?.ads.find((a) => a.id === adId); if (!ad) return; if (patch.text?.trim()) ad.text = patch.text.trim(); if (patch.headline?.trim()) ad.headline = patch.headline.trim(); });
  },
  /** a draft that will not be launched */
  discard(id: string) { update((s) => { s.campaigns = (s.campaigns ?? []).filter((c) => !(c.id === id && c.status === 'draft')); }); },

  /** AVA may create and change ads in the account, up to this much a day (asked once, with the first launch) */
  allow(cap = DEFAULT_CAP) {
    update((s) => { const m = (s.connections ?? []).find((c) => c.id === 'meta'); if (m) m.manage = { cap: Math.max(5, Math.round(cap)), at: nowIso(), by: s.viewer.personId }; });
  },
  /** take that permission back: what is running keeps running, AVA can only read */
  disallow() { update((s) => { const m = (s.connections ?? []).find((c) => c.id === 'meta'); if (m) delete m.manage; }); },

  /** Launch what is planned: the first test, or a next round. From tomorrow each creative of the plan has its
      share of the money; anything else that was running stops. */
  launch(id: string): boolean {
    let ok = false;
    update((s) => {
      const c = find(s, id);
      if (!c?.plan || !c.plan.ads.length) return;
      const first = c.status === 'draft';
      close(c);
      const n = c.plan.ads.length;
      const each = Math.floor(c.plan.daily / n), rest = c.plan.daily - each * n;
      c.ads.forEach((ad) => {
        const i = c.plan!.ads.indexOf(ad.id);
        if (i >= 0) pay(c, ad, each + (i < rest ? 1 : 0));
        else if (payAt(ad, c.day + 1) > 0) pay(c, ad, 0);
      });
      c.until = c.day + c.plan.days;
      c.status = 'live';
      if (first) c.launchedAt = nowIso();
      delete c.undo; delete c.held;
      say(c, s, 'launched', `${first ? 'Launched' : 'Next round:'} ${n} creatives at ${usd(c.plan.daily)} a day, for ${c.plan.days} days`);
      delete c.plan;
      ok = true;
    });
    return ok;
  },
  /** make the change that was proposed */
  apply(id: string, p: Proposal, by?: string) { update((s) => { const c = find(s, id); if (c) change(s, c, p, by); }); },
  /** take the last change back; only until the next day's results are in */
  undo(id: string): string | null {
    let text: string | null = null;
    update((s) => {
      const c = find(s, id);
      if (!c?.undo || c.undo.day !== c.day) return;
      text = c.undo.text;
      c.ads = c.undo.ads; c.status = c.undo.status; c.until = c.undo.until;
      if (c.undo.plan) c.plan = c.undo.plan; else delete c.plan;
      delete c.undo;
      say(c, s, 'undone', 'Undid the last change');
    });
    return text;
  },
  /** one creative is switched off; its money is saved, not moved */
  stopAd(id: string, adId: string) {
    update((s) => {
      const c = find(s, id);
      const ad = c?.ads.find((a) => a.id === adId);
      if (!c || !ad || dailyNow(c, ad) <= 0) return;
      remember(c, 'Stopped one creative');
      pay(c, ad, 0);
      say(c, s, 'changed', `Stopped ${s.library.find((i) => i.id === ad.itemId)?.name ?? 'a creative'}`);
    });
  },
  /** the whole campaign's money per day, shared out as it is shared now */
  setDaily(id: string, total: number) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status !== 'live') return;
      const on = c.ads.filter((a) => dailyNow(c, a) > 0);
      const was = on.reduce((a, x) => a + dailyNow(c, x), 0);
      if (!on.length || !was) return;
      remember(c, `Changed the money to ${usd(total)} a day`);
      let left = Math.round(total);
      on.forEach((ad, i) => { const to = i === on.length - 1 ? left : Math.max(1, Math.round((dailyNow(c, ad) / was) * total)); left -= to; pay(c, ad, Math.max(1, to)); });
      say(c, s, 'changed', `${total > was ? 'Raised' : 'Lowered'} the money from ${usd(was)} to ${usd(total)} a day`);
    });
  },
  /** everything stops spending from tomorrow, and can go on as it was */
  pause(id: string) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status !== 'live') return;
      remember(c, 'Paused the campaign');
      c.held = {};
      c.ads.forEach((ad) => { const d = dailyNow(c, ad); if (d > 0) { c.held![ad.id] = d; pay(c, ad, 0); } });
      c.status = 'paused';
      say(c, s, 'paused', 'Paused every creative');
    });
  },
  resume(id: string) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status !== 'paused') return;
      Object.entries(c.held ?? {}).forEach(([adId, d]) => { const ad = c.ads.find((a) => a.id === adId); if (ad) pay(c, ad, d); });
      delete c.held; delete c.undo;
      c.status = 'live';
      say(c, s, 'resumed', 'Switched the campaign back on');
    });
  },
  /** the test is over and the winner goes on by itself, with no end date */
  keep(id: string): string | null {
    let name: string | null = null;
    update((s) => {
      const c = find(s, id);
      if (!c) return;
      const win = winnerOf(s, c);
      if (!win) return;
      const d = Math.max(payAt(win.ad, c.until ?? c.day), 5);
      close(c);
      c.until = undefined;
      c.ads.forEach((ad) => { if (ad.id === win.ad.id) pay(c, ad, d); else if (payAt(ad, c.day + 1) > 0) pay(c, ad, 0); });
      c.status = 'live';
      delete c.plan; delete c.undo;
      name = win.name;
      say(c, s, 'kept', `Kept ${win.name} running at ${usd(d)} a day`);
    });
    return name;
  },
  /** New creatives join the folder's campaign as a next round against the winner. `items` are videos already in
      the folder; the round is a plan until it is launched. */
  round(id: string, itemIds: string[], days = 7): boolean {
    let ok = false;
    update((s) => {
      const c = find(s, id);
      if (!c) return;
      const win = winnerOf(s, c);
      const product = c.productId ? s.library.find((i) => i.id === c.productId) : undefined;
      const fresh = itemIds.filter((x) => !c.ads.some((a) => a.itemId === x));
      if (!fresh.length) return;
      const q = win ? variantQuality(`${c.id}:${c.ads.length}`, win.ad.q) : dealQuality(`${c.id}:${c.ads.length}`, fresh.length);
      const made: CampaignAd[] = fresh.map((itemId, i) => ({ id: uid('ad'), itemId, ...copyFor(product, c.ads.length + i, c.goal), ...(win && i === 0 ? { text: win.ad.text } : null), pay: [], q: q[i % q.length] }));
      c.ads.push(...made);
      const ids = [...(win ? [win.ad.id] : []), ...made.map((a) => a.id)].slice(0, MAX_ADS);
      c.plan = { ads: ids, ...sizePlan(c.goal, ids.length, capOf(s) || DEFAULT_CAP, days) };
      say(c, s, 'added', `Added ${made.length} new ${made.length === 1 ? 'creative' : 'creatives'}`);
      ok = true;
    });
    return ok;
  },
  /** AVA makes each day's change by itself and says what it did */
  setAuto(id: string, on: boolean) { update((s) => { const c = find(s, id); if (c) { if (on) c.auto = true; else delete c.auto; } }); },

  /** DEMO ONLY. The sample account moves on by a day (or to a day). With "manage it for me" on, AVA makes the
      day's change and writes it in the campaign's conversation, and it says there when the test is over. `quiet`
      leaves the saying to whoever asked (AVA answering "skip to the end"). Returns what happened. */
  nextDay(id: string, to?: number, quiet = false): { day: number; ended: boolean; applied: string[] } {
    const out = { day: 0, ended: false, applied: [] as string[] };
    update((s) => {
      const c = find(s, id);
      if (!c || (c.status !== 'live' && c.status !== 'paused')) return;
      const goal = Math.max(c.day + 1, to ?? c.day + 1);
      while (c.day < goal && !(c.status === 'live' && isOver(c))) {
        const before = summaryOf(s, c);
        c.day += 1;
        delete c.undo;
        if (c.status === 'live' && isOver(c)) {
          c.status = 'ended'; close(c); say(c, s, 'ended', 'The test ran its days', 'ava'); out.ended = true;
          // AVA says so where the campaign is talked about, with the campaign as it ended
          if (!quiet && c.talkId && s.ava[c.talkId]) {
            const win = winnerOf(s, c);
            freeze(s, c.talkId, c.id, before);
            s.ava[c.talkId].push({ id: uid('am'), role: 'ava', createdAt: nowIso(), text: `The test has run its ${c.until! - startOf(c)} days${win ? `, and **${win.name}** won` : ', and no creative came out clearly ahead'}.`, parts: [{ k: 'campaign', id: c.id }] });
          }
          break;
        }
        if (c.auto && c.status === 'live') {
          const { p } = propose(s, c);
          if (p) {
            change(s, c, p, 'ava');
            delete c.undo;
            out.applied.push(p.text);
            if (!quiet && c.talkId && s.ava[c.talkId]) {
              freeze(s, c.talkId, c.id, before);
              s.ava[c.talkId].push({ id: uid('am'), role: 'ava', createdAt: nowIso(), text: `${dayText(c)}. ${done(p)}`, parts: [{ k: 'campaign', id: c.id }] });
            }
          }
        }
      }
      out.day = c.day;
    });
    return out;
  },
};

/** DEMO ONLY. Move the sample account on. A test that ends leaves what it taught in the organization's Context,
    so the next brief starts from it. */
export function advance(id: string, to?: number, quiet = false) {
  const out = ads.nextDay(id, to, quiet);
  if (out.ended) {
    const s = getState();
    const c = find(s, id);
    const text = c ? lessonOf(s, c) : null;
    const key = sel.orgKey(s);
    if (text && !s.context?.[key]?.entries.some((e) => e.text === text)) actions.addContext(key, { text, source: 'ads', by: 'ava' });
  }
  return out;
}

/** a proposal, said as something that was done */
export function done(p: Proposal): string {
  return p.text.replace(/^Stop all of them\./, 'I stopped all of them.').replace(/^Stop /, 'I stopped ').replace(' goes to ', ' now goes to ').replace(' is split between ', ' is now split between ').replace('That saves ', 'That saves ');
}

/** An earlier card of the same campaign in a conversation keeps only what it said: one campaign, one live card. */
export function freeze(s: State, thread: string, campaignId: string, was: string, except?: string) {
  (s.ava[thread] ?? []).forEach((m: AvaMessage) => {
    if (m.id === except || !m.parts?.length) return;
    m.parts = m.parts.map((p) => (p.k === 'campaign' && p.id === campaignId && !p.was ? { ...p, was } : p));
  });
}
export const freezeEarlier = (thread: string, campaignId: string, was: string, except?: string) => update((s) => freeze(s, thread, campaignId, was, except));

/** the standing of one creative, by the Library item it shows: what a tile in the folder says */
export function standingOfItem(s: State, itemId: string) {
  const c = (s.campaigns ?? []).filter((x) => x.ads.some((a) => a.itemId === itemId)).sort((a, b) => Number(a.status === 'ended') - Number(b.status === 'ended'))[0];
  if (!c) return undefined;
  const st = standings(s, c).find((x) => x.ad.itemId === itemId);
  return st ? { c, st } : undefined;
}
