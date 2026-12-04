import { describe, expect, it } from 'vitest';
import { FLOOR_Y, STAGE_W } from '../src/sim/constants';
import { cpuInput, createCpu } from '../src/sim/cpu';
import { FIGHTERS } from '../src/sim/fighters';
import { BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP } from '../src/sim/input';
import { createWorld, step, type World } from '../src/sim/match';

const LIMIT = 5 * 80 * 60;

function checkWorld(w: World): void {
  for (const f of w.fighters) {
    const def = FIGHTERS[f.char]!;
    if (!Number.isFinite(f.x) || !Number.isFinite(f.y)) throw new Error(`bad position at frame ${w.frame}`);
    if (f.x < 0 || f.x > STAGE_W) throw new Error(`fighter left the stage at frame ${w.frame}`);
    if (f.y > 0 || f.y < -FLOOR_Y) throw new Error(`fighter height ${f.y} at frame ${w.frame}`);
    if (f.health < 0 || f.health > def.health) throw new Error(`health ${f.health} at frame ${w.frame}`);
  }
  if (w.projectiles.length > 2) throw new Error('too many projectiles');
}

/** Plays a whole CPU against CPU match and returns the final world. */
function cpuMatch(a: number, b: number, seed: number): World {
  const w = createWorld(a, b);
  const c0 = createCpu(seed);
  const c1 = createCpu(seed * 31 + 7);
  for (let i = 0; i < LIMIT && w.phase !== 'matchEnd'; i++) {
    step(w, cpuInput(w, 0, c0), cpuInput(w, 1, c1));
    checkWorld(w);
  }
  return w;
}

function snapshot(w: World): string {
  return JSON.stringify(w);
}

describe('cpu', () => {
  it('finishes a match for every pairing without breaking the world', () => {
    for (let a = 0; a < FIGHTERS.length; a++) {
      for (let b = 0; b < FIGHTERS.length; b++) {
        const w = cpuMatch(a, b, 1 + a * 4 + b);
        expect(w.phase, `${a} vs ${b}`).toBe('matchEnd');
      }
    }
  });

  it('actually fights: matches end by knockout and finishers get used', () => {
    let knockouts = 0;
    let finishers = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const w = cpuMatch(seed % 4, (seed * 3) % 4, seed * 977);
      if (w.fighters.some((f) => f.wins === 2)) knockouts++;
      if (w.finishKind !== 'none') finishers++;
    }
    expect(knockouts).toBeGreaterThan(12);
    expect(finishers).toBeGreaterThan(0);
  });

  it('survives a long session of back to back matches', () => {
    let frames = 0;
    for (let n = 0; n < 12; n++) {
      const w = cpuMatch(n % 4, (n + 1) % 4, 5000 + n);
      frames += w.frame;
    }
    expect(frames).toBeGreaterThan(20000);
  });

  it('copes with a human who mashes random keys', () => {
    const w = createWorld(3, 0);
    const cpu = createCpu(99);
    let s = 12345;
    for (let i = 0; i < 30000 && w.phase !== 'matchEnd'; i++) {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      step(w, (s >>> 8) & 127, cpuInput(w, 1, cpu));
      checkWorld(w);
    }
    expect(w.frame).toBeGreaterThan(500);
  });
});

describe('determinism', () => {
  it('gives the same world for the same CPU seeds', () => {
    expect(snapshot(cpuMatch(0, 1, 42))).toBe(snapshot(cpuMatch(0, 1, 42)));
    expect(snapshot(cpuMatch(0, 1, 42))).not.toBe(snapshot(cpuMatch(0, 1, 43)));
  });

  it('gives the same world for the same recorded inputs', () => {
    const keys = [0, RIGHT, RIGHT, PUNCH, 0, DOWN, DOWN | RIGHT, RIGHT | PUNCH, KICK, UP | LEFT, BLOCK, DOWN | KICK, LEFT, 0];
    const record: [number, number][] = [];
    let s = 777;
    for (let i = 0; i < 6000; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const a = keys[(s >>> 10) % keys.length]!;
      const b = keys[(s >>> 20) % keys.length]!;
      // Hold each choice for a few frames so moves have time to come out.
      for (let k = 0; k < 4; k++) record.push([a, b]);
    }
    const play = () => {
      const w = createWorld(2, 3);
      const trace: string[] = [];
      record.forEach(([a, b], i) => {
        step(w, a, b);
        if (i % 500 === 0) trace.push(snapshot(w));
      });
      trace.push(snapshot(w));
      return trace;
    };
    const first = play();
    expect(play()).toEqual(first);
    expect(new Set(first).size).toBeGreaterThan(10);
  });
});
