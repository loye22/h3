/* Soft wooden "tok" for the hangers, synthesised with WebAudio (no audio files). */
const KEY = "h3-sound";
let ctx = null, out = null, last = 0;
let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const soften = ctx.createBiquadFilter(); // keeps it round, never harsh
    soften.type = "lowpass"; soften.frequency.value = 3200;
    out = ctx.createGain(); out.gain.value = 0.55;
    out.connect(soften).connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export const sound = {
  get enabled() { return on; },
  /** browsers only allow audio after a gesture: call from the first pointerdown/keydown */
  unlock() { if (on) audio(); },
  toggle() {
    on = !on;
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* ignore */ }
    if (on) { audio(); this.tick(0.8); }
    return on;
  },
  tick(strength = 1) {
    if (!on || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    if (t - last < 0.045) return; // never machine-gun
    last = t;
    const s = Math.max(0.15, Math.min(1, strength));
    // short noise knock through a band-pass = the hanger touching the rail
    const len = Math.floor(ctx.sampleRate * 0.05), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const noise = ctx.createBufferSource(); noise.buffer = buf;
    const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = 1500 + Math.random() * 700; band.Q.value = 1.2;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.2 * s, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    noise.connect(band).connect(ng).connect(out); noise.start(t);
    // a low, wooden thump under it
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(380 + Math.random() * 70, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.07);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.13 * s, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.09);
  },
};
