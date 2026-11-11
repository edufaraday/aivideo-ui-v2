/* Home · Learn AIVideo. A short course, not another row of cards: the next lesson sits in a framed player on the
   left, the numbered lessons run down the right with their length and a check once watched. Each lesson plays in a
   dialog that steps to the next one. What someone has watched is a per-viewer convenience kept in localStorage. */
import { useCallback, useMemo, useState } from 'react';
import { Icon } from '@/ui/Icon';
import { Dialog } from '@/ui/parts';
import './tutorials.css';

type Lesson = { id: string; title: string; blurb: string; topic: string; min: number; poster: string; video: string };

const LESSONS: Lesson[] = [
  { id: 'first', title: 'Your first video', blurb: 'Describe it in a sentence, pick a look, get a first cut.', topic: 'Basics', min: 3, poster: '/media/poster/host.jpg', video: '/media/video/host.mp4' },
  { id: 'canvas', title: 'Brainstorm on the canvas', blurb: 'Pin references, group ideas and choose a direction.', topic: 'Ideas', min: 4, poster: '/media/poster/clip_canvas.jpg', video: '/media/video/clip_canvas.mp4' },
  { id: 'review', title: 'Review with comments', blurb: 'Share a version and collect notes right on the frame.', topic: 'Feedback', min: 2, poster: '/media/poster/clip_ui.jpg', video: '/media/video/clip_ui.mp4' },
  { id: 'ava', title: 'Edit by asking AVA', blurb: 'Ask for changes in plain words and keep the ones you like.', topic: 'AVA', min: 3, poster: '/media/poster/creator.jpg', video: '/media/video/creator.mp4' },
  { id: 'mcp', title: 'Connect your AI tools', blurb: 'Start and edit projects from the assistants you already use.', topic: 'MCP', min: 2, poster: '/media/poster/clip_flow.jpg', video: '/media/video/clip_flow.mp4' },
];

const TOTAL = LESSONS.reduce((n, l) => n + l.min, 0);
const KEY = 'aiv.learn.done';
const num = (i: number) => String(i + 1).padStart(2, '0');

function readDone(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function Tutorials() {
  const [done, setDone] = useState<string[]>(readDone);
  const [open, setOpen] = useState<number | null>(null);

  const markDone = useCallback((id: string) => {
    setDone((d) => {
      if (d.includes(id)) return d;
      const next = [...d, id];
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private window: progress just isn't kept */ }
      return next;
    });
  }, []);

  const count = LESSONS.filter((l) => done.includes(l.id)).length;
  const allDone = count === LESSONS.length;
  const upNext = useMemo(() => {
    const i = LESSONS.findIndex((l) => !done.includes(l.id));
    return i < 0 ? 0 : i;
  }, [done]);
  const feat = LESSONS[upNext];
  const featCta = allDone ? 'Watch again' : count === 0 ? 'Play lesson' : 'Continue';
  const featTag = allDone ? 'Course complete' : count === 0 ? 'Start here' : 'Up next';

  const cur = open === null ? null : LESSONS[open];

  return (
    <section className="hm-sec lr" aria-labelledby="lr-h">
      <header className="lr-head">
        <div className="lr-head-t">
          <span className="lr-eyebrow">Course · {LESSONS.length} lessons · {TOTAL} min</span>
          <h2 id="lr-h" className="lr-h">Learn AIVideo</h2>
          <p className="lr-sub">From a first video to your own AI tools, one short lesson at a time.</p>
        </div>
        <div className="lr-prog" role="img" aria-label={`${count} of ${LESSONS.length} lessons watched`}>
          <span className="lr-prog-n"><b>{count}</b>/{LESSONS.length} watched</span>
          <span className="lr-prog-bar" aria-hidden="true">
            {LESSONS.map((l) => <i key={l.id} data-on={done.includes(l.id) ? '' : undefined} />)}
          </span>
        </div>
      </header>

      <div className="lr-body">
        <button type="button" className="lr-feat" onClick={() => setOpen(upNext)} aria-label={`${featCta}: lesson ${num(upNext)}, ${feat.title}, ${feat.min} min`}>
          <span className="lr-player">
            <img src={feat.poster} alt="" loading="lazy" decoding="async" />
            <span className="lr-player-top" aria-hidden="true">
              <span className="lr-chip">{featTag}</span>
              <span className="lr-player-n">Lesson {num(upNext)} of {num(LESSONS.length - 1)}</span>
            </span>
            <span className="lr-play" aria-hidden="true"><Icon name="play" size={26} /></span>
            <span className="lr-chrome" aria-hidden="true">
              <span className="lr-scrub"><i /></span>
              <span className="lr-tc">0:00 / {feat.min}:00</span>
            </span>
          </span>
          <span className="lr-feat-b">
            <span className="lr-feat-k">{feat.topic}</span>
            <span className="lr-feat-t">{feat.title}</span>
            <span className="lr-feat-s">{feat.blurb}</span>
            <span className="btn ink sm lr-feat-cta" aria-hidden="true"><Icon name="play" size={14} />{featCta}</span>
          </span>
        </button>

        <ol className="lr-list" aria-label="Lessons">
          {LESSONS.map((l, i) => {
            const isDone = done.includes(l.id);
            const isNext = !allDone && i === upNext;
            return (
              <li key={l.id}>
                <button
                  type="button"
                  className="lr-row"
                  data-done={isDone ? '' : undefined}
                  data-next={isNext ? '' : undefined}
                  onClick={() => setOpen(i)}
                  aria-label={`Lesson ${num(i)}: ${l.title}, ${l.min} min${isDone ? ', watched' : isNext ? ', up next' : ''}`}
                >
                  <span className="lr-num" aria-hidden="true">{num(i)}</span>
                  <span className="lr-row-b">
                    <span className="lr-row-t">{l.title}</span>
                    <span className="lr-row-s">{l.blurb}</span>
                  </span>
                  <span className="lr-len" aria-hidden="true">{l.min} min</span>
                  <span className="lr-mark" aria-hidden="true">
                    {isDone ? <Icon name="check" size={12} /> : <Icon name="play" size={10} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <Dialog
        open={!!cur}
        onClose={() => setOpen(null)}
        title={cur ? `${num(open ?? 0)} · ${cur.title}` : ''}
        width={880}
        footer={cur && open !== null ? (
          <div className="lr-dlg-f">
            <span className="lr-dlg-n">Lesson {num(open)} of {num(LESSONS.length - 1)} · {cur.min} min</span>
            <span className="lr-dlg-nav">
              <button type="button" className="btn ghost sm" disabled={open === 0} onClick={() => setOpen(open - 1)}>
                <Icon name="arrowLeft" size={15} />Previous
              </button>
              {open < LESSONS.length - 1 ? (
                <button type="button" className="btn ink sm" onClick={() => { markDone(cur.id); setOpen(open + 1); }}>
                  Next lesson<Icon name="arrowRight" size={15} />
                </button>
              ) : (
                <button type="button" className="btn ink sm" onClick={() => { markDone(cur.id); setOpen(null); }}>
                  Finish course<Icon name="check" size={15} />
                </button>
              )}
            </span>
          </div>
        ) : undefined}
      >
        {cur ? (
          <video
            key={cur.id}
            className="lr-video"
            src={cur.video}
            poster={cur.poster}
            controls
            autoPlay
            playsInline
            onEnded={() => markDone(cur.id)}
            onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration && v.currentTime / v.duration > 0.6) markDone(cur.id); }}
          />
        ) : null}
      </Dialog>
    </section>
  );
}
