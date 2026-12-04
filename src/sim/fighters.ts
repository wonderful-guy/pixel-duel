// The roster: stats, normal attacks, special moves and finisher inputs.
// Only numbers and names live here. How a fighter looks is in render/sprites.ts.

import type { Token } from './input';

export interface Box {
  /** For hitboxes: distance from the fighter's center to the near edge, toward the opponent. */
  x: number;
  /** Top edge relative to the feet. Negative is up. */
  y: number;
  w: number;
  h: number;
}

export type MoveKey = 'sP' | 'sK' | 'cP' | 'cK' | 'jP' | 'jK' | 'sp1' | 'sp2';
export type HitLevel = 'mid' | 'low' | 'overhead';

export interface MoveDef {
  name: string;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  hitstun: number;
  blockstun: number;
  /** Pushback speed given to the defender. */
  push: number;
  /** mid can be blocked standing or crouching, low only crouching, overhead only standing. */
  level: HitLevel;
  box: Box;
  knockdown?: boolean;
  heavy?: boolean;
  /** Air normal: only usable while jumping, ends on landing. */
  air?: boolean;
  /** Can be cancelled into a special move once it has connected. */
  cancel?: boolean;
  /** Direction tokens followed by the button, for special moves. */
  motion?: readonly Token[];
  /** The move fires a projectile when the startup ends. */
  projectile?: { speed: number; w: number; h: number; y: number };
  /** Forward speed while the move is active. */
  vx?: number;
  /** The fighter leaves the ground when the startup ends. Recovery starts on landing. */
  launch?: { vx: number; vy: number };
}

export interface FinisherDef {
  name: string;
  seq: readonly Token[];
  /** Frames of the finisher animation that shake the screen. */
  impacts: readonly number[];
}

export interface FighterDef {
  id: string;
  name: string;
  tagline: string;
  health: number;
  walk: number;
  jumpVy: number;
  jumpVx: number;
  /** Body size, used for the hurtbox and for pushing. */
  w: number;
  h: number;
  moves: Record<MoveKey, MoveDef>;
  finisher: FinisherDef;
  overdrive: FinisherDef;
}

interface NormalSpec {
  h: number;
  w: number;
  power: number;
  reachP: number;
  reachK: number;
  /** Added to every startup. Heavy fighters are slower. */
  slow: number;
}

function normals(s: NormalSpec): Pick<Record<MoveKey, MoveDef>, 'sP' | 'sK' | 'cP' | 'cK' | 'jP' | 'jK'> {
  const dmg = (n: number) => Math.round(n * s.power);
  const half = s.w / 2;
  return {
    sP: {
      name: 'Punch', startup: 4 + s.slow, active: 3, recovery: 7, damage: dmg(5), hitstun: 14, blockstun: 9,
      push: 1.6, level: 'mid', cancel: true,
      box: { x: 2, y: -0.84 * s.h, w: half + s.reachP - 2, h: 0.42 * s.h },
    },
    sK: {
      name: 'Kick', startup: 7 + s.slow, active: 4, recovery: 13, damage: dmg(9), hitstun: 17, blockstun: 12,
      push: 2.4, level: 'mid', cancel: true,
      box: { x: 2, y: -0.62 * s.h, w: half + s.reachK - 2, h: 0.42 * s.h },
    },
    cP: {
      name: 'Crouch punch', startup: 4 + s.slow, active: 3, recovery: 7, damage: dmg(4), hitstun: 13, blockstun: 8,
      push: 1.4, level: 'mid', cancel: true,
      box: { x: 2, y: -0.5 * s.h, w: half + s.reachP - 4, h: 0.3 * s.h },
    },
    cK: {
      name: 'Sweep', startup: 8 + s.slow, active: 4, recovery: 17, damage: dmg(8), hitstun: 18, blockstun: 12,
      push: 2, level: 'low', knockdown: true,
      box: { x: 2, y: -0.22 * s.h, w: half + s.reachK, h: 0.22 * s.h },
    },
    jP: {
      name: 'Jump punch', startup: 4, active: 12, recovery: 0, damage: dmg(6), hitstun: 15, blockstun: 10,
      push: 1.5, level: 'overhead', air: true,
      box: { x: 0, y: -0.62 * s.h, w: half + s.reachP - 4, h: 0.5 * s.h },
    },
    jK: {
      name: 'Jump kick', startup: 5, active: 14, recovery: 0, damage: dmg(8), hitstun: 17, blockstun: 11,
      push: 2, level: 'overhead', air: true,
      box: { x: 0, y: -0.45 * s.h, w: half + s.reachK - 4, h: 0.5 * s.h },
    },
  };
}

const brakka: FighterDef = {
  id: 'brakka',
  name: 'Brakka',
  tagline: 'Scrapyard heavyweight',
  health: 120,
  walk: 1.25,
  jumpVy: -7.6,
  jumpVx: 1.7,
  w: 30,
  h: 70,
  moves: {
    ...normals({ h: 70, w: 30, power: 1.25, reachP: 22, reachK: 28, slow: 1 }),
    sp1: {
      name: 'Rivet Shot', motion: ['D', 'F', 'P'], startup: 14, active: 1, recovery: 24, damage: 14,
      hitstun: 18, blockstun: 12, push: 2.5, level: 'mid', heavy: true,
      box: { x: 0, y: 0, w: 0, h: 0 },
      projectile: { speed: 2.3, w: 12, h: 8, y: -42 },
    },
    sp2: {
      name: 'Piston Rush', motion: ['B', 'F', 'K'], startup: 10, active: 14, recovery: 22, damage: 16,
      hitstun: 20, blockstun: 14, push: 3, level: 'mid', heavy: true, knockdown: true, vx: 4.2,
      box: { x: 0, y: -56, w: 29, h: 42 },
    },
  },
  finisher: { name: 'Scrap Press', seq: ['D', 'D', 'F', 'P'], impacts: [62, 124] },
  overdrive: { name: 'Magnet Storm', seq: ['B', 'F', 'D', 'U', 'K', 'K'], impacts: [100, 170] },
};

const ilva: FighterDef = {
  id: 'ilva',
  name: 'Ilva',
  tagline: 'Long legs, fast wind',
  health: 95,
  walk: 1.9,
  jumpVy: -8.4,
  jumpVx: 2.4,
  w: 20,
  h: 72,
  moves: {
    ...normals({ h: 72, w: 20, power: 0.95, reachP: 24, reachK: 34, slow: 0 }),
    sp1: {
      name: 'Gale Slice', motion: ['D', 'F', 'P'], startup: 10, active: 1, recovery: 20, damage: 9,
      hitstun: 16, blockstun: 10, push: 2, level: 'mid',
      box: { x: 0, y: 0, w: 0, h: 0 },
      projectile: { speed: 4.2, w: 12, h: 14, y: -46 },
    },
    sp2: {
      name: 'Rising Draft', motion: ['D', 'B', 'K'], startup: 4, active: 14, recovery: 16, damage: 13,
      hitstun: 20, blockstun: 12, push: 2.4, level: 'mid', heavy: true, knockdown: true,
      launch: { vx: 1.4, vy: -7 },
      box: { x: -4, y: -76, w: 32, h: 58 },
    },
  },
  finisher: { name: 'Still Life', seq: ['F', 'D', 'F', 'K'], impacts: [72, 118] },
  overdrive: { name: 'Thousand Leaves', seq: ['D', 'B', 'U', 'F', 'P', 'P'], impacts: [40, 160] },
};

const tallow: FighterDef = {
  id: 'tallow',
  name: 'Tallow',
  tagline: 'Candle mage, short fuse',
  health: 100,
  walk: 1.5,
  jumpVy: -8,
  jumpVx: 2,
  w: 24,
  h: 66,
  moves: {
    ...normals({ h: 66, w: 24, power: 1.05, reachP: 22, reachK: 26, slow: 0 }),
    sp1: {
      name: 'Ember Bolt', motion: ['D', 'B', 'P'], startup: 12, active: 1, recovery: 22, damage: 12,
      hitstun: 17, blockstun: 11, push: 2.2, level: 'mid', heavy: true,
      box: { x: 0, y: 0, w: 0, h: 0 },
      projectile: { speed: 3, w: 14, h: 12, y: -44 },
    },
    sp2: {
      name: 'Flare Wheel', motion: ['D', 'F', 'K'], startup: 8, active: 16, recovery: 18, damage: 14,
      hitstun: 20, blockstun: 13, push: 2.6, level: 'mid', heavy: true, knockdown: true, vx: 2.6,
      box: { x: -6, y: -60, w: 34, h: 52 },
    },
  },
  finisher: { name: 'Wax Seal', seq: ['B', 'B', 'D', 'P'], impacts: [84] },
  overdrive: { name: 'Lights Out', seq: ['D', 'U', 'B', 'F', 'K', 'K'], impacts: [72, 88, 104, 136] },
};

const pikko: FighterDef = {
  id: 'pikko',
  name: 'Pikko',
  tagline: 'Pond knight, quick hops',
  health: 90,
  walk: 2.1,
  jumpVy: -8.8,
  jumpVx: 2.6,
  w: 26,
  h: 46,
  moves: {
    ...normals({ h: 46, w: 26, power: 0.9, reachP: 16, reachK: 20, slow: -1 }),
    sp1: {
      name: 'Tongue Lash', motion: ['B', 'F', 'P'], startup: 9, active: 4, recovery: 18, damage: 10,
      hitstun: 18, blockstun: 10, push: 3, level: 'mid',
      box: { x: 6, y: -40, w: 74, h: 12 },
    },
    sp2: {
      name: 'Pond Hop', motion: ['D', 'B', 'K'], startup: 6, active: 30, recovery: 12, damage: 12,
      hitstun: 20, blockstun: 12, push: 2.4, level: 'overhead', heavy: true, knockdown: true,
      launch: { vx: 3, vy: -6 },
      box: { x: -10, y: -24, w: 26, h: 28 },
    },
  },
  finisher: { name: 'Bubble Up', seq: ['D', 'U', 'D', 'K'], impacts: [136] },
  overdrive: { name: 'Lily Launch', seq: ['F', 'F', 'B', 'D', 'P', 'P'], impacts: [76, 150] },
};

export const FIGHTERS: readonly FighterDef[] = [brakka, ilva, tallow, pikko];

export function moveFrames(m: MoveDef): number {
  return m.startup + m.active + m.recovery;
}

/** Text form of an input sequence for the move list, e.g. "Down, Forward, Punch". */
export function describeTokens(seq: readonly Token[]): string {
  const names: Record<Token, string> = {
    U: 'Up', D: 'Down', F: 'Forward', B: 'Back', P: 'Punch', K: 'Kick', L: 'Block',
  };
  return seq.map((t) => names[t]).join(', ');
}
