import { Weather } from './weather';

export interface Scene {
  weather: Weather;
  night: boolean;
  mountains: boolean;
  water: boolean;
  droplets: boolean;
  seed: number;
  wind: number;
}

export const shore = 0.656;
export function randomStream(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

type Paint = string | CanvasGradient;
type Point = [number, number];

// A deterministic mountain atlas. Only reconstruct it on a resize, new seed or palette change.
// All geometry lives in world units, with 1,000 units from the zenith to the near shore.
export function landscape(width: number, height: number, scene: Scene) {
  const scale = Math.min(1, 2688 / width, 1680 / height);
  const surface = document.createElement('canvas');
  surface.width = Math.max(2, Math.round(width * scale));
  surface.height = Math.max(2, Math.round(height * scale));
  const c = surface.getContext('2d', { alpha: false, willReadFrequently: true })!;
  const H = 1000,
    W = (H * width) / height,
    Y = H * shore;
  c.scale(surface.width / W, surface.height / H);
  const compact = W < 970;
  const rand = randomStream(3719 + scene.seed * 313);
  const { night, weather } = scene;
  const wet = weather === 'rain' || weather === 'storm';
  const winter = weather === 'snow';
  const hazy = weather === 'fog' || weather === 'clouds';
  const dim = wet || winter || hazy;
  const lightX = W * (compact ? 0.744 : 0.605);
  const lightY = (compact ? 356 : 307) + 12 * Math.sin(scene.seed);
  const size = Math.min(1, W / 1020);
  const ink = night ? '#040e1b' : '#0a202a';
  const forest = night ? '#0b2031' : '#183644';
  const sky = night
    ? wet
      ? ['#050d23', '#253c59', '#7891ac', '#efb592']
      : ['#060c21', '#1e3966', '#6385a9', '#efa58f']
    : wet
      ? ['#172e46', '#426681', '#a3b6c0', '#ffe3b2']
      : ['#275575', '#91b4cc', '#ffd6ab', '#ffac76'];
  const gradient = (y: number, end: number, colors: string[]) => {
    const g = c.createLinearGradient(0, y, 0, end);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  function rect(x: number, y: number, w: number, h: number, paint: Paint) {
    c.fillStyle = paint;
    c.fillRect(x, y, w, h);
  }
  function polygon(p: Point[], paint: Paint) {
    c.fillStyle = paint;
    c.beginPath();
    c.moveTo(...p[0]);
    for (let i = 1; i < p.length; i++) c.lineTo(...p[i]);
    c.closePath();
    c.fill();
  }
  function orb(x: number, y: number, r: number, paint: Paint) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = paint;
    c.fill();
  }
  function glow(x: number, y: number, r: number, col: string, aspect = 1) {
    c.save();
    c.translate(x, y);
    c.scale(1, aspect);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col.slice(0, 7) + '00');
    rect(-r, -r, 2 * r, 2 * r, g);
    c.restore();
  }

  rect(0, 0, W, H, gradient(0, Y, sky));
  glow(lightX, Y - 160, Math.min(W, 760), night ? '#f392805e' : '#ffb263ba');
  if (night) {
    for (let i = 0; i < W * 0.72; i++) {
      const x = rand() * W,
        y = rand() * 470,
        rad = 0.24 + Math.pow(rand(), 6) * 1.25;
      c.globalAlpha = rand() * (1 - y / 500) * (dim ? 0.46 : 1);
      orb(x, y, rad, '#fffae7');
      if (rad > 1.2) glow(x, y, rad * 5, '#bee9ff90');
    }
    c.globalAlpha = 1;
  }
  const radius = (night ? 62 : 78) * Math.max(0.54, size);
  glow(lightX, lightY, radius * 4.8, night ? '#ffdab865' : '#fff3cabe');
  glow(lightX, lightY, radius * 1.95, '#fff2c58a');
  orb(
    lightX,
    lightY,
    radius,
    gradient(lightY - radius, lightY + radius, night ? ['#fffdf0', '#ffe5c0'] : ['#fffde5', '#fff5b3']),
  );
  if (night) {
    for (let i = 0; i < 80; i++) {
      let a = rand() * 6.28,
        d = Math.sqrt(rand()) * radius * 0.9;
      orb(lightX + Math.cos(a) * d, lightY + Math.sin(a) * d, radius * (0.01 + 0.08 * rand()), '#be8d6a11');
    }
  }

  // Multi-scale noise, stretched horizontally, forms high clouds and low ribbons of fog.
  const noise = document.createElement('canvas');
  noise.width = 256;
  noise.height = 256;
  const nc = noise.getContext('2d')!,
    data = nc.createImageData(256, 256);
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = rand() * 255;
  nc.putImageData(data, 0, 0);
  const clouds = document.createElement('canvas');
  clouds.width = Math.min(1100, Math.ceil(W * 0.67));
  clouds.height = 390;
  const cc = clouds.getContext('2d')!;
  cc.fillStyle = 'white';
  cc.fillRect(0, 0, clouds.width, clouds.height);
  for (let j = 0; j < 6; j++) {
    const dx = 14 * Math.pow(1.86, j),
      dy = 10 * Math.pow(1.86, j);
    cc.globalAlpha = 0.87 / (1 + j * 0.82);
    cc.drawImage(noise, 0, 0, dx, dy, 0, 0, clouds.width, clouds.height);
  }
  const field = cc.getImageData(0, 0, clouds.width, clouds.height);
  const alpha = field.data;
  for (let i = 0; i < alpha.length; i += 4) {
    const t = i / alpha.length,
      k = alpha[i] / 255;
    const density = Math.min(1, Math.max(0, (dim ? 0.48 : 0.35) - k) * 4.3);
    const m = Math.min(1, Math.max(0, (t - 0.21) * 1.3));
    alpha[i] = night ? 31 + 132 * m : 65 + 172 * m;
    alpha[i + 1] = night ? 48 + 98 * m : 96 + 121 * m;
    alpha[i + 2] = night ? 80 + 93 * m : 131 + 64 * m;
    alpha[i + 3] = 255 * density * (dim ? 0.86 : 0.4);
  }
  cc.putImageData(field, 0, 0);
  c.drawImage(clouds, 0, 0, W, Y);
  if (dim) rect(0, 0, W, Y, gradient(0, Y, [night ? '#0c1e39a6' : '#435e7e80', '#617a960e']));

  // Midpoint displacement in each mountain pass. A second family of lines traces
  // snow and scree down the lit face of each outcrop.
  function ridge(points: Point[], rough: number): Point[] {
    const out: Point[] = [];
    function cut(a: Point, b: Point) {
      if (b[0] - a[0] < 2.1) {
        out.push(a);
        return;
      }
      const x = (a[0] + b[0]) / 2;
      const y = (a[1] + b[1]) / 2 + (rand() - 0.5) * Math.pow(b[0] - a[0], 0.83) * rough;
      const p: Point = [x, y];
      cut(a, p);
      cut(p, b);
    }
    for (let i = 1; i < points.length; i++) cut(points[i - 1], points[i]);
    out.push(points[points.length - 1]);
    return out;
  }

  function range(profile: Point[], color: string, base: string, light: string, strength: number) {
    const pts = ridge(
      profile.map(([x, y]) => [W * x, compact ? y * 0.74 + Y * 0.26 : y]),
      0.75,
    );
    const min = Math.min(...pts.map((p) => p[1]));
    c.save();
    polygon([...pts, [W, Y], [0, Y]], gradient(min, Y, [color, base]));
    c.clip();
    for (let i = 0; i < pts.length - 4; i += 2) {
      const [x, y] = pts[i],
        dx = lightX > x ? 1 : -1;
      const slope = (pts[i + 4][1] - y) * dx;
      const exposed = slope > 0;
      const r = rand(),
        drop = (0.1 + r * 0.48) * (Y - y);
      const endX = x + drop * (0.44 * dx + (rand() - 0.5) * 0.8);
      const run = ridge(
        [
          [0, 0],
          [drop, Math.max(1, Math.abs(endX - x))],
        ],
        1.24,
      );
      const path = run.map(([dy, dr]): Point => [x + dr * dx, y + dy]);
      const tail = path.map(
        ([px, py], j): Point => [px + (rand() * 12 + (exposed ? 6 : 1)) * dx * (1 - j / run.length), py - 4],
      );
      c.globalAlpha = (exposed ? 0.13 : 0.052) * strength * (0.45 + r);
      polygon(path.concat(tail.reverse()), exposed ? light : '#0a1732');
      if (y < min + (Y - min) * 0.36 + 30 * rand() && strength > 0.76) {
        c.globalAlpha = (exposed ? 0.5 : 0.13) * strength;
        polygon(
          [
            [x - 1, y - 4],
            [x + 5, y - 3],
            [x + dx * drop * 0.19, y + drop * (0.06 + r * 0.26)],
            [x + dx * 4, y + 3],
          ],
          light,
        );
      }
    }
    c.restore();
  }

  if (scene.mountains) {
    range(
      [
        [0, 340],
        [0.13, 250],
        [0.21, 370],
        [0.31, 265],
        [0.42, 382],
        [0.54, 348],
        [0.625, 448],
        [0.71, 365],
        [0.82, 332],
        [0.91, 280],
        [1, 300],
      ],
      night ? '#566487' : '#9d92a0',
      night ? '#97859b' : '#f6c39c',
      '#ffead6',
      0.72,
    );
    range(
      [
        [0, 349],
        [0.09, 276],
        [0.24, 433],
        [0.36, 308],
        [0.425, 377],
        [0.46, 365],
        [0.52, 430],
        [0.59, 474],
        [0.68, 423],
        [0.745, 304],
        [0.772, 323],
        [0.843, 202],
        [0.865, 245],
        [0.89, 228],
        [0.96, 366],
        [1, 302],
      ],
      night ? '#253b61' : '#526886',
      night ? '#8991ae' : '#c3b4b1',
      night ? '#ffdbc4' : '#fff1d2',
      1.14,
    );
    glow(lightX, Y - 67, 440, night ? '#ffb89286' : '#ffdfb4d2', 0.46);
    range(
      [
        [0, 288],
        [0.12, 350],
        [0.24, 396],
        [0.29, 465],
        [0.35, 432],
        [0.45, 513],
        [0.57, 568],
        [0.69, 508],
        [0.78, 450],
        [0.85, 424],
        [1, 310],
      ],
      night ? '#142e49' : '#375367',
      night ? '#5d708c' : '#a0b0b3',
      '#e9d3be',
      0.42,
    );
  }
  glow(lightX, Y - 33, Math.min(840, W), night ? '#d8dcf377' : '#ffebcfc0', 0.18);
  if (weather === 'fog') rect(0, 0, W, Y, gradient(0, Y, ['#becde000', night ? '#c3def390' : '#e6f4f9a6']));

  function pine(x: number, y: number, h: number, col: string) {
    c.fillStyle = col;
    c.fillRect(x - h * 0.008, y - h * 0.92, h * 0.016, h * 0.96);
    const wide = h * (0.098 + rand() * 0.1);
    const lean = rand() * h * 0.04 - h * 0.02;
    c.beginPath();
    const steps = h < 28 ? 9 : h < 100 ? 26 : 64;
    for (const dir of [-1, 1]) {
      c.moveTo(x + lean, y - h);
      for (let j = 0; j < steps; j++) {
        const s = (j + rand() * 0.7) / steps,
          cy = y - h * (1 - 0.89 * s);
        const mid = x + lean * (1 - s),
          span = (0.03 + 0.97 * s) * wide * (0.5 + 0.62 * rand()) * dir;
        c.lineTo(mid + span, cy + h * 0.055 * s);
        c.lineTo(mid + span * 0.43, cy + 0.013 * h);
      }
      c.lineTo(x, y - h * 0.17);
      c.closePath();
    }
    c.fill();
  }
  for (let j = 0; j < 3; j++) {
    const color = [night ? '#304761' : '#546d78', night ? '#172d44' : '#28495b', forest][j];
    const peak = (j + 1) * 16;
    const woods = ridge(
      [
        [0, 410 + peak * 2],
        [W * 0.12, 505 + peak * 1.5],
        [W * 0.28, 550 + peak],
        [W * 0.48, 602 + peak * 0.86],
        [W * 0.6, 600 + peak],
        [W * 0.71, 567 + peak],
        [W * 0.9, 481 + peak * 2],
        [W, 415 + peak],
      ],
      0.25,
    );
    polygon([...woods, [W, Y], [0, Y]], color);
    for (let i = 1; i < woods.length; i++) {
      const [x, y] = woods[i];
      pine(x, y + 3, (4 + rand() * 12) * (1 + Math.abs(x / W - 0.6) * 2) * (1 + j * 0.26), color);
    }
    glow(lightX, Y - 13, Math.min(870, W), night ? '#facda541' : '#ffdbb273', 0.065);
  }
  for (let i = 0; i < 44; i++) {
    const x = (0.34 + 0.32 * rand()) * W,
      y = Y - 5 - 7 * rand();
    glow(x, y, 3 + rand() * 4, '#ffb25990');
    orb(x, y, 0.4 + 0.8 * rand(), '#ffe9ac');
  }
  rect(0, Y - 1, W, 2, forest);
  // Near shore and the tiny A-frame. Fine strokes survive the water reflection.
  const houseX = W * (compact ? 0.73 : 0.79);
  const unit = Math.max(0.56, Math.min(1.28, W / 1440));
  const shoreStart = houseX - 238 * unit;
  polygon(
    [
      [shoreStart, Y],
      [houseX - 143 * unit, Y - 8],
      [houseX - 78 * unit, Y - 26],
      [houseX + 95 * unit, Y - 27],
      [W, Y - 57],
      [W, Y],
    ],
    ink,
  );
  for (let i = 0; i < 130; i++) {
    const k = rand(),
      x = shoreStart + (W - shoreStart) * k;
    const h = (8 + Math.pow(rand(), 3) * 135) * unit * Math.min(1, k * 5);
    pine(x, Y - 1 - 24 * k, h, ink);
  }
  c.save();
  c.translate(houseX, Y - 11 * unit);
  c.scale(unit, unit);
  glow(0, -29, 135, '#ff7b262f');
  rect(-63, -4, 179, 6, '#281e24');
  rect(-60, 0, 172, 1.3, '#ec904e');
  for (let j = -54; j < 110; j += 22) rect(j, 2, 3, 9, '#171722');
  polygon(
    [
      [-52, -4],
      [0, -108],
      [56, -4],
    ],
    '#251f2b',
  );
  polygon(
    [
      [0, -108],
      [68, -95],
      [109, -6],
      [53, -4],
    ],
    '#172437',
  );
  for (let i = 1; i < 12; i++) {
    const x = i * 5.45;
    polygon(
      [
        [x, -108 + x * 0.197],
        [x + 1.6, -108 + x * 0.197],
        [54 + x * 0.82, -5],
        [53 + x * 0.82, -5],
      ],
      '#304054',
    );
  }
  polygon(
    [
      [-59, -3],
      [-1, -117],
      [70, -100],
      [115, -5],
      [108, -5],
      [66, -93],
      [0, -105],
      [-52, -3],
    ],
    winter ? '#e4f0ff' : '#637184',
  );
  polygon(
    [
      [-44, -9],
      [0, -98],
      [44, -9],
    ],
    gradient(-95, -9, ['#d85325', '#ffb04a', '#fff2ab']),
  );
  for (let i = -3; i <= 3; i++)
    rect(i * 12 - 1, -95 + Math.abs(i) * 24, 2.4, 87 - Math.abs(i) * 24, '#552f26');
  rect(-27, -46, 54, 4, '#492329');
  rect(-37, -28, 74, 1.7, '#83472a');
  rect(-41, -16, 82, 8, '#a3512777');
  rect(-55, -7, 112, 3, '#ec9949');
  for (let i = 0; i < 5; i++) rect(60 + i * 10, -24, 5, 11, '#e7803f');
  glow(-12, -27, 64, '#ff822472');
  glow(-18, -28, 13, '#fff693bd');
  rect(-188, 8, 157, 2.4, '#100f1c');
  for (let i = -181; i < -36; i += 26) {
    rect(i, 2, 1.9, 10, '#141623');
    glow(i, 2, 9, '#ff8b38b5');
    orb(i, 2, 1.3, '#fff3ab');
  }
  c.restore();
  for (let i = 0; i < 19; i++) {
    const x = W - (0.02 + 0.101 * rand()) * W;
    if (x > houseX + 115 * unit) pine(x, Y - 8, (75 + rand() * 183) * unit, ink);
  }
  for (let i = 0; i < 38; i++) {
    let f = rand() * 0.235;
    pine(f * W, Y - 5, (0.247 - f) * unit * (330 + rand() * 630), ink);
  }
  polygon(
    [
      [0, Y],
      [0, Y - 32],
      [W * 0.25, Y],
    ],
    ink,
  );
  if (winter || hazy) glow(W * 0.46, Y - 38, W * 0.66, weather === 'fog' ? '#dceaff9e' : '#dceaff39', 0.13);

  // The lower half is left opaque and ready to be mirrored by either renderer.
  rect(0, Y, W, H - Y, gradient(Y, H, [forest, ink]));
  return surface;
}
