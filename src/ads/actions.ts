/* Ads: what can be done. Each is one named change to the store, so AVA (plans.ts), the card and the review do
   the same things the same way. The reading and the rules are in model.ts.

   Nothing here reaches Meta: the ad account of this prototype is a sample. Where a real connection would create
   a campaign, a form or an ad, switch something on or change a budget, the change is only written down. */
import { actions, getState, sel, update } from '@/data/store';
import type { AvaMessage, LibraryItem, State } from '@/data/types';
import { SITE } from './account';
import {
  DEFAULT_CAP, LEARN, MAX_ADS, OBJECTIVES, WHERES, accountCampaign, adName, bestAdOf, budgetAt, capOf, copyOfAd, dailyNow, dateTag, dayText, dealQuality, existingOf, formsOf, isOn, lessonOf, listOf, monthName,
  nameOf, perAd, productFor, propose, rankCampaigns, settingsOfAccount, standings, startOf, summaryOf, usd, usualFor, writeCopy,
  type Proposal, type Ranking,
} from './model';
import type { AdSetCfg, Campaign, CampaignAd, CampaignCfg, CampaignEvent, Copy, CtaId, Destination, FieldKey, FormQuestion, Goal, LeadForm, Objective, Source, SpecialCategory, Where } from './types';

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();
const find = (s: State, id: string): Campaign | undefined => (s.campaigns ?? []).find((c) => c.id === id);
const draftOf = (s: State, id: string): Campaign | undefined => { const c = find(s, id); return c?.status === 'draft' ? c : undefined; };
const say = (c: Campaign, s: State, what: CampaignEvent['what'], text: string, by = s.viewer.personId) => { c.log.push({ day: c.day, at: nowIso(), by, what, text }); };
const YOU: Source = { from: 'you' };
const short = (name: string) => name.replace(/^Greenlight\s+/i, '');
const slug = (name: string) => short(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const clone = <T,>(x: T): T => structuredClone(x);
const remember = (c: Campaign, text: string) => { c.undo = { day: c.day, ads: clone(c.ads), budget: clone(c.budget), status: c.status, text }; };

export interface DraftInput {
  libraryId: string;
  itemIds: string[];
  talkId?: string;
  said?: string;
  /** start from this campaign's configuration, found this way */
  referenceId?: string;
  how?: string;
  ranking?: Ranking;
  /** no reference at all: AVA's own defaults */
  fresh?: boolean;
  /** put the ads into a campaign that exists */
  into?: { campaignId: string; adSetId?: string };
  /** said in the same breath */
  daily?: number;
  delivery?: AdSetCfg['delivery'];
  objective?: Objective;
  /** the person asked for a new campaign in so many words */
  newSaid?: boolean;
}
type Built = Pick<Campaign, 'target' | 'reference' | 'cfg' | 'adset' | 'copy' | 'destination' | 'urlTags' | 'enhance' | 'sources' | 'pageId' | 'productId' | 'productFrom'>;

const goalFor = (o: Objective, where: Where): Goal => (o === 'leads' ? (where === 'form' ? 'leads' : 'conversions') : o === 'sales' ? 'conversions' : o === 'traffic' ? 'landing_page_views' : 'thruplay');
const eventFor = (o: Objective, where: Where): string | undefined => (where === 'website' ? (o === 'sales' ? 'Purchase' : o === 'leads' ? 'Lead' : undefined) : undefined);
const ctaFor = (o: Objective, where: Where): CtaId => (o === 'sales' ? 'SHOP_NOW' : where === 'form' ? 'SIGN_UP' : 'LEARN_MORE');

/** The settings of a campaign that is not launched, and where each one came from. */
function build(s: State, input: DraftInput, items: LibraryItem[]): Built | null {
  const acc = s.adAccount;
  if (!acc) return null;
  const lib = s.libraries.find((l) => l.id === input.libraryId);
  // the product in the person's own words counts before what the folder says
  const told = productFor(s, undefined, [], input.said);
  const product = told ?? productFor(s, lib, items);
  const found: Campaign['productFrom'] = told ? 'you' : product ? 'folder' : undefined;
  const into = input.into ? accountCampaign(s, input.into.campaignId) : undefined;

  // into a campaign that exists: its settings are its own, and stay
  if (into) {
    const set = into.adsets.find((x) => x.id === input.into!.adSetId) ?? into.adsets[0];
    const base = settingsOfAccount(into, set.id);
    const best = bestAdOf(into);
    const own: Source = { from: 'account', why: into.status === 'active' ? 'Set on the campaign that is running' : 'Set on the campaign, which is paused' };
    const sources: Campaign['sources'] = Object.fromEntries((['objective', 'budget', 'bid', 'special', 'where', 'goal', 'audience', 'placements', 'schedule', 'attribution', 'delivery', 'tags', 'event', 'identity'] as FieldKey[]).map((k) => [k, own]));
    sources.target = YOU; sources.creatives = YOU;
    sources.copy = { from: 'account', why: best ? `The words of its best ad, “${best.name}”` : undefined };
    sources.cta = sources.copy; sources.destination = { from: 'account', why: 'Where its other ads lead' };
    sources.enhance = { from: 'ava', why: 'Off, so every ad runs exactly as previewed' };
    return { target: { kind: 'existing', campaignId: into.id, adSetId: set.id }, cfg: clone(base.cfg), adset: clone(base.adset), copy: clone(base.copy), destination: clone(base.destination), urlTags: base.urlTags, enhance: false, sources, pageId: into.pageId, productId: into.productId ?? product?.id, productFrom: found ?? 'reference' };
  }

  let ref = accountCampaign(s, input.referenceId);
  const chosen = !!ref;
  let how = input.how;
  let ranking = input.ranking;
  if (!ref && !input.fresh) {
    // nothing was named: the campaign that did best for this product last month is the place to start
    const objective: Objective = input.objective ?? (product?.tags.includes('hardware') ? 'sales' : 'leads');
    const r = rankCampaigns(s, { objective, productId: product?.id });
    const top = accountCampaign(s, r.ranked[0]?.id);
    if (top && (!product || top.productId === product.id)) { ref = top; ranking = r; how = `Your best ${OBJECTIVES[objective].label.toLowerCase()} campaign${product ? ` for ${product.name}` : ''} in ${monthName()}, by ${r.label}`; }
  }

  if (ref) {
    const base = settingsOfAccount(ref);
    const best = bestAdOf(ref);
    const copied: Source = { from: 'reference' };
    const sources: Campaign['sources'] = Object.fromEntries((['objective', 'bid', 'special', 'where', 'goal', 'audience', 'placements', 'attribution', 'tags', 'event', 'cta'] as FieldKey[]).map((k) => [k, copied]));
    sources.target = input.newSaid ? YOU : { from: 'ava', why: 'A new campaign leaves the one that is running untouched' };
    sources.name = { from: 'ava', why: 'The reference’s name, with today’s date' };
    sources.budget = input.daily ? { from: 'you', why: `The reference runs at ${usd(ref.cfg.daily)} a day` } : copied;
    sources.delivery = input.delivery && input.delivery !== base.adset.delivery ? YOU : copied;
    sources.schedule = { from: 'ava', why: 'It starts with the launch and has no end date, like the reference' };
    sources.creatives = YOU;
    sources.copy = { from: 'reference', why: best ? `The words of its best ad, “${best.name}”, on every new ad` : undefined };
    sources.destination = { from: 'reference', why: base.destination.kind === 'form' ? 'The form its ads open' : 'Where its ads lead' };
    sources.identity = { from: 'account' };
    sources.enhance = { from: 'ava', why: 'Off, so every ad runs exactly as previewed' };
    const cfg: CampaignCfg = { ...clone(base.cfg), name: `${ref.cfg.name} | ${dateTag()}`, daily: input.daily ?? base.cfg.daily };
    const adset: AdSetCfg = { ...clone(base.adset), start: undefined, end: undefined, delivery: input.delivery ?? base.adset.delivery };
    return {
      target: { kind: 'new' }, reference: { campaignId: ref.id, how: how ?? 'The campaign you named', metric: ranking?.label, ranked: ranking?.ranked, ...(ranking?.narrowed ? { others: ranking.narrowed.others } : null) },
      cfg, adset, copy: clone(base.copy), destination: clone(base.destination), urlTags: ref.urlTags, enhance: false, sources, pageId: ref.pageId, productId: ref.productId ?? product?.id,
      productFrom: found && (!ref.productId || ref.productId === product?.id) ? found : chosen ? 'reference' : 'guess',
    };
  }

  // no campaign to start from: AVA's own choices, each with its reason
  const o: Objective = input.objective ?? (product?.tags.includes('hardware') ? 'sales' : 'leads');
  // what the account already declares for this product is the best evidence; the product's own words come second
  const declared = acc.campaigns.find((x) => x.productId && x.productId === product?.id && x.cfg.special !== 'none')?.cfg.special;
  const money = !!declared || (!!product && /\b(card|invest|bank|loan|credit|savings)\b/i.test(`${product.name} ${product.tags.join(' ')}`));
  const page = acc.pages.find((p) => p.productId === product?.id) ?? acc.pages[0];
  const forms = [...formsOf(s, page.id)].sort((a, b) => Number(b.kind === 'intent') - Number(a.kind === 'intent') || b.leads - a.leads);
  const where: Where = o === 'leads' && forms.length ? 'form' : 'website';
  const one = OBJECTIVES[o];
  const daily = input.daily ?? Math.max(50, Math.round((LEARN * usualFor(o)) / 7 / 10) * 10);
  const cfg: CampaignCfg = { name: `${product ? short(product.name) : 'Campaign'} | ${one.label} | ${WHERES[where]} | ${dateTag()}`, objective: o, special: declared ?? (money ? 'financial' : 'none'), budgetAt: 'campaign', daily, bid: 'volume' };
  const adset: AdSetCfg = {
    name: `United States | Advantage+ | ${dateTag()}`, where, goal: goalFor(o, where), event: eventFor(o, where),
    audience: { countries: ['United States'], ageMin: 18, ageMax: 65, gender: 'all', advantage: true, include: [], exclude: ['aud_customers', ...(o === 'leads' ? ['aud_leads'] : [])], interests: [] },
    placements: 'advantage', attribution: '7c1v', delivery: input.delivery ?? 'meta',
  };
  const destination: Destination = where === 'form' ? { kind: 'form', formId: forms[0].id } : { kind: 'website', url: `${SITE}/${product ? slug(product.name) : ''}`.replace(/\/$/, '') };
  const copy = writeCopy(product, 0, { primary: '', headline: '', description: where === 'form' ? 'Takes about a minute' : '', cta: ctaFor(o, where) });
  const ava = (why: string): Source => ({ from: 'ava', why });
  const sources: Campaign['sources'] = {
    target: input.newSaid || input.fresh ? YOU : ava('No campaign in the account fits these creatives'),
    name: ava('Product, objective, destination and date: the pattern the account’s other campaigns use'),
    objective: input.objective ? YOU : ava(product?.tags.includes('hardware') ? `${product.name} is bought on the website` : `${product?.name ?? 'This'} starts with a sign-up`),
    budget: input.daily ? YOU : ava(`Sized so the ad set can leave learning: about ${LEARN} ${one.many} a week at about ${usd(usualFor(o))} each`),
    bid: ava('Highest volume until there is a cost to hold'),
    special: declared ? { from: 'account', why: `Your other ${product ? short(product.name) : ''} campaigns declare it, and Meta rejects ads for it otherwise`.replace('  ', ' ') } : ava(money ? 'A financial product has to be declared to Meta' : 'Nothing about it needs declaring'),
    where: ava(where === 'form' ? 'The Page has a form ready, and a form costs less per lead than a landing page' : 'The result happens on the website'),
    goal: ava('Meta optimizes for the result itself, not for clicks'),
    audience: ava('Broad, and Meta finds the people; the ones you already have are kept out'),
    placements: ava('Vertical video fits Reels, Stories and Feed'),
    schedule: ava('It starts with the launch and runs until you stop it'),
    attribution: ava('Meta’s default'),
    delivery: input.delivery ? YOU : ava('Meta puts the budget where it works'),
    creatives: YOU,
    copy: ava('Written from the product, the same on every ad'),
    cta: ava(where === 'form' ? 'One of the six buttons an instant form allows' : 'It says what the tap does'),
    identity: { from: 'account' },
    enhance: ava('Off, so every ad runs exactly as previewed'),
    destination: ava(where === 'form' ? 'The form with a review step: fewer leads, better ones' : 'The product’s page'),
    tags: { from: 'account', why: 'The parameters the account’s other ads carry' },
    event: ava(where === 'form' ? 'A form is counted when it is sent' : `The ${eventFor(o, where)} event of the dataset`),
  };
  return { target: { kind: 'new' }, cfg, adset, copy, destination, urlTags: acc.urlTags, enhance: false, sources, pageId: page.id, productId: product?.id, productFrom: found ?? 'guess' };
}

function change(s: State, c: Campaign, p: Proposal, by?: string) {
  remember(c, p.text);
  if (p.kind === 'raise') {
    const was = dailyNow(c);
    c.cfg.daily = p.to;
    c.budget = [...c.budget.filter((b) => b.from <= c.day), { from: c.day + 1, daily: p.to }];
    say(c, s, 'budget', `Raised the budget from ${usd(was)} to ${usd(p.to)} a day`, by);
    return;
  }
  if (p.all) { c.budget = [...c.budget.filter((b) => b.from <= c.day), { from: c.day + 1, daily: 0 }]; c.status = 'paused'; say(c, s, 'paused', 'Paused the campaign: no ad was working', by); return; }
  p.stop.forEach((id) => { const ad = c.ads.find((a) => a.id === id); if (ad) ad.on = [...ad.on.filter((x) => x.from <= c.day), { from: c.day + 1, on: false }]; });
  say(c, s, 'changed', `Turned off ${listOf(p.stop.map((id) => { const ad = c.ads.find((a) => a.id === id); return ad ? adName(s, ad) : 'an ad'; }))}`, by);
}

export const ads = {
  /** Videos of a folder become a campaign that is not launched: every setting Meta asks for, with where it came
      from. Nothing is created anywhere and nothing is spent. */
  draft(input: DraftInput): string | null {
    const s0 = getState();
    const items = input.itemIds.map((id) => s0.library.find((i) => i.id === id)).filter((i): i is LibraryItem => !!i).slice(0, MAX_ADS);
    const built = items.length ? build(s0, input, items) : null;
    if (!built) return null;
    const id = uid('cmp');
    const q = dealQuality(id, items.length);
    update((s) => {
      // one campaign per folder at a time: a draft that was never launched makes room
      s.campaigns = (s.campaigns ?? []).filter((c) => !(c.libraryId === input.libraryId && c.status === 'draft'));
      s.campaigns.push({
        id, workspaceId: s.workspaceId, libraryId: input.libraryId, talkId: input.talkId, by: s.viewer.personId, createdAt: nowIso(), accountId: s.adAccount!.id,
        ...built, ads: items.map((it, i) => ({ id: uid('ad'), itemId: it.id, on: [], q: q[i] })), status: 'draft', day: 0, budget: [], log: [],
      });
    });
    return id;
  },
  /** The same creatives, started again from somewhere else: another reference, none, or into a campaign that
      exists. What the person set themselves (the budget, the split, each ad's words) is kept. */
  rebuild(id: string, input: Partial<DraftInput>): boolean {
    let ok = false;
    update((s) => {
      const c = draftOf(s, id);
      if (!c) return;
      const items = c.ads.map((a) => s.library.find((i) => i.id === a.itemId)).filter((i): i is LibraryItem => !!i);
      const mine = (k: FieldKey) => c.sources[k]?.from === 'you';
      const built = build(s, { libraryId: c.libraryId, itemIds: items.map((i) => i.id), ...(mine('budget') && !input.into ? { daily: c.cfg.daily } : null), ...(mine('delivery') && !input.into ? { delivery: c.adset.delivery } : null), ...input }, items);
      if (!built) return;
      const keptCopy = mine('copy') && !input.into ? c.copy : undefined;
      delete c.reference;
      Object.assign(c, built);
      if (keptCopy) { c.copy = { ...keptCopy, cta: c.copy.cta }; c.sources.copy = YOU; }
      if (input.into) c.ads.forEach((a) => { delete a.copy; });
      ok = true;
    });
    return ok;
  },
  /** change one setting of a campaign that is not launched, and note who decided it */
  change(id: string, key: FieldKey, fn: (c: Campaign, s: State) => void, src: Source = YOU) {
    update((s) => { const c = draftOf(s, id); if (!c) return; fn(c, s); c.sources[key] = src; });
  },
  /** where the result happens. The performance goal, the event, the button and the destination follow. */
  setWhere(id: string, where: Where, src: Source = YOU) {
    update((s) => {
      const c = draftOf(s, id);
      if (!c || c.adset.where === where) return;
      const o = c.cfg.objective;
      c.adset.where = where; c.adset.goal = goalFor(o, where); c.adset.event = eventFor(o, where);
      const follows: Source = { from: 'ava', why: `It follows from the ${WHERES[where].toLowerCase()}` };
      c.sources.where = src; c.sources.goal = follows; c.sources.event = follows;
      if (where === 'form') {
        const forms = [...formsOf(s, c.pageId)].sort((a, b) => Number(b.kind === 'intent') - Number(a.kind === 'intent') || b.leads - a.leads);
        if (forms[0]) { c.destination = { kind: 'form', formId: forms[0].id }; c.sources.destination = { from: 'ava', why: 'The Page’s form with a review step: fewer leads, better ones' }; }
      } else {
        const ref = accountCampaign(s, c.reference?.campaignId);
        const other = s.adAccount?.campaigns.find((x) => x.productId === c.productId && x.adsets[0]?.cfg.where === 'website');
        const url = (other && bestAdOf(other)?.destination.kind === 'website' ? (bestAdOf(other)!.destination as { url: string }).url : undefined) ?? `${SITE}/${slug(s.library.find((i) => i.id === c.productId)?.name ?? '')}`.replace(/\/$/, '');
        c.destination = { kind: 'website', url };
        c.sources.destination = { from: 'ava', why: other && other !== ref ? `The page “${other.cfg.name}” sends people to` : 'The product’s page' };
      }
      const cta = ctaFor(o, where);
      if (where === 'form' ? !['SIGN_UP', 'LEARN_MORE', 'GET_QUOTE', 'APPLY_NOW', 'SUBSCRIBE', 'DOWNLOAD'].includes(c.copy.cta) : false) { c.copy.cta = cta; c.ads.forEach((a) => { if (a.copy) a.copy.cta = cta; }); c.sources.cta = follows; }
    });
  },
  setObjective(id: string, o: Objective, src: Source = YOU) {
    update((s) => {
      const c = draftOf(s, id);
      if (!c || c.cfg.objective === o) return;
      c.cfg.objective = o; c.sources.objective = src;
      const where: Where = o === 'leads' ? c.adset.where : 'website';
      c.adset.goal = goalFor(o, where); c.adset.event = eventFor(o, where);
      c.sources.goal = { from: 'ava', why: `It follows from the objective` }; c.sources.event = c.sources.goal;
    });
    if (o !== 'leads') ads.setWhere(id, 'website', { from: 'ava', why: 'It follows from the objective' });
  },
  /** a declared category takes targeting by age and gender away */
  setSpecial(id: string, special: SpecialCategory, src: Source = YOU) {
    update((s) => {
      const c = draftOf(s, id);
      if (!c) return;
      c.cfg.special = special; c.sources.special = src;
      if (special !== 'none' && special !== 'politics') { c.adset.audience.ageMin = 18; c.adset.audience.ageMax = 65; c.adset.audience.gender = 'all'; }
    });
  },
  setCopy(id: string, patch: Partial<Copy>, adId?: string, src: Source = YOU) {
    update((s) => {
      const c = draftOf(s, id);
      if (!c) return;
      if (patch.cta) { c.copy.cta = patch.cta; c.ads.forEach((a) => { if (a.copy) a.copy.cta = patch.cta!; }); c.sources.cta = src; }
      const words = { ...patch }; delete words.cta;
      if (!Object.keys(words).length) return;
      const ad = adId ? c.ads.find((a) => a.id === adId) : undefined;
      if (ad && perAd(c)) ad.copy = { ...copyOfAd(c, ad), ...words };
      else { c.copy = { ...c.copy, ...words }; c.ads.forEach((a) => { if (a.copy) a.copy = { ...a.copy, ...words }; }); }
      c.sources.copy = src;
    });
  },
  /** each ad gets words of its own, written for its video; or they all go back to the same words */
  setPerAd(id: string, on: boolean, src: Source = YOU) {
    update((s) => {
      const c = draftOf(s, id);
      if (!c) return;
      const product = c.productId ? s.library.find((i) => i.id === c.productId) : undefined;
      if (on) { c.ads.forEach((a, i) => { a.copy = writeCopy(product, i, c.copy); }); c.sources.copy = src.from === 'you' ? { from: 'ava', why: 'Written for each video, as you asked' } : src; }
      else { c.ads.forEach((a) => { delete a.copy; }); c.sources.copy = src; }
    });
  },
  /** more videos of the folder join; one leaves */
  include(id: string, itemIds: string[]) {
    update((s) => {
      const c = draftOf(s, id);
      if (!c) return;
      const q = dealQuality(`${c.id}:more`, MAX_ADS);
      const product = c.productId ? s.library.find((i) => i.id === c.productId) : undefined;
      const each = perAd(c);
      itemIds.filter((x) => !c.ads.some((a) => a.itemId === x) && s.library.some((i) => i.id === x)).forEach((itemId) => {
        if (c.ads.length >= MAX_ADS) return;
        c.ads.push({ id: uid('ad'), itemId, on: [], q: q[c.ads.length % q.length], ...(each ? { copy: writeCopy(product, c.ads.length, c.copy) } : null) });
      });
      c.sources.creatives = YOU;
    });
  },
  exclude(id: string, adIds: string[]) { update((s) => { const c = draftOf(s, id); if (!c) return; c.ads = c.ads.filter((a) => !adIds.includes(a.id)); c.sources.creatives = YOU; }); },
  setTalk(id: string, talkId: string) { update((s) => { const c = find(s, id); if (c) c.talkId = talkId; }); },
  /** the person confirmed what the videos are for */
  productSaid(id: string) { update((s) => { const c = find(s, id); if (c) c.productFrom = 'you'; }); },
  /** a draft that will not be launched; a form written for it and never used goes with it */
  discard(id: string) {
    update((s) => {
      s.campaigns = (s.campaigns ?? []).filter((c) => !(c.id === id && c.status === 'draft'));
      if (s.adAccount) s.adAccount.forms = s.adAccount.forms.filter((f) => !f.isNew || (s.campaigns ?? []).some((c) => c.destination.kind === 'form' && c.destination.formId === f.id));
    });
  },

  /* ----- lead forms ----- */
  /** AVA writes a form for the campaign's product and points the campaign at it. It exists on the Page only
      once the campaign is launched. */
  newForm(id: string, kind: LeadForm['kind'] = 'intent'): string | null {
    let out: string | null = null;
    update((s) => {
      const c = draftOf(s, id);
      const acc = s.adAccount;
      if (!c || !acc) return;
      const product = c.productId ? s.library.find((i) => i.id === c.productId) : undefined;
      const p = product ? short(product.name) : 'Sign-up';
      const model = acc.forms.find((f) => f.pageId === c.pageId && f.status === 'active') ?? acc.forms[0];
      const form: LeadForm = {
        id: uid('frm'), pageId: c.pageId, name: `${p} | ${kind === 'intent' ? 'Higher intent' : 'More volume'} | ${dateTag()}`, kind, status: 'active', locale: 'English (US)',
        intro: { headline: product ? `Be first to try ${product.name}` : 'Be first to hear', lines: ['It takes about a minute', 'We only write when there is news'] },
        questions: [{ id: uid('q'), type: 'FULL_NAME' }, { id: uid('q'), type: 'EMAIL' }, ...(kind === 'intent' ? [{ id: uid('q'), type: 'PHONE' as const }] : [])],
        privacy: model ? clone(model.privacy) : { url: `${SITE}/privacy`, text: 'Privacy policy' },
        thanks: { headline: 'Thank you', body: 'We will be in touch soon.', button: 'VIEW_WEBSITE', label: 'Visit website', url: `${SITE}/${product ? slug(product.name) : ''}`.replace(/\/$/, '') },
        createdAt: nowIso(), leads: 0, usedBy: 0, isNew: true,
      };
      acc.forms.unshift(form);
      if (c.adset.where !== 'form') { c.adset.where = 'form'; c.adset.goal = goalFor(c.cfg.objective, 'form'); c.adset.event = undefined; c.sources.where = YOU; }
      c.destination = { kind: 'form', formId: form.id };
      c.sources.destination = { from: 'ava', why: 'A new form, written here. It is created on the Page when you launch' };
      out = form.id;
    });
    return out;
  },
  /** The campaign's form as one that can be changed. A form that is published cannot be edited on Meta, so
      changing it means a copy under a new name, and the campaign uses the copy. */
  editableForm(id: string): string | null {
    let out: string | null = null;
    update((s) => {
      const c = draftOf(s, id);
      const acc = s.adAccount;
      if (!c || !acc || c.destination.kind !== 'form') return;
      const f = acc.forms.find((x) => x.id === (c.destination as { formId: string }).formId);
      if (!f) return;
      if (f.isNew) { out = f.id; return; }
      const v = /\bv(\d+)$/.exec(f.name);
      const copy: LeadForm = { ...clone(f), id: uid('frm'), name: v ? f.name.replace(/v\d+$/, `v${Number(v[1]) + 1}`) : `${f.name} | v2`, createdAt: nowIso(), leads: 0, usedBy: 0, isNew: true, copyOf: f.id, status: 'active' };
      acc.forms.unshift(copy);
      c.destination = { kind: 'form', formId: copy.id };
      c.sources.destination = { from: 'you', why: `A copy of “${f.name}”: a published form cannot be changed, so your edits make a new one` };
      out = copy.id;
    });
    return out;
  },
  /** change a form that is not on the Page yet */
  patchForm(formId: string, fn: (f: LeadForm) => void) { update((s) => { const f = s.adAccount?.forms.find((x) => x.id === formId); if (f?.isNew) fn(f); }); },
  addQuestion(formId: string, q: Omit<FormQuestion, 'id'>) { ads.patchForm(formId, (f) => { if (f.questions.length < 15) f.questions.push({ id: uid('q'), ...q }); }); },

  /* ----- permission ----- */
  /** AVA may create and change ads in the account, up to this much a day */
  allow(cap = DEFAULT_CAP) { update((s) => { const m = (s.connections ?? []).find((c) => c.id === 'meta'); if (m) m.manage = { cap: Math.max(5, Math.round(cap)), at: nowIso(), by: s.viewer.personId }; }); },
  /** take that permission back: what is running keeps running, AVA can only read */
  disallow() { update((s) => { const m = (s.connections ?? []).find((c) => c.id === 'meta'); if (m) delete m.manage; }); },

  /* ----- launch, and after ----- */
  /** Create what is planned: the campaign and its ad set (or neither, into one that exists), the form when it is
      new, and one ad per creative. `paused` leaves it switched off on Meta. */
  launch(id: string, opts: { paused?: boolean } = {}): boolean {
    let ok = false;
    update((s) => {
      const c = draftOf(s, id);
      const acc = s.adAccount;
      if (!c || !acc || !c.ads.length) return;
      const ex = existingOf(s, c);
      if (c.destination.kind === 'form') {
        const f = acc.forms.find((x) => x.id === (c.destination as { formId: string }).formId);
        if (f) { delete f.isNew; f.usedBy += c.ads.length; }
      }
      const m = (s.connections ?? []).find((x) => x.id === 'meta');
      const daily = ex ? ex.campaign.cfg.daily : c.cfg.daily;
      // the launch is the person's own decision whatever it costs; it also lets AVA create what was launched
      if (m && !m.manage) m.manage = { cap: DEFAULT_CAP, at: nowIso(), by: s.viewer.personId };
      c.status = opts.paused ? 'paused' : 'live';
      if (opts.paused) c.createdPaused = true;
      c.launchedAt = nowIso();
      c.ads.forEach((ad) => { ad.on = [{ from: c.day + 1, on: true }]; });
      c.budget = [{ from: c.day + 1, daily: opts.paused ? 0 : daily }];
      const n = c.ads.length;
      // ads launched into a campaign that was paused switch it back on: that is what was said before the launch
      const woke = !!ex && !opts.paused && ex.campaign.status === 'paused';
      if (ex && woke) { ex.campaign.status = 'active'; ex.set.status = 'active'; }
      say(c, s, 'launched', ex ? `Added ${n} ${n === 1 ? 'ad' : 'ads'} to ${ex.campaign.cfg.name}${woke ? ' and switched it back on' : opts.paused ? ', switched off' : ''}` : `${opts.paused ? 'Created' : 'Launched'} ${c.cfg.name}: ${n} ${n === 1 ? 'ad' : 'ads'} at ${usd(daily)} a day${opts.paused ? ', switched off' : ''}`);
      ok = true;
    });
    return ok;
  },
  apply(id: string, p: Proposal, by?: string) { update((s) => { const c = find(s, id); if (c) change(s, c, p, by); }); },
  /** take the last change back; only until the next day's results are in */
  undo(id: string): string | null {
    let text: string | null = null;
    update((s) => {
      const c = find(s, id);
      if (!c?.undo || c.undo.day !== c.day) return;
      text = c.undo.text;
      c.ads = c.undo.ads; c.budget = c.undo.budget; c.status = c.undo.status;
      const d = budgetAt(c, c.day + 1);
      if (d > 0 && c.target.kind === 'new') c.cfg.daily = d;
      delete c.undo;
      say(c, s, 'undone', 'Undid the last change');
    });
    return text;
  },
  stopAd(id: string, adIds: string[]) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status === 'draft') return;
      const hit = c.ads.filter((a) => adIds.includes(a.id) && isOn(a, c.day + 1));
      if (!hit.length) return;
      remember(c, 'Turned an ad off');
      hit.forEach((ad) => { ad.on = [...ad.on.filter((x) => x.from <= c.day), { from: c.day + 1, on: false }]; });
      say(c, s, 'changed', `Turned off ${listOf(hit.map((a) => adName(s, a)))}`);
    });
  },
  startAd(id: string, adIds: string[]) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status === 'draft') return;
      const hit = c.ads.filter((a) => adIds.includes(a.id) && !isOn(a, c.day + 1));
      if (!hit.length) return;
      remember(c, 'Turned an ad back on');
      hit.forEach((ad) => { ad.on = [...ad.on.filter((x) => x.from <= c.day), { from: c.day + 1, on: true }]; });
      say(c, s, 'changed', `Turned ${listOf(hit.map((a) => adName(s, a)))} back on`);
    });
  },
  /** the campaign's money per day, from tomorrow; on a paused one, from the day it is switched back on */
  setDaily(id: string, total: number) {
    update((s) => {
      const c = find(s, id);
      if (!c || (c.status !== 'live' && c.status !== 'paused') || c.target.kind !== 'new') return;
      const was = c.status === 'paused' ? c.cfg.daily : dailyNow(c);
      remember(c, `Changed the budget to ${usd(total)} a day`);
      c.cfg.daily = Math.round(total);
      if (c.status === 'live') c.budget = [...c.budget.filter((b) => b.from <= c.day), { from: c.day + 1, daily: c.cfg.daily }];
      say(c, s, 'budget', `${total > was ? 'Raised' : 'Lowered'} the budget from ${usd(was)} to ${usd(total)} a day`);
    });
  },
  pause(id: string) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status !== 'live') return;
      remember(c, 'Paused the campaign');
      c.budget = [...c.budget.filter((b) => b.from <= c.day), { from: c.day + 1, daily: 0 }];
      c.status = 'paused';
      say(c, s, 'paused', existingOf(s, c) ? 'Switched off the ads added here' : 'Paused the campaign');
    });
  },
  resume(id: string) {
    update((s) => {
      const c = find(s, id);
      if (!c || c.status !== 'paused') return;
      const ex = existingOf(s, c);
      c.budget = [...c.budget.filter((b) => b.from <= c.day), { from: c.day + 1, daily: ex ? ex.campaign.cfg.daily : c.cfg.daily }];
      delete c.undo;
      const first = c.createdPaused && !c.log.some((e) => e.what === 'resumed');
      c.status = 'live';
      // ads that sit in a campaign of the account which is paused: switching them on switches it on
      if (ex && ex.campaign.status === 'paused') { ex.campaign.status = 'active'; ex.set.status = 'active'; }
      // a campaign created switched off begins its days when it is switched on
      if (first) { c.log = c.log.map((e) => (e.what === 'launched' ? { ...e, day: c.day } : e)); c.ads.forEach((ad) => { ad.on = [{ from: c.day + 1, on: true }]; }); delete c.createdPaused; }
      say(c, s, 'resumed', first ? 'Switched the campaign on' : 'Switched the campaign back on');
    });
  },
  /** AVA makes each day's change by itself and says what it did */
  setAuto(id: string, on: boolean) {
    update((s) => {
      const c = find(s, id);
      if (!c) return;
      if (on) c.auto = true; else delete c.auto;
      // asking AVA to manage it is the permission to change it
      const m = (s.connections ?? []).find((x) => x.id === 'meta');
      if (on && m && !m.manage) m.manage = { cap: DEFAULT_CAP, at: nowIso(), by: s.viewer.personId };
    });
  },
  /** put a draft back as it was (AVA's last change to it, taken back) */
  restore(was: Campaign) { update((s) => { const i = (s.campaigns ?? []).findIndex((x) => x.id === was.id && x.status === 'draft'); if (i >= 0) s.campaigns![i] = clone(was); }); },

  /** DEMO ONLY. The sample account moves on by a day (or to a day). With "manage it for me" on, AVA makes the
      day's change and writes it in the campaign's conversation. `quiet` leaves the saying to whoever asked. */
  nextDay(id: string, to?: number, quiet = false): { day: number; applied: string[] } {
    const out = { day: 0, applied: [] as string[] };
    update((s) => {
      const c = find(s, id);
      if (!c || (c.status !== 'live' && c.status !== 'paused')) return;
      const goal = Math.max(c.day + 1, to ?? c.day + 1);
      while (c.day < goal) {
        const before = summaryOf(s, c);
        c.day += 1;
        delete c.undo;
        if (c.auto && c.status === 'live' && (s.connections ?? []).some((x) => x.id === 'meta' && x.manage)) {
          const { p } = propose(s, c);
          // a raise past AVA's own limit is not AVA's to make: it stays on the campaign, waiting for a yes
          if (p && !(p.kind === 'raise' && p.over)) {
            change(s, c, p, 'ava');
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

/** DEMO ONLY. Move the sample account on. */
export const advance = (id: string, to?: number, quiet = false) => ads.nextDay(id, to, quiet);

/** what a campaign taught goes to the organization's Context, so the next brief starts from it */
export function keepLesson(id: string): string | null {
  const s = getState();
  const c = find(s, id);
  const text = c ? lessonOf(s, c) : null;
  if (!text) return null;
  const key = sel.orgKey(s);
  if (!s.context?.[key]?.entries.some((e) => e.text === text)) actions.addContext(key, { text, source: 'ads', by: 'ava' });
  return text;
}

/** a proposal, said as something that was done */
export function done(p: Proposal): string {
  return p.text.replace(/^Turn off /, 'I turned off ').replace(/^Raise the budget /, 'I raised the budget ').replace(/^Pause the campaign\./, 'I paused the campaign.').replace(' Meta gives ', ' Meta now gives ');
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
export { nameOf, startOf };
