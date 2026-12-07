// Effects-only sound, synthesised with Web Audio (no files to download): wind and board hiss that
// follow speed, landings, gates, the finish, UI taps, roulette ticks and reveals by rarity.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let windSrc: AudioBufferSourceNode | null = null;
let windGain: GainNode | null = null;
let windFilter: BiquadFilterNode | null = null;
let hissGain: GainNode | null = null;
let hissFilter: BiquadFilterNode | null = null;
let volume = 0.8;

export function setVolume(v: number) {
  volume = v;
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}

/** Call from a user gesture (iOS needs it). Safe to call often. */
export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      master.connect(comp).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        b = 0.97 * b + 0.03 * w; // a little pink
        d[i] = w * 0.5 + b * 2.5;
      }
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function suspendAudio() {
  if (ctx && ctx.state === 'running') void ctx.suspend();
  stopLoops();
}

function noise(): AudioBufferSourceNode | null {
  if (!ctx || !noiseBuf) return null;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  return s;
}

function startLoops() {
  if (!ctx || !master || windSrc) return;
  const w = noise()!;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'lowpass';
  windFilter.frequency.value = 400;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  w.connect(windFilter).connect(windGain).connect(master);
  const hs = noise()!;
  hissFilter = ctx.createBiquadFilter();
  hissFilter.type = 'bandpass';
  hissFilter.frequency.value = 2400;
  hissFilter.Q.value = 0.9;
  hissGain = ctx.createGain();
  hissGain.gain.value = 0;
  hs.connect(hissFilter).connect(hissGain).connect(master);
  w.start();
  hs.start(0, 0.7);
  windSrc = w;
  (windSrc as AudioBufferSourceNode & { _hiss?: AudioBufferSourceNode })._hiss = hs;
}

export function stopLoops() {
  if (!windSrc) return;
  try {
    windSrc.stop();
    (windSrc as AudioBufferSourceNode & { _hiss?: AudioBufferSourceNode })._hiss?.stop();
  } catch {
    /* already stopped */
  }
  windSrc = null;
}

/** Per frame while riding. speed in u/s. */
export function ride(speed: number, surfing: boolean, active: boolean) {
  if (!ctx || ctx.state !== 'running') return;
  if (active) startLoops();
  if (!windGain || !windFilter || !hissGain || !hissFilter) return;
  const t = ctx.currentTime;
  const s = Math.min(1, speed / 3000);
  windGain.gain.setTargetAtTime(active ? 0.04 + s * 0.22 : 0, t, 0.12);
  windFilter.frequency.setTargetAtTime(250 + s * 2200, t, 0.15);
  hissGain.gain.setTargetAtTime(active && surfing ? 0.05 + s * 0.16 : 0, t, surfing ? 0.04 : 0.09);
  hissFilter.frequency.setTargetAtTime(1600 + s * 3200, t, 0.1);
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, when = 0, slideTo?: number) {
  if (!ctx || !master || ctx.state !== 'running') return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(dur: number, freq: number, gain = 0.2, type: BiquadFilterType = 'bandpass', when = 0, q = 1) {
  if (!ctx || !master || ctx.state !== 'running') return;
  const t = ctx.currentTime + when;
  const s = noise()!;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
}

export const sfx = {
  tap() {
    tone(900, 0.05, 'triangle', 0.08);
  },
  back() {
    tone(600, 0.06, 'triangle', 0.07);
  },
  land(speed: number) {
    const k = Math.min(1, speed / 2500);
    tone(110 + k * 40, 0.16, 'sine', 0.12 + k * 0.18, 0, 55);
    burst(0.14, 1800, 0.08 + k * 0.12, 'bandpass', 0, 0.7);
  },
  gate(ahead: boolean | null) {
    const base = ahead === false ? 523 : 659;
    tone(base, 0.18, 'sine', 0.16);
    tone(base * 1.5, 0.26, 'sine', 0.12, 0.07);
  },
  finish(medal: number) {
    const notes = [523, 659, 784, 1047, 1319];
    const n = 3 + Math.min(2, medal);
    for (let i = 0; i < n; i++) tone(notes[i], 0.35, 'triangle', 0.14, i * 0.08);
  },
  respawn() {
    burst(0.35, 600, 0.12, 'lowpass');
    tone(400, 0.3, 'sine', 0.08, 0, 160);
  },
  start() {
    tone(392, 0.12, 'triangle', 0.1);
    tone(587, 0.18, 'triangle', 0.1, 0.06);
  },
  tick(pitch = 1) {
    tone(1400 * pitch, 0.025, 'square', 0.035);
  },
  reveal(rarity: number) {
    const chords = [[523, 659], [523, 659, 784], [587, 740, 880, 1175], [659, 831, 988, 1319], [784, 988, 1175, 1568, 1976]];
    chords[rarity].forEach((f, i) => tone(f, 0.6 + rarity * 0.15, 'triangle', 0.12, i * 0.06));
    if (rarity >= 3) for (let i = 0; i < 8; i++) tone(2000 + Math.random() * 2000, 0.12, 'sine', 0.05, 0.3 + i * 0.07);
  },
  reward() {
    tone(880, 0.1, 'triangle', 0.1);
    tone(1320, 0.14, 'triangle', 0.08, 0.05);
  },
  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'square', 0.06, i * 0.07));
  },
  inspect() {
    burst(0.05, 5000, 0.08, 'highpass', 0, 2);
    tone(2600, 0.08, 'sine', 0.04, 0.02, 1800);
    burst(0.04, 4200, 0.06, 'bandpass', 0.28, 6);
  },
  unlock() {
    burst(0.06, 3000, 0.12, 'bandpass', 0, 4);
    tone(300, 0.08, 'square', 0.05, 0.05);
    burst(0.05, 2400, 0.1, 'bandpass', 0.22, 4);
  },
  near() {
    tone(1200, 0.08, 'sine', 0.06, 0, 1600);
  },
};
