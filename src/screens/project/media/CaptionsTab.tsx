/* Captions: transcribe the narration, read and fix the lines, bring your own SRT, and pick how they look.
   The lines are kept per project; "Download SRT" hands back exactly what you edited. */
import { useEffect, useRef, useState } from 'react';
import { fmtTime, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { briefLine } from '../playground/model';
import { colsStyle } from './frame';
import { patchLocal, useLocal, type Line } from './local';
import { place } from './place';
import type { TabProps } from './shared';

export const CAPTION_STYLES: { id: string; name: string }[] = [
  { id: 'classic', name: 'Classic' },
  { id: 'yellow-slam', name: 'Yellow slam' },
  { id: 'subtle-backdrop', name: 'Subtle backdrop' },
  { id: 'neon-glow', name: 'Neon glow' },
  { id: 'clean-slide', name: 'Clean slide' },
  { id: 'brat', name: 'Brat' },
  { id: 'chaotic-paint', name: 'Chaotic paint' },
  { id: 'elegant-indie', name: 'Elegant indie' },
  { id: 'groovy', name: 'Groovy' },
  { id: 'retro-neon', name: 'Retro neon' },
  { id: 'horror-night', name: 'Horror night' },
  { id: 'ocean-wave', name: 'Ocean wave' },
  { id: 'street-tag', name: 'Street tag' },
  { id: 'hacker-type', name: 'Hacker type' },
  { id: 'quick-pink', name: 'Quick pink' },
  { id: 'cosmic-float', name: 'Cosmic float' },
];
const styleName = (id?: string) => CAPTION_STYLES.find((x) => x.id === id)?.name ?? 'Classic';

/* ---------- the narration ---------- */
const MONEY: [number, number, string][] = [
  [0.6, 3.0, 'How much did you spend last month?'],
  [3.2, 6.0, 'Most of it went on bills that never change.'],
  [6.2, 9.0, 'Those are fixed costs.'],
  [9.4, 12.8, 'Fixed costs are the bills that stay the same every month.'],
  [13.0, 16.0, 'You pay them whether you use them or not.'],
  [16.2, 19.6, 'Here are three you probably have.'],
  [20.0, 23.4, 'One: car insurance.'],
  [23.6, 27.2, 'The same amount, every month, all year.'],
  [27.6, 31.0, 'Two: your internet.'],
  [31.2, 34.8, 'It doesn’t care how many shows you watch.'],
  [35.2, 38.6, 'Three: your phone plan.'],
  [38.8, 42.0, 'Even the cheap ones add up.'],
  [42.2, 46.0, '$17.99 a month, plus tax.'],
  [46.4, 50.2, 'Add them up and you know your floor.'],
  [50.6, 54.4, 'That’s what you spend before you spend anything.'],
  [54.8, 58.4, 'Here’s the rule of thumb.'],
  [58.8, 62.6, 'Keep fixed costs under half of what comes in.'],
  [63.0, 66.8, 'Then set a budget for everything else.'],
  [67.2, 71.0, 'Teens can start small, with their own card.'],
  [71.4, 75.6, 'Parents see every bill, and every win.'],
  [76.0, 80.2, 'Over a year, small choices become real money.'],
  [80.6, 85.4, 'Track it together on Family Hub.'],
  [85.8, 90.6, 'Greenlight. Money skills for the whole family.'],
];

/** What auto-transcribe "hears": the Money lesson's script, or the brief read out in short lines. */
function transcriptFor(p: Project, dur: number): Line[] {
  if (p.id === 'prj_money_lesson') return MONEY.map(([start, end, text]) => ({ start, end, text }));
  const words = p.brief.replace(/\s+/g, ' ').split(' ').filter(Boolean);
  const lines: Line[] = [];
  let cur: string[] = [];
  let t = 0.4;
  const flush = () => {
    if (!cur.length) return;
    const len = Math.max(1.6, cur.length * 0.42);
    lines.push({ start: round(t), end: round(t + len), text: cur.join(' ') });
    t += len + 0.2;
    cur = [];
  };
  for (const w of words) {
    cur.push(w);
    if (cur.length >= 7 || /[.!?:;]$/.test(w)) flush();
  }
  flush();
  const out = dur > 0 ? lines.filter((l) => l.start < dur).map((l) => ({ ...l, end: Math.min(l.end, dur) })) : lines;
  return out.length ? out : [{ start: 0.4, end: 3, text: briefLine(p.brief) || p.title }];
}
const round = (x: number) => Math.round(x * 10) / 10;

/* ---------- SRT in and out ---------- */
function toSec(tc: string): number {
  const m = tc.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[,.](\d{1,3}))?$/);
  if (!m) return NaN;
  const [, h, mm, ss, ms] = m;
  return Number(h ?? 0) * 3600 + Number(mm) * 60 + Number(ss) + (ms ? Number(ms.padEnd(3, '0')) / 1000 : 0);
}
export function parseSrt(text: string): Line[] {
  const out: Line[] = [];
  const blocks = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  for (const b of blocks) {
    const rows = b.split('\n').map((r) => r.trim()).filter(Boolean);
    const i = rows.findIndex((r) => r.includes('-->'));
    if (i < 0) continue;
    const [a, z] = rows[i].split('-->');
    const start = toSec(a);
    const end = toSec((z ?? '').trim().split(/\s+/)[0] ?? '');
    const body = rows.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '').trim();
    if (!isFinite(start) || !isFinite(end) || !body) continue;
    out.push({ start, end: Math.max(end, start + 0.1), text: body });
  }
  return out.sort((x, y) => x.start - y.start);
}
function srtTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
}
function toSrt(lines: Line[]): string {
  return lines.map((l, i) => `${i + 1}\n${srtTime(l.start)} --> ${srtTime(l.end)}\n${l.text}\n`).join('\n');
}
function slug(x: string) { return x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'captions'; }

export function CaptionsTab({ project: p, where, cols }: TabProps) {
  const s = useAppState();
  const local = useLocal(p.id);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const timer = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const tl = sel.timeline(s, where.tl) ?? sel.mainTimeline(s, p.id);
  const latest = sel.latest(s, p.id, tl?.id);
  const dur = latest?.duration ?? 0;
  const style = local.captionStyle ?? 'classic';
  const lines = local.lines;
  const poster = latest?.poster ?? p.poster;
  const many = sel.timelines(s, p.id).length > 1;
  const source = latest ? `${many && tl ? `${tl.name} ` : ''}v${latest.n}` : 'this project';

  const generate = () => {
    if (busy || !latest) return;
    setBusy(true);
    timer.current = window.setTimeout(() => {
      const next = transcriptFor(p, dur);
      patchLocal(p.id, () => ({ lines: next, linesFrom: 'transcript', captionsAdded: next.length }));
      setBusy(false);
      place({ lane: 'captions', style, label: 'Captions' }, where, undefined, `Captions added · ${next.length} lines`);
    }, 1200);
  };

  const startEdit = () => {
    if (!lines?.length) patchLocal(p.id, () => ({ lines: transcriptFor(p, dur), linesFrom: 'transcript' }));
    setEditing((e) => !e);
  };
  const setLine = (i: number, text: string) => patchLocal(p.id, (x) => ({ lines: (x.lines ?? []).map((l, k) => (k === i ? { ...l, text } : l)) }));
  const dropLine = (i: number) => {
    const gone = lines?.[i];
    if (!gone) return;
    patchLocal(p.id, (x) => ({ lines: (x.lines ?? []).filter((_, k) => k !== i) }));
    toast('Line removed', { action: { label: 'Undo', run: () => patchLocal(p.id, (x) => { const ls = [...(x.lines ?? [])]; ls.splice(i, 0, gone); return { lines: ls }; }) } });
  };
  const update = () => {
    const n = lines?.length ?? 0;
    if (!n) return;
    patchLocal(p.id, () => ({ captionsAdded: n }));
    place({ lane: 'captions', style, label: 'Captions' }, where, undefined, `Captions updated · ${n} lines`);
  };
  const download = () => {
    if (!lines?.length) return;
    const url = URL.createObjectURL(new Blob([toSrt(lines)], { type: 'application/x-subrip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug(p.title)}${latest ? `-v${latest.n}` : ''}.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importSrt = async (f: File) => {
    let text = '';
    try { text = await f.text(); } catch { toast(`Couldn’t read ${f.name}`); return; }
    const parsed = parseSrt(text);
    if (!parsed.length) { toast(`No captions found in ${f.name}. SRT or WebVTT files only.`); return; }
    patchLocal(p.id, () => ({ lines: parsed, linesFrom: f.name, captionsAdded: latest ? parsed.length : undefined }));
    setEditing(true);
    if (!latest) { toast(`Read ${parsed.length} lines from ${f.name}. They go on the timeline once there’s a first cut.`); return; }
    place({ lane: 'captions', style, label: `Captions · ${f.name}` }, where, undefined, `Imported ${parsed.length} lines from ${f.name}`);
  };
  const pickStyle = (id: string) => {
    patchLocal(p.id, () => ({ captionStyle: id }));
    place({ lane: 'captions', style: id, label: `Captions · ${styleName(id)}` }, where, undefined, `Captions styled ${styleName(id)}`);
  };

  return (
    <div className="md-pane">
      <section className="md-card" aria-labelledby="md-cap-auto">
        <div className="md-card-h">
          <h3 id="md-cap-auto" className="md-card-t">Auto-transcribe</h3>
          <span className="md-card-m">{latest ? `From the narration in ${source}` : 'Nothing to transcribe until there’s a first cut'}</span>
        </div>
        <div className="md-cap-btns">
          <button type="button" className="btn ink sm" onClick={generate} aria-busy={busy} disabled={!latest}>
            {busy ? <span className="md-spin" aria-hidden="true" /> : <Icon name="sparkle" />}
            {busy ? 'Transcribing…' : local.captionsAdded ? 'Generate again' : 'Generate'}
          </button>
          <button type="button" className="btn line sm" onClick={startEdit} aria-expanded={editing}>
            <Icon name="draw" />{editing ? 'Done editing' : 'Edit captions'}
          </button>
        </div>
        <button type="button" className="btn line sm md-cap-import" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" />Import SRT
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".srt,.vtt,text/plain,application/x-subrip,text/vtt"
          hidden
          onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void importSrt(f); e.currentTarget.value = ''; }}
        />
        {local.captionsAdded && lines?.length ? (
          <p className="md-cap-done" role="status">
            <Icon name="check" size={14} />
            Captions added · {local.captionsAdded} lines · {styleName(style)}
            {local.linesFrom && local.linesFrom !== 'transcript' ? <span className="mute"> · from {local.linesFrom}</span> : null}
          </p>
        ) : null}

        {editing && lines ? (
          <div className="md-lines">
            <ol className="md-lines-l" aria-label="Caption lines">
              {lines.map((l, i) => (
                <li key={`${i}-${l.start}`} className="md-line">
                  <span className="md-line-t mono" title={`${fmtTime(l.start, true)} to ${fmtTime(l.end, true)}`}>{fmtTime(l.start)}</span>
                  <input
                    className="md-line-in"
                    defaultValue={l.text}
                    aria-label={`Caption at ${fmtTime(l.start)}`}
                    onBlur={(e) => { if (e.currentTarget.value !== l.text) setLine(i, e.currentTarget.value); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.closest('li')?.nextElementSibling?.querySelector('input') as HTMLInputElement | null)?.focus(); }
                      if (e.key === 'Escape') { e.currentTarget.value = l.text; e.currentTarget.blur(); }
                    }}
                  />
                  <button type="button" className="ib sm md-line-x" aria-label={`Remove the line at ${fmtTime(l.start)}`} title="Remove line" onClick={() => dropLine(i)}><Icon name="close" size={13} /></button>
                </li>
              ))}
            </ol>
            <div className="md-lines-f">
              <span className="md-card-m">{lines.length} lines</span>
              <span className="spacer" />
              <button type="button" className="btn ghost xs" onClick={download}><Icon name="download" />Download SRT</button>
              <button type="button" className="btn xs" onClick={update}>Update captions</button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="md-sec" aria-labelledby="md-cap-styles">
        <h3 className="md-sh" id="md-cap-styles"><span className="label">Style presets</span><span className="md-sh-m">{styleName(style)}</span></h3>
        <ul className="md-grid" style={colsStyle(cols, poster ? { '--md-still': `url("${poster}")` } : undefined)}>
          {CAPTION_STYLES.map((c) => (
            <li key={c.id}>
              <button type="button" className="md-cap" aria-pressed={style === c.id} onClick={() => pickStyle(c.id)} aria-label={`${c.name} captions`} title={`${c.name} · Apply`}>
                <span className="md-frame" aria-hidden="true">
                  <span className="md-fit">
                    <span className="md-sq md-cap-stage">
                      <span className={`md-cs md-cs-${c.id}`}>
                        <span className="w1">Welcome</span> <span className="w2">to</span> <span className="w3">AIVideo</span>
                      </span>
                    </span>
                  </span>
                  {style === c.id ? <span className="md-check"><Icon name="check" size={12} /></span> : null}
                </span>
                <span className="md-lab" aria-hidden="true">{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
