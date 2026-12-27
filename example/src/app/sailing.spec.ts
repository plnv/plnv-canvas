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
    it('sails away and returns without changing sides at aspect ' + aspect, () => {
      const ship = new Sailing();
      const home = ship.frame(0, aspect, 0);
      let b = home;
      for (let i=1;i<=120;i++) b=ship.frame(i/60,aspect,.35);
      const middle=b;
      for (let i=121;i<=240;i++) b=ship.frame(i/60,aspect,1);
      expect(b.y).toBeLessThan(middle.y);
      expect(b.sail).toBeLessThan(middle.sail);
      expect(b.y).toBeGreaterThan(.656);
      expect(Math.abs(b.x-home.x)).toBeLessThan(.01);
      for (let i=241;i<=720;i++) b=ship.frame(i/60,aspect,0);
      expect(Math.abs(b.y-home.y)).toBeLessThan(.004);
      expect(Math.abs(b.sail-home.sail)).toBeLessThan(.001);
    });
  }
});
