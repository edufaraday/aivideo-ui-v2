/* The floating island on the left of every canvas, and the popovers that open beside it. It matches the product's
   canvas: Select, Hand, a hairline, the pink + (Add), the host's own button (e.g. Library section), Shapes, Frame,
   Text, Comment, Stamp, a hairline, Layers. The active tool sits in a soft filled square. */
import {
  useEffect, useLayoutEffect, useRef, useState,
  type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode, type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/ui/Icon';
import { Switch } from '@/ui/parts';
import { SHAPES, STAMPS, clamp, type LineKind, type ShapeKind, type StampKind } from './board';
import { CkIcon } from './icons';
import { SETTING_ROWS, canvasSettings, useCanvasSettings } from './settings';
import { useValue, type Value } from './value';
import './canvaskit.css';

export type Tool = 'select' | 'hand' | ShapeKind | LineKind | 'frame' | 'text' | 'sticky' | 'comment' | 'stamp';
export const isShapeTool = (t: Tool): t is ShapeKind | LineKind => t === 'rect' || t === 'ellipse' || t === 'triangle' || t === 'arrow' || t === 'line';
/** tools that only make things: hidden from people who can only look (they can still comment and stamp) */
export const EDIT_TOOLS: Tool[] = ['rect', 'ellipse', 'triangle', 'arrow', 'line', 'frame', 'text', 'sticky'];

/** an extra row a host adds to the + popover */
export type AddMenuItem = { label: string; icon?: ReactNode; hint?: string; onSelect: () => void; disabled?: boolean };
/** what the + popover can put at the centre of the view */
export type AddWhat = 'text' | 'sticky' | 'frame' | ShapeKind | LineKind;

/* ====================================================================================================
   island button + popover: exported so a host's islandSlot looks and behaves exactly like the rest
   ==================================================================================================== */

/** A mouse press on a tool button doesn't take focus, so Space still pans and V, H, T… still switch tools right after
    a click (a focused button would swallow Space). A text being edited is finished first, as any click away would. */
export function keepCanvasFocus(e: RPointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  e.preventDefault();
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) a.blur();
}

export function IslandButton({ label, hotkey, icon, pressed, expanded, haspopup, primary, onClick, btnRef, className, controls }: {
  label: string;
  /** shown in the tooltip, e.g. "V" or "⇧S" */
  hotkey?: string;
  /** a kit icon name, or any node */
  icon: string | ReactNode;
  /** the tool is on (soft filled square) */
  pressed?: boolean;
  expanded?: boolean;
  haspopup?: boolean;
  /** the pink + */
  primary?: boolean;
  onClick: () => void;
  btnRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
  /** id of the panel this button opens (aria-controls) */
  controls?: string;
}) {
  return (
    <button
      ref={btnRef}
      type="button"
      className={`ck2-ib${primary ? ' is-add' : ''}${className ? ' ' + className : ''}`}
      aria-label={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      aria-haspopup={haspopup ? 'menu' : undefined}
      aria-expanded={haspopup ? !!expanded : undefined}
      aria-keyshortcuts={hotkey && hotkey.length === 1 ? hotkey : undefined}
      aria-controls={controls}
      data-tip={expanded ? undefined : hotkey ? `${label}  ${hotkey}` : label}
      onPointerDown={keepCanvasFocus}
      onClick={onClick}
    >
      {typeof icon === 'string' ? <CkIcon name={icon} /> : icon}
    </button>
  );
}

/** open state and the button a popover hangs from */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const close = (refocus: boolean) => { setOpen(false); if (refocus) btn.current?.focus({ preventScroll: true }); };
  return { open, setOpen, btn, close };
}

/** A small glass popover that opens to the right of the island, its top level with the button that opened it.
    Mounted only while open. Esc and Tab close it and give focus back to the button; a click elsewhere closes it;
    arrow keys, Home and End move between its items. */
export function IslandPopover({ anchor, onClose, label, className, children }: {
  anchor: RefObject<HTMLElement | null>;
  /** refocus: hand focus back to the button (Esc, Tab); false when a click outside or a choice moved on */
  onClose: (refocus: boolean) => void;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const a = anchor.current, m = ref.current;
    if (!a || !m) return;
    const isl = (a.closest('.ck2-isl') as HTMLElement | null) ?? a;
    const r = a.getBoundingClientRect(), ir = isl.getBoundingClientRect();
    const mw = m.offsetWidth, mh = m.offsetHeight, W = window.innerWidth, H = window.innerHeight;
    setPos({ left: clamp(ir.right + 10, 8, Math.max(8, W - mw - 8)), top: clamp(r.top - 6, 8, Math.max(8, H - mh - 8)) });
  }, [anchor]);

  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];

  useEffect(() => {
    const t = window.setTimeout(() => {
      const list = items();
      (list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0])?.focus({ preventScroll: true });
    }, 0);
    const down = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchor.current?.contains(target)) return;
      close.current(false);
    };
    // capture + stopImmediatePropagation: Esc closes only this popover, never the canvas selection behind it
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close.current(true);
    };
    const resize = () => close.current(false);
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', resize);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', resize);
    };
  }, [anchor]);

  const onKey = (e: RKeyboardEvent) => {
    if (e.key === 'Tab') { e.preventDefault(); close.current(true); return; }
    const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight', back = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
    if (!fwd && !back && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    e.stopPropagation();
    const list = items();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (fwd ? 1 : -1) + list.length) % list.length;
    list[n].focus({ preventScroll: true });
  };

  return createPortal(
    <div
      ref={ref}
      className={`ck2-pop${className ? ' ' + className : ''}`}
      role="menu"
      aria-label={label}
      onKeyDown={onKey}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
    >
      {children}
    </div>,
    document.body,
  );
}

/* ====================================================================================================
   the island
   ==================================================================================================== */

export function Island({
  tool, onTool, readOnly, shape, stamp, onShape, onStamp, layersOpen, onLayers, slot, extra, onAdd, onUpload, uploadAccept,
  onPlus, plusActive, plusLabel, plusControls,
}: {
  tool: Tool;
  onTool: (t: Tool) => void;
  readOnly: boolean;
  /** the shape the Shapes tool draws (S picks it again) */
  shape: ShapeKind | LineKind;
  stamp: StampKind;
  onShape: (k: ShapeKind | LineKind) => void;
  onStamp: (k: StampKind) => void;
  layersOpen: boolean;
  onLayers: () => void;
  slot?: ReactNode;
  extra?: AddMenuItem[];
  onAdd: (what: AddWhat) => void;
  onUpload: (files: File[]) => void;
  uploadAccept: string;
  /** the host takes over the pink + (e.g. it opens a panel) instead of the Add popover */
  onPlus?: () => void;
  /** what the + opened is showing: the + reads as pressed */
  plusActive?: boolean;
  plusLabel?: string;
  plusControls?: string;
}) {
  const add = usePopover();
  const shapes = usePopover();
  const stamps = usePopover();
  const fileRef = useRef<HTMLInputElement>(null);
  const shapeOn = SHAPES.some((s) => s.kind === tool);

  const pickAdd = (fn: () => void) => () => { add.setOpen(false); fn(); };

  return (
    <div className="ck2-isl" role="toolbar" aria-label="Canvas tools" aria-orientation="vertical" data-tip-side="right">
      <IslandButton label="Select" hotkey="V" icon="select" pressed={tool === 'select'} onClick={() => onTool('select')} />
      <IslandButton label="Hand" hotkey="H" icon="hand" pressed={tool === 'hand'} onClick={() => onTool('hand')} />
      <hr className="ck2-isl-hr" />
      {readOnly ? null : onPlus ? (
        <IslandButton
          label={plusLabel ?? 'Add'} icon="plus" primary pressed={!!plusActive} controls={plusControls} btnRef={add.btn}
          className="ck2-plus" onClick={onPlus}
        />
      ) : (
        <IslandButton label="Add" icon="plus" primary haspopup expanded={add.open} btnRef={add.btn} onClick={() => add.setOpen((o) => !o)} />
      )}
      {slot}
      {readOnly ? null : (
        <>
          <IslandButton
            label="Shapes" hotkey="S" icon="shapes" pressed={shapeOn} haspopup expanded={shapes.open} btnRef={shapes.btn}
            onClick={() => shapes.setOpen((o) => !o)}
          />
          <IslandButton label="Frame" hotkey="F" icon="frame" pressed={tool === 'frame'} onClick={() => onTool('frame')} />
          <IslandButton label="Text" hotkey="T" icon="text" pressed={tool === 'text'} onClick={() => onTool('text')} />
        </>
      )}
      <IslandButton label="Comment" hotkey="C" icon="comment" pressed={tool === 'comment'} onClick={() => onTool('comment')} />
      <IslandButton
        label="Stamp" hotkey="E" icon="stamp" pressed={tool === 'stamp'} haspopup expanded={stamps.open} btnRef={stamps.btn}
        onClick={() => stamps.setOpen((o) => !o)}
      />
      <hr className="ck2-isl-hr" />
      <IslandButton label={layersOpen ? 'Hide layers' : 'Layers'} hotkey="L" icon="layers" pressed={layersOpen} onClick={onLayers} />

      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={uploadAccept}
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onUpload(f); }}
      />

      {add.open ? (
        <IslandPopover anchor={add.btn} onClose={add.close} label="Add" className="ck2-pop-add">
          <div className="menu-h">Add</div>
          <button type="button" role="menuitem" className="menu-i" onClick={pickAdd(() => fileRef.current?.click())}>
            <CkIcon name="upload" /><span>Upload files…</span>
          </button>
          <button type="button" role="menuitem" className="menu-i" onClick={pickAdd(() => onAdd('text'))}>
            <CkIcon name="text" /><span>Text</span><small>T</small>
          </button>
          <button type="button" role="menuitem" className="menu-i" onClick={pickAdd(() => onAdd('sticky'))}>
            <CkIcon name="sticky" /><span>Sticky note</span><small>N</small>
          </button>
          <button type="button" role="menuitem" className="menu-i" onClick={pickAdd(() => onAdd('frame'))}>
            <CkIcon name="frame" /><span>Frame</span><small>F</small>
          </button>
          <div className="ck2-pop-sub" role="group" aria-label="Shape">
            <span className="ck2-pop-subl">Shape</span>
            <span className="ck2-pop-row">
              {SHAPES.map((s) => (
                <button
                  key={s.kind} type="button" role="menuitem" className="ck2-pop-glyph" aria-label={`Add ${s.label.toLowerCase()}`} title={s.label}
                  onClick={pickAdd(() => onAdd(s.kind))}
                >
                  <CkIcon name={s.kind} />
                </button>
              ))}
            </span>
          </div>
          {extra?.length ? (
            <>
              <hr />
              {extra.map((x, i) => (
                <button key={i} type="button" role="menuitem" className="menu-i" disabled={x.disabled} onClick={pickAdd(x.onSelect)}>
                  {typeof x.icon === 'string' ? <Icon name={x.icon} /> : x.icon ?? null}
                  <span className="ellipsis">{x.label}</span>
                  {x.hint ? <small>{x.hint}</small> : null}
                </button>
              ))}
            </>
          ) : null}
        </IslandPopover>
      ) : null}

      {shapes.open ? (
        <IslandPopover anchor={shapes.btn} onClose={shapes.close} label="Shapes" className="ck2-pop-shapes">
          <div className="menu-h">Shapes</div>
          {SHAPES.map((s) => (
            <button
              key={s.kind} type="button" role="menuitemradio" className="menu-i" aria-checked={shapeOn && shape === s.kind}
              onClick={() => { shapes.setOpen(false); onShape(s.kind); }}
            >
              <CkIcon name={s.kind} /><span>{s.label}</span>{s.key ? <small>{s.key}</small> : null}
            </button>
          ))}
          <p className="ck2-pop-note">Drag on the canvas to draw</p>
        </IslandPopover>
      ) : null}

      {stamps.open ? (
        <IslandPopover anchor={stamps.btn} onClose={stamps.close} label="Stamps" className="ck2-pop-stamps">
          <div className="menu-h">Stamps</div>
          <div className="ck2-stampgrid">
            {STAMPS.map((s) => (
              <button
                key={s.kind} type="button" role="menuitemradio" className="ck2-stampbtn" aria-checked={tool === 'stamp' && stamp === s.kind}
                onClick={() => { stamps.setOpen(false); onStamp(s.kind); }}
              >
                <span className={`ck2-stampface is-${s.kind}`}><CkIcon name={s.kind} /></span>
                <span className="ck2-stampbtn-l">{s.label}</span>
              </button>
            ))}
          </div>
          <p className="ck2-pop-note">Click on the canvas to stamp</p>
        </IslandPopover>
      ) : null}
    </div>
  );
}

/* ====================================================================================================
   the view, bottom right: the gear with the canvas's four switches, then Fit, −, %, +
   ==================================================================================================== */

/** The gear and what it holds. The four things a person sets about a canvas, each a switch, all in sight at once:
    nothing to learn, nothing to confirm. A press anywhere else, or Esc, puts it away. */
function SettingsButton() {
  const [open, setOpen] = useState(false);
  const st = useCanvasSettings();
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      setOpen(false);
      btn.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return (
    <span className="ck2-set-w" ref={wrap}>
      <button
        ref={btn} type="button" className="ck2-zb" aria-label="Canvas settings" data-tip={open ? '' : 'Canvas settings'}
        aria-haspopup="dialog" aria-expanded={open} onPointerDown={keepCanvasFocus} onClick={() => setOpen(!open)}
      ><CkIcon name="settings" /></button>
      {open ? (
        <div className="ck2-set" role="dialog" aria-label="Canvas settings">
          {SETTING_ROWS.map(({ key, label }) => (
            <label key={key} className="ck2-set-r">
              <span>{label}</span>
              <Switch checked={st[key]} onChange={(v) => canvasSettings.set({ [key]: v })} label={label} />
            </label>
          ))}
        </div>
      ) : null}
    </span>
  );
}

export function ZoomPill({ zoom, onFit, onZoomBy, onReset }: { zoom: Value; onFit: () => void; onZoomBy: (f: number) => void; onReset: () => void }) {
  const pct = useValue(zoom);
  return (
    <div className="ck2-zoom" role="group" aria-label="View">
      <SettingsButton />
      <button type="button" className="ck2-zb" aria-label="Fit to content" title="Fit  ⌘0" onPointerDown={keepCanvasFocus} onClick={onFit}><CkIcon name="fit" /></button>
      <i className="ck2-zsep" aria-hidden="true" />
      <button type="button" className="ck2-zb" aria-label="Zoom out" title="Zoom out  ⌘−" onPointerDown={keepCanvasFocus} onClick={() => onZoomBy(0.8)} disabled={pct <= 10}><CkIcon name="minus" /></button>
      <button type="button" className="ck2-zoom-pct mono" aria-label={`Zoom ${pct}%. Reset to 100%`} title="Reset to 100%  ⇧0" onPointerDown={keepCanvasFocus} onClick={onReset}>{pct}%</button>
      <button type="button" className="ck2-zb" aria-label="Zoom in" title="Zoom in  ⌘+" onPointerDown={keepCanvasFocus} onClick={() => onZoomBy(1.25)} disabled={pct >= 200}><CkIcon name="plus" /></button>
    </div>
  );
}
