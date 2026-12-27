import { Sailing } from './sailing';

describe('Picking up the sailboat', () => {
  for (const lost of [false, true]) {
    it('lands and returns after ' + (lost ? 'tracking loss' : 'release'), () => {
      const ship = new Sailing();
      let b = ship.frame(0, 1.6, 0);
      expect(ship.grip(.1, .1, true, true, 0)).toBe('free');
      expect(ship.grip(b.x, b.y-.05, false, false, 0)).toBe('near');
      expect(ship.grip(b.x, b.y-.05, true, true, 0)).toBe('held');
      for (let i=1; i<=60; i++) {
        ship.grip(.4, .26, true, false, i/60);
        b = ship.frame(i/60, 1.6, .9);
      }
      expect(b.lift).toBeGreaterThan(.38);
      expect(b.x).toBeLessThan(.45);
      if (!lost) ship.grip(b.x, .26, false, false, 1);
      for (let i=61; i<=360; i++) b = ship.frame(i/60, 1.6, 0);
      expect(b.lift).toBe(0);
      expect(Math.abs(b.x-.8)).toBeLessThan(.04);
      expect(ship.waves[3]).toBeGreaterThan(0);
    });
  }
});

describe('Wind and perspective', () => {
  for (const aspect of [.52, 1.78]) {
    it('sails away and returns to the mooring at aspect ' + aspect, () => {
      const ship = new Sailing();
      const home = ship.frame(0, aspect, 0);
      let b = home;
      for (let i=1;i<=120;i++) b=ship.frame(i/60,aspect,.35);
      const middle=b;
      for (let i=121;i<=240;i++) b=ship.frame(i/60,aspect,1);
      expect(b.y).toBeLessThan(middle.y);
      expect(b.sail).toBeLessThan(middle.sail);
      expect(b.y).toBeGreaterThan(.656);
      expect(Math.abs(b.x-home.x)).toBeLessThan(aspect * .25);
      for (let i=241;i<=720;i++) b=ship.frame(i/60,aspect,0);
      expect(Math.abs(b.x-home.x)).toBeLessThan(.012);
      expect(Math.abs(b.y-home.y)).toBeLessThan(.004);
      expect(Math.abs(b.sail-home.sail)).toBeLessThan(.001);
    });
  }
});

describe('Throwing a boat', () => {
  function toss(vx: number, vy: number, cancel = false, fps = 60) {
    const ship = new Sailing();
    const b = ship.frame(0, 1.6, 0);
    ship.grip(b.x, b.y-.05, true, true, 0);
    for (let i=1;i<=12;i++) {
      const t=i/20, elapsed=Math.max(0,t-.45);
      ship.grip(.8+vx*elapsed,.36+vy*elapsed,true,false,t);
      ship.frame(t,1.6,0);
    }
    const start=ship.frame(.61,1.6,0);
    ship.grip(0,0,false,false,.61,cancel);
    let end=start;
    for (let i=1;i<=fps/5;i++) end=ship.frame(.61+i/fps,1.6,0);
    return {dx:end.x-start.x,dy:end.y-start.y};
  }

  it('keeps the direction and speed of a flick', () => {
    expect(toss(1,0).dx).toBeGreaterThan(toss(.5,0).dx);
    expect(toss(-1,0).dx).toBeLessThan(-.1);
    expect(toss(0,-1).dy).toBeLessThan(0);
    expect(toss(0,1).dy).toBeGreaterThan(toss(0,0).dy);
  });
  it('ignores jitter and cancelled gestures', () => {
    expect(Math.abs(toss(.04,0).dx)).toBeLessThan(.01);
    expect(Math.abs(toss(1,0,true).dx)).toBeLessThan(.01);
  });
  it('is stable across frame rates', () => {
    expect(Math.abs(toss(1,0,false,30).dx-toss(1,0,false,120).dx)).toBeLessThan(.005);
  });
});

describe('Crosswind', () => {
  for (const sign of [-1,1]) {
    it('chooses a side and turns gradually during a sustained gust ' + sign, () => {
      const ship = new Sailing(() => sign < 0 ? .25 : .75);
      const home = ship.frame(0,1.6,0);
      let b = home;
      for (let i=1;i<=240;i++) {
        const next=ship.frame(i/60,1.6,1);
        expect(Math.abs(next.x-b.x)).toBeLessThan(.025);
        b=next;
        if (i===90) expect((b.x-home.x)*sign).toBeGreaterThan(.1);
      }
      expect((b.x-home.x)*sign).toBeLessThan(-.1);
    });
  }
});
