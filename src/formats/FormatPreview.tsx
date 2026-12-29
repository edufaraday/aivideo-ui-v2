/* Preview a format: its video (or still) large, what makes it work, who saved it, what it's made with, and
   "Use template". Studio can delete it from here. */
import { useEffect, useRef, useState } from 'react';
import { actions, fmtAgoLong, fmtTime, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Format } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Avatar, Dialog } from '@/ui/parts';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { madeWith, prefersReducedMotion, startFromFormat } from './model';
import './formats.css';

export function FormatPreview({ format, onClose }: { format?: Format; onClose: () => void }) {
  return (
    <Dialog open={!!format} onClose={onClose} title={format?.name ?? ''} width={860}>
      {format ? <Body key={format.id} f={format} onClose={onClose} /> : null}
    </Dialog>
  );
}

function Body({ f, onClose }: { f: Format; onClose: () => void }) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const by = sel.person(s, f.by);
  const source = f.sourceProjectId ? sel.project(s, f.sourceProjectId) : undefined;
  const made = madeWith(s, source?.id);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(() => prefersReducedMotion());
  const [muted, setMuted] = useState(true);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => setPaused(true));
  }, [paused]);
  useEffect(() => { if (videoRef.current) videoRef.current.muted = muted; }, [muted]);

  const use = () => { onClose(); startFromFormat(f.id); };
  const remove = () => {
    actions.deleteFormat(f.id);
    onClose();
    toast(`Deleted the “${f.name}” template`);
  };

  return (
    <div className="fm-pv">
      <div className="fm-pv-media" data-tall={f.aspect === '9:16' || f.aspect === '4:5' ? f.aspect : undefined}>
        {f.video ? (
          <>
            <video
              ref={videoRef}
              src={f.video}
              poster={f.poster}
              autoPlay={!paused}
              muted
              loop
              playsInline
              onClick={() => setPaused((p) => !p)}
              aria-label={`${f.name}, ${f.summary}`}
            />
            <div className="fm-pv-ctl">
              <button type="button" className="fm-pv-c" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play' : 'Pause'}>
                <Icon name={paused ? 'play' : 'pause'} size={16} />
              </button>
              <button type="button" className="fm-pv-c" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Mute'} aria-pressed={!muted}>
                <Icon name={muted ? 'mute' : 'volume'} size={16} />
              </button>
            </div>
          </>
        ) : (
          <img src={f.poster} alt={`${f.name}, ${f.summary}`} />
        )}
      </div>

      <div className="fm-pv-b">
        <div className="fm-pv-meta">
          <span className="tag">{f.category}</span>
          <span>{f.summary}</span>
        </div>
        <p className="fm-pv-d">{f.description}</p>

        <dl className="fm-pv-dl">
          <div>
            <dt>Saved by</dt>
            <dd><Avatar person={by} size="xs" /><span>{by.short}, {fmtAgoLong(f.createdAt)}</span></dd>
          </div>
          <div>
            <dt>Used</dt>
            <dd>{f.uses === 0 ? 'Not yet' : f.uses === 1 ? 'Once' : `${f.uses} times`}</dd>
          </div>
          {f.duration ? (
            <div>
              <dt>Length</dt>
              <dd className="num">{fmtTime(f.duration)} · {f.aspect}</dd>
            </div>
          ) : (
            <div>
              <dt>Shape</dt>
              <dd>{f.aspect}</dd>
            </div>
          )}
          {source ? (
            <div>
              <dt>From</dt>
              <dd><Link to={routes.project(source.id)} className="fm-pv-src" onClick={onClose}><span className="ellipsis">{source.title}</span><Icon name="arrowRight" size={14} /></Link></dd>
            </div>
          ) : null}
        </dl>

        {made.length ? (
          <div className="fm-pv-made">
            <span className="label">Made with</span>
            <ul className="fm-chips">
              {made.slice(0, 8).map((i) => (
                <li key={i.id}>
                  <Link to={routes.libraryItem(i.id, i.libraryId)} className="fm-chip" onClick={onClose} title={`${KIND_LABEL[i.kind].one}: ${i.name}`}>
                    <span className="fm-chip-th">{i.images[0] ? <img src={i.images[0]} alt="" loading="lazy" /> : <Icon name={KIND_LABEL[i.kind].icon} size={13} />}</span>
                    <span className="ellipsis">{i.name}</span>
                  </Link>
                </li>
              ))}
              {made.length > 8 ? <li className="fm-chip fm-chip-more">+{made.length - 8}</li> : null}
            </ul>
          </div>
        ) : null}

        <div className="fm-pv-f">
          {studio ? (
            confirm ? (
              <span className="fm-pv-del">
                <span>Delete for everyone?</span>
                <button type="button" className="btn sm ghost" onClick={() => setConfirm(false)}>Cancel</button>
                <button type="button" className="btn sm line fm-pv-del-y" onClick={remove}>Delete</button>
              </span>
            ) : (
              <button type="button" className="btn sm ghost fm-pv-del-b" onClick={() => setConfirm(true)}><Icon name="trash" />Delete</button>
            )
          ) : <span />}
          <button type="button" className="btn pri lg" onClick={use}>Use template</button>
        </div>
      </div>
    </div>
  );
}
