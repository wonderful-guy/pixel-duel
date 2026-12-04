import { describe, expect, it } from 'vitest';
import { cpuInput, createCpu } from '../src/sim/cpu';
import { FIGHTERS } from '../src/sim/fighters';
import { createWorld, step } from '../src/sim/match';
import { ANIMS, PALETTES, SPR_H, SPR_W, animFor, buildSprite, frameCount } from '../src/render/sprites';

function bounds(px: Uint8Array): { count: number; minX: number; maxX: number; minY: number; maxY: number } {
  const b = { count: 0, minX: SPR_W, maxX: 0, minY: SPR_H, maxY: 0 };
  px.forEach((v, i) => {
    if (v === 0) return;
    b.count++;
    b.minX = Math.min(b.minX, i % SPR_W);
    b.maxX = Math.max(b.maxX, i % SPR_W);
    b.minY = Math.min(b.minY, Math.floor(i / SPR_W));
    b.maxY = Math.max(b.maxY, Math.floor(i / SPR_W));
  });
  return b;
}

describe('sprites', () => {
  it('draws every frame of every animation inside the sprite box', () => {
    FIGHTERS.forEach((def, char) => {
      for (const anim of ANIMS) {
        for (let frame = 0; frame < frameCount(char, anim); frame++) {
          const b = bounds(buildSprite(char, anim, frame, frame).px);
          const label = `${def.name} ${anim} ${frame}`;
          expect(b.count, label).toBeGreaterThan(150);
          // One clear pixel on every side means nothing was clipped.
          expect(b.minX, label).toBeGreaterThan(0);
          expect(b.maxX, label).toBeLessThan(SPR_W - 1);
          expect(b.minY, label).toBeGreaterThan(0);
          expect(b.maxY, label).toBeLessThan(SPR_H - 1);
        }
      }
    });
  });

  it('gives each fighter a different silhouette and both palettes', () => {
    const idle = FIGHTERS.map((_d, char) => bounds(buildSprite(char, 'idle', 0).px));
    const shapes = new Set(idle.map((b) => `${b.maxX - b.minX}x${b.maxY - b.minY}`));
    expect(shapes.size).toBe(FIGHTERS.length);
    for (const def of FIGHTERS) {
      const p = PALETTES[def.id]!;
      expect(p.main.length).toBe(13);
      expect(p.alt.length).toBe(13);
      expect(p.alt).not.toEqual(p.main);
    }
  });

  it('has more than one frame for the animations that move', () => {
    for (const anim of ['idle', 'walk', 'jump', 'sP', 'sK', 'cP', 'cK', 'jP', 'jK', 'hit', 'getup', 'dizzy', 'win', 'sp1', 'sp2']) {
      expect(frameCount(0, anim), anim).toBeGreaterThan(1);
      const a = buildSprite(1, anim, 0).px;
      const b = buildSprite(1, anim, 1).px;
      expect(a.some((v, i) => v !== b[i]), anim).toBe(true);
    }
  });

  it('maps every state seen in real matches to a frame that exists', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const w = createWorld(seed % 4, (seed + 1) % 4);
      const c0 = createCpu(seed);
      const c1 = createCpu(seed + 100);
      for (let i = 0; i < 20000 && w.phase !== 'matchEnd'; i++) {
        step(w, cpuInput(w, 0, c0), cpuInput(w, 1, c1));
        for (const f of w.fighters) {
          const a = animFor(f);
          seen.add(f.state);
          expect(ANIMS).toContain(a.anim);
          expect(a.frame).toBeGreaterThanOrEqual(0);
          expect(a.frame).toBeLessThan(frameCount(f.char, a.anim));
        }
      }
    }
    for (const s of ['idle', 'walk', 'jump', 'attack', 'hitstun', 'knockdown', 'getup', 'ko', 'win']) {
      expect(seen, s).toContain(s);
    }
  });
});
