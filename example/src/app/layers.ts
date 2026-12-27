import { Sailing, makeSloop, paintSurface } from './sailing';
import { Directive, Input, Output, EventEmitter } from '@angular/core';
import { PlnvCanvasElement } from '@plnv/canvas';
import { landscape, Scene, shore, randomStream } from './landscape';
import { screen, lake, particles, flakes } from './shaders';

type GL = WebGL2RenderingContext;
type C2 = CanvasRenderingContext2D;

export class Playback {
  private start = performance.now();
  private elapsed = 0;
  active = false;
  x = -10;
  y = -10;
  touched = -10;
  gust = 0;
  travel = 0;
  readonly sailing = new Sailing();

  setPlaying(on: boolean) {
    this.elapsed = this.time;
    this.start = performance.now();
    this.active = on;
  }
  get time() {
    return this.elapsed + (this.active ? (performance.now() - this.start) * 0.001 : 0);
  }
  point(x: number, y: number, ratio: number, tap: boolean) {
    if (!this.active) return;
    this.sailing.touch(x, y, ratio, this.time, tap);
    this.x = x;
    this.y = y;
    this.touched = this.time;
  }
}

function program(gl: GL, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader) ?? 'GLSL');
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) ?? 'Link');
    return p;
  } catch (e) {
    gl.deleteProgram(p);
    throw e;
  }
}

@Directive()
abstract class Layer<T extends GL | C2> extends PlnvCanvasElement<T> {
  @Input({ required: true }) scene!: Scene;
  @Input({ required: true }) clock!: Playback;
  @Input() set moving(enabled: boolean) {
    this.needRedraw = enabled;
  }
  protected override isReady() {
    return !!this.clock && !!this.scene && this.width > 0 && this.height > 0;
  }
  protected get effect() {
    return { clear: 0, rain: 1, snow: 2, storm: 3, fog: 4, clouds: 4 }[this.scene.weather];
  }
  protected get atlasKey() {
    const { weather, night, mountains, seed } = this.scene;
    return [this.canvasElement.width, this.canvasElement.height, weather, night, mountains, seed].join('/');
  }
}

@Directive()
abstract class GpuLayer extends Layer<GL> {
  @Output() gpuError = new EventEmitter<void>(true);
  protected abstract sources: [string, string];
  private shader?: WebGLProgram;
  private locations = new Map<string, WebGLUniformLocation | null>();
  private broken = false;
  protected abstract paint(gl: GL): void;
  protected location(name: string) {
    if (!this.locations.has(name))
      this.locations.set(name, this.context.getUniformLocation(this.shader!, name));
    return this.locations.get(name)!;
  }
  protected override draw(gl: GL) {
    if (this.broken || gl.isContextLost()) return;
    try {
      this.shader ??= program(gl, ...this.sources);
      gl.useProgram(this.shader);
      gl.uniform1f(this.location('time'), this.clock.time);
      gl.uniform1f(this.location('ratio'), this.width / this.height);
      gl.uniform1f(this.location('night'), Number(this.scene.night));
      gl.uniform1f(this.location('wind'), this.scene.wind);
      gl.uniform1i(this.location('effect'), this.effect);
      gl.uniform2f(this.location('breath'), this.clock.gust, this.clock.travel);
      gl.uniform3f(this.location('cursor'), this.clock.x, this.clock.y, this.clock.touched);
      this.paint(gl);
    } catch (e) {
      console.warn('Using Canvas 2D', e);
      this.broken = true;
      this.gpuError.emit();
    }
  }
  override ngOnDestroy() {
    if (this.shader) this.context?.deleteProgram(this.shader);
    super.ngOnDestroy();
  }
}

@Directive({ selector: '[lakeLayer]' })
export class LakeLayer extends GpuLayer {
  protected sources: [string, string] = [screen, lake];
  private texture?: WebGLTexture;
  private sail?: WebGLTexture;
  private key = '';
  protected paint(gl: GL) {
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    this.texture ??= gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.key !== this.atlasKey) {
      const atlas = landscape(gl.drawingBufferWidth, gl.drawingBufferHeight, this.scene);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      this.key = this.atlasKey;
    }
    gl.activeTexture(gl.TEXTURE1);
    if (!this.sail) {
      this.sail = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.sail);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeSloop());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    } else gl.bindTexture(gl.TEXTURE_2D, this.sail);
    gl.activeTexture(gl.TEXTURE0);
    const sailing = this.clock.sailing;
    const boat = sailing.frame(this.clock.time, this.width / this.height, this.clock.gust);
    gl.uniform1i(this.location('sloop'), 1);
    gl.uniform4f(this.location('boat'), boat.x, boat.y, boat.sail, boat.heel);
    gl.uniform1f(this.location('lift'), boat.lift);
    gl.uniform1f(this.location('wake'), boat.wake);
    gl.uniform4fv(this.location('waves[0]'), sailing.waves);
    gl.uniform1f(this.location('shore'), shore);
    gl.uniform1f(this.location('water'), Number(this.scene.water));
    gl.uniform1f(this.location('glass'), Number(this.scene.droplets));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  override ngOnDestroy() {
    if (this.texture) this.context?.deleteTexture(this.texture);
    if (this.sail) this.context?.deleteTexture(this.sail);
    super.ngOnDestroy();
  }
}

@Directive({ selector: '[airLayer]' })
export class AirLayer extends GpuLayer {
  protected sources: [string, string] = [particles, flakes];
  protected paint(gl: GL) {
    const density = [48, 760, 450, 1250, 24][this.effect];
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.round((density * this.width) / this.height));
    gl.disable(gl.BLEND);
  }
}

// Accessible fallback for computers and browsers with hardware acceleration disabled.
@Directive({ selector: '[lake2d]' })
export class Lake2D extends Layer<C2> {
  private atlas?: HTMLCanvasElement;
  private sail = makeSloop();
  private key = '';
  protected override draw(c: C2) {
    const w = this.width,
      h = this.height;
    if (!this.atlas || this.key !== this.atlasKey) {
      this.atlas = landscape(c.canvas.width, c.canvas.height, this.scene);
      this.key = this.atlasKey;
    }
    c.save();
    c.imageSmoothingEnabled = true;
    c.drawImage(this.atlas, 0, 0, w, h);
    const y = h * shore,
      t = this.clock.time;
    c.globalAlpha = 0.72;
    const step = Math.max(2, h / 360);
    for (let i = 0; i < h - y; i += step) {
      const dx =
        (this.scene.water ? Math.sin(i * 53 + t * 1.6) * i * 0.056 : 0) +
        (this.scene.water ? Math.sin(i * 0.27 + t * 6) * this.clock.gust * w * 0.024 : 0);
      c.drawImage(
        this.atlas,
        0,
        ((y - i - step) / h) * this.atlas.height,
        this.atlas.width,
        (step / h) * this.atlas.height,
        dx - w * 0.06,
        y + i,
        w * 1.12,
        step + 0.6,
      );
    }
    c.restore();
    paintSurface(c, this.sail, this.clock.sailing, w, h, t, this.clock.gust, this.scene.water);
  }
}

@Directive({ selector: '[air2d]' })
export class Air2D extends Layer<C2> {
  protected override draw(c: C2) {
    const r = randomStream(417),
      h = this.height,
      w = this.width;
    const t = this.clock.time,
      rain = this.effect === 1 || this.effect === 3,
      snow = this.effect === 2;
    c.save();
    c.fillStyle = snow ? '#fff' : '#ffce87';
    c.strokeStyle = '#c9e6ff';
    for (let i = 0; i < ((rain ? 530 : snow ? 320 : 36) * w) / h; i++) {
      const depth = r();
      const speed = (0.38 + 0.75 * depth) * (rain ? 1 : snow ? 0.09 : 0.004);
      let x =
        ((r() + 100 + ((this.clock.travel * (rain ? 0.94 : 0.38) * depth) % 1) - ((speed * t * 0.17) % 1)) %
          1) *
        w;
      let y = ((r() + speed * t) % 1) * h;
      const dx = x / h - this.clock.x,
        dy = y / h - this.clock.y;
      const push = Math.max(0, 1 - Math.hypot(dx, dy) * 6) * Math.exp(this.clock.touched - t);
      x += h * dx * push;
      y += h * dy * push;
      c.globalAlpha = (rain ? 0.3 : 0.85) * depth;
      c.beginPath();
      if (rain) {
        c.moveTo(x, y);
        c.lineTo(x + depth * (this.clock.gust * 31 - 6), y + depth * 22);
        c.stroke();
      } else {
        c.arc(x + 14 * Math.sin(t + i), snow ? y : h * 0.58 + y * 0.34, depth * 2.7 + 0.3, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }
}
