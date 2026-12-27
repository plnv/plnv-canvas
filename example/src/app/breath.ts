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

// Stereo level difference is a horizontal cue, not an angle measurement.
// Suppress small channel differences and preserve a push on mono devices.
export function steering(left: number, right: number, stereo: boolean, monoSign = 1) {
  if (!stereo) return monoSign;
  const balance = (right - left) / (left + right + 1e-8);
  return Math.sign(balance) * Math.min(1, Math.max(0, Math.abs(balance) - 0.05) * 2.8);
}

export class Breath {
  readonly state = signal<'off' | 'asking' | 'quiet' | 'on' | 'unavailable'>('off');
  readonly left = signal(0);
  readonly right = signal(0);
  readonly percent = signal(0);
  readonly stereo = signal(false);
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
    this.stereo.set(false);
    this.left.set(0); this.right.set(0);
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
        audio: { channelCount: { ideal: 2 }, echoCancellation: false, autoGainControl: false, noiseSuppression: false },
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
      const track = stream.getAudioTracks()[0];
      if (track.getSettings().channelCount !== 2 && (track.getCapabilities?.().channelCount?.max ?? 1) >= 2) {
        try { await track.applyConstraints({channelCount:{exact:2},echoCancellation:false,autoGainControl:false,noiseSuppression:false}); } catch {}
        if (id !== this.session) return;
      }
      const stereo = (track.getSettings().channelCount ?? 1) >= 2;
      let blowing = false, silence = 0, distinct = false;
      this.stereo.set(false);
      const source = ctx.createMediaStreamSource(stream);
      const split = ctx.createChannelSplitter(2);
      if (stereo) source.connect(split);
      // Analysis only. Neither channel is routed to the speakers or a recorder.
      const channels = Array.from({ length: stereo ? 2 : 1 }, (_, index) => {
        const node = ctx.createAnalyser();
        node.fftSize = 1024;
        node.smoothingTimeConstant = 0.32;
        if (stereo) split.connect(node, index);
        else source.connect(node);
        const bins = new Float32Array(node.frequencyBinCount);
        return () => {
          node.getFloatFrequencyData(bins);
          return energy(bins, ctx.sampleRate / node.fftSize);
        };
      });
      const updateContext = () => {
        if (id === this.session) this.suspended.set(ctx.state === 'suspended');
      };
      ctx.onstatechange = updateContext;
      updateContext();
      let start = performance.now();
      const started = start;
      let leftFloor = 0, rightFloor = 0, level = 0,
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
        const left = channels[0]();
        const right = stereo ? channels[1]() : left;
        const dt = Math.max(0.001, Math.min(0.12, (now - last) / 1000));
        last = now;
        if (now - start < 1200) {
          frames++;
          leftFloor += (Math.min(0.024, left) - leftFloor) / frames;
          rightFloor += (Math.min(0.024, right) - rightFloor) / frames;
        } else {
          if (this.state() !== 'on') this.state.set('on');
          const l = Math.max(0, left - 1.6 * leftFloor - 0.0012);
          const r = Math.max(0, right - 1.6 * rightFloor - 0.0012);
          const target = Math.min(1, Math.sqrt(Math.max(l, r) / (0.084 + leftFloor + rightFloor)));
          const k = 1 - Math.exp(-dt / (target > level ? 0.075 : 0.42));
          level += (target - level) * k;
          if (stereo && !distinct && Math.min(left,right)>1e-6 && Math.abs(left-right) > Math.max(left,right)*.015) {
            distinct = true;
            this.stereo.set(true);
          }
          if (!distinct) {
            if (target > .23) blowing = true;
            silence = target < .1 ? silence + dt : 0;
            if (blowing && silence > .35) {
              this.clock.sailing.monoSign *= -1;
              blowing = false;
            }
          }
          const direction = steering(l, r, distinct, this.clock.sailing.monoSign);
          this.clock.gust += (target * direction - this.clock.gust) * (1 - Math.exp(-dt / (target ? 0.11 : 0.5)));
          this.clock.travel += this.clock.gust * dt;
          if (now - meter > 60) {
            meter = now;
            this.left.set(Math.min(100, Math.round(350 * Math.sqrt(l))));
            this.right.set(Math.min(100, Math.round(350 * Math.sqrt(r))));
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
