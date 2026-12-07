// Tiny Web Audio mixer for genre mashes: layers loop in sync, each with a level, plus a shared "space" (reverb).

function impulse(ctx, seconds = 3.2, decay = 2.6) {
  const n = ctx.sampleRate * seconds, buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return buf;
}

export class Mixer {
  constructor() { this.ctx = null; this.lanes = []; this.playing = false; }

  async load(lanes) {
    this.stop();
    this.ctx = this.ctx || new AudioContext();
    const ctx = this.ctx;
    this.dry = ctx.createGain(); this.wet = ctx.createGain(); this.wet.gain.value = 0.25;
    this.verb = ctx.createConvolver(); this.verb.buffer = impulse(ctx);
    this.dry.connect(ctx.destination); this.verb.connect(this.wet); this.wet.connect(ctx.destination);
    this.lanes = await Promise.all(lanes.map(async l => {
      const data = await (await fetch(l.url)).arrayBuffer();
      const buf = await ctx.decodeAudioData(data);
      const gain = ctx.createGain(); gain.gain.value = l.level ?? 0.8;
      gain.connect(this.dry); gain.connect(this.verb);
      return { ...l, buf, gain };
    }));
    this.length = Math.max(...this.lanes.map(l => l.buf.duration));
    return this.lanes;
  }

  play() {
    if (!this.ctx || !this.lanes.length) return;
    this.stop();
    const t = this.ctx.currentTime + 0.05;
    this.sources = this.lanes.map(l => {
      const s = this.ctx.createBufferSource();
      s.buffer = l.buf; s.loop = true; s.loopEnd = this.length; s.connect(l.gain); s.start(t);
      return s;
    });
    this.playing = true;
  }
  stop() { (this.sources || []).forEach(s => { try { s.stop(); } catch (e) {} }); this.sources = []; this.playing = false; }
  level(i, v) { if (this.lanes[i]) this.lanes[i].gain.gain.value = v; }
  space(v) { if (this.wet) this.wet.gain.value = v; }

  // render the current mix to a WAV blob (keeps levels and space)
  async bounce() {
    const sr = 44100, n = Math.ceil(this.length * sr);
    const off = new OfflineAudioContext(2, n, sr);
    const dry = off.createGain(), wet = off.createGain(), verb = off.createConvolver();
    verb.buffer = impulse(off); wet.gain.value = this.wet.gain.value;
    dry.connect(off.destination); verb.connect(wet); wet.connect(off.destination);
    for (const l of this.lanes) {
      const s = off.createBufferSource(), g = off.createGain();
      s.buffer = l.buf; s.loop = true; g.gain.value = l.gain.gain.value;
      s.connect(g); g.connect(dry); g.connect(verb); s.start(0);
    }
    return wav(await off.startRendering());
  }
}

function wav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true); o += 2; }
  return new Blob([out], { type: 'audio/wav' });
}
