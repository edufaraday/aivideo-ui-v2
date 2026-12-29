/* The three frames of a project, small: paper (the Doc), the wall (the Canvas), the screen (the Editor).
   Home offers them as three ways to start; a project's strip uses them to move between its views. With real
   content they show it (the page's lines, the board's pictures, the latest frame); without, a drawing of each. */
import type { CSSProperties } from 'react';

export type FrameView = 'doc' | 'canvas' | 'editor';

export function MiniFrame({ view, images, lines, poster }: { view: FrameView; images?: string[]; lines?: number; poster?: string }) {
  if (view === 'doc') {
    const n = Math.max(2, Math.min(4, lines ?? 3));
    return (
      <span className="mf mf-doc" aria-hidden="true">
        <i className="mf-l mf-l-t" />
        {Array.from({ length: n }, (_, i) => <i key={i} className="mf-l" style={{ width: `${[86, 72, 80, 54][i]}%` } as CSSProperties} />)}
      </span>
    );
  }
  if (view === 'canvas') {
    const imgs = (images ?? []).slice(0, 3);
    return (
      <span className={`mf mf-canvas${imgs.length ? ' has' : ''}`} aria-hidden="true">
        {imgs.length
          ? imgs.map((src, i) => <i key={i} className="mf-pic" style={{ backgroundImage: `url(${src})` }} />)
          : <><i className="mf-pic p1" /><i className="mf-pic p2" /><i className="mf-pic p3" /></>}
      </span>
    );
  }
  return (
    <span className={`mf mf-editor${poster ? ' has' : ''}`} aria-hidden="true" style={poster ? { backgroundImage: `url(${poster})` } : undefined}>
      {poster ? null : <i className="mf-play" />}
      <i className="mf-bar" />
    </span>
  );
}
