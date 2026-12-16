/* Home · the desktop app, as one line at the foot of the page: the mark, what it is for, where to get it.
   It can be put away; the choice is kept on this device. */
import { useState } from 'react';
import { Icon } from '@/ui/Icon';

const KEY = 'aivideo.home.appBanner';
const SITE = 'https://www.aivideo.com/';

function readHidden(): boolean {
  try { return localStorage.getItem(KEY) === 'hidden'; } catch { return false; }
}

/** AIVideo's mark: a cut gem, drawn as a line. */
export function GemMark({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="hm-gem">
      <g transform="rotate(-12 16 16)" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round">
        <path d="M9.5 7.5h13L27.5 13 16 26.5 4.5 13z" />
        <path d="M4.5 13h23" />
        <path d="M9.5 7.5 12.3 13 16 7.5l3.7 5.5 2.8-5.5" />
        <path d="M12.3 13 16 26.5 19.7 13" />
      </g>
    </svg>
  );
}

export function DesktopLine() {
  const [hidden, setHidden] = useState(readHidden);
  if (hidden) return null;
  const hide = () => {
    try { localStorage.setItem(KEY, 'hidden'); } catch { /* private mode: it shows again next time */ }
    setHidden(true);
  };
  return (
    <aside className="hm-desk" aria-label="Desktop app">
      <span className="hm-desk-i" aria-hidden="true"><GemMark size={18} /></span>
      <p className="hm-desk-t"><b>AIVideo for desktop</b><span>Faster renders, footage straight from your disk, and a ping when a video is ready.</span></p>
      <span className="hm-desk-a">
        <a className="hm-desk-l" href={SITE} target="_blank" rel="noopener noreferrer"><Icon name="download" size={15} />Mac<span className="vh"> download (opens aivideo.com in a new tab)</span></a>
        <a className="hm-desk-l" href={SITE} target="_blank" rel="noopener noreferrer">Windows<span className="vh"> download (opens aivideo.com in a new tab)</span></a>
      </span>
      <button type="button" className="ib sm hm-desk-x" onClick={hide} aria-label="Hide the desktop app line" title="Hide"><Icon name="close" size={14} /></button>
    </aside>
  );
}
