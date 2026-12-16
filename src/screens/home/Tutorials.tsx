/* Home · tutorials. Four short lessons as small tiles: a frame, a title, a length. A click plays the lesson in a
   dialog, which steps on to the next one. Nothing is counted or ticked off: a lesson is something to watch, not a
   job to finish. */
import { useState } from 'react';
import { Icon } from '@/ui/Icon';
import { Dialog } from '@/ui/parts';

type Lesson = { id: string; title: string; min: number; poster: string; video: string };

const LESSONS: Lesson[] = [
  { id: 'first', title: 'Your first video', min: 3, poster: '/media/poster/host.jpg', video: '/media/video/host.mp4' },
  { id: 'canvas', title: 'Brainstorm on the Canvas', min: 4, poster: '/media/poster/clip_canvas.jpg', video: '/media/video/clip_canvas.mp4' },
  { id: 'review', title: 'Review with comments', min: 2, poster: '/media/poster/clip_ui.jpg', video: '/media/video/clip_ui.mp4' },
  { id: 'ava', title: 'Edit by asking AVA', min: 3, poster: '/media/poster/creator.jpg', video: '/media/video/creator.mp4' },
  { id: 'mcp', title: 'Connect your AI tools', min: 2, poster: '/media/poster/clip_flow.jpg', video: '/media/video/clip_flow.mp4' },
];
/** Home shows the first four; the fifth is one "Next" away in the player */
const ON_HOME = 4;

export function Tutorials() {
  const [open, setOpen] = useState<number | null>(null);
  const cur = open === null ? null : LESSONS[open];

  return (
    <section className="hm-sec quiet hm-learn" aria-labelledby="hm-learn-h">
      <div className="hm-sec-h">
        <h2 id="hm-learn-h" className="hm-h">Tutorials</h2>
      </div>
      <ul className="hm-tiles">
        {LESSONS.slice(0, ON_HOME).map((l, i) => (
          <li key={l.id} className="hm-tile">
            <button type="button" className="hm-tile-a" onClick={() => setOpen(i)} aria-haspopup="dialog" aria-label={`Play the tutorial ${l.title}, ${l.min} minutes`}>
              <span className="hm-tile-th wide">
                <img src={l.poster} alt="" loading="lazy" decoding="async" />
                <span className="hm-tile-play" aria-hidden="true"><Icon name="play" size={10} /></span>
              </span>
              <span className="hm-tile-b">
                <span className="hm-tile-t">{l.title}</span>
                <span className="hm-tile-s">{l.min} min</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Dialog
        open={!!cur}
        onClose={() => setOpen(null)}
        title={cur ? cur.title : ''}
        width={880}
        footer={cur && open !== null ? (
          <div className="hm-learn-f">
            <span className="hm-learn-n">{open + 1} of {LESSONS.length} · {cur.min} min</span>
            <span className="hm-learn-nav">
              <button type="button" className="btn ghost sm" disabled={open === 0} onClick={() => setOpen(open - 1)}>
                <Icon name="arrowLeft" size={15} />Previous
              </button>
              {open < LESSONS.length - 1 ? (
                <button type="button" className="btn ink sm" onClick={() => setOpen(open + 1)}>Next<Icon name="arrowRight" size={15} /></button>
              ) : (
                <button type="button" className="btn ink sm" onClick={() => setOpen(null)}>Done</button>
              )}
            </span>
          </div>
        ) : undefined}
      >
        {cur ? <video key={cur.id} className="hm-learn-v" src={cur.video} poster={cur.poster} controls autoPlay playsInline /> : null}
      </Dialog>
    </section>
  );
}
