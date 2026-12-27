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
  readonly suspended = signal(false);
  resume() {
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => this.stop(true));
  }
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
    this.suspended.set(false);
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
      void ctx.resume().catch(() => { if (id === this.session) this.stop(true); });
      if (id !== this.session) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: { ideal: 1 }, echoCancellation: false, autoGainControl: false, noiseSuppression: false },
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
      const source = ctx.createMediaStreamSource(stream);
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      node.smoothingTimeConstant = 0.32;
      source.connect(node);
      const bins = new Float32Array(node.frequencyBinCount);
      const updateContext = () => {
        if (id === this.session) this.suspended.set(ctx.state === 'suspended');
      };
      ctx.onstatechange = updateContext;
      updateContext();
      let start = performance.now();
      const started = start;
      let floor = 0, level = 0,
        frames = 0,
        last = start,
        meter = 0;
      this.state.set('quiet');
      const tick = (now: number) => {
        if (this.session !== id) return;
        if (document.hidden || now - started > 300000) {
          this.stop();
          return;
        }
        if (ctx.state !== 'running') {
          if (!frames) start = now;
          this.clock.gust = 0;
          this.percent.set(0);
          this.frame = requestAnimationFrame(tick);
          return;
        }
        node.getFloatFrequencyData(bins);
        const strength = energy(bins, ctx.sampleRate / node.fftSize);
        const dt = Math.max(0.001, Math.min(0.12, (now - last) / 1000));
        last = now;
        if (now - start < 1200) {
          frames++;
          floor += (Math.min(0.024, strength) - floor) / frames;
        } else {
          if (this.state() !== 'on') this.state.set('on');
          const excess = Math.max(0, strength - 1.6 * floor - 0.0012);
          const target = Math.min(1, Math.sqrt(excess / (0.084 + 2 * floor)));
          const k = 1 - Math.exp(-dt / (target > level ? 0.075 : 0.42));
          level += (target - level) * k;
          this.clock.gust = level;
          this.clock.travel += this.clock.gust * dt;
          if (now - meter > 60) {
            meter = now;
            this.percent.set(Math.round(level * 100));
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
