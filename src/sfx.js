// sfx.js — WebAudio synthesized sound effects (contract 10). No audio
// files: every sound is built from oscillators and one shared noise buffer.
//
// The AudioContext is created on the first user gesture via unlock() (the
// Play button wires this; main.js also unlocks on the first pointerdown or
// keydown). Until the context exists — or if WebAudio is unavailable at all
// — play() still counts the effect, so headless tests can observe it in
// __game.sfx. Audio problems are swallowed: sound must never break the game.

export function createSfx() {
  const Ctor = (typeof window !== 'undefined' &&
    (window.AudioContext || window.webkitAudioContext)) || null;

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let wind = null;                 // { src, filter, gain } while wind sounds
  let played = 0;                  // effects played so far (== __game.sfx)

  // Create (or resume) the AudioContext. Call from a user gesture only.
  function unlock() {
    if (!Ctor) return;
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      master = null;
    }
  }

  // A looping white-noise source fed from one cached 1-second buffer.
  function noiseSource() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    return src;
  }

  // One enveloped oscillator; frequency glides f0 -> f1 over dur.
  function tone(type, f0, f1, t0, dur, peak) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  // One enveloped filtered noise burst.
  function noiseBurst(t0, dur, peak, filterType, freq, q) {
    const src = noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    if (q != null) f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const PLAYERS = {
    // Mining: a crunchy noise burst plus a low thump.
    mine(t) {
      noiseBurst(t, 0.14, 0.5, 'lowpass', 900, 0.7);
      tone('sine', 110, 42, t, 0.16, 0.55);
    },
    // Placing a block: a short click.
    place(t) {
      tone('triangle', 720, 500, t, 0.05, 0.3);
      noiseBurst(t, 0.03, 0.18, 'highpass', 2000);
    },
    // Shard pickup: a bright rising arpeggio with a sparkle on top.
    shard(t) {
      const notes = [880, 1108.7, 1318.5, 1760];
      for (let i = 0; i < notes.length; i++) {
        tone('triangle', notes[i], notes[i], t + i * 0.07, 0.16, 0.22);
      }
      tone('sine', 2637, 2637, t + 0.3, 0.25, 0.08);
    },
    // Socketing shards at the beacon: a chord rising an octave together.
    socket(t) {
      const voices = [220, 277.2, 329.6];
      for (const f of voices) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 2, t + 0.55);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 1800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.09, t + 0.1);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
        o.connect(filt);
        filt.connect(g);
        g.connect(master);
        o.start(t);
        o.stop(t + 0.75);
      }
    },
    // Jumping: a soft blip.
    jump(t) {
      tone('sine', 300, 460, t, 0.09, 0.16);
    },
    // Entering an updraft (contract 14): a soft airy whoosh — band-passed
    // noise sweeping up and back down, quiet.
    whoosh(t) {
      const src = noiseSource();
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.9;
      f.frequency.setValueAtTime(280, t);
      f.frequency.exponentialRampToValueAtTime(1300, t + 0.22);
      f.frequency.exponentialRampToValueAtTime(360, t + 0.65);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      src.connect(f);
      f.connect(g);
      g.connect(master);
      src.start(t);
      src.stop(t + 0.75);
    },
  };

  // Play one synthesized effect. Always counts it, even without audio.
  function play(name) {
    played++;
    if (!ctx || !master) return;
    try {
      const p = PLAYERS[name];
      if (p) p(ctx.currentTime + 0.001);
    } catch { /* audio must never break the game */ }
  }

  // Glide wind: filtered noise whose volume follows the speed (v in 0..1).
  // v <= 0 fades it out and stops the source; rising above 0 starts a new
  // episode, which counts as one effect.
  function windLevel(v) {
    if (v <= 0) {
      if (wind && ctx) {
        const w = wind;
        wind = null;
        const t = ctx.currentTime;
        w.gain.gain.setTargetAtTime(0.0001, t, 0.08);
        try { w.src.stop(t + 0.4); } catch { /* already stopped */ }
      } else if (wind) {
        wind = null;
      }
      return;
    }
    if (!ctx || !master) return;
    if (!wind) {
      try {
        const src = noiseSource();
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 500;
        filter.Q.value = 0.6;
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        src.start();
        wind = { src, filter, gain };
        played++;                       // a wind episode counts as one effect
      } catch { wind = null; }
    }
    if (!wind) return;
    const t = ctx.currentTime;
    wind.gain.gain.setTargetAtTime(0.04 + 0.3 * v, t, 0.1);
    wind.filter.frequency.setTargetAtTime(350 + 900 * v, t, 0.15);
  }

  return {
    unlock,
    play,
    windLevel,
    get count() { return played; },
    get hasAudio() { return !!ctx; },
  };
}