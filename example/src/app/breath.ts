import { signal } from '@angular/core';
import type { Playback } from './layers';

/**
 * Relative wind strength, not a medical or acoustic measurement. A breath usually
 * spreads energy over more frequency bins than a pitched voice. Favour broad
 * spectra and low air noise, but don't depend on a particular microphone gain.
 */
export function energy(db: Float32Array, binHz: number) {
  let total = 0,
    peak = 0,
    bass = 0;
  for (let i = 1; i < db.length && i * binHz < 5300; i++) {
    const power = 10 ** (db[i] / 10);
    total += power;
    peak = Math.max(peak, power);
    if (i * binHz < 450) bass += power;
  }
  const spread = 1 - peak / (total + 1e-12);
  return Math.sqrt(total) * (0.15 + 0.85 * spread * spread) * (0.68 + (0.55 * bass) / (total + 1e-12));
}

export class Breath {
  readonly state = signal<'off' | 'asking' | 'quiet' | 'on' | 'unavailable'>('off');
  readonly percent = signal(0);
  private stream?: MediaStream;
  private ctx?: AudioContext;
  private frame = 0;
  private session = 0;

  constructor(private clock: Playback) {}

  stop(error = false) {
    ++this.session;
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.ctx?.close().catch(() => {});
    this.ctx = undefined;
    this.clock.gust = 0;
    this.percent.set(0);
    this.state.set(error ? 'unavailable' : 'off');
  }

  async start() {
    this.stop();
    const id = this.session;
    this.state.set('asking');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Microphone unavailable');
      const ctx = (this.ctx = new AudioContext());
      await ctx.resume();
      if (id !== this.session) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
        video: false,
      });
      if (id !== this.session || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        if (id === this.session) this.stop();
        return;
      }
      this.stream = stream;
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (id === this.session) this.stop(true);
      });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.32;
      // No audio output or recorder. Reuse a single spectrum buffer.
      ctx.createMediaStreamSource(stream).connect(analyser);
      const db = new Float32Array(analyser.frequencyBinCount);
      const start = performance.now();
      let floor = 0,
        frames = 0,
        last = start,
        meter = 0;
      this.state.set('quiet');
      const tick = (now: number) => {
        if (this.session !== id) return;
        if (document.hidden || now - start > 300000) {
          this.stop();
          return;
        }
        analyser.getFloatFrequencyData(db);
        const rms = energy(db, ctx.sampleRate / analyser.fftSize);
        const dt = Math.max(0.001, Math.min(0.12, (now - last) / 1000));
        last = now;
        if (now - start < 1200) {
          floor += (Math.min(0.024, rms) - floor) / ++frames;
        } else {
          if (this.state() !== 'on') this.state.set('on');
          const net = Math.max(0, rms - 1.6 * floor - 0.0012);
          const target = Math.min(1, Math.sqrt(net / (0.084 + floor * 2)));
          const k = 1 - Math.exp(-dt / (target > this.clock.gust ? 0.075 : 0.68));
          this.clock.gust += (target - this.clock.gust) * k;
          this.clock.travel += this.clock.gust * dt;
          if (now - meter > 60) {
            meter = now;
            this.percent.set(Math.round(this.clock.gust * 100));
          }
        }
        this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    } catch {
      if (this.session === id) this.stop(true);
    }
  }
}
