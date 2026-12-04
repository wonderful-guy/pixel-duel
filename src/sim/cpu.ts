// A simple computer opponent. It looks at the world and returns key bits,
// exactly like a human player would. It has its own seeded random numbers,
// so a CPU match can be replayed.

import { FLOOR_Y } from './constants';
import { BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP, sequenceFrames } from './input';
import { currentMove, defOf, isAirborne, type World } from './match';

export interface CpuState {
  seed: number;
  /** Scripted key frames still to play, used for motions and finishers. */
  queue: number[];
  /** Frames until the next decision. */
  think: number;
  /** Keys held between decisions. */
  held: number;
  guard: number;
  guardBits: number;
  finishPlanned: boolean;
}

export function createCpu(seed: number): CpuState {
  return { seed: seed >>> 0, queue: [], think: 20, held: 0, guard: 0, guardBits: 0, finishPlanned: false };
}

function rand(s: CpuState): number {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  return s.seed / 4294967296;
}

export function cpuInput(w: World, me: number, s: CpuState): number {
  const f = w.fighters[me]!;
  const o = w.fighters[1 - me]!;
  const def = defOf(f);

  if (w.phase === 'finish' && w.matchWinner === me) {
    if (!s.finishPlanned) {
      s.finishPlanned = true;
      s.queue = [];
      const r = rand(s);
      // Sometimes it shows off, sometimes it lets the window run out.
      const seq = r < 0.2 ? def.overdrive.seq : r < 0.7 ? def.finisher.seq : null;
      if (seq) s.queue = [...new Array<number>(50).fill(0), ...sequenceFrames(seq, f.facing)];
    }
    return s.queue.shift() ?? 0;
  }
  if (w.phase !== 'fight') {
    s.queue.length = 0;
    s.finishPlanned = false;
    return 0;
  }
  if (s.queue.length > 0) return s.queue.shift()!;

  const fwd = f.facing === 1 ? RIGHT : LEFT;
  const back = f.facing === 1 ? LEFT : RIGHT;
  const dist = Math.abs(o.x - f.x);

  // React to danger: an attack in range or a projectile about to arrive.
  if (s.guard > 0) {
    s.guard--;
    return s.guardBits;
  }
  const move = currentMove(o);
  const shot = w.projectiles.find((p) => p.owner !== me && Math.abs(p.x - f.x) < 50 && Math.sign(f.x - p.x) === Math.sign(p.vx));
  const threatened = (move !== null && !move.projectile && dist < 80 && o.stateFrame < move.startup + move.active) || shot;
  if (threatened && !isAirborne(f)) {
    // One roll per threat, not one per frame, or it would block everything.
    if (s.think !== -1) {
      s.think = -1;
      if (rand(s) < 0.4) {
        const low = move !== null && move.level === 'low';
        s.guardBits = BLOCK | (low ? DOWN : 0);
        s.guard = 14;
        return s.guardBits;
      }
    }
  } else if (s.think === -1) {
    s.think = 0;
  }

  if (s.think > 0) {
    s.think--;
    return s.held;
  }
  if (s.think === 0) s.think = 10 + Math.floor(rand(s) * 16);

  const special = (key: 'sp1' | 'sp2') => {
    s.queue = sequenceFrames(def.moves[key].motion!, f.facing, 2, 1);
    s.held = 0;
  };
  const r = rand(s);
  s.held = 0;

  if (isAirborne(o) && dist < 70 && FLOOR_Y + o.y < FLOOR_Y - 20) {
    // Anti-air: poke at a jumper, or just block.
    if (r < 0.4) s.queue = [PUNCH, PUNCH, 0];
    else if (r < 0.7) {
      s.guardBits = BLOCK;
      s.guard = 16;
    }
  } else if (dist > 150) {
    if (r < 0.4) special(def.moves.sp1.projectile ? 'sp1' : 'sp2');
    else if (r < 0.88) s.held = fwd;
    else s.queue = [UP | fwd, UP | fwd, UP | fwd, UP | fwd];
  } else if (dist > 62) {
    if (r < 0.5) s.held = fwd;
    else if (r < 0.65) {
      s.queue = [UP | fwd, UP | fwd, UP | fwd, UP | fwd, ...new Array<number>(16).fill(0), KICK, KICK];
    } else if (r < 0.8) special(r < 0.72 ? 'sp1' : 'sp2');
    else if (r < 0.9) s.held = back;
  } else {
    if (r < 0.3) s.queue = [PUNCH, PUNCH, 0];
    else if (r < 0.52) s.queue = [KICK, KICK, 0];
    else if (r < 0.66) s.queue = [DOWN, DOWN | KICK, DOWN | KICK, DOWN];
    else if (r < 0.76) special(r < 0.71 ? 'sp1' : 'sp2');
    else if (r < 0.86) {
      s.guardBits = BLOCK;
      s.guard = 18;
    } else s.held = back;
  }
  return s.queue.length > 0 ? s.queue.shift()! : s.held;
}
