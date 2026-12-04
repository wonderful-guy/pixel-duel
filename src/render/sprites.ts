// Fighter sprites, drawn in code. Each fighter is a small jointed rig: a pose is
// a set of joint angles, and a per-fighter routine paints the body parts onto an
// indexed pixel buffer. Nothing here touches the DOM, so it runs in tests too.

import { FIGHTERS } from '../sim/fighters';
import { attackPhase, isAirborne, type Fighter } from '../sim/match';

export const SPR_W = 144;
export const SPR_H = 128;
/** Where the fighter's feet are inside the sprite. */
export const SPR_OX = 64;
export const SPR_OY = 112;

export interface Sprite {
  w: number;
  h: number;
  /** Palette indices. 0 is transparent, 1 is the outline. */
  px: Uint8Array;
}

// Palette slots.
const OUT = 1, SKIN = 2, SKIN_D = 3, MAIN = 4, MAIN_D = 5, MAIN_L = 6, ACC = 7, ACC_D = 8, WHITE = 9,
  EXTRA = 10, EXTRA_D = 11, GLOW = 12;

const OUTLINE = '#15111f';
function pal(...c: string[]): string[] {
  return ['#000000', OUTLINE, ...c];
}

/** Colors per fighter: the normal set and a second set for mirror matches. */
export const PALETTES: Record<string, { main: string[]; alt: string[] }> = {
  brakka: {
    //        skin       skinD      main       mainD      mainL      acc        accD       white      extra      extraD     glow
    main: pal('#9aa5b1', '#5e6875', '#d9712b', '#9c4a1c', '#f2a65a', '#f2d14a', '#b39224', '#eef6ff', '#4a525e', '#2b3038', '#7df9ff'),
    alt: pal('#a9a2b8', '#6a6278', '#3f8f5a', '#27603b', '#7cc78f', '#f2d14a', '#b39224', '#eef6ff', '#4e4a5e', '#2e2b38', '#ff9df2'),
  },
  ilva: {
    main: pal('#f1c7a0', '#c48f66', '#2f8f8a', '#1e5d60', '#62cdbd', '#d8436b', '#96284a', '#ffffff', '#e9e4f5', '#aaa1c8', '#bff7ee'),
    alt: pal('#e2b08a', '#b07a55', '#7a4fb0', '#4f3078', '#b08ae0', '#f0a030', '#b06a14', '#ffffff', '#2c2a3a', '#17151f', '#e6d4ff'),
  },
  tallow: {
    main: pal('#f3e6c0', '#c9b486', '#5b3a8c', '#3b2560', '#8a62c4', '#e8b83a', '#a67c1c', '#ffffff', '#ff8a2a', '#d9482a', '#ffe76a'),
    alt: pal('#e4f0e8', '#a9c2b2', '#8c3a44', '#5e242c', '#c4626c', '#e8b83a', '#a67c1c', '#ffffff', '#3ac7e8', '#2a7ad9', '#c8fbff'),
  },
  pikko: {
    main: pal('#7bc74d', '#4a8c2e', '#4a6fb5', '#2e487e', '#8cade8', '#f0d86a', '#b89c38', '#ffffff', '#e0483e', '#9c2b25', '#fff6b0'),
    alt: pal('#e8915a', '#b05f30', '#6b6f7a', '#44474f', '#a9aeba', '#f5efd8', '#bfb894', '#ffffff', '#3ea8e0', '#256f9c', '#fff6b0'),
  },
};

interface Rig {
  torso: number;
  upperArm: number;
  lowerArm: number;
  upperLeg: number;
  lowerLeg: number;
  armW: number;
  legW: number;
  headH: number;
}

const RIGS: Record<string, Rig> = {
  brakka: { torso: 25, upperArm: 12, lowerArm: 13, upperLeg: 14, lowerLeg: 15, armW: 6, legW: 6, headH: 12 },
  ilva: { torso: 22, upperArm: 11, lowerArm: 11, upperLeg: 18, lowerLeg: 19, armW: 3, legW: 4, headH: 10 },
  tallow: { torso: 22, upperArm: 10, lowerArm: 11, upperLeg: 13, lowerLeg: 13, armW: 5, legW: 4, headH: 12 },
  pikko: { torso: 13, upperArm: 7, lowerArm: 8, upperLeg: 8, lowerLeg: 9, armW: 4, legW: 5, headH: 14 },
};

type Limb = readonly [number, number];

/**
 * Joint angles in degrees. 0 points straight down, 90 points forward, 180 up.
 * The second angle of a limb is absolute, not relative to the first.
 */
interface Pose {
  lean: number;
  aF: Limb;
  aB: Limb;
  lF: Limb;
  lB: Limb;
  /** Rotation of the whole body around the hip. -90 is flat on the back. */
  rot?: number;
  /** Airborne poses are not snapped to the floor. */
  air?: boolean;
  /** Pikko's tongue length for Tongue Lash. */
  tongue?: number;
}

const GUARD_F: Limb = [35, 125];
const GUARD_B: Limb = [5, 105];
const STAND_F: Limb = [28, -4];
const STAND_B: Limb = [-14, -32];
const CROUCH_F: Limb = [78, -18];
const CROUCH_B: Limb = [38, -72];
const TUCK_F: Limb = [85, -10];
const TUCK_B: Limb = [65, -40];
const LUNGE_F: Limb = [48, 2];
const LUNGE_B: Limb = [-32, -48];

function p(lean: number, aF: Limb, aB: Limb, lF: Limb, lB: Limb, extra: Partial<Pose> = {}): Pose {
  return { lean, aF, aB, lF, lB, ...extra };
}

const CROUCH = p(18, [40, 130], [10, 110], CROUCH_F, CROUCH_B);

const BASE: Record<string, Pose[]> = {
  idle: [
    p(6, GUARD_F, GUARD_B, STAND_F, STAND_B),
    p(7, [37, 128], [6, 108], [30, -6], [-16, -34]),
    p(8, [39, 131], [7, 111], [32, -8], [-18, -36]),
    p(7, [37, 128], [6, 108], [30, -6], [-16, -34]),
  ],
  walk: [
    p(7, GUARD_F, GUARD_B, [38, 8], [-28, -44]),
    p(6, [33, 122], [8, 108], [16, -12], [-6, -30]),
    p(7, GUARD_F, GUARD_B, [-22, -40], [32, 6]),
    p(6, [37, 128], [3, 102], [-4, -28], [14, -10]),
  ],
  crouch: [CROUCH],
  jump: [
    p(4, [-25, 30], [-40, 10], [55, -25], [25, -50], { air: true }),
    p(8, [20, 80], [0, 60], TUCK_F, TUCK_B, { air: true }),
    p(0, [130, 160], [110, 150], [25, 0], [-5, -25], { air: true }),
  ],
  block: [p(-4, [70, 172], [55, 165], STAND_F, STAND_B)],
  cblock: [p(10, [70, 172], [55, 165], CROUCH_F, CROUCH_B)],
  sP: [
    p(2, [-30, 80], [20, 120], [34, 0], [-20, -38]),
    p(14, [88, 90], [-10, 60], [36, 0], [-22, -40]),
    p(8, [55, 115], [5, 100], [34, 0], [-20, -38]),
  ],
  sK: [
    p(-6, [10, 100], [-20, 60], [75, 5], [-5, -12]),
    p(-16, [-20, 40], [-40, 10], [92, 92], [-8, -14]),
    p(-6, [20, 110], [-10, 80], [60, 10], [-5, -12]),
  ],
  cP: [
    p(18, [-10, 80], [10, 110], CROUCH_F, CROUCH_B),
    p(22, [84, 88], [-5, 70], CROUCH_F, CROUCH_B),
  ],
  cK: [
    p(-5, [20, 100], [-10, 60], CROUCH_F, CROUCH_B),
    p(-22, [10, 90], [-50, -20], [84, 88], [45, -80]),
  ],
  jP: [
    p(8, [150, 120], [0, 60], TUCK_F, TUCK_B, { air: true }),
    p(20, [55, 50], [-20, 40], TUCK_F, TUCK_B, { air: true }),
  ],
  jK: [
    p(4, [20, 80], [0, 60], TUCK_F, TUCK_B, { air: true }),
    p(-12, [-10, 60], [-40, 10], [58, 56], [80, -30], { air: true }),
  ],
  hit: [
    p(-24, [-35, 15], [-50, -5], [20, -10], [-22, -40]),
    p(-14, [-15, 40], [-35, 10], [24, -8], [-18, -36]),
  ],
  chit: [p(-12, [-30, 20], [-45, 0], CROUCH_F, CROUCH_B)],
  fall: [p(-10, [60, 80], [40, 60], [40, 10], [20, -10], { rot: -62, air: true })],
  down: [p(0, [10, 20], [-5, 5], [10, 5], [-5, -10], { rot: -90 })],
  getup: [
    p(34, [10, 40], [0, 20], CROUCH_F, CROUCH_B),
    CROUCH,
  ],
  dizzy: [
    p(-6, [8, 20], [-5, 10], [18, 0], [-12, -26]),
    p(0, [6, 16], [-3, 8], [18, 0], [-12, -26]),
    p(8, [12, 24], [0, 14], [18, 0], [-12, -26]),
    p(1, [6, 16], [-3, 8], [18, 0], [-12, -26]),
  ],
  win: [
    p(-2, [165, 178], [-25, 60], [10, 0], [-10, -12]),
    p(-3, [156, 168], [-25, 60], [10, 0], [-10, -12]),
  ],
  fin: [
    p(10, [100, 95], [85, 100], LUNGE_F, LUNGE_B),
    p(12, [106, 100], [90, 104], LUNGE_F, LUNGE_B),
  ],
};

const CAST: Pose[] = [
  p(-8, [-40, -10], [-50, -30], STAND_F, STAND_B),
  p(16, [92, 90], [80, 92], LUNGE_F, LUNGE_B),
  p(10, [70, 100], [40, 100], [40, 0], [-24, -40]),
];

/** Special move poses. The frame order matches specialFrame() below. */
const SPECIALS: Record<string, { sp1: Pose[]; sp2: Pose[] }> = {
  brakka: {
    sp1: CAST,
    sp2: [
      p(-10, [-30, 60], [-10, 80], STAND_F, STAND_B),
      p(38, [30, 120], [-40, -10], [50, 5], [-40, -55]),
      p(12, GUARD_F, GUARD_B, STAND_F, STAND_B),
    ],
  },
  ilva: {
    sp1: CAST,
    sp2: [
      CROUCH,
      p(-18, [-30, -10], [-60, -40], [118, 112], [5, -8], { air: true }),
      p(0, [130, 160], [110, 150], [25, 0], [-5, -25], { air: true }),
    ],
  },
  tallow: {
    sp1: CAST,
    sp2: [
      CROUCH,
      p(30, [60, 20], [40, 0], TUCK_F, TUCK_B, { rot: 0 }),
      p(30, [60, 20], [40, 0], TUCK_F, TUCK_B, { rot: 90 }),
      p(30, [60, 20], [40, 0], TUCK_F, TUCK_B, { rot: 180 }),
      p(30, [60, 20], [40, 0], TUCK_F, TUCK_B, { rot: 270 }),
      CROUCH,
    ],
  },
  pikko: {
    sp1: [
      p(-10, [-20, 40], [-30, 20], STAND_F, STAND_B),
      p(22, [-30, -10], [-50, -30], LUNGE_F, LUNGE_B, { tongue: 62 }),
      p(10, GUARD_F, GUARD_B, STAND_F, STAND_B, { tongue: 16 }),
    ],
    sp2: [
      CROUCH,
      p(10, [140, 170], [120, 160], TUCK_F, TUCK_B, { air: true }),
      p(-4, [150, 175], [130, 165], [12, 6], [-6, -2], { air: true }),
    ],
  },
};

export const ANIMS = [...Object.keys(BASE), 'sp1', 'sp2'];

function posesFor(id: string, anim: string): Pose[] {
  if (anim === 'sp1' || anim === 'sp2') return SPECIALS[id]![anim];
  return BASE[anim] ?? BASE.idle!;
}

export function frameCount(char: number, anim: string): number {
  return posesFor(FIGHTERS[char]!.id, anim).length;
}

class Buf {
  px = new Uint8Array(SPR_W * SPR_H);

  set(x: number, y: number, c: number): void {
    x |= 0;
    y |= 0;
    if (x >= 0 && y >= 0 && x < SPR_W && y < SPR_H) this.px[y * SPR_W + x] = c;
  }

  rect(x: number, y: number, w: number, h: number, c: number): void {
    x = Math.round(x);
    y = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }

  /** Thick line with a darker edge on the lower right, which reads as a rounded limb. */
  limb(a: Pt, b: Pt, w: number, c: number, dark: number): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    const o = Math.floor(w / 2);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i <= steps; i++) {
        const x = Math.round(a.x + ((b.x - a.x) * i) / steps) - o;
        const y = Math.round(a.y + ((b.y - a.y) * i) / steps) - o;
        if (pass === 0) this.rect(x, y, w, w, dark);
        else this.rect(x, y, Math.max(1, w - 1), Math.max(1, w - 1), c);
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: number): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, c);
      }
    }
  }

  /** A tapered body between two points, wide `w0` at `a` and `w1` at `b`, with a shaded back edge. */
  torso(a: Pt, b: Pt, w0: number, w1: number, c: number, dark: number): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const upright = Math.abs(dy) >= Math.abs(dx);
    const steps = Math.max(1, Math.round(upright ? Math.abs(dy) : Math.abs(dx)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const w = Math.round(w0 + (w1 - w0) * t);
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      if (upright) {
        const x = Math.round(cx - w / 2);
        this.rect(x, Math.round(cy), w, 1, c);
        this.rect(x, Math.round(cy), Math.max(1, Math.round(w / 4)), 1, dark);
      } else {
        const y = Math.round(cy - w / 2);
        this.rect(Math.round(cx), y, 1, w, c);
        this.rect(Math.round(cx), y + w - Math.max(1, Math.round(w / 4)), 1, Math.max(1, Math.round(w / 4)), dark);
      }
    }
  }

  /** Adds a one pixel dark outline around everything drawn so far. */
  outline(): void {
    const src = this.px.slice();
    for (let y = 0; y < SPR_H; y++) {
      for (let x = 0; x < SPR_W; x++) {
        if (src[y * SPR_W + x] !== 0) continue;
        const near =
          (x > 0 && src[y * SPR_W + x - 1] !== 0) ||
          (x < SPR_W - 1 && src[y * SPR_W + x + 1] !== 0) ||
          (y > 0 && src[(y - 1) * SPR_W + x] !== 0) ||
          (y < SPR_H - 1 && src[(y + 1) * SPR_W + x] !== 0);
        if (near) this.px[y * SPR_W + x] = OUT;
      }
    }
  }
}

interface Pt {
  x: number;
  y: number;
}

interface Joints {
  hip: Pt; neck: Pt; head: Pt;
  elF: Pt; haF: Pt; elB: Pt; haB: Pt;
  knF: Pt; ftF: Pt; knB: Pt; ftB: Pt;
  /** Unit vector pointing from hip to head, and the one pointing forward across it. */
  up: Pt; fwd: Pt;
  lying: boolean;
}

const RAD = Math.PI / 180;

function solve(rig: Rig, pose: Pose): Joints {
  const down = (from: Pt, len: number, deg: number): Pt => ({
    x: from.x + len * Math.sin(deg * RAD),
    y: from.y + len * Math.cos(deg * RAD),
  });
  const hip: Pt = { x: 0, y: 0 };
  const neck: Pt = { x: rig.torso * Math.sin(pose.lean * RAD), y: -rig.torso * Math.cos(pose.lean * RAD) };
  const up: Pt = { x: Math.sin(pose.lean * RAD), y: -Math.cos(pose.lean * RAD) };
  const head: Pt = { x: neck.x + up.x * (rig.headH / 2 + 1) + 1, y: neck.y + up.y * (rig.headH / 2 + 1) };
  const sh: Pt = { x: neck.x - up.x * 3, y: neck.y - up.y * 3 };
  const elF = down(sh, rig.upperArm, pose.aF[0]);
  const haF = down(elF, rig.lowerArm, pose.aF[1]);
  const elB = down(sh, rig.upperArm, pose.aB[0]);
  const haB = down(elB, rig.lowerArm, pose.aB[1]);
  const knF = down(hip, rig.upperLeg, pose.lF[0]);
  const ftF = down(knF, rig.lowerLeg, pose.lF[1]);
  const knB = down(hip, rig.upperLeg, pose.lB[0]);
  const ftB = down(knB, rig.lowerLeg, pose.lB[1]);
  const j: Joints = {
    hip, neck, head, elF, haF, elB, haB, knF, ftF, knB, ftB, up, fwd: { x: -up.y, y: up.x }, lying: false,
  };
  const pts = [hip, neck, head, elF, haF, elB, haB, knF, ftF, knB, ftB];

  const rot = pose.rot ?? 0;
  if (rot !== 0) {
    const c = Math.cos(rot * RAD);
    const s = Math.sin(rot * RAD);
    for (const q of [...pts, j.up, j.fwd]) {
      const x = q.x * c - q.y * s;
      const y = q.x * s + q.y * c;
      q.x = x;
      q.y = y;
    }
    j.lying = Math.abs(Math.sin(rot * RAD)) > 0.7;
  }

  // Put the lowest point on the floor, or hang airborne poses at standing hip height.
  let shift: number;
  if (pose.air) {
    shift = -(rig.upperLeg + rig.lowerLeg) * 0.92;
  } else if (rot !== 0) {
    shift = -Math.max(...pts.map((q) => q.y)) - rig.legW / 2;
  } else {
    shift = -Math.max(ftF.y, ftB.y) - 1;
  }
  for (const q of pts) {
    q.x = Math.round(q.x + SPR_OX);
    q.y = Math.round(q.y + shift + SPR_OY);
  }
  return j;
}

function foot(b: Buf, at: Pt, len: number, h: number, c: number): void {
  b.rect(at.x - 2, at.y - h + 2, len, h, c);
}

function fist(b: Buf, at: Pt, size: number, c: number): void {
  b.rect(at.x - Math.floor(size / 2), at.y - Math.floor(size / 2), size, size, c);
}

/** Head box that turns on its side when the body is lying down. */
function headBox(b: Buf, j: Joints, w: number, h: number, c: number): { x: number; y: number; w: number; h: number } {
  const bw = j.lying ? h : w;
  const bh = j.lying ? w : h;
  const x = Math.round(j.head.x - bw / 2);
  const y = Math.round(j.head.y - bh / 2);
  b.rect(x, y, bw, bh, c);
  return { x, y, w: bw, h: bh };
}

function drawBrakka(b: Buf, j: Joints, rig: Rig): void {
  b.limb(j.neck, j.elB, rig.armW, EXTRA, EXTRA_D);
  b.limb(j.elB, j.haB, rig.armW + 1, MAIN_D, EXTRA_D);
  fist(b, j.haB, 7, SKIN_D);
  b.limb(j.hip, j.knB, rig.legW, EXTRA, EXTRA_D);
  b.limb(j.knB, j.ftB, rig.legW + 1, MAIN_D, EXTRA_D);
  foot(b, j.ftB, 10, 5, EXTRA_D);

  b.torso(j.hip, j.neck, 17, 25, MAIN, MAIN_D);
  // Chest light and belt.
  const chest: Pt = { x: j.hip.x + (j.neck.x - j.hip.x) * 0.62 + j.fwd.x * 4, y: j.hip.y + (j.neck.y - j.hip.y) * 0.62 + j.fwd.y * 4 };
  b.rect(chest.x - 3, chest.y - 3, 7, 6, ACC_D);
  b.rect(chest.x - 2, chest.y - 2, 5, 4, ACC);
  b.rect(chest.x - 1, chest.y - 1, 2, 2, GLOW);
  b.ellipse(j.hip.x, j.hip.y, 8, 4, EXTRA);

  const h = headBox(b, j, 15, 12, SKIN_D);
  b.rect(h.x + 1, h.y + 1, h.w - 3, h.h - 3, SKIN);
  // Visor on the forward side, antenna on top.
  const vx = j.head.x + j.fwd.x * 2;
  const vy = j.head.y + j.fwd.y * 2;
  b.rect(vx - 3, vy - 2, 8, 4, EXTRA_D);
  b.rect(vx - 2, vy - 1, 6, 2, GLOW);
  const top: Pt = { x: j.head.x + j.up.x * 6 - j.fwd.x * 4, y: j.head.y + j.up.y * 6 - j.fwd.y * 4 };
  b.limb(top, { x: top.x + j.up.x * 5, y: top.y + j.up.y * 5 }, 1, ACC, ACC);
  b.rect(top.x + j.up.x * 6 - 1, top.y + j.up.y * 6 - 1, 2, 2, GLOW);

  b.limb(j.hip, j.knF, rig.legW, SKIN, SKIN_D);
  b.limb(j.knF, j.ftF, rig.legW + 2, MAIN, MAIN_D);
  foot(b, j.ftF, 11, 5, EXTRA);
  b.ellipse(j.neck.x - j.up.x * 3, j.neck.y - j.up.y * 3, 6, 5, MAIN_L);
  b.limb({ x: j.neck.x - j.up.x * 3, y: j.neck.y - j.up.y * 3 }, j.elF, rig.armW, MAIN_L, MAIN_D);
  b.limb(j.elF, j.haF, rig.armW + 2, MAIN, MAIN_D);
  fist(b, j.haF, 8, ACC_D);
  b.rect(j.haF.x - 3, j.haF.y - 3, 6, 6, ACC);
}

function drawIlva(b: Buf, j: Joints, rig: Rig, tick: number): void {
  b.limb(j.neck, j.elB, rig.armW, MAIN_D, MAIN_D);
  b.limb(j.elB, j.haB, rig.armW, SKIN_D, SKIN_D);
  b.limb(j.hip, j.knB, rig.legW, MAIN_D, MAIN_D);
  b.limb(j.knB, j.ftB, rig.legW, EXTRA_D, EXTRA_D);
  foot(b, j.ftB, 6, 3, EXTRA_D);

  // Scarf streams out behind the neck. On the floor it trails past the head instead.
  const back: Pt = j.lying ? { x: j.up.x, y: j.up.y } : { x: -j.fwd.x, y: -j.fwd.y };
  const drop = j.lying ? 0 : 1;
  let prev: Pt = { x: j.neck.x + back.x * 2, y: j.neck.y + back.y * 2 };
  for (let i = 1; i <= 5; i++) {
    const wave = j.lying ? 0 : Math.round(Math.sin((i + tick * 1.5) * 1.3) * 2);
    const next: Pt = { x: prev.x + back.x * 5 - j.up.x * wave, y: prev.y + back.y * 5 - j.up.y * wave + drop };
    b.limb(prev, next, i < 4 ? 3 : 2, ACC, ACC_D);
    prev = next;
  }

  b.torso(j.hip, j.neck, 9, 12, MAIN, MAIN_D);
  b.ellipse(j.hip.x, j.hip.y, 5, 2, ACC_D);
  b.limb({ x: j.neck.x - j.fwd.x * 3, y: j.neck.y - j.fwd.y * 3 }, { x: j.neck.x + j.fwd.x * 3, y: j.neck.y + j.fwd.y * 3 }, 3, ACC, ACC_D);

  // Head: silver hair with a ponytail, face toward the opponent.
  b.ellipse(j.head.x, j.head.y, 5.4, 5.4, EXTRA);
  b.ellipse(j.head.x + j.fwd.x * 1.5 - j.up.x * 1.5, j.head.y + j.fwd.y * 1.5 - j.up.y * 1.5, 4, 3.6, SKIN);
  b.set(j.head.x + j.fwd.x * 3 - j.up.x, j.head.y + j.fwd.y * 3 - j.up.y, OUT);
  const tail: Pt = { x: j.head.x + back.x * 5 + j.up.x * 2, y: j.head.y + back.y * 5 + j.up.y * 2 };
  const sway = j.lying ? 0 : 4 + (tick % 2);
  b.limb(tail, { x: tail.x + back.x * 7 - j.up.x * sway, y: tail.y + back.y * 7 - j.up.y * sway + drop * 3 }, 3, EXTRA, EXTRA_D);

  b.limb(j.hip, j.knF, rig.legW, MAIN, MAIN_D);
  b.limb(j.knF, j.ftF, rig.legW, MAIN_L, MAIN);
  foot(b, j.ftF, 7, 3, MAIN_L);
  b.limb(j.neck, j.elF, rig.armW, MAIN, MAIN_D);
  b.limb(j.elF, j.haF, rig.armW, SKIN, SKIN_D);
  fist(b, j.haF, 4, SKIN);
}

function drawTallow(b: Buf, j: Joints, rig: Rig, tick: number): void {
  b.limb(j.neck, j.elB, rig.armW, MAIN_D, MAIN_D);
  b.limb(j.elB, j.haB, rig.armW + 1, MAIN_D, MAIN_D);
  fist(b, j.haB, 4, SKIN_D);
  // The robe covers the thighs, so the upper legs are drawn wide.
  b.limb(j.knB, j.ftB, 3, SKIN_D, SKIN_D);
  foot(b, j.ftB, 7, 3, ACC_D);
  b.limb(j.hip, j.knB, 9, MAIN_D, MAIN_D);

  b.limb(j.knF, j.ftF, 3, SKIN, SKIN_D);
  foot(b, j.ftF, 7, 3, ACC);
  b.limb(j.hip, j.knF, 10, MAIN, MAIN_D);
  b.torso(j.hip, j.neck, 16, 12, MAIN, MAIN_D);
  // Gold sash and collar.
  b.limb({ x: j.hip.x - j.fwd.x * 6 - j.up.x * 2, y: j.hip.y - j.fwd.y * 6 - j.up.y * 2 }, { x: j.hip.x + j.fwd.x * 6 - j.up.x * 4, y: j.hip.y + j.fwd.y * 6 - j.up.y * 4 }, 3, ACC, ACC_D);
  b.limb({ x: j.neck.x - j.fwd.x * 4, y: j.neck.y - j.fwd.y * 4 }, { x: j.neck.x + j.fwd.x * 4, y: j.neck.y + j.fwd.y * 4 }, 3, MAIN_L, MAIN);

  // Candle head with wax drips and a flame.
  const h = headBox(b, j, 11, 12, SKIN);
  if (j.lying) {
    b.rect(h.x, h.y + h.h - 3, h.w, 3, SKIN_D);
  } else {
    b.rect(h.x, h.y, 3, h.h, SKIN_D);
    b.rect(h.x + 2, h.y - 1, 3, 1, SKIN);
    b.rect(h.x + 7, h.y - 1, 2, 1, SKIN);
    b.rect(h.x + 5, h.y + 5, 2, 2, OUT);
    b.rect(h.x + 9, h.y + 5, 1, 2, OUT);
    b.rect(h.x + 6, h.y + 9, 3, 1, SKIN_D);
    const flick = [0, 1, 0, -1][tick % 4]!;
    const fx = h.x + 5 + flick;
    const fy = h.y - 6;
    b.ellipse(fx, fy, 3, 4.5 + (tick % 2), EXTRA_D);
    b.ellipse(fx, fy + 1, 2.2, 3.4, EXTRA);
    b.ellipse(fx, fy + 2, 1.2, 2, GLOW);
  }

  b.limb(j.neck, j.elF, rig.armW, MAIN, MAIN_D);
  b.limb(j.elF, j.haF, rig.armW + 2, MAIN_L, MAIN);
  fist(b, j.haF, 4, SKIN);
}

function drawPikko(b: Buf, j: Joints, rig: Rig, pose: Pose): void {
  b.limb(j.neck, j.elB, rig.armW, SKIN_D, SKIN_D);
  b.limb(j.elB, j.haB, rig.armW, SKIN_D, SKIN_D);
  b.limb(j.hip, j.knB, rig.legW, SKIN_D, SKIN_D);
  b.limb(j.knB, j.ftB, rig.legW, SKIN_D, SKIN_D);
  foot(b, j.ftB, 9, 3, ACC_D);

  // Round armored body with a pale belly.
  const mid: Pt = { x: (j.hip.x + j.neck.x) / 2, y: (j.hip.y + j.neck.y) / 2 };
  b.ellipse(mid.x, mid.y, j.lying ? 10 : 9, j.lying ? 9 : 10, MAIN_D);
  b.ellipse(mid.x - 1, mid.y - 1, j.lying ? 9 : 8, j.lying ? 8 : 9, MAIN);
  b.ellipse(mid.x + j.fwd.x * 4, mid.y + j.fwd.y * 4 + 1, 5, 6, ACC);

  // Helmet, face, big eyes and a plume.
  const hx = j.head.x;
  const hy = j.head.y + (j.lying ? 0 : 2);
  const plume: Pt = { x: hx - j.fwd.x * 2 + j.up.x * 7, y: hy - j.fwd.y * 2 + j.up.y * 7 };
  b.limb(plume, { x: plume.x - j.fwd.x * 9 + j.up.x * 3, y: plume.y - j.fwd.y * 9 + j.up.y * 3 }, 4, EXTRA, EXTRA_D);
  b.ellipse(hx, hy, 11, 8.5, MAIN_D);
  b.ellipse(hx - 1, hy - 1, 10, 7.5, MAIN);
  b.ellipse(hx - 3, hy - 4, 4, 2, MAIN_L);
  b.ellipse(hx + j.fwd.x * 4 - j.up.x * 3, hy + j.fwd.y * 4 - j.up.y * 3, 8, 5.5, SKIN);
  const eye: Pt = { x: hx + j.fwd.x * 6 + j.up.x * 4, y: hy + j.fwd.y * 6 + j.up.y * 4 };
  b.ellipse(eye.x, eye.y, 3.2, 3.2, WHITE);
  b.rect(eye.x + Math.round(j.fwd.x), eye.y - 1 + Math.round(j.fwd.y), 2, 2, OUT);
  const mouth: Pt = { x: hx + j.fwd.x * 6 - j.up.x * 4, y: hy + j.fwd.y * 6 - j.up.y * 4 };
  b.limb(mouth, { x: mouth.x + j.fwd.x * 5, y: mouth.y + j.fwd.y * 5 }, 1, SKIN_D, SKIN_D);
  if (pose.tongue) {
    const tip: Pt = { x: mouth.x + j.fwd.x * pose.tongue, y: mouth.y + 1 };
    b.limb({ x: mouth.x + 3, y: mouth.y + 1 }, tip, 3, EXTRA, EXTRA_D);
    b.ellipse(tip.x, tip.y, 3, 3, EXTRA);
  }

  b.limb(j.hip, j.knF, rig.legW, SKIN, SKIN_D);
  b.limb(j.knF, j.ftF, rig.legW, SKIN, SKIN_D);
  foot(b, j.ftF, 10, 3, ACC);
  b.limb(j.neck, j.elF, rig.armW, SKIN, SKIN_D);
  b.limb(j.elF, j.haF, rig.armW, SKIN, SKIN_D);
  fist(b, j.haF, 5, MAIN_L);
}

/** Paints one animation frame. `tick` drives small loops like the scarf and the flame. */
export function buildSprite(char: number, anim: string, frame: number, tick = 0): Sprite {
  const id = FIGHTERS[char]!.id;
  const rig = RIGS[id]!;
  const poses = posesFor(id, anim);
  const pose = poses[Math.min(frame, poses.length - 1)]!;
  const j = solve(rig, pose);
  const b = new Buf();
  if (id === 'brakka') drawBrakka(b, j, rig);
  else if (id === 'ilva') drawIlva(b, j, rig, tick);
  else if (id === 'tallow') drawTallow(b, j, rig, tick);
  else drawPikko(b, j, rig, pose);
  b.outline();
  return { w: SPR_W, h: SPR_H, px: b.px };
}

/** Fighters whose sprite changes with the tick even when the pose does not. */
export function usesTick(char: number): boolean {
  const id = FIGHTERS[char]!.id;
  return id === 'ilva' || id === 'tallow';
}

function specialFrame(f: Fighter): number {
  const def = FIGHTERS[f.char]!;
  const m = def.moves[f.move!];
  const phase = attackPhase(f);
  const t = f.stateFrame;
  if (m.projectile) return phase === 'startup' ? 0 : t < m.startup + 9 ? 1 : 2;
  if (m.launch) {
    if (phase === 'startup' || !isAirborne(f)) return 0;
    return f.vy < 1 ? 1 : 2;
  }
  if (def.id === 'tallow') return phase === 'startup' ? 0 : phase === 'active' ? 1 + (Math.floor(t / 3) % 4) : 5;
  return phase === 'startup' ? 0 : phase === 'active' ? 1 : 2;
}

/** Picks the animation and frame that shows what the fighter is doing right now. */
export function animFor(f: Fighter): { anim: string; frame: number } {
  const t = f.stateFrame;
  switch (f.state) {
    case 'idle': return { anim: 'idle', frame: Math.floor(t / 8) % 4 };
    case 'walk': return { anim: 'walk', frame: Math.floor(t / 6) % 4 };
    case 'crouch': return { anim: 'crouch', frame: 0 };
    case 'jump':
      if (!isAirborne(f)) return { anim: 'crouch', frame: 0 };
      return { anim: 'jump', frame: f.vy < -2.5 ? 0 : f.vy < 2.5 ? 1 : 2 };
    case 'block': case 'blockstun':
      return { anim: f.crouching ? 'cblock' : 'block', frame: 0 };
    case 'attack': {
      const key = f.move!;
      if (key === 'sp1' || key === 'sp2') return { anim: key, frame: specialFrame(f) };
      const phase = attackPhase(f);
      if (key === 'sP' || key === 'sK') return { anim: key, frame: phase === 'startup' ? 0 : phase === 'active' ? 1 : 2 };
      return { anim: key, frame: phase === 'active' ? 1 : 0 };
    }
    case 'hitstun': return f.crouching ? { anim: 'chit', frame: 0 } : { anim: 'hit', frame: t < 5 ? 0 : 1 };
    case 'knockdown': case 'ko':
      return { anim: isAirborne(f) ? 'fall' : 'down', frame: 0 };
    case 'getup': return { anim: 'getup', frame: t < 7 ? 0 : 1 };
    case 'dizzy': case 'finished':
      return { anim: 'dizzy', frame: Math.floor(t / 10) % 4 };
    case 'win': return { anim: 'win', frame: Math.floor(t / 14) % 2 };
    case 'finisher': return { anim: 'fin', frame: Math.floor(t / 10) % 2 };
  }
}
