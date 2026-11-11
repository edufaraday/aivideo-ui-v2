/* Audio: the voices from the Library and a short shelf of sound effects. Every sound is the panel's square tile:
   click it to listen (a round play button in the middle, its waveform across the lower third, the length
   bottom-right, the name underneath); + puts it on the Voice or Sound lane at the playhead (TIMELINE_ADD still
   calls the Sound lane 'music'). */
import { useEffect, type ReactNode } from 'react';
import { fmtTime, sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { stopAudio, toggleAudio, useAudio } from '../playground/audio';
import { VOICE_PREFIX } from '../playground/model';
import { colsStyle, SoundWave } from './frame';
import { place, playSfx, SFX } from './place';
import type { TabProps } from './shared';

export function AudioTab({ project: p, where, cols, openPrompt }: TabProps) {
  const s = useAppState();
  const au = useAudio();
  useEffect(() => () => stopAudio(), []);

  const voices = sel.library(s, 'voice', p.workspaceId).filter((v) => !!v.audio);
  const usedHere = (id: string) => !!sel.libraryItem(s, id)?.usedIn.includes(p.id);

  const playing = (id: string) => au.key === id && au.playing;

  return (
    <div className="md-pane">
      <section className="md-sec" aria-labelledby="md-au-v">
        <h3 className="md-sh" id="md-au-v">
          <span className="label">Voices</span>
        </h3>
        {voices.length ? (
          <ul className="md-grid" style={colsStyle(cols)}>
            {voices.map((v) => (
              <SoundTile
                key={v.id}
                id={v.id}
                name={v.name}
                about={`${v.voice?.accent ? `${v.voice.accent} · ` : ''}${v.description}`}
                kind="voice"
                duration={v.voice?.takes[0]?.duration}
                playing={playing(v.id)}
                onPlay={() => toggleAudio(v.id, v.audio!)}
                onUse={() => place({ lane: 'voice', label: v.name, src: v.audio, duration: v.voice?.takes[0]?.duration }, where, `${v.name}’s voice`)}
                useLabel={`Use ${v.name} on the voice lane`}
                inProject={usedHere(v.id)}
                more={(
                  <button
                    type="button"
                    className="md-add"
                    onClick={() => openPrompt({ kind: 'voice', model: VOICE_PREFIX + v.name })}
                    aria-label={`Write a new line for ${v.name}`}
                    title="Write a line for this voice"
                  >
                    <Icon name="draw" size={14} />
                  </button>
                )}
              />
            ))}
          </ul>
        ) : (
          <p className="md-none">No voices yet.</p>
        )}
      </section>

      <section className="md-sec" aria-labelledby="md-au-s">
        <h3 className="md-sh" id="md-au-s"><span className="label">Sound effects</span></h3>
        <ul className="md-grid" style={colsStyle(cols)}>
          {SFX.map((x) => (
            <SoundTile
              key={x.id}
              id={`sfx_${x.id}`}
              name={x.name}
              about={x.hint}
              kind="sfx"
              length={`${x.duration}s`}
              playing={false}
              onPlay={() => { stopAudio(); if (!playSfx(x.id)) toast('This browser can’t preview sound effects.'); }}
              onUse={() => place({ lane: 'music', label: x.name, duration: x.duration }, where)}
              useLabel={`Use ${x.name} on the sound lane`}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** One sound as the panel's square tile. The square plays it; the actions sit top-right, any status top-left. */
function SoundTile({ id, name, about, kind, duration, length, playing, onPlay, onUse, useLabel, inProject, more }: {
  id: string;
  name: string;
  about: string;
  kind: 'voice' | 'sfx';
  duration?: number;
  /** shown instead of a duration (sound effects are under a second) */
  length?: string;
  playing: boolean;
  onPlay: () => void;
  onUse: () => void;
  useLabel: string;
  /** a voice this project already uses */
  inProject?: boolean;
  more?: ReactNode;
}) {
  const time = length ?? (duration ? fmtTime(duration) : '');
  return (
    <li className={`md-cell${playing ? ' playing' : ''}`} data-id={id}>
      <button
        type="button"
        className="md-tile md-listen"
        aria-pressed={kind === 'sfx' ? undefined : playing}
        aria-label={`${playing ? 'Pause' : kind === 'sfx' ? 'Preview' : 'Play'} ${name}${time ? `, ${time}` : ''}${inProject ? ', in this project' : ''}`}
        title={`${name} · ${about}`}
        onClick={onPlay}
      >
        <span className="md-frame">
          <span className="md-play md-cplay" aria-hidden="true"><Icon name={playing ? 'pause' : 'play'} size={14} /></span>
          <SoundWave seed={id} kind={kind === 'sfx' ? 'voice' : kind} />
          <span className="pill-dark md-dur" aria-hidden="true">
            <Icon name={kind === 'voice' ? 'voice' : 'volume'} />
            {time ? <span className="mono">{time}</span> : null}
          </span>
          {inProject ? <span className="pill-dark md-stat" title="In this project" aria-hidden="true"><Icon name="check" /></span> : null}
        </span>
        <span className="md-lab" aria-hidden="true">{name}</span>
      </button>
      <span className="md-over">
        <span className="md-acts">
          {more}
          <button type="button" className="md-add" aria-label={useLabel} title="Add at the playhead" onClick={onUse}>
            <Icon name="plus" size={14} />
          </button>
        </span>
      </span>
    </li>
  );
}
