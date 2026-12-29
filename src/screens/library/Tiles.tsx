/* Library tiles. Every item is the same square frame with its caption under it, the canvas's square-frame
   language: a matte (--surface-2) square with the work contained whole and centred inside it, whatever its shape.
   A portrait stays a portrait, a product shot a product shot, and a section is still one even grid. Voices are
   square too (play and a waveform), skills a small document, styles a 2×2 mosaic, brand a logo, colour or type plate.
   The same tile is used on the canvas, in the phone rows and as the drag ghost. */
import { memo, useEffect, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import type { LibraryItem } from '@/data/types';
import { KIND_LABEL } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { copyText } from '@/ui/toast';
import { toggleAudio, useAudioPlaying, useAudioProgress } from './audio';
import { Markdown, updatedShort, usedInText, Waveform } from './bits';
import { isSessionItem } from './intake';
import { ratioValue, skillOf } from '@/screens/home/skills';
import { SkillPicture } from '@/screens/home/SkillPanel';

/* ---------- small visuals ---------- */

/** a lazy image that falls back to a quiet icon when the file is gone (e.g. a session upload after a reload) */
export function Img({ src, icon = 'image', alt = '', className }: { src?: string; icon?: string; alt?: string; className?: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [src]);
  if (!src || bad) return <span className={`lb-noimg${className ? ' ' + className : ''}`} aria-hidden="true"><Icon name={icon} size={22} /></span>;
  return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" draggable={false} onError={() => setBad(true)} />;
}

export function Mosaic({ images, className }: { images: string[]; className?: string }) {
  const four = images.slice(0, 4);
  return (
    <div className={`lb-mosaic n${four.length}${className ? ' ' + className : ''}`}>
      {four.length ? four.map((src, i) => <Img key={src + i} src={src} icon="style" />) : <Img icon="style" />}
    </div>
  );
}

/** Colour dots that copy their hex. They sit above the tile's open button. */
export function Swatches({ item, limit = 6 }: { item: LibraryItem; limit?: number }) {
  const colors = (item.colors ?? []).slice(0, limit);
  return (
    <ul className="lb-swatches" aria-label={`${item.name}: copy a colour`}>
      {colors.map((c) => (
        <li key={c.hex + c.name}>
          <button
            type="button"
            className="lb-sw"
            onClick={(e) => { e.stopPropagation(); void copyText(c.hex, `Copied ${c.name} ${c.hex.toUpperCase()}`); }}
            aria-label={`Copy ${c.name}, ${c.hex}`}
            title={`${c.name} ${c.hex.toUpperCase()}`}
          >
            <span className="lb-sw-dot" style={{ background: c.hex }} />
            <span className="lb-sw-n ellipsis">{c.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PlayButton({ playKey, src, name, size }: { playKey: string; src: string; name: string; size?: 'sm' | 'lg' }) {
  const playing = useAudioPlaying(playKey);
  return (
    <button
      type="button"
      className={`lb-play${size ? ' ' + size : ''}`}
      aria-pressed={playing}
      aria-label={playing ? `Pause ${name}` : `Play ${name}`}
      title={playing ? 'Pause' : 'Play'}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleAudio(playKey, src); }}
    >
      <Icon name={playing ? 'pause' : 'play'} />
    </button>
  );
}

/** a waveform that fills while its key plays */
export function LiveWave({ playKey, seed, bars, className, onSeek }: { playKey: string; seed: string; bars?: number; className?: string; onSeek?: (f: number) => void }) {
  const progress = useAudioProgress(playKey);
  return <Waveform seed={seed} bars={bars} progress={progress} className={className} onSeek={onSeek} />;
}

export function voiceMeta(item: LibraryItem): string {
  return [item.voice?.accent, ...item.tags].filter(Boolean).join(' · ');
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

/** a plain file says what it is: "MP4 · 0:15", "PNG", "WAV · 0:06" */
export function fileMeta(item: LibraryItem): string {
  const f = item.file;
  const word = f?.type === 'video' ? 'Clip' : f?.type === 'image' ? 'Picture' : f?.type === 'audio' ? 'Sound' : 'Document';
  return `${word} · ${f?.duration ? clock(f.duration) : (f?.ext || 'file').toUpperCase()}`;
}

function metaOf(item: LibraryItem): string {
  if (item.kind === 'file') return fileMeta(item);
  if (item.kind === 'voice') {
    const takes = item.voice?.takes.length ?? 0;
    return [item.voice?.accent, takes ? `${takes} ${takes === 1 ? 'take' : 'takes'}` : ''].filter(Boolean).join(' · ') || 'Voice';
  }
  if (item.kind === 'skill') return updatedShort(item.updatedAt);
  return usedInText(item.usedIn.length) || item.tags.slice(0, 2).join(' · ') || updatedShort(item.updatedAt);
}

function SessionBadge({ item }: { item: LibraryItem }) {
  return isSessionItem(item) ? <span className="lb-badge" title="Audio, video and large files live in the browser tab they were added in">This tab only</span> : null;
}

/* ---------- the square: what each kind shows inside its frame ---------- */

function Square({ item, hover }: { item: LibraryItem; hover?: boolean }) {
  switch (item.kind) {
    case 'character':
      return (
        <div className="lb-tv">
          <Img src={item.images[0]} icon="character" className="lb-tv-m" />
          {hover && item.video ? <video className="lb-tv-m" src={item.video} autoPlay muted loop playsInline aria-hidden="true" /> : null}
          {item.video ? <span className="lb-tv-clip" aria-hidden="true"><Icon name="play" size={11} /></span> : null}
          <SessionBadge item={item} />
        </div>
      );
    case 'product':
      return <div className="lb-tv"><Img src={item.images[0]} icon="product" className="lb-tv-m" /><SessionBadge item={item} /></div>;
    case 'style':
      return <div className="lb-tv"><Mosaic images={item.images} /><SessionBadge item={item} /></div>;
    case 'brand':
      if (item.colors?.length) return <div className="lb-tv lb-plate"><Swatches item={item} /></div>;
      if (item.fonts?.length) {
        return (
          <div className="lb-tv lb-plate">
            <div className="lb-fonts">
              {item.fonts.slice(0, 3).map((f) => (
                <div key={f.name} className="lb-font">
                  <span className="lb-font-n ellipsis" style={{ fontFamily: `"${f.name}", var(--font-ui)` }}>{f.name}</span>
                  <span className="lb-font-r ellipsis">{f.role}</span>
                </div>
              ))}
            </div>
          </div>
        );
      }
      return <div className="lb-tv"><Img src={item.images[0]} icon="brand" className="lb-tv-m" /><SessionBadge item={item} /></div>;
    case 'voice':
      return (
        <div className="lb-tv lb-tv-voice">
          <PlayButton playKey={item.id} src={item.audio ?? ''} name={item.name} size="lg" />
          <LiveWave playKey={item.id} seed={item.id} bars={28} className="lb-tv-wave" />
          <SessionBadge item={item} />
        </div>
      );
    case 'file': {
      const f = item.file;
      if (f?.type === 'audio' && item.audio) {
        return (
          <div className="lb-tv lb-tv-voice">
            <PlayButton playKey={item.id} src={item.audio} name={item.name} size="lg" />
            <LiveWave playKey={item.id} seed={item.id} bars={28} className="lb-tv-wave" />
          </div>
        );
      }
      if (item.images[0]) {
        return (
          <div className="lb-tv">
            <Img src={item.images[0]} icon={item.video ? 'film' : 'image'} className="lb-tv-m" />
            {hover && item.video ? <video className="lb-tv-m" src={item.video} autoPlay muted loop playsInline aria-hidden="true" /> : null}
            {item.video ? <span className="lb-tv-clip" aria-hidden="true"><Icon name="play" size={11} /></span> : null}
            <SessionBadge item={item} />
          </div>
        );
      }
      return (
        <div className="lb-tv lb-tv-doc">
          <div className="lb-doc">
            <span className="lb-doc-w">{(f?.ext || 'file').toUpperCase()}</span>
            <div className="lb-doc-b lb-doc-code" aria-hidden="true">{f?.text ?? item.description}</div>
          </div>
        </div>
      );
    }
    case 'skill': {
      // one that can be run shows what it makes, and plays under the pointer; a set of rules shows its words
      const run = skillOf(item);
      if (run) {
        return (
          <div className="lb-tv lb-tv-sk" data-kind={run.show.kind} style={{ '--ar': ratioValue(run.show.ratio) } as CSSProperties}>
            <SkillPicture sk={run} play={hover} />
            {run.show.seconds ? <span className="lb-tv-clip" aria-hidden="true"><Icon name="play" size={11} /></span> : null}
          </div>
        );
      }
      return (
        <div className="lb-tv lb-tv-doc">
          <div className="lb-doc">
            {item.skill?.trigger ? <span className="lb-doc-w">When: {item.skill.trigger}</span> : null}
            <div className="lb-doc-b" aria-hidden="true"><Markdown text={item.skill?.body || item.description} compact skipTitle={item.name} /></div>
          </div>
        </div>
      );
    }
  }
}

/** the square and the caption, with nothing interactive around them (the drag ghost and the phone rows use it too) */
export function TileBody({ item, hover }: { item: LibraryItem; hover?: boolean }) {
  return (
    <>
      <Square item={item} hover={hover} />
      <span className="lb-cap">
        <span className="lb-cap-n ellipsis">{item.name}</span>
        <span className="lb-cap-m ellipsis">{metaOf(item)}</span>
      </span>
    </>
  );
}

/* ---------- a whole tile: the body plus one button that opens it ---------- */

type TileProps = {
  item: LibraryItem;
  onOpen: (id: string) => void;
  /** a press on the tile: the canvas starts its own drag (to another section) or pan from here */
  onPress?: (e: RPointerEvent<HTMLElement>, id: string) => void;
  /** where it sits in its section, in world units (plain numbers so memo holds while the page re-renders) */
  x?: number;
  y?: number;
  w?: number;
  className?: string;
  selected?: boolean;
};

const sameList = (a?: readonly unknown[], b?: readonly unknown[]) => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));

/** The store clones the whole state on every change, so items are new objects each time. A tile only re-renders
    when something it draws changed. */
function sameTileItem(a: LibraryItem, b: LibraryItem): boolean {
  if (a === b) return true;
  return a.id === b.id && a.kind === b.kind && a.name === b.name && a.description === b.description && a.updatedAt === b.updatedAt
    && a.video === b.video && a.audio === b.audio && sameList(a.images, b.images) && sameList(a.tags, b.tags) && a.usedIn.length === b.usedIn.length
    && JSON.stringify(a.colors ?? null) === JSON.stringify(b.colors ?? null) && JSON.stringify(a.fonts ?? null) === JSON.stringify(b.fonts ?? null)
    && a.voice?.accent === b.voice?.accent && a.voice?.takes.length === b.voice?.takes.length
    && a.skill?.trigger === b.skill?.trigger && a.skill?.body === b.skill?.body && a.file?.type === b.file?.type && a.file?.ext === b.file?.ext;
}

const sameTile = (p: TileProps, n: TileProps) =>
  p.onOpen === n.onOpen && p.onPress === n.onPress && p.x === n.x && p.y === n.y && p.w === n.w
  && p.className === n.className && p.selected === n.selected && sameTileItem(p.item, n.item);

export const Tile = memo(function Tile({ item, onOpen, onPress, x, y, w, className, selected }: TileProps) {
  const [hover, setHover] = useState(false);
  const K = KIND_LABEL[item.kind];
  const style: CSSProperties | undefined = x !== undefined && y !== undefined ? { transform: `translate(${x}px, ${y}px)`, width: w } : undefined;
  return (
    <article
      className={`lb-it lb-it-${item.kind}${selected ? ' is-sel' : ''}${className ? ' ' + className : ''}`}
      data-tile=""
      data-id={item.id}
      data-kind={item.kind}
      data-ck-own={onPress ? '' : undefined}
      style={style}
      onPointerDown={onPress ? (e) => onPress(e, item.id) : undefined}
      onPointerEnter={item.video ? (e) => { if (e.pointerType === 'mouse') setHover(true); } : undefined}
      onPointerLeave={item.video ? () => setHover(false) : undefined}
    >
      <TileBody item={item} hover={hover} />
      <button
        type="button"
        className="lb-it-open"
        aria-label={`${item.name}, ${K.one.toLowerCase()}`}
        aria-current={selected ? 'true' : undefined}
        onClick={() => onOpen(item.id)}
      />
    </article>
  );
}, sameTile);
