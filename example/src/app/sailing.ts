import { shore } from './landscape';

// Screen coordinates use viewport height as the unit on both axes.
// The camera sits one world unit above the lake, looking along +Z.
export const horizon = shore - 0.079;
export const focal = 0.84;
export const waveCount = 12;
const speed = 0.55;

export function onLake(x: number, y: number, ratio: number) {
  const z = focal / (y - horizon);
  return { x: (x - ratio / 2) * z / focal, z };
}

export class Sailing {
  readonly waves = new Float32Array(waveCount * 4);
  private index = 0;
  private last = -10;
  private prevX = 0;
  private prevY = 0;
  private previous = 0;
  private drift = 0;
  berth = 0;
  neighbor?: number;
  snapshot?: number[];
  private bumpAt = -1;
  private velocity = 0;
  private aspect = 0;
  private impulse = 0;
  private distance = 0;
  private crosswind = 0;
  private turningAt = 0;
  private calm = 0;
  constructor(private random: () => number = Math.random) {}
  private grabbed = false;
  private grabTime = -1;
  private pinchAt = -1;
  private pointer = false;
  private dx = 0;
  private dy = 0;
  private targetX = 0;
  private targetY = 0;
  private height = 0;
  private fall = 0;
  private trail: { x: number; y: number; t: number }[] = [];
  private impact = 0;
  private impactAge = 0;
  private pose = { x: 0, y: 0, sail: 0 };

  // Sample only closed fingers. Separating the fingertips shifts their midpoint.
  private release(time: number) {
    this.grabbed = false;
    const first = this.trail[0], last = this.trail[this.trail.length - 1];
    this.trail.length = 0;
    if (!first || time - last.t > .15 || last.t - first.t < .035) return;
    const dt = last.t - first.t;
    const vx = (last.x - first.x) / dt;
    const vy = (last.y - first.y) / dt;
    const speed = Math.hypot(vx, vy);
    if (speed < .14) return;
    const gain = Math.min(1.65, (speed - .14) * .92) / speed;
    this.velocity = vx * gain / (this.aspect * .31);
    this.fall = vy * gain;
  }

  grip(x: number, y: number, closed: boolean, start: boolean, time: number, cancelled = false, pointer = false) {
    if (this.grabbed && pointer !== this.pointer) return 'inactive';
    const boat = this.pose;
    const near = boat.sail > 0 && Math.hypot((x - boat.x) / .96, y - boat.y + boat.sail * .49)
      < Math.max(boat.sail * (pointer ? .70 : .85), pointer ? .046 : .068);
    // A closing finger can reach the sail a frame after the pinch starts.
    // Once that window passes, require a new pinch to pick it up.
    if (start) this.pinchAt = time;
    if (!closed) {
      this.pinchAt = -1;
      if (this.grabbed) this.release(cancelled ? Infinity : time);
    }
    else if (!this.grabbed && near && (start || (!pointer && time - this.pinchAt < .075))) {
      this.grabbed = true;
      this.pointer = pointer;
      this.impact = 0;
      this.trail.length = 0;
      this.dx = boat.x - x;
      this.dy = boat.y - y;
      this.velocity = this.fall = this.impulse = 0;
    }
    if (this.grabbed) {
      if (time - this.grabTime > .15) this.trail.length = 0;
      this.grabTime = time;
      this.trail.push({x,y,t:time});
      while (this.trail.length > 2 && time - this.trail[0].t > .13) this.trail.shift();
      this.targetX = Math.max(boat.sail * .6, Math.min(this.aspect - boat.sail * .6, x + this.dx));
      this.targetY = Math.max(boat.sail * 1.2, y + this.dy);
    }
    return this.grabbed ? 'held' : near ? 'near' : 'free';
  }

  touch(x: number, y: number, ratio: number, t: number, tap: boolean) {
    if (tap && y > shore) {
      this.impulse = x < ratio / 2 ? -.95 : .95;

    }
    if (y <= shore || y > 1) return;
    if (!tap && (t - this.last < 0.09 || Math.hypot(x - this.prevX, y - this.prevY) < 0.009)) return;
    const p = onLake(x, y, ratio);
    this.waves.set([p.x, p.z, t, tap ? 1 : 0.62], this.index * 4);
    this.index = (this.index + 1) % waveCount;
    this.last = t;
    this.prevX = x;
    this.prevY = y;
  }

  frame(time: number, aspect: number, gust: number) {
    if (this.aspect && Math.abs(aspect - this.aspect) > 0.001) this.waves.fill(0);
    this.aspect = aspect;
    // A damped mooring line. Substeps keep the response stable on slower GPUs.
    let remaining = Math.min(0.5, time - this.previous);
    this.previous = time;
    const home = aspect < 0.8 ? 0.724 : 0.752;
    const homeZ = focal / (home - horizon);
    const farZ = focal / (shore + .012 - horizon);
    const strength = Math.min(1, Math.max(0, gust));
    const target = strength * (farZ - homeZ);
    if (strength < .14) {
      this.calm += Math.max(0, remaining);
      if (this.calm > .15) this.crosswind = 0;
    } else if (strength > .2) {
      this.calm = 0;
      if (!this.crosswind || time >= this.turningAt) {
        const side = this.crosswind ? -Math.sign(this.crosswind) : this.random() < .5 ? -1 : 1;
        this.crosswind = side * (.24 + .38 * this.random());
        this.turningAt = time + 1.65 + this.random() * 1.55;
      }
    }
    if (!this.grabbed && !this.height && remaining > 0) {
      const rate = target > this.distance ? 1.85 : .69;
      this.distance += (target - this.distance) * (1 - Math.exp(-rate * remaining));
    }
    const scale = homeZ / (homeZ + this.distance);
    const waterline = horizon + (home - horizon) * scale;
    const sail = Math.min(.178, aspect * .275) * scale;
    const edge = sail * .6 / aspect;
    if (this.grabbed && !this.pointer && time - this.grabTime > .24) this.release(Infinity);
    while (remaining > 0) {
      const dt = Math.min(remaining, 1 / 90);
      if (this.grabbed) {
        const k = 1 - Math.exp(-78 * dt);
        this.drift += ((this.targetX / aspect - .49) / .31 - this.drift) * k;
        this.height += (Math.max(0, waterline - this.targetY) - this.height) * k;
        remaining -= dt;
        continue;
      }
      const airborne = this.height > 0 || this.fall < 0;
      this.impactAge += dt;
      if (airborne) {
        this.velocity *= Math.exp(-.32 * dt);
        this.fall += dt * 3.35;
        this.height = Math.max(0, this.height - this.fall * dt);
        if (this.height > waterline - sail * 1.15) {
          this.height = waterline - sail * 1.15;
          this.fall = Math.max(0, this.fall);
        }
      } else {
        const gap = .49 + this.drift * .31 - (this.neighbor ?? -1);
        const limit = .78 * sail / aspect;
        if (Math.abs(gap) < limit && time > this.bumpAt) {
          this.velocity = (Math.sign(gap) || Math.sign(this.berth)) * .96;
          this.touch(aspect * (.49 + this.drift * .31), waterline, aspect, time, false);
          this.bumpAt = time + .35;
        }
        this.velocity += (10 * (this.berth + this.impulse + this.crosswind * strength - this.drift) - 4.1 * this.velocity) * dt;
      }
      this.drift += this.velocity * dt;
      const bounded = Math.max((edge - .49) / .31, Math.min((.51 - edge) / .31, this.drift));
      if (bounded !== this.drift) this.velocity *= -.12;
      this.drift = bounded;
      if (airborne && !this.height) {
        this.impact = Math.min(1, this.fall / 1.8);
        this.impactAge = 0;
        this.last = -10;
        this.touch(aspect * (.49 + this.drift * .31), waterline, aspect, time - remaining + dt, false);
        this.waves[((this.index + waveCount - 1) % waveCount) * 4 + 3] = .45 + .85 * this.impact;
        this.velocity *= .52;
        this.fall = 0;
      }
      this.impulse *= Math.exp(-2.2 * dt);
      remaining -= dt;
    }
    const splash = this.impact * Math.exp(-5 * this.impactAge);
    const rebound = splash * Math.sin(17 * this.impactAge);
    const bob = Math.sin(time * 1.83) + 0.4 * Math.sin(time * 3.17);
    const x = aspect * (0.49 + this.drift * 0.31) + (this.grabbed ? 0 : sail * Math.sin(time * 0.78) * 0.057);
    const y = waterline - this.height + sail * (rebound * .16 + bob * 0.014 - 0.09 * Math.abs(this.drift));
    const heel = 0.028 * Math.cos(time * 1.83) + 0.018 * gust + 0.09 * rebound + .16 * Math.tanh(this.velocity * (this.height ? .7 : .2));
    this.snapshot = [x / aspect, scale, this.height, heel, y + this.height - waterline];
    this.pose = { x, y, sail };
    return { x, y, sail, heel, lift: this.height, wake: Math.min(1, splash + Math.abs(this.velocity) + Math.abs(gust) * 0.5) };
  }
}

// Draw at a fixed resolution, with the waterline at (128, 288).
// Both renderers use the same material for the hull, rigging and reflected sails.
export function makeSloop(guest = false) {
  const art = document.createElement('canvas');
  art.width = 256;
  art.height = 320;
  const c = art.getContext('2d')!;
  const paint = (d: string, fill: string | CanvasGradient, line = '', width = 2) => {
    const path = new Path2D(d);
    if (fill) { c.fillStyle = fill; c.fill(path); }
    if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(path); }
  };
  function silk(a: number, b: number, colors: string[]) {
    const g = c.createLinearGradient(a, 0, b, 0);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  c.lineJoin = 'round';
  paint('M21 254L124 28L239 253M124 45L85 265', '', '#172c3e', 1.8);
  paint('M124 261L124 14', '', '#39262b', 5);
  paint('M126 258L126 16', '', '#ffdea2', 1.6);
  paint('M121 17 Q101 11 76 24 L121 29Z', guest ? '#ef5733' : '#ffffff', guest ? '' : '#253c563b', 1);
  paint('M119 37 Q43 143 24 222 Q83 214 119 231Z',
    silk(24, 120, guest ? ['#8c182d','#e83e38','#ff956f','#fc5141'] : ['#ab583d','#e79c60','#ffdb95','#fff1c8','#f0b879']), '#fff0bd');
  paint('M134 57 Q171 159 149 231 Q184 219 231 235Z',
    silk(136, 232, guest ? ['#b32330','#ff9274','#ea352a'] : ['#bb7448','#ffe7b0','#fff2c6','#f3ac64']), '#ffe9bb');
  paint('M49 156Q75 146 119 157M34 193Q62 184 119 196M77 106Q94 105 119 110M154 173Q176 162 198 174M153 203Q183 197 213 202', '', '#8a492946', 2);
  paint('M20 225L124 235', '', '#422833', 4);
  paint('M69 261L85 240H152L181 258Z', '#283444', '#e3b277');
  paint('M94 245H112V254H88ZM130 245H150L162 254H130Z', '#ffe8a8');
  paint('M14 252Q112 270 244 246L212 280Q183 292 57 287L30 278Z',
    silk(12, 244, ['#0c182b','#203446','#0f1f30','#080f20']), '#071522', 3);
  paint('M16 253Q117 274 243 247', '', '#dc8343', 7);
  paint('M16 250Q117 271 243 244', '', '#ffe5ae', 3);
  paint('M36 277Q117 287 220 272', '', '#a84b29', 5);
  const lamp = c.createRadialGradient(58, 244, 2, 58, 244, 39);
  lamp.addColorStop(0, '#fff3ae');
  lamp.addColorStop(0.18, '#ffab4bd4');
  lamp.addColorStop(1, '#ff873500');
  c.fillStyle = lamp;
  c.fillRect(18, 204, 80, 80);
  return art;
}

export function paintSurface(
  c: CanvasRenderingContext2D, art: HTMLCanvasElement, model: Sailing,
  w: number, h: number, t: number, gust: number, water: boolean,
) {
  const boat = model.frame(t, w / h, gust);
  c.save();
  c.beginPath();
  c.rect(0, shore * h, w, h);
  c.clip();
  if (water) {
    const waves = model.waves;
    for (let i = 0; i < waves.length; i += 4) {
      const age = t - waves[i + 2];
      if (!waves[i + 3] || age < 0 || age > 2.4) continue;
      for (let j = 0; j < 3; j++) {
        const radius = speed * age - j * 0.087;
        if (radius <= 0) continue;
        c.beginPath();
        for (let k = 0; k <= 80; k++) {
          const a = k * Math.PI / 40;
          const depth = waves[i + 1] + radius * Math.sin(a);
          const x = waves[i] + radius * Math.cos(a);
          c.lineTo(w / 2 + h * focal * x / depth, h * (horizon + focal / depth));
        }
        c.strokeStyle = j === 1 ? '#0d273c' : '#dbf0ff';
        c.globalAlpha = 0.53 * waves[i + 3] * Math.exp(-age * 1.6 - j * 0.33);
        c.stroke();
      }
    }
  }
  c.restore();
  drawSloop(c, art, boat, h, t, water);
}

export function drawSloop(c: CanvasRenderingContext2D, art: HTMLCanvasElement,
  boat: {x:number; y:number; lift:number; heel:number; sail:number},
  h:number, t:number, water:boolean) {
  c.save();
  c.translate(boat.x * h, (boat.y + boat.lift) * h);
  c.save();
  c.globalAlpha = Math.exp(-boat.lift * 9);
  const k = boat.sail * h / 256;
  c.scale(k, k);
  c.fillStyle = '#06172780';
  c.beginPath();
  c.ellipse(0, 0, 124, 10, 0, 0, 2 * Math.PI);
  c.fill();
  c.save();
  c.scale(1, -0.8);
  c.rotate(boat.heel);
  for (let i = 0; i < 288; i += 5) {
    c.globalAlpha = Math.exp(-boat.lift * 14) * 0.42 * Math.pow(i / 288, 1.6);
    const dx = water ? Math.sin(i * 42 + t * 3) * (8 + (288 - i) * 0.12) : 0;
    c.drawImage(art, 0, i, 256, 5, -128 + dx, -288 + i, 256, 5);
  }
  c.restore();
  c.restore();
  c.translate(0, -boat.lift * h);
  c.scale(k, k);
  c.rotate(boat.heel);
  c.drawImage(art, -128, -288);
  c.restore();
}
