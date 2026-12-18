/* The Doc's formatting toolbar: one quiet row that floats near the bottom of the page, under the writing and never
   on it. It acts on the line that holds the caret (or the words selected in it), and says what that line is:
   its style, what is bold, how it is aligned. Pressing it never takes the caret away.

   Undo and redo | the line's style | bold, italic, underline, strikethrough, code | left, centre, right |
   bullets, numbers, to-dos | a divider. Everything else the page can do stays behind "/" and "@". */
import type { ReactNode } from 'react';
import type { DocBlock, DocBlockType } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';

export interface Marks { bold: boolean; italic: boolean; underline: boolean; strike: boolean; code: boolean }
export const NO_MARKS: Marks = { bold: false, italic: false, underline: false, strike: false, code: false };
export type Align = 'left' | 'center' | 'right';

const STYLE: Partial<Record<DocBlockType, string>> = { p: 'Normal text', h: 'Heading', quote: 'Quote', li: 'Bullet list', ol: 'Numbered list', task: 'To-do' };
/** alignment is for sentences: a list keeps its edge */
const ALIGNS: DocBlockType[] = ['p', 'h', 'quote'];
const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

export function DocToolbar({ block, marks, canUndo, canRedo, onUndo, onRedo, onType, onAlign, onMark, onDivider }: {
  /** the line that holds the caret; none: the toolbar waits */
  block: DocBlock | undefined;
  marks: Marks;
  canUndo: boolean; canRedo: boolean;
  onUndo: () => void; onRedo: () => void;
  /** `menu`: chosen from the style list, which took the caret: it goes back to the line */
  onType: (type: DocBlockType, menu?: boolean) => void;
  onAlign: (a: Align) => void;
  onMark: (m: keyof Marks) => void;
  onDivider: () => void;
}) {
  const on = !!block;
  const type = block?.type ?? 'p';
  const align: Align = block?.align ?? 'left';
  const canAlign = on && ALIGNS.includes(type);
  const btn = (label: string, icon: string, onClick: () => void, o: { pressed?: boolean; keys?: string; disabled?: boolean; cls?: string } = {}): ReactNode => (
    <button
      type="button" className={`dv-fmt-b${o.cls ? ' ' + o.cls : ''}`} aria-label={label} title={o.keys ? `${label}  ${o.keys}` : label}
      aria-pressed={o.pressed === undefined ? undefined : o.pressed} disabled={o.disabled ?? !on} onClick={onClick}
    ><Icon name={icon} size={17} /></button>
  );
  const sep = <span className="dv-fmt-sep" aria-hidden="true" />;
  return (
    <div className="dv-fmt-w">
      <div className={`dv-fmt${on ? '' : ' is-idle'}`} role="toolbar" aria-label="Format" onPointerDown={(e) => e.preventDefault()}>
        <span className="dv-fmt-g is-undo">
          {btn('Undo', 'undo', onUndo, { keys: `${MOD}Z`, disabled: !canUndo })}
          {btn('Redo', 'redo', onRedo, { keys: `${MOD === '⌘' ? '⇧⌘' : 'Ctrl+Shift+'}Z`, disabled: !canRedo })}
          {sep}
        </span>
        <Menu
          placement="top"
          width={200}
          items={(['p', 'h', 'quote'] as const).map((t) => ({ label: STYLE[t]!, icon: t === 'p' ? 'text' : t === 'h' ? 'heading' : 'quote', checked: type === t, onSelect: () => onType(t, true) }))}
          trigger={(t) => (
            <button type="button" className="dv-fmt-style" {...t} disabled={!on} aria-label={`Style: ${STYLE[type] ?? 'Normal text'}`} title="Style">
              <span className="ellipsis">{STYLE[type] ?? 'Normal text'}</span><Icon name="chevronDown" size={13} />
            </button>
          )}
        />
        {sep}
        {btn('Bold', 'bold', () => onMark('bold'), { pressed: marks.bold, keys: `${MOD}B` })}
        {btn('Italic', 'italic', () => onMark('italic'), { pressed: marks.italic, keys: `${MOD}I` })}
        {btn('Underline', 'underline', () => onMark('underline'), { pressed: marks.underline, keys: `${MOD}U` })}
        {btn('Strikethrough', 'strike', () => onMark('strike'), { pressed: marks.strike, cls: 'is-more' })}
        {btn('Code', 'code', () => onMark('code'), { pressed: marks.code, cls: 'is-more' })}
        {sep}
        {btn('Align left', 'alignLeft', () => onAlign('left'), { pressed: canAlign && align === 'left', disabled: !canAlign })}
        {btn('Align center', 'alignCenter', () => onAlign('center'), { pressed: canAlign && align === 'center', disabled: !canAlign })}
        {btn('Align right', 'alignRight', () => onAlign('right'), { pressed: canAlign && align === 'right', disabled: !canAlign })}
        {sep}
        {btn('Bullet list', 'listBullet', () => onType(type === 'li' ? 'p' : 'li'), { pressed: type === 'li' })}
        {btn('Numbered list', 'listNumber', () => onType(type === 'ol' ? 'p' : 'ol'), { pressed: type === 'ol' })}
        {btn('To-do', 'checkCircle', () => onType(type === 'task' ? 'p' : 'task'), { pressed: type === 'task' })}
        {sep}
        {btn('Divider', 'divider', onDivider)}
      </div>
    </div>
  );
}
