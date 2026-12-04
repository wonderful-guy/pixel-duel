// Input bits, the per-fighter input history and motion matching.
// Everything here is plain data so it can be tested without a browser.

import { INPUT_HISTORY } from './constants';

export const UP = 1;
export const DOWN = 2;
export const LEFT = 4;
export const RIGHT = 8;
export const PUNCH = 16;
export const KICK = 32;
export const BLOCK = 64;

/**
 * One entry in the input history. Directions are relative to the way the
 * fighter was facing when the key went down: F is toward the opponent.
 * P, K and L are punch, kick and block.
 */
export type Token = 'U' | 'D' | 'F' | 'B' | 'P' | 'K' | 'L';

export interface InputEvent {
  t: Token;
  frame: number;
}

/** Opposite directions held together cancel out. Cheap keyboards and sloppy fingers both do this. */
export function sanitize(bits: number): number {
  let b = bits & 127;
  if ((b & LEFT) !== 0 && (b & RIGHT) !== 0) b &= ~(LEFT | RIGHT);
  if ((b & UP) !== 0 && (b & DOWN) !== 0) b &= ~(UP | DOWN);
  return b;
}

/** Turns the keys that went down this frame into tokens and appends them to the history. */
export function recordInput(
  history: InputEvent[],
  prev: number,
  bits: number,
  facing: number,
  frame: number,
): Token[] {
  const pressed = bits & ~prev;
  const out: Token[] = [];
  if (pressed & UP) out.push('U');
  if (pressed & DOWN) out.push('D');
  if (pressed & LEFT) out.push(facing === 1 ? 'B' : 'F');
  if (pressed & RIGHT) out.push(facing === 1 ? 'F' : 'B');
  if (pressed & PUNCH) out.push('P');
  if (pressed & KICK) out.push('K');
  if (pressed & BLOCK) out.push('L');
  for (const t of out) history.push({ t, frame });
  while (history.length > INPUT_HISTORY) history.shift();
  return out;
}

/**
 * True if `seq` was just completed: its last token was pressed on frame `now`
 * and the earlier tokens appear before it, in order, no older than `window`
 * frames. Other tokens may sit in between, which keeps the motions forgiving.
 */
export function matchMotion(history: InputEvent[], seq: readonly Token[], now: number, window: number): boolean {
  let want = seq.length - 1;
  if (want < 0) return false;
  let limit = Infinity;
  for (let i = history.length - 1; i >= 0; i--) {
    const ev = history[i]!;
    if (now - ev.frame > window) break;
    if (ev.frame > now) continue;
    if (want === seq.length - 1) {
      // The final token has to be part of this frame's press.
      if (ev.frame !== now) break;
      if (ev.t !== seq[want]) continue;
      limit = i;
      want--;
    } else if (i < limit && ev.t === seq[want]) {
      limit = i;
      want--;
    }
    if (want < 0) return true;
  }
  return false;
}

/** Converts a token back to key bits for a fighter facing `facing`. Used by the CPU and by tests. */
export function tokenBits(t: Token, facing: number): number {
  switch (t) {
    case 'U': return UP;
    case 'D': return DOWN;
    case 'F': return facing === 1 ? RIGHT : LEFT;
    case 'B': return facing === 1 ? LEFT : RIGHT;
    case 'P': return PUNCH;
    case 'K': return KICK;
    case 'L': return BLOCK;
  }
}

/** Frames of key bits that enter `seq` by tapping one key at a time. */
export function sequenceFrames(seq: readonly Token[], facing: number, hold = 3, gap = 2): number[] {
  const frames: number[] = [];
  for (const t of seq) {
    for (let i = 0; i < hold; i++) frames.push(tokenBits(t, facing));
    for (let i = 0; i < gap; i++) frames.push(0);
  }
  return frames;
}
