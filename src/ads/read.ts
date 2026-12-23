/* How a line about ads is read.

   People do not type commands. "Publish these ads", "get these out", "how's it going", "kill the bad ones" are
   a handful of wishes in any words. Two things make them readable without a set phrase:

   - plain(): the line in the words the plans read. Publish, post, ship and boost are all "launch"; fb is
     Facebook; the vids are the videos.
   - the tests below: what a line most likely asks for, kept loose on purpose. What is on screen (a folder of
     videos nobody has run, a campaign that waits for a yes, a campaign that runs) decides between readings,
     and that part is in plans.ts.

   A real product hands the line to the model, with the campaign's state and these actions as tools. This file
   is the prototype's stand-in for that. It is checked against a list of lines people type, and when a line
   fits nothing AVA asks one short question; it never refuses. */

const R = String.raw;

/** what a line can point at when it says "these" */
const THING = R`(?:(?:this|that|the|my|our) (?:whole )?folder|(?:the|these|those|my|our|all the|all) (?:ads?|videos?|creatives?|whole thing)|all of (?:them|these|it|this)|all (?:these|those)|these|those|them|this|it|everything)`;
const NET = R`(?:meta|facebook|instagram|ads? ?manager)`;

const SAME: [RegExp, string][] = [
  [/\b(how|what|where|who|that|it|there|here|when)'s\b/g, '$1 is'],
  [/\bhows\b/g, 'how is'], [/\bwhats\b/g, 'what is'], [/\bwheres\b/g, 'where is'],
  [/\b(?:pls|plz)\b/g, 'please'], [/\b(?:thx|ty)\b/g, 'thanks'],
  [/\bfb\b/g, 'facebook'], [/\b(?:ig|insta)\b/g, 'instagram'],
  [/\badvert(?:s|isements?|ising)?\b/g, 'ads'], [/\bcommercials?\b/g, 'ads'],
  [/\b(?:vids?|clips)\b/g, 'videos'],
  [/\b(?:lead ?gen|leadgen)\b/g, 'lead generation'],
  [/\bcta\b/g, 'button'], [/\bcall[- ]to[- ]action\b/g, 'button'],
  [/\s*\/\s*day\b/g, ' a day'], [/\bper day\b|\beach day\b|\bevery day\b|\bdaily\b/g, 'a day'],
  // launching, in the words people use for it
  [new RegExp(R`\b(?:put|get|send|push|upload|take|move|post) (${THING}) (?:live )?(?:on|to|onto|into|up on|over to) (${NET})\b`, 'g'), 'launch $1 on $2'],
  [new RegExp(R`\b(?:put|get|send|push|set|take|need|want|have) (${THING}) (?:to (?:be|go) )?(?:up|out there|out|live|running|going|online|in front of people|published|launched)\b`, 'g'), 'launch $1'],
  [/\b(?:get|set|have) (?:a |an |the |this |my |our |some )?(?:campaign|ads?|ad campaign) (?:going|running|started|live|up|out)\b/g, 'launch a campaign'],
  [new RegExp(R`\b(?:put|get|send|push|upload|post) ((?:[a-z0-9']+ ){1,4}?)(?:live )?(?:on|onto|up on) (${NET})\b`, 'g'), 'launch $1on $2'],
  [new RegExp(R`\bturn (${THING}) into (?:ads?|a campaign|campaigns)\b`, 'g'), 'launch $1 as ads'],
  [new RegExp(R`\bmake (${THING}) (?:go )?live\b`, 'g'), 'launch $1'],
  [new RegExp(R`\b(?:use|run) (${THING}) (?:as|for) (?:ads?|a campaign|an ad campaign)\b`, 'g'), 'launch $1 as ads'],
  [/\b(?:publish(?:ing|ed)?|go(?:ing)? live with|ship(?:ping)?|releas(?:e|ing)|deploy(?:ing)?|roll(?:ing)? out|kick(?:ing)? off|fire up|spin up|advertis(?:e|ing)|promot(?:e|ing))\b/g, 'launch'],
  [/\bboost(?:ing)?\b(?! (?:the |my |our |its )?(?:budget|spend|bid))/g, 'launch'],
  [/\bpost(?:ing)?\b(?= (?:these|those|them|this|it|all|everything|(?:the|my|our) (?:ads?|videos?|creatives?)|to |on ))/g, 'launch'],
];

/** the same line in the words the plans read. What is inside quotes is text for an ad or a form: it stays as typed. */
export function plain(line: string): string {
  const L = line.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  return L.split(/("[^"]*")/).map((part, i) => (i % 2 ? part : SAME.reduce((x, [re, to]) => x.replace(re, to), part))).join('').replace(/\s+/g, ' ').trim();
}

/* ---------- what a line is about ---------- */
/** it speaks of ads at all */
export const AD_NOUN = /\b(ads?|campaigns?|meta|facebook|instagram|ads? ?manager|paid social|lead generation|ad sets?)\b/;
/** it asks for something to start (after plain(): publish, post, ship, boost… are "launch") */
export const LAUNCH_WORD = /\b(launch|go live|run|start|begin|test|a\/?b|split.?test)\b/;
/** it names creatives without naming them: "these", "the videos", "this folder" */
export const THESE = /\b(these|those|them|this folder|the folder|this|selected|picked|creatives?|videos?|everything here|everything|all of (?:them|these|it)|(?:first|last) (?:one|two|three|four|five|six|seven|eight|\d+))\b/;
/** any verb that asks AVA to do something about ads: "make a campaign", "set up ads", "I want ads" */
export const DO_WORD = /\b(launch|run|start|begin|test|try|create|set ?up|build|make|prepare|want|need|would like|i'?d like|new|another|let'?s (?:do|make|run|try|get|have)|do (?:some |a |the |meta |facebook |instagram )*(?:ads?|campaign)|get (?:some |the |these |my |a |me )*(?:ads?|campaign))\b/;
/** nothing but "ads", "meta ads please", "a campaign for these" */
export const ONLY_ADS = /^(?:(?:some|a|an|the|new|more|meta|facebook|instagram|paid|lead|leads|lead generation|video|ad)\s+)*(?:ads?|campaigns?|meta|facebook|instagram)(?:\s+(?:please|now|here|too|for (?:these|this|them|this folder)|with (?:these|this|them)|from (?:these|this|here|this folder)|on (?:meta|facebook|instagram)))*[.!?]*$/;
/** A video to be made is not an ad to be run: "make an ad for the holidays", "create a video for Instagram
    stories", "start a new ad for Family Hub". Such a line names one new thing with a verb of making or of
    starting, says nothing of running it, and points at no videos that exist. The rest of AVA drafts it. Read
    from the line as typed, because "kick off" is a way to say launch everywhere else. */
const MAKING_VERB = /\b(?:make|create|generate|produce|write|draft|design|build|shoot|film|record|animate|come up with|put together)\b/;
const STARTING_VERB = /\b(?:kick(?:ing)? off|start|begin|need|want|would like|i'?d like|give me|get me|do|work on)\b|^(?:an? )?(?:new|another)\b/;
const NEW_THING = /\b(?:an?|another|one|new)\s+(?:(?!(?:of|for|with|from|in|on|to|at|by|this|that|the|my|our|your|these|those|each|every|and|or)\b)[a-z0-9'-]+\s+){0,4}?(?:video|ad|advert|advertisement|commercial|spot|clip|reel|short|story|piece|teaser|trailer|film|animation|promo|explainer|tutorial|post)\b/;
const RUNNING_WORD = /\b(?:launch\w*|go(?:ing)? live|run(?:ning)?|boost\w*|promot\w*|advertis\w*|publish\w*|ship(?:ping)?|releas\w*|deploy\w*|roll(?:ing)? out|test(?:ing)?|meta|ads? ?manager|ad accounts?|ad sets?|campaigns?|budgets?|spend|a day|per day|daily|leads?|lead forms?|audiences?|placements?|target\w*|a\/?b|split.?test|on (?:facebook|instagram|fb|ig))\b|\$\s?\d/;
const POINTS_AT = /\b(?:these|those|them|this folder|the folder|folder|selected|this one|here|(?:videos|creatives|clips|ones|ads) (?:in|from))\b/;
export function making(typed: string): boolean {
  const L = typed.toLowerCase().replace(/[‘’]/g, "'");
  if (RUNNING_WORD.test(L) || POINTS_AT.test(L)) return false;
  if (NEW_THING.test(L)) return MAKING_VERB.test(L) || STARTING_VERB.test(L);
  return MAKING_VERB.test(L) && /\b(?:content|something)\b/.test(L);
}
/** the line is about something AIVideo does that is not an ad: leave it to the rest of AVA */
/** a thing of AIVideo's that is never an ad: a line about one is not a request for a campaign */
export const OTHER_THING = /\b(projects?|briefs?|docs?|documents?|canvas|tasks?|to-?dos?|boards?|moodboards?|scripts?|storyboards?|renders?|timelines?|voice-?overs?|voices?|notes?|ideas?|concepts?|captions?|subtitles?|thumbnails?|transcripts?|compilations?|supercuts?|music|soundtrack|audio|competitors?)\b/;
export const OTHER_WORK = /\b(project|brief|doc|canvas|task|board|section|rename|organi[sz]e|tidy|sort|move|delete (?:the )?(?:folder|file)|upload|download|voice|script|storyboard|render|timeline|edit the video|cut)\b/;
/** something done to the videos or the folder themselves, where no campaign is being talked about */
export const VIDEO_WORK = new RegExp([
  R`\b(?:translate|resize|crop|remix|transcribe|dub|upscale|stabili[sz]e|watermark|compress|zip|rename|download)\b`,
  R`\b(?:add|put|burn in|generate|write|make|create) (?:the |some |new |auto(?:matic)? )?(?:captions?|subtitles?|thumbnails?|music|voice-?overs?|transcripts?)\b`,
  R`\b(?:share|organi[sz]e|tidy(?: up)?|sort(?: out)?|move|delete|archive|export|duplicate|copy|trim|cut) (?:this |the |that |these |those |my |our |all (?:of )?(?:the |these )?)?(?:(?:last|first|second|third) (?:one|two|three|four|five|\d+|videos?|files?|clips?)(?: videos?| files?| clips?)?|folder|videos?|files?|clips?|footage|library|items?)\b`,
  R`\b(?:add|create|make|new|rename|delete|remove) (?:a |an |the |this |another )?section\b`,
  R`\b(?:who|when) (?:uploaded|made|created|added|shot|edited|filmed|recorded)\b`,
  R`\b(?:longest|shortest|newest|oldest)\b`,
  R`\bplan (?:a|an|the|our|my|out)\b`, R`\bbrainstorm\b`, R`\bmood ?board\b`,
].join('|'));
/** sending something to a person, or for a review: not a launch on Meta */
export const SEND_TO = /\bto (?:the |my |our |a )?(?:clients?|customers?|team|boss|manager|editor|reviewers?|legal|agency|stakeholders?|founders?)\b|\bfor (?:review|approval|feedback|sign-?off|comments)\b|\bwith (?:the |my |our )?(?:client|team|boss|manager|editor|agency)\b/;
/** another place to publish: AVA runs ads on Meta only */
export const OTHER_NET = /\b(youtube|tiktok|tik tok|linkedin|twitter|pinterest|snapchat|vimeo|reddit|google ads?|x\.com)\b/;
/** how people open a line before they get to it */
const OPEN = R`(?:(?:so|and|but|ok(?:ay)?|wait|hey|hi|hello|hmm+|um+|well|ava|also|then|now|just|quick question|one question|question|one thing|btw|by the way)[,:;.!]* +)*`;
const Q_START = new RegExp(R`^${OPEN}(?:what|whats|what's|why|how|when|where|which|who|whose|should|shall i|is|isn'?t|are|aren'?t|was|were|am|does|doesn'?t|do (?:i|we|you|they|the|these|those|leads|people|ads)|don'?t (?:i|we|you)|did|didn'?t|has|have (?:i|we|you|they|the)|would|wouldn'?t|could (?:it|that|this|they|i|a|an|the|one)|can (?:i|it|that|this|they|a|an|the|one)|can'?t|will (?:it|that|this|they|i|a|an|the|one|meta)|won'?t|may i|might|anything|tell me (?:what|why|how|if|whether|about|more)|explain|define|i wonder|i'?m wondering|wondering|curious|not sure|do you think|you think|thoughts on)\b`);
const REQUEST_START = new RegExp(R`^${OPEN}(?:can you|could you|will you|would you (?:please|mind|kindly)|can we|could we|shall we|let'?s|please|pls)\b`);
/** A question. It starts like one ("what", "why", "should I", "is it", "what happens if"), or it ends in a question
    mark. A request put politely ("can you", "could you", "can we") is not one. A question is answered: it never
    changes a campaign. */
export const isQuestion = (L: string): boolean => !REQUEST_START.test(L) && (Q_START.test(L) || /\?\s*$/.test(L));
/** a change put as a question ("how about $200 a day?", "why not test them evenly?"): on a campaign that is not
    launched it is a request; on one that runs it is still a question */
export const isProposal = (L: string): boolean => new RegExp(R`^${OPEN}(?:how about|what about|why not|why don'?t (?:we|you|i)|what if (?:we|you) (?:just )?(?:do|did|make|made|set|use|used|go|went|try|tried|change|changed)|should we just)\b`).test(L);
const PROPOSAL = new RegExp(R`^${OPEN}(?:how about|what about|why not|why don'?t (?:we|you|i)|what if (?:we|you)(?: just)?|should we just)\s+(.+?)[?.! ]*$`, 'i');
/** what a proposal asks for, as a request: "how about $200 a day?" is "$200 a day" */
export const proposalIn = (text: string): string | undefined => PROPOSAL.exec(text.trim())?.[1];
/** "yes" to something AVA offered to do, said with more than the one word: "ok do it", "sure, go ahead" */
export const AGREE = /^(?:(?:ok(?:ay)?|yes|yep|yeah|yup|sure|alright|all right|fine|great|good|right|please|then|so|well|cool|sounds good|perfect)[,.! ]+)*(?:(?:do|apply|make) (?:it|that|this|the change)|go ahead|go for it|please do|let'?s do (?:it|that)|make it so|proceed|confirm(?:ed)?|yes|yep|yeah|sure)\b/;
/** "no" to something AVA offered to do */
export const NO_RE = /^(?:no|nope|nah|not now|not yet|never ?mind|leave it(?: as it is)?|don'?t|do not|no thanks?|no thank you|keep it(?: as it is| that way)?|skip it|forget it)[.! ]*$/;

/* ---------- a yes, a no, a go ---------- */
const POLITE = R`(?:(?:ok(?:ay)?|yes|yep|yeah|yup|sure|please|great|perfect|good|nice|cool|alright|all right|fine|right|well|hey|ava|looks? (?:good|great|fine|right|perfect)(?: to me)?|sounds (?:good|great|right)|all good|that works|works for me|i'?m happy(?: with (?:it|that|this))?|happy with (?:it|that|this)|we'?re good|ready|lgtm|love it|let'?s|just|now|then|so|and|go ahead and|can you|could you|would you|will you|can we|i want (?:you )?to|i'?d like (?:you )?to|i wanna|we can|you can|feel free to)[,.! ]+)*`;
const IT = R`(?: it| them| this| these| those| that| the (?:campaign|ads?|creatives|videos|whole thing)| (?:these|those|the|my|our) (?:ads?|creatives|videos)| all(?: of (?:it|them))?| everything)`;
const TAIL = R`(?: now| please| today| right away| right now| already| then| again| for me| thanks| (?:on|to) (?:meta|facebook|instagram))*[.! ]*$`;
const GO = new RegExp(R`^${POLITE}(?:(?:launch|start|run|send|activate|approve|confirm)${IT}?|go live|go for it|go ahead|good to go|ready to go|go|do it|let'?s go|let'?s do (?:it|this)|make it happen|pull the trigger|hit it|fire away|green ?light(?: it)?|approved|confirmed|(?:turn|switch)${IT}? on|put${IT} live|add them|add the ads|yes launch)${TAIL}`);
/** "leave it off", "paused", "don't switch it on yet" */
export const PAUSED_RE = /\b(?:but |and )?(?:(?:keep|leave) (?:it|them) (?:paused|off|switched off|turned off|inactive)|paused|switched off|turned off|without (?:switching|turning|starting) (?:it |them )?(?:on)?|(?:do not|don'?t) (?:switch|turn|start) (?:it |them )?(?:on )?(?:yet)?|as a draft|inactive|not live yet|off for now)\b/;
/** an order to make the prepared campaign real: "launch it", "go live", "ship it", "ok do it" */
export const goSaid = (L: string): boolean => GO.test(L.replace(/\?+\s*$/, '').replace(new RegExp(PAUSED_RE.source, 'g'), ' ').replace(/\s+/g, ' ').trim()) || (PAUSED_RE.test(L) && /\b(?:create|launch|make|set (?:it )?up|start|build)\b/.test(L));
/** a bare yes: it answers a question, so it only means something when one was asked */
export const YES_RE = /^(?:yes|yep|yeah|yup|ya|y|ok(?:ay)?|k|sure|please do|do it|do that|go ahead|go for it|go|apply(?: it| that| this| the change)?|approved?|agreed?|make the change|sounds good|looks good|lgtm|perfect|great|fine|correct|right|exactly|absolutely|definitely|of course|why not|let'?s do (?:it|that)|that works|works for me)(?: please| thanks| thank you)?[.! ]*$/;
/** "not now", "later": nothing is thrown away */
export const LATER_RE = /^(?:not now|later|maybe later|no thanks?|no thank you|nah|no|nope|not yet|hold on|wait|let me think|i(?:'| wi)ll think about it)(?: thanks)?[.! ]*$/;
export const THANKS_RE = /^(?:thanks?(?: you)?(?: so much| a lot)?|cheers|got it|understood|makes sense|good to know|nice|cool|awesome|great(?: work| job)?|perfect)(?: ava)?[.! ]*$/;
export const CANCEL_RE = /^(?:forget (?:it|that|about it)|cancel(?: it| that| this| the (?:campaign|draft|plan))?|never ?mind|discard(?: it| the (?:draft|campaign|plan))?|scrap (?:it|that|this)|drop it|delete (?:it|this|the (?:draft|plan|campaign))|throw (?:it|that) away|kill the draft)[.! ]*$|\b(?:do not|don'?t) launch\b/;

/* ---------- once it runs ---------- */
export const ASK_RE = /\b(analy[sz]e|analysis|how (?:is|are|did|does|do|much|many|was|were|has|have)|perform\w*|results?|doing|working|winning|winners?|losers?|losing|under-?perform\w*|which (?:one|ad|creative|video)s?|status|updates?|report|recap|summary|overview|numbers|stats|statistics|metrics|kpis?|data|insights?|stand(?:s|ing)?|going|spen[dt]\w*|cost\w*|purchases|sales|sign-?ups|leads|visits|news|progress|happen\w*|c(?:pl|pa|pm|tr)|roas|roi|conversions?|clicks|views|reach|impressions|any (?:luck|good|change|leads|sales|results|updates?|news)|anything new|what is new|what happened|check (?:on|in)|look at)\b/;
const WEAK = R`(?:weak(?:est)?(?: ones?| ads?)?|losers?|losing(?: ones?| ads?)?|under-?perform\w*|worst(?: ones?| ads?| performers?)?|bad(?: ones?| ads?)|poor(?: ones?| performers?)?|duds?|dead weight|ones? (?:that|which) (?:are not|aren'?t|do not|don'?t|is not|isn'?t) work\w*|what is not working|what isn'?t working|non-?performers?|expensive ones?|laggards?)`;
/** the weak ones, said any way */
export const WEAK_RE = new RegExp(R`\b${WEAK}\b`);
/** act on what the numbers say: stop what fails, back what wins */
export const ACT_RE = new RegExp(R`\b(?:scale|kill|cut|stop|pause|turn off|switch off|drop|remove|axe|ditch|get rid of|disable|end|move (?:the )?(?:money|budget))\b[^.?!]*\b(?:winners?|winning|best|${WEAK})\b|\boptimi[sz]e\b|\bclean (?:it|this|them|things) up\b|\bmake it (?:better|work)\b|\bimprove (?:it|this|performance|results|the (?:campaign|results))\b|\bfix (?:it|this|the campaign)\b|\bdouble down\b|\bback the winners?\b|\bscale(?: it| this| up| them| these| everything| the (?:campaign|ads|winners?))?[.! ]*$`);
export const PAUSE_RE = /\b(?:pause|stop|halt|kill|freeze|suspend|end|shut down|shut off|take down|pull|turn off|switch off|disable|deactivate)\b[^.?!]*\b(?:campaign|everything|all(?: of (?:it|them))?|the ads|ads|it|this|them|spending)\b|^(?:please |ok(?:ay)? |just )?(?:pause|stop|halt|hold|freeze)(?: (?:it|this|now|please|everything|for now))*[.! ]*$|\bturn (?:it|them|everything) off\b|\bshut (?:it|them|everything) (?:down|off)\b|\btake (?:it|them) down\b/;
export const RESUME_RE = /\b(?:resume|unpause|restart|reactivate|re-?enable|continue|keep going|carry on)\b|\b(?:turn|switch|put) (?:it |them |everything |the (?:campaign|ads) )?(?:back )?on\b|\bstart (?:it |them |the (?:campaign|ads) )?(?:again|back up)\b|\bback on\b|\bgo again\b|\blive again\b/;
export const AUTO_ON = /\b(?:manage|handle|look after|take care of|optimi[sz]e|drive|steer|run (?:it|this|them|things|everything|the (?:campaign|ads)))\b[^.?!]*\b(?:for me|for us|yourself|by yourself|on your own|automatically)\b|\bauto(?:-| )?(?:pilot|mode|matic(?:ally)?|mate(?: it)?)\b|\bautomate\b|\byou (?:decide|manage|handle|run|drive)(?: it)?\b|\btake (?:over|the wheel|it from here)\b|^(?:please )?(?:manage|handle) (?:it|this|the campaign)[.! ]*$|\bhands[- ]off\b|\bdo it yourself\b/;
export const AUTO_OFF = /\b(?:ask me first|ask first|ask before|stop managing|stop automat\w*|i(?:'| wi)ll decide|i decide|check with me|no auto(?:-| )?pilot|turn off auto\w*|manual(?:ly)?|(?:do not|don'?t) change anything (?:without|unless)|hands on|i(?:'| wi)ll (?:manage|handle|take) it(?: myself| from here)?)\b/;
export const UNDO_RE = /^(?:undo|un-?do|revert|roll ?back|put (?:it|that|them) back|take (?:it|that) back|change it back|go back|oops)\b|\bundo (?:that|it|the (?:last )?change)\b|\bthat was (?:a mistake|wrong)\b/;
/** what AVA may change by itself. A cost cap or a bid cap is a bid strategy, and "limit it to the US" is an
    audience: neither is this. */
export const LIMIT_RE = /\b(?:(?:my|your|the|a|spending|spend|ava'?s|that|this|no|any) limit|limit (?:of|to|is|at|=)? ?\$?\d+|(?:raise|increase|lift|lower|set|change|remove|up|higher|bigger) (?:\w+ ){0,2}limit|limit[.?!]*$|ceiling|(?:spending|spend|budget) allowance|most you (?:can|may) spend|max(?:imum)? (?:you|ava) (?:can|may) spend|how much (?:can|may) you spend|(?:you|ava) (?:can|may) spend (?:up to|more|\$?\d))\b|\b(?<!cost |bid )cap\b(?! of)/;
/** yes to what AVA proposed, said in a sentence */
export const APPLY_RE = /\bapply (?:it|that|this|them|the (?:change|suggestion|recommendation)|your (?:suggestion|recommendation))\b|\bdo what you (?:suggest\w*|said|think|recommend\w*|propos\w*)\b|\bgo with (?:that|it|your (?:suggestion|recommendation|plan|call))\b|\b(?:follow|take) your (?:own )?(?:advice|recommendation|suggestion)\b|\bdo (?:that|as you (?:say|suggest))\b|\bmake (?:the|that) change\b|\byour call\b/;
/** a question about how things stand, not an order: "are they live?", "did it launch?" */
export const STATE_Q = /^(?:is|are|did|does|has|have|was|were|when (?:did|does|do|will|is|are)|why (?:is|are|did|does|has|have|was|were|isn'?t|aren'?t|not))\b/;
/** a standing rule: "pause it if a lead costs more than $30" */
export const RULE_RE = /\b(?:if|whenever|every time|as soon as|once (?:it|they|an?|the|any)|when(?:ever)? (?:it|they|an?|the|any|cost|cpl|spend)|unless|automatically (?:pause|stop|raise|lower|scale))\b/;
/** see it: the review, the ads, the form */
export const SHOW_RE = /^(?:please |can i |could i |let me |i want to |i'?d like to |let'?s |can you |could you )?(?:show|open|see|view|review|preview|look|check|pull up|bring up|display)\b|\b(?:show me|let me see|can i see|take a look|look (?:at )?it over|the review|what does it look like|how does it look|what will it look like)\b/;
export const DAY_RE = /^(?:next day|a day later|tomorrow|the next morning|(?:skip|jump|go|fast.?forward|move)(?: ahead| forward| on)?(?: to| by)? (?:day (\d{1,2})|the next day|tomorrow|(?:a|one) (?:day|week)(?: later| ahead)?|next week)|day (\d{1,2}))\b/;

/* ---------- money ---------- */
const NUMS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "$90", "90 dollars", "90 a day", "budget 90", "to 90", "2k" */
export function moneyIn(L: string): number | undefined {
  const k = (n: string, thousand?: string) => Number(n.replace(/,/g, '')) * (thousand ? 1000 : 1);
  const m = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?/.exec(L) ?? /\b(\d[\d,]*(?:\.\d+)?)\s?(k)?\s*(?:dollars|usd|bucks)\b/.exec(L)
    ?? /\b(\d[\d,]*(?:\.\d+)?)\s?(k)?\s*(?:a day|a week|a month)\b/.exec(L)
    ?? /\b(?:budget|spend|limit|cap)(?: of| to| at| is| =|:)? (\d[\d,]*(?:\.\d+)?)\s?(k\b)?/.exec(L)
    ?? /\b(?:to|at) (\d{2,}[\d,]*)\s?(k\b)?(?! ?%)(?!\s*(?:days?|weeks?|months?|years?|seconds?|characters|leads|ads|videos|people|am|pm|:))\b/.exec(L);
  return m ? k(m[1], m[2]) : undefined;
}
/** a change of budget said without a figure: "double it", "20% more", "a bit less". The factor to apply. */
export function factorIn(L: string): number | undefined {
  const down = /\b(?:less|lower|reduce|decrease|cut|drop|down|trim|dial (?:it )?(?:back|down)|halve|half)\b/.test(L);
  const pc = /\b(\d{1,3})\s?(?:%|percent)/.exec(L);
  if (pc) return 1 + (down ? -1 : 1) * Number(pc[1]) / 100;
  if (/\b(?:double|twice|2x)\b/.test(L)) return 2;
  if (/\b(?:triple|3x)\b/.test(L)) return 3;
  if (/\b(?:halve|half|in half)\b/.test(L)) return 0.5;
  const word = NUMS.findIndex((w, i) => i > 1 && new RegExp(`\\b${w} times\\b`).test(L));
  if (word > 1) return word;
  if (/\b(?:more (?:budget|money|spend)|spend more|(?:increase|raise|bump|up|grow|boost)\b[^.?!]*\b(?:budget|spend)|(?:budget|spend)\b[^.?!]*\b(?:up|higher|more)|add (?:budget|money)|put more (?:money|budget)?)\b/.test(L)) return 1.2;
  if (/\b(?:less (?:budget|money|spend)|spend less|(?:lower|reduce|decrease|cut|drop|trim)\b[^.?!]*\b(?:budget|spend)|(?:budget|spend)\b[^.?!]*\b(?:down|lower|less))\b/.test(L)) return 0.8;
  return undefined;
}
/** a figure was set with a verb and nothing else: "go down to 100", "make it 100" */
export const SET_TO = /\b(?:go (?:up|down)|scale|make it|set it|change it|take it|move it|push it|up it|bring it|drop it|cut it|keep it|do it|try it)\b/;
/** the line is about the budget at all */
export const BUDGET_RE = /\b(?:budget|spend(?:ing)?|a day|money)\b|\$\s?\d/;
/** it names something a figure could belong to that is not the budget */
const NOT_BUDGET = /\b(?:ages?|aged|years?|women|men|people|audience|headline|description|text|copy|characters?|questions?|seconds?|days?|weeks?|months?|leads?|ads?|videos?|creatives?|limit|cap)\b/;
const CAP_BID = /\b(?:cost cap|cost per (?:result|lead|purchase)|bid cap|goal of|cost goal)\b/;
const amount = (n: string, thousand?: string) => Number(n.replace(/,/g, '')) * (thousand ? 1000 : 1);
/** a line that is nothing but a figure: "300", "$300 a day" */
export const bareAmount = (L: string): number | undefined => { const m = /^\$?\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?(?: a day| dollars| bucks| usd)?[.! ]*$/.exec(L.trim()); return m ? amount(m[1], m[2]) : undefined; };
/** The daily budget a line asks for, given what it is now: "$300 a day", "raise it to 300", "double it",
    "20% more", "a bit less". Undefined when the line does not ask for one. */
export function budgetSaid(L: string, now: number): number | undefined {
  if (CAP_BID.test(L)) return undefined;
  const bare = bareAmount(L);
  if (bare !== undefined) return Math.round(bare);
  const step = (f: number) => Math.max(5, Math.round((now * f) / 5) * 5);
  const pc = /\b\d{1,3}\s?(?:%|percent)/.test(L);
  if (pc) { const f = factorIn(L); return f !== undefined && !/\b(?:of (?:them|the leads)|qualified|rate|ctr)\b/.test(L) ? step(f) : undefined; }
  const strong = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?/.exec(L) ?? /\b(\d[\d,]*(?:\.\d+)?)\s?(k)?\s*(?:dollars|usd|bucks)\b/.exec(L) ?? /\b(\d[\d,]*(?:\.\d+)?)\s?(k)?\s*a day\b/.exec(L)
    ?? /\b(?:budget|spend)(?: of| to| at| is| =|:| should be| needs to be| must be| will be| can be)? (\d[\d,]*(?:\.\d+)?)\s?(k\b)?/.exec(L);
  if (strong) return Math.round(amount(strong[1], strong[2]));
  const f = factorIn(L);
  if (f !== undefined) return step(f);
  const weak = /\b(?:to|at) (\d{2,}[\d,]*)\s?(k\b)?/.exec(L);
  if (weak && /\b(?:budget|spend|raise|increase|lower|reduce|bump|go up|go down|scale|make it|set it|change it|take it|move it|push it|up it|bring it|drop it|cut it)\b/.test(L) && !NOT_BUDGET.test(L)) return Math.round(amount(weak[1], weak[2]));
  // "make it 100": a figure that ends the line, after a verb that sets something
  const end = /\b(?:make|set|change|keep|take|bring|drop|cut|lower|raise|bump|push|move|do|try) (?:it|that|this|the budget) (?:to |at )?(\d{2,}[\d,]*)\s?(k\b)?[.! ]*$/.exec(L);
  if (end && !NOT_BUDGET.test(L)) return Math.round(amount(end[1], end[2]));
  return undefined;
}
