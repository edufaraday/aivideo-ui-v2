/* The media panel. It is not on screen until it is asked for: in the Editor and on the Canvas a small floating
   island at the left holds a pink +, and that opens the panel beside it, over the work. In the Editor it is the
   complete panel, with its tools as tabs: Media (the project's pictures, clips and sound, with the prompt box at
   the foot), Text, Captions, Transitions, Effects and Audio. On the Canvas it is the media alone. Everything it
   makes goes on the timeline at the playhead, or drags onto the Canvas.
   Studio only, and desktop only: on phones the work takes the whole screen. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { PROMPT_SEED, type PromptSeed } from '@/shell/events';
import { stopAudio } from './playground/audio';
import { usePhone } from './playground/model';
import { CANVAS_TABS, TABS, TabIcon, type TabKey } from './media/icons';
import { MediaTab, useMediaCount } from './media/MediaTab';
import { TextTab } from './media/TextTab';
import { CaptionsTab } from './media/CaptionsTab';
import { TransitionsTab } from './media/TransitionsTab';
import { EffectsTab } from './media/EffectsTab';
import { AudioTab } from './media/AudioTab';
import { LS, type PromptApi, type PromptPrefill, type PromptRef, type TabProps } from './media/shared';
import type { Where } from './media/place';
import './assets.css';
import './media/media.css';

export { useProjectAssets, type AssetRef, type DrawerAsset } from './media/assets';

const OPEN_KEY = 'aivideo.media.open';
const W_KEY = 'aivideo.media.w';
const TAB_KEY = 'aivideo.media.tab';
const MIN_W = 340, MAX_W = 520, DEF_W = 392;
const clampW = (w: number) => Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
const colsFor = (w: number) => (w >= 468 ? 4 : 3);

const writeOpen = (pid: string, v: boolean) => {
  const all = LS.read<Record<string, boolean>>(OPEN_KEY, {});
  if (!!all[pid] === v) return;
  LS.write(OPEN_KEY, { ...all, [pid]: v });
};
const readTab = (): TabKey => {
  const t = LS.read<string>(TAB_KEY, 'media');
  return TABS.some((x) => x.key === t) ? (t as TabKey) : 'media';
};

/** The id of a project's media panel, for a button elsewhere that opens it (aria-controls). */
export const mediaPanelId = (projectId: string) => `ad-panel-${projectId}`;

/** floating: no rail; open, it floats over the work to the right of the island whose pink + opens it. On the
    Canvas it is the media alone; with tabsHead (the Editor) it is the complete panel, tools as tabs. */
export function AssetsDrawer({ project, open, onToggle, floating = false, tabsHead = false, startOpen = false, refsRequest = null }: {
  project: Project; open: boolean; onToggle: () => void; floating?: boolean;
  /** floating, with every tool as a tab and a close button (the Editor) */
  tabsHead?: boolean;
  /** the Editor of a project with footage and no cut yet: the panel is open on the way in */
  startOpen?: boolean;
  /** pictures picked outside the panel (on the board) to follow in the prompt box; a new `n` is a new request */
  refsRequest?: { n: number; refs: PromptRef[] } | null;
}) {
  const s = useAppState();
  const phone = usePhone();
  /** studio people on a computer; everyone else never sees the panel, so it leaves their memory alone */
  const shown = s.viewer.role === 'studio' && !phone;
  const { path, query } = useLocation();
  const count = useMediaCount(project);
  const [tab, setTabState] = useState<TabKey>(readTab);
  const [w, setW] = useState(() => clampW(Number(LS.read<number>(W_KEY, DEF_W)) || DEF_W));
  const [cols, setCols] = useState(() => colsFor(w));
  const [visited, setVisited] = useState<TabKey[]>(() => [...new Set<TabKey>(['media', readTab()])]);
  const rootRef = useRef<HTMLElement>(null);
  const promptApi = useRef<PromptApi | null>(null);
  const pendingPrompt = useRef<PromptPrefill | null>(null);
  const uploadRef = useRef<((files: File[]) => void) | null>(null);
  /** a file drag over the closed rail opens the panel once, not on every dragover */
  const openedForDrag = useRef(false);
  const synced = useRef<string | null>(null);
  const toggleRef = useRef(onToggle);
  toggleRef.current = onToggle;

  /* every project opens with the media panel closed, unless it is waiting to be cut (startOpen); the parent owns
     the state, so it is asked once on the way into each project. */
  useEffect(() => {
    if (!shown || floating || synced.current === project.id) return;
    synced.current = project.id;
    if (open !== startOpen) toggleRef.current();
  }, [project.id, open, shown, startOpen]);
  useEffect(() => { if (shown && !floating && synced.current === project.id) writeOpen(project.id, open); }, [open, project.id, shown, floating]);
  /* floating: Esc closes it and hands focus back to the + that opened it */
  useEffect(() => {
    if (!floating || !open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const inside = !!t && !!rootRef.current?.contains(t);
      // Esc in a field elsewhere (a canvas text being edited) belongs to that field
      if (!inside && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (inside) { e.preventDefault(); e.stopPropagation(); }
      toggleRef.current();
      if (inside) requestAnimationFrame(() => document.querySelector<HTMLElement>('.ck2-plus')?.focus({ preventScroll: true }));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [floating, open]);
  useEffect(() => { openedForDrag.current = false; }, [open]);

  const setTab = useCallback((t: TabKey) => {
    setTabState(t);
    setVisited((v) => (v.includes(t) ? v : [...v, t]));
    LS.write(TAB_KEY, t);
    stopAudio();
  }, []);

  /* other tabs reach the prompt box through the Media tab (kept mounted, so a draft survives switching) */
  const openPrompt = useCallback((x: PromptPrefill) => {
    setTab('media');
    if (promptApi.current) requestAnimationFrame(() => promptApi.current?.prefill(x));
    else pendingPrompt.current = x;
  }, [setTab]);
  /* the console is set up from somewhere else: a clip's "Continue this shot" hands over the frame the next shot
     starts on (whoever asks has opened the panel) */
  useEffect(() => {
    const seed = (e: Event) => {
      const d = (e as CustomEvent<PromptSeed>).detail;
      openPrompt({ kind: d.kind, prompt: d.prompt, first: d.first ? { ...d.first, type: 'image' } : undefined });
    };
    window.addEventListener(PROMPT_SEED, seed);
    return () => window.removeEventListener(PROMPT_SEED, seed);
  }, [openPrompt]);
  useEffect(() => {
    if (open && tab === 'media' && pendingPrompt.current && promptApi.current) {
      const x = pendingPrompt.current;
      pendingPrompt.current = null;
      requestAnimationFrame(() => promptApi.current?.prefill(x));
    }
  });

  /* references picked on the board go into the prompt box once it is there (the panel may have to open first) */
  const refsDone = useRef(0);
  useEffect(() => {
    if (!refsRequest || refsRequest.n === refsDone.current || !open || !promptApi.current) return;
    refsDone.current = refsRequest.n;
    const refs = refsRequest.refs;
    setTab('media');
    requestAnimationFrame(() => promptApi.current?.addRefs(refs));
  });

  if (!shown || (floating && !open)) return null;
  const onCanvas = path.endsWith('/canvas');
  const canvasOnly = floating && !tabsHead;
  const tabs = canvasOnly ? TABS.filter((t) => CANVAS_TABS.includes(t.key)) : TABS;
  const cur: TabKey = canvasOnly ? 'media' : tabs.some((t) => t.key === tab) ? tab : 'media';
  const where: Where = { projectId: project.id, onCanvas, onDoc: path.endsWith('/doc'), tl: query.get('tl') };
  const panelId = mediaPanelId(project.id);
  const props: TabProps = { project, where, cols, openPrompt };

  /* ---------- resizing: the edge writes a CSS variable while dragging, React hears about it once ---------- */
  const onGrip = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = rootRef.current;
    const grip = e.currentTarget;
    try { grip.setPointerCapture(e.pointerId); } catch { /* the pointer already went away */ }
    const x0 = e.clientX, w0 = w;
    let cur = w0;
    document.body.classList.add('ad-resizing');
    const move = (ev: PointerEvent) => {
      cur = clampW(w0 + ev.clientX - x0);
      el?.style.setProperty('--ad-w', `${cur}px`);
      const c = colsFor(cur);
      setCols((old) => (old === c ? old : c));
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      grip.removeEventListener('lostpointercapture', up);
      document.body.classList.remove('ad-resizing');
      setW(cur);
      LS.write(W_KEY, cur);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    grip.addEventListener('lostpointercapture', up);
  };
  const resizeTo = (n: number) => { const c = clampW(n); setW(c); setCols(colsFor(c)); LS.write(W_KEY, c); rootRef.current?.style.setProperty('--ad-w', `${c}px`); };
  const onGripKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    if (e.key === 'ArrowLeft') { e.preventDefault(); resizeTo(w - step); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); resizeTo(w + step); }
    else if (e.key === 'Home') { e.preventDefault(); resizeTo(MIN_W); }
    else if (e.key === 'End') { e.preventDefault(); resizeTo(MAX_W); }
  };

  /* ---------- files from the computer: anywhere on the panel (or the rail) goes to Media, never to the browser ---------- */
  const isFiles = (e: RDragEvent<HTMLElement>) => e.dataTransfer.types.includes('Files');
  const onFilesOver = (e: RDragEvent<HTMLElement>) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!open) {
      if (!openedForDrag.current) { openedForDrag.current = true; setTab('media'); toggleRef.current(); }
    } else if (tab !== 'media') setTab('media');
  };
  const onFilesDrop = (e: RDragEvent<HTMLElement>) => {
    if (!isFiles(e) || e.nativeEvent.defaultPrevented) return;
    e.preventDefault();
    const fs = [...e.dataTransfer.files];
    if (fs.length) uploadRef.current?.(fs);
  };

  /* ---------- tabs: arrows move between them, Home and End jump ---------- */
  const onTabsKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.key === cur);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setTab(tabs[n].key);
    requestAnimationFrame(() => document.getElementById(`ad-tab-${tabs[n].key}`)?.focus());
  };

  return (
    <aside ref={rootRef} className={`ad${floating ? ' is-float' : ''}${floating && tabsHead ? ' has-head' : ''}`} aria-label="Media panel" style={{ '--ad-w': `${w}px` } as CSSProperties} onDragOver={onFilesOver} onDrop={onFilesDrop}>
      {!open ? (
        <div className="ad-rail">
          {TABS.map((t, i) => (
            <button
              key={t.key}
              type="button"
              className={`ib ad-rail-t${t.key === tab ? ' last' : ''}`}
              aria-expanded={false}
              aria-label={i === 0 ? `Open the media panel, ${count} items` : `Open ${t.label}`}
              title={i === 0 ? `Media panel${onCanvas ? '' : '  A'}` : t.label}
              onClick={() => { setTab(t.key); toggleRef.current(); }}
            >
              <TabIcon name={t.key} />
            </button>
          ))}
          {/* Create: opens the panel with the cursor already in the prompt box */}
          <button
            type="button"
            className="ib ad-rail-pg"
            aria-label="Create: open the media panel and type a prompt"
            title="Create"
            onClick={() => {
              setTab('media'); pendingPrompt.current = {}; toggleRef.current();
              // and if the frame-based focus is late (a background tab), the cursor still lands in the prompt
              window.setTimeout(() => {
                const ta = rootRef.current?.querySelector<HTMLTextAreaElement>('.ad-panel textarea');
                if (ta && !rootRef.current?.contains(document.activeElement)) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
              }, 120);
            }}
          >
            <Icon name="sparkle" />
          </button>
        </div>
      ) : (
        <div className="ad-panel" id={panelId}>
          {/* v2: on the Canvas the panel is just the media (no tab header); the island's + and Esc close it */}
          <div className="ad-head" hidden={canvasOnly}>
            <div className="ad-tabs" role="tablist" aria-label="Media panel tools" onKeyDown={onTabsKey}>
              {tabs.map((t) => {
                const on = t.key === cur;
                return (
                  <button
                    key={t.key}
                    id={`ad-tab-${t.key}`}
                    type="button"
                    role="tab"
                    className="ad-tab"
                    aria-selected={on}
                    aria-controls={`ad-pane-${t.key}`}
                    aria-label={t.label}
                    tabIndex={on ? 0 : -1}
                    title={on ? t.hint : t.label}
                    onClick={() => setTab(t.key)}
                  >
                    <TabIcon name={t.key} />
                    {on ? <span className="ad-tab-l">{t.label}</span> : null}
                  </button>
                );
              })}
            </div>
            <button type="button" className="ib sm ad-close" aria-expanded={true} aria-controls={panelId} aria-label="Close the media panel" title={floating ? 'Close  Esc' : onCanvas ? 'Close' : 'Close  A'} onClick={onToggle}>
              <Icon name={floating ? 'close' : 'chevronLeft'} />
            </button>
          </div>
          <div className="ad-body">
            {visited.filter((k) => tabs.some((t) => t.key === k)).map((k) => (
              <div key={k} id={`ad-pane-${k}`} role="tabpanel" aria-labelledby={`ad-tab-${k}`} className="ad-pane" hidden={k !== cur}>
                {k === 'media' ? <MediaTab project={project} where={where} cols={cols} apiRef={promptApi} uploadRef={uploadRef} />
                  : k === 'text' ? <TextTab {...props} />
                  : k === 'captions' ? <CaptionsTab {...props} />
                  : k === 'transitions' ? <TransitionsTab {...props} />
                  : k === 'effects' ? <EffectsTab {...props} />
                  : <AudioTab {...props} />}
              </div>
            ))}
          </div>
          <div
            className="ad-grip"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the media panel"
            aria-valuemin={MIN_W}
            aria-valuemax={MAX_W}
            aria-valuenow={w}
            tabIndex={0}
            title="Drag to resize · double-click to reset"
            onPointerDown={onGrip}
            onKeyDown={onGripKey}
            onDoubleClick={() => resizeTo(DEF_W)}
          />
        </div>
      )}
    </aside>
  );
}
