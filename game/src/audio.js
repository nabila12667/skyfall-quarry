// Sound made on the spot with the Web Audio API: no files, no requests. Short oscillator blips
// for mining and placing, a rising chime for skyglass, a long sweep when gravity turns over, and
// a low growl while the void is eating the hull.

/** How loud the whole graph sits under the rest of the page. */
const MASTER_GAIN = 0.24;

export function createAudio() {
  let ctx = null;
  let master = null;

  /** Create (or wake) the audio graph. Must be called from a user gesture on most browsers. */
  function ensure() {
    if (!ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      ctx = new AudioCtor();
      master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /** One enveloped oscillator, optionally gliding from `from` to `to` hertz. */
  function tone(from, to, duration, type, gain, delay = 0) {
    const ac = ensure();
    if (!ac) return;
    const start = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const env = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to && to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(24, to), start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  /** A decaying burst of white noise through a lowpass, for thuds and grit. */
  function noise(duration, gain, cutoff) {
    const ac = ensure();
    if (!ac || !ac.createBuffer) return;
    const frames = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buffer = ac.createBuffer(1, frames, ac.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = ac.createBufferSource();
    source.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const env = ac.createGain();
    env.gain.value = gain;
    source.connect(filter);
    filter.connect(env);
    env.connect(master);
    source.start();
  }

  return {
    ensure,
    mine() {
      noise(0.09, 0.16, 900);
      tone(190, 78, 0.09, 'square', 0.1);
    },
    place() {
      noise(0.05, 0.1, 500);
      tone(150, 230, 0.07, 'triangle', 0.14);
    },
    crystal() {
      tone(880, 880, 0.16, 'sine', 0.16);
      tone(1318, 1318, 0.18, 'sine', 0.12, 0.07);
      tone(1760, 1760, 0.22, 'sine', 0.09, 0.14);
    },
    flip() {
      tone(120, 760, 0.42, 'sine', 0.18);
      noise(0.35, 0.07, 420);
    },
    hurt() {
      tone(96, 44, 0.3, 'sawtooth', 0.16);
    },
    win() {
      [523, 659, 784, 1046].forEach((freq, i) => tone(freq, freq, 0.3, 'triangle', 0.14, i * 0.11));
    },
    lose() {
      tone(220, 60, 0.9, 'sawtooth', 0.16);
      noise(0.7, 0.06, 300);
    },
  };
}
