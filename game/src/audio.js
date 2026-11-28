// audio.js — every sound, synthesised live with Web Audio.
//
// No files and no fetches. Two primitives do all the work: `tone` is one oscillator with an
// exponential envelope (optionally gliding in pitch), and `crush` is a short burst of filtered
// noise. The cue methods below layer those two.

const MASTER_LEVEL = 0.24;
/** Exponential ramps cannot reach zero, so envelopes bottom out here. */
const SILENCE = 0.0001;

export function createAudio() {
  let context = null;
  let output = null;

  /** Build or wake the audio graph. Browsers require a gesture first, hence the first start. */
  function ensure() {
    if (!context) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      output = context.createGain();
      output.gain.value = MASTER_LEVEL;
      output.connect(context.destination);
    }
    if (context.state === 'suspended') context.resume();
    return context;
  }

  /** One enveloped oscillator, gliding from `startHz` to `endHz` over `seconds`. */
  function tone(startHz, endHz, seconds, shape = 'sine', level = 0.12, delay = 0) {
    const ctx = ensure();
    if (!ctx) return;

    const begin = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();

    osc.type = shape;
    osc.frequency.setValueAtTime(startHz, begin);
    if (endHz && endHz !== startHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endHz), begin + seconds);
    }

    envelope.gain.setValueAtTime(SILENCE, begin);
    envelope.gain.exponentialRampToValueAtTime(level, begin + 0.01);
    envelope.gain.exponentialRampToValueAtTime(SILENCE, begin + seconds);

    osc.connect(envelope);
    envelope.connect(output);
    osc.start(begin);
    osc.stop(begin + seconds + 0.03);
  }

  /** A decaying burst of noise through a lowpass: thuds and crumbling stone. */
  function crush(seconds, level = 0.12, cutoff = 700) {
    const ctx = ensure();
    if (!ctx || !ctx.createBuffer) return;

    const frames = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;

    const envelope = ctx.createGain();
    envelope.gain.value = level;

    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(output);
    source.start();
  }

  return {
    ensure,
    /** Stone gives way: a dull crunch with a low knock under it. */
    mine() {
      crush(0.09, 0.16, 900);
      tone(190, 78, 0.09, 'square', 0.1);
    },
    /** A block set down: softer, and rising slightly. */
    place() {
      crush(0.05, 0.1, 500);
      tone(150, 230, 0.07, 'triangle', 0.14);
    },
    /** Skyglass: a three-step chime. */
    crystal() {
      tone(880, 880, 0.16, 'sine', 0.16);
      tone(1318, 1318, 0.18, 'sine', 0.12, 0.07);
      tone(1760, 1760, 0.22, 'sine', 0.09, 0.14);
    },
    /** Gravity turning over: a long upward sweep with a wash of grit. */
    flip() {
      tone(120, 760, 0.42, 'sine', 0.18);
      crush(0.35, 0.07, 420);
    },
    /** The void biting the hull. */
    hurt() {
      tone(96, 44, 0.3, 'sawtooth', 0.16);
    },
    /** Run won: a four-note fanfare. */
    win() {
      [523, 659, 784, 1046].forEach((hz, step) => tone(hz, hz, 0.3, 'triangle', 0.14, step * 0.11));
    },
    /** Run lost: a slow collapse. */
    lose() {
      tone(220, 60, 0.9, 'sawtooth', 0.16);
      crush(0.7, 0.06, 300);
    },
  };
}
