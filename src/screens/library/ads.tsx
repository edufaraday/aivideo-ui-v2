/* What a campaign adds to its folder (classes lf-ads, lf-ad).

   A campaign is the folder: every video in it is one ad. So the folder says where its campaign stands, and
   nothing else on the page changes. One pill in the folder's own line of facts (day, money spent, a dot when a
   decision is waiting) opens the campaign's conversation beside the folder. Each creative carries what one result
   costs and how it is doing, in the corner where a render carries its mark. */
import { sel, useAppState, useSel } from '@/data/store';
import type { Campaign, Library, LibraryItem, State } from '@/data/types';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { VERDICT, campaignOf, dayText, propose, stateOf, totalOf, usd, usd2, winnerOf } from '@/data/ads';
import { standingOfItem } from '@/data/adsActions';
import { isPhone, openChat, side } from '@/shell/side';
import { navigate, routes } from '@/app/router';

/** where a folder's campaign stands, in a few words, and whether something waits for the person */
function lineOf(s: State, c: Campaign): { text: string; waiting: boolean } {
  const st = stateOf(c);
  const t = totalOf(c);
  const win = st === 'ended' ? winnerOf(s, c) : undefined;
  const text = st === 'draft' ? 'Plan ready, not launched'
    : st === 'round' ? 'Next round ready'
      : st === 'review' ? 'In review on Meta'
        : st === 'paused' ? `Paused · ${usd(t.spend)} spent`
          : st === 'ended' ? (win ? `Test over · ${win.name} won` : 'Test over')
            : `${dayText(c)} · ${usd(t.spend)} spent`;
  return { text, waiting: st === 'draft' || st === 'round' || (st === 'live' && !c.auto && !!propose(s, c).p) };
}
/** the same line for the folder's card in the Library, where it stands in place of the count of files */
export function useCampaignLine(libId: string): { text: string; waiting: boolean } | null {
  return useSel((s) => { const c = campaignOf(s, libId); return c ? lineOf(s, c) : null; }, [libId]);
}

/** where the folder's campaign stands; pressing it brings the conversation that runs it */
export function CampaignPill({ lib }: { lib: Library }) {
  const s = useAppState();
  const c = campaignOf(s, lib.id);
  if (!c) return null;
  const { text, waiting } = lineOf(s, c);
  const open = () => {
    // the conversation that runs it, when it is this person's; otherwise a new one, which starts from the folder
    const found = c.talkId ? sel.talk(s, c.talkId) : undefined;
    const talk = found && !found.projectId && found.by === s.viewer.personId ? found : undefined;
    // a phone has no room beside the folder: the conversation opens as its own page
    if (isPhone()) { if (talk) navigate(routes.talk(talk.id)); else openChat(); return; }
    side.setTalk(talk?.id ?? null);
    side.setFree(true);
  };
  return (
    <button type="button" className="lf-follows lf-ads" onClick={open} title={waiting ? 'Something is waiting for you: open the campaign’s conversation' : 'Open the campaign’s conversation'}>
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
  const won = st === 'ended' && winnerOf(s, c)?.ad.id === x.ad.id;
  const word = won ? 'Winner' : st === 'ended' ? VERDICT[x.verdict === 'winning' ? 'average' : x.verdict] : x.off && st !== 'paused' ? 'Stopped' : VERDICT[x.verdict];
  const quiet = !won && (x.verdict === 'weak' || (x.off && st !== 'paused' && st !== 'ended'));
  return (
    <span className={`lf-ad${quiet ? ' is-quiet' : ''}${won || (x.verdict === 'winning' && st !== 'ended') ? ' is-win' : ''}`} title={x.n.spend > 0 ? `${usd(x.n.spend)} spent. ${x.why}` : x.why}>
      {x.cost !== null ? <b>{usd2(x.cost)}</b> : null}
      {word}
    </span>
  );
}

/** the videos among what is picked, when they could run against each other: two or more, all from one folder */
export function testable(items: LibraryItem[]): string | null {
  if (items.length < 2 || !items.every((i) => i.kind === 'file' && i.file?.type === 'video')) return null;
  const lib = items[0].libraryId;
  return lib && items.every((i) => i.libraryId === lib) ? lib : null;
}
