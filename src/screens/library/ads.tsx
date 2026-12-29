/* What a campaign adds to its folder (classes lf-ads, lf-ad).

   The creatives of a campaign are videos in a folder, so the folder says where its campaign stands and nothing
   else on the page changes. One pill in the folder's own line of facts (the day, the money spent, a dot when a
   decision is waiting) opens the campaign: its review before a launch, its results after. Each creative carries
   what one result costs and how it is doing, in the corner where a render carries its mark. */
import { useAppState, useSel } from '@/data/store';
import type { Campaign, Library, LibraryItem, State } from '@/data/types';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { VERDICT, campaignOf, dayText, propose, stateOf, totalOf, usd, usd2 } from '@/ads/model';
import { standingOfItem } from '@/ads/actions';
import { review } from '@/ads/ui';

/** where a folder's campaign stands, in a few words, and whether something waits for the person */
function lineOf(s: State, c: Campaign): { text: string; waiting: boolean } {
  const st = stateOf(c);
  const t = totalOf(s, c);
  const text = st === 'draft' ? 'Campaign ready to review'
    : st === 'review' ? 'In review on Meta'
      : st === 'paused' ? (t.spend > 0 ? `Paused · ${usd(t.spend)} spent` : 'On Meta, switched off')
        : st === 'ended' ? `Ended · ${usd(t.spend)} spent`
          : `${dayText(c)} · ${usd(t.spend)} spent`;
  return { text, waiting: st === 'draft' || (st === 'live' && !c.auto && !!propose(s, c).p) };
}
/** the same line for the folder's card in the Library, where it stands in place of the count of files */
export function useCampaignLine(libId: string): { text: string; waiting: boolean } | null {
  return useSel((s) => { const c = campaignOf(s, libId); return c ? lineOf(s, c) : null; }, [libId]);
}

/** where the folder's campaign stands; pressing it opens the campaign */
export function CampaignPill({ lib }: { lib: Library }) {
  const s = useAppState();
  const c = campaignOf(s, lib.id);
  if (!c) return null;
  const { text, waiting } = lineOf(s, c);
  return (
    <button type="button" className="lf-follows lf-ads" onClick={() => review.open(c.id)} title={c.status === 'draft' ? 'Review the campaign before it is launched' : waiting ? 'A change is waiting for you: open the campaign' : 'Open the campaign and its results'}>
      <IntegrationMark id="meta" size={15} />
      <span>{text}</span>
      {waiting ? <i className="lf-ads-dot" aria-label="A decision is waiting" /> : null}
    </button>
  );
}

/** on a creative of a campaign that runs or ran: what one result costs, and its standing */
export function AdMark({ item }: { item: LibraryItem }) {
  const s = useAppState();
  if (item.kind !== 'file' || item.file?.type !== 'video') return null;
  const found = standingOfItem(s, item.id);
  if (!found) return null;
  const { c, st: x } = found;
  const st = stateOf(c);
  if (x.verdict === 'waiting' || st === 'draft') return null;
  const word = x.off && st !== 'paused' ? 'Off' : VERDICT[x.verdict];
  const quiet = x.verdict === 'weak' || (x.off && st !== 'paused');
  return (
    <span className={`lf-ad${quiet ? ' is-quiet' : ''}${x.verdict === 'winning' && !x.off ? ' is-win' : ''}`} title={x.n.spend > 0 ? `${usd(x.n.spend)} spent. ${x.why}` : x.why}>
      {x.cost !== null ? <b>{usd2(x.cost)}</b> : null}
      {word}
    </span>
  );
}

/** the videos among what is picked, when they can become the ads of one campaign: all from one folder */
export function testable(items: LibraryItem[]): string | null {
  if (!items.length || !items.every((i) => i.kind === 'file' && i.file?.type === 'video')) return null;
  const lib = items[0].libraryId;
  return lib && items.every((i) => i.libraryId === lib) ? lib : null;
}
