// sfx.js — every sound in the game, synthesised on the spot with Web Audio.
//
// No files and no requests: two primitives cover everything. `ring` is one oscillator with an
// exponential envelope, optionally gliding between two pitches; `grit` is a short burst of
// filtered noise. The recipes at the bottom stack those two into the game's seven cues.
const MASTER = 0.24;

/** Smallest gain the exponential envelopes may take; zero would silence the ramp. */
const FLOOR = 0.0001;

export function createSfx() {
  let context = null;
  let bus = null;

  /** Build (or wake) the audio graph. Browsers want a user gesture first, hence beginRun(). */
  function ensure() {
    if (!context) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      bus = context.createGain();
      bus.gain.value = MASTER;
      bus.connect(context.destination);
    }
    if (context.state === 'suspended') context.resume();
    return context;
  }

  /** One enveloped oscillator, gliding from `from` hertz to `to` hertz over `length` seconds. */
  function ring(from, to, length, wave = 'sine', level = 0.12, delay = 0) {
    const ac = ensure();
    if (!ac) return;

    const at = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const env = ac.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(from, at);
    if (to && to !== from) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, to), at + length);
    }

    env.gain.setValueAtTime(FLOOR, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.01);
    env.gain.exponentialRampToValueAtTime(FLOOR, at + length);

    osc.connect(env);
    env.connect(bus);
    osc.start(at);
    osc.stop(at + length + 0.03);
  }

  /** A fading burst of noise through a lowpass, for thuds and crumbling stone. */
  function grit(length, level = 0.12, cutoff = 700) {
    const ac = ensure();
    if (!ac || !ac.createBuffer) return;

    const frames = Math.max(1, Math.floor(ac.sampleRate * length));
    const buffer = ac.createBuffer(1, frames, ac.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }

    const source = ac.createBufferSource();
    source.buffer = buffer;

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;

    const env = ac.createGain();
    env.gain.value = level;

    source.connect(filter);
    filter.connect(env);
    env.connect(bus);
    source.start();
  }

  return {
    ensure,
    /** Stone gives way: a dull crunch with a low knock under it. */
    mine() {
      grit(0.09, 0.16, 900);
      ring(190, 78, 0.09, 'square', 0.1);
    },
    /** A block set down: softer, and rising slightly. */
    place() {
      grit(0.05, 0.1, 500);
      ring(150, 230, 0.07, 'triangle', 0.14);
    },
    /** Skyglass: a three-step chime. */
    crystal() {
      ring(880, 880, 0.16, 'sine', 0.16);
      ring(1318, 1318, 0.18, 'sine', 0.12, 0.07);
      ring(1760, 1760, 0.22, 'sine', 0.09, 0.14);
    },
    /** Gravity turning over: a long upward sweep with a wash of grit. */
    flip() {
      ring(120, 760, 0.42, 'sine', 0.18);
      grit(0.35, 0.07, 420);
    },
    /** Hull taking void damage. */
    hurt() {
      ring(96, 44, 0.3, 'sawtooth', 0.16);
    },
    /** Run won: a four-note fanfare. */
    win() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((hertz, index) => ring(hertz, hertz, 0.3, 'triangle', 0.14, index * 0.11));
    },
    /** Run lost: a slow collapse. */
    lose() {
      ring(220, 60, 0.9, 'sawtooth', 0.16);
      grit(0.7, 0.06, 300);
    },
  };
}
