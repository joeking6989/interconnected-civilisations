import { calm } from './scene/screen';
import type { Ambience } from './world';

export type Cue = 'arrival' | 'knock' | 'relief' | 'bell' | 'pop';

/** Pitch, seconds and loudness of each struck sound. */
const CUES: Record<Cue, readonly [number, number, number]> = {
  arrival: [660, 1.6, 0.16],
  knock: [64, 0.5, 0.5],
  relief: [495, 0.8, 0.1],
  bell: [330, 2.6, 0.2],
  pop: [920, 0.18, 0.09],
};

/** Milliseconds of buzz for the moments a keeper's hands should feel. Phones without it simply ignore this. */
const TOUCH: Partial<Record<Cue, number | number[]>> = { knock: [35, 40, 35], arrival: 25, relief: 15 };

export function feel(cue: Cue): void {
  if (!calm.matches) navigator.vibrate?.(TOUCH[cue] ?? 0);
}

/**
 * Sea, rain, lamp, pump and bell, all synthesised. Every sound follows something the simulation says is true. Nothing
 * here marks a remote effect as special: rain sounds like rain, whoever caused it.
 */
export class Sound {
  private readonly context = new AudioContext();
  private readonly out = this.context.createGain();
  private readonly tone = this.context.createBiquadFilter();
  private readonly rain: GainNode;
  private readonly lamp: GainNode;

  constructor() {
    this.out.gain.value = 0.7;
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 18000;
    this.out.connect(this.tone).connect(this.context.destination);

    const sea = this.noise('lowpass', 420, 0.16);
    const swell = this.context.createOscillator();
    const depth = this.context.createGain();
    swell.frequency.value = 0.11;
    depth.gain.value = 0.07;
    swell.connect(depth).connect(sea.gain);
    swell.start();
    this.rain = this.noise('highpass', 2400, 0);

    this.lamp = this.context.createGain();
    this.lamp.gain.value = 0;
    this.lamp.connect(this.out);
    for (const [frequency, level] of [
      [110, 0.5],
      [220.7, 0.22],
    ] as const) {
      const hum = this.context.createOscillator();
      const gain = this.context.createGain();
      hum.frequency.value = frequency;
      gain.gain.value = level;
      hum.connect(gain).connect(this.lamp);
      hum.start();
    }
  }

  private noise(type: BiquadFilterType, frequency: number, level: number): GainNode {
    const { context } = this;
    const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.value = level;
    source.connect(filter).connect(gain).connect(this.out);
    source.start();
    return gain;
  }

  setPlaying(playing: boolean): void {
    void (playing ? this.context.resume() : this.context.suspend());
  }

  follow({ rain, hum, under }: Ambience): void {
    const now = this.context.currentTime;
    this.rain.gain.setTargetAtTime(rain * 0.13, now, 0.12);
    this.lamp.gain.setTargetAtTime(hum * 0.05, now, 0.05);
    // Under water everything loses its edge.
    this.tone.frequency.setTargetAtTime(under ? 700 : 18000, now, 0.2);
  }

  play(cue: Cue): void {
    this.strike(...CUES[cue]);
  }

  private strike(frequency: number, seconds: number, level: number): void {
    const now = this.context.currentTime;
    for (const [ratio, share] of [
      [1, 1],
      [2.76, 0.35],
    ] as const) {
      const tone = this.context.createOscillator();
      const gain = this.context.createGain();
      tone.frequency.value = frequency * ratio;
      gain.gain.setValueAtTime(level * share, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds / ratio);
      tone.connect(gain).connect(this.out);
      tone.start(now);
      tone.stop(now + seconds);
    }
  }
}
