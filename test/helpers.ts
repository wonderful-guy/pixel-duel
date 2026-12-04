import { INTRO_FRAMES } from '../src/sim/constants';
import { FIGHTERS } from '../src/sim/fighters';
import { sequenceFrames, type Token } from '../src/sim/input';
import { createWorld, step, type World } from '../src/sim/match';

export const BRAKKA = 0;
export const ILVA = 1;
export const TALLOW = 2;
export const PIKKO = 3;

/** A world that is past the round intro, with the fighters `gap` pixels apart. */
export function fightWorld(a = BRAKKA, b = ILVA, gap = 40): World {
  const w = createWorld(a, b);
  run(w, INTRO_FRAMES);
  w.fighters[0].x = 240 - gap / 2;
  w.fighters[1].x = 240 + gap / 2;
  return w;
}

export function run(w: World, frames: number, in0 = 0, in1 = 0): void {
  for (let i = 0; i < frames; i++) step(w, in0, in1);
}

/** Plays a list of per-frame key bits for one player. The other player does nothing unless `other` is given. */
export function play(w: World, who: number, frames: number[], other = 0): void {
  for (const bits of frames) {
    if (who === 0) step(w, bits, other);
    else step(w, other, bits);
  }
}

/** One press of a button followed by a released frame. */
export function tap(w: World, who: number, bits: number): void {
  play(w, who, [bits, 0]);
}

export function enter(w: World, who: number, seq: readonly Token[]): void {
  play(w, who, sequenceFrames(seq, w.fighters[who]!.facing));
}

/** Runs until `done` is true. Fails loudly instead of looping forever. */
export function runUntil(w: World, done: (w: World) => boolean, limit = 5000, in0 = 0, in1 = 0): number {
  for (let i = 0; i < limit; i++) {
    if (done(w)) return i;
    step(w, in0, in1);
  }
  throw new Error(`condition not reached in ${limit} frames (phase ${w.phase})`);
}

/** Sets up match point: player `winner` has one round and the other fighter is one hit from defeat. */
export function matchPoint(a: number, b: number, winner = 0): World {
  const w = fightWorld(a, b, FIGHTERS[a]!.w / 2 + FIGHTERS[b]!.w / 2 + 6);
  w.fighters[winner]!.wins = 1;
  w.fighters[1 - winner]!.health = 1;
  return w;
}
