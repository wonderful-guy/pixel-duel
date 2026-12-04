// The simulation core. step() advances the whole match by one frame from two
// input bitmasks. No DOM, no clock, no random numbers: the same inputs always
// give the same world, which is what makes it testable.

import {
  CHIP_DIVISOR, COMBO_SCALE, FINISHER_FRAMES, FINISHER_INPUT_FRAMES, FINISH_WINDOW_FRAMES, FLOOR_Y,
  GETUP_FRAMES, GRAVITY, INTRO_FRAMES, KNOCKBACK_FRICTION, KNOCKDOWN_LIE_FRAMES, KO_FRAMES, MAX_JUGGLE_HITS,
  MAX_ROUNDS, MAX_SEPARATION, MOTION_WINDOW_FRAMES, OVERDRIVE_FRAMES, OVERDRIVE_INPUT_FRAMES, PREJUMP_FRAMES,
  PRESS_BUFFER_FRAMES, ROUND_FRAMES, STAGE_W, VIEW_W, WALL, WINS_NEEDED,
} from './constants';
import { FIGHTERS, moveFrames, type FighterDef, type MoveDef, type MoveKey } from './fighters';
import {
  BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP, matchMotion, recordInput, sanitize, type InputEvent, type Token,
} from './input';

export type FighterState =
  | 'idle' | 'walk' | 'crouch' | 'jump' | 'block' | 'attack' | 'hitstun' | 'blockstun'
  | 'knockdown' | 'getup' | 'ko' | 'dizzy' | 'win' | 'finisher' | 'finished';

export type AttackPhase = 'startup' | 'active' | 'recovery';
export type Phase = 'intro' | 'fight' | 'ko' | 'finish' | 'finisher' | 'matchEnd';
export type FinishKind = 'none' | 'finisher' | 'overdrive';

export interface Fighter {
  char: number;
  x: number;
  /** Height above the floor. 0 on the ground, negative in the air. */
  y: number;
  vx: number;
  vy: number;
  /** Knockback speed. Decays every frame. */
  kb: number;
  facing: 1 | -1;
  state: FighterState;
  stateFrame: number;
  move: MoveKey | null;
  /** The current attack already connected, so it can not hit again. */
  moveHit: boolean;
  crouching: boolean;
  jumpDir: number;
  /** Frames left in hitstun, blockstun or lying on the floor. */
  stun: number;
  health: number;
  wins: number;
  /** Hits taken in the combo that is in progress. */
  comboHits: number;
  history: InputEvent[];
  prevInput: number;
  pendingBtn: number;
  pendingSpecial: MoveKey | null;
  pendingFrame: number;
}

export interface Projectile {
  owner: number;
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  age: number;
}

export type SimEventType =
  | 'round' | 'fight' | 'whoosh' | 'special' | 'shot' | 'hit' | 'block' | 'clash' | 'jump' | 'land'
  | 'thud' | 'ko' | 'timeup' | 'showtime' | 'finisher' | 'impact' | 'matchEnd';

export interface SimEvent {
  type: SimEventType;
  x: number;
  y: number;
  heavy: boolean;
  who: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface World {
  frame: number;
  phase: Phase;
  phaseFrame: number;
  round: number;
  /** Frames left in the round. */
  timer: number;
  fighters: [Fighter, Fighter];
  projectiles: Projectile[];
  hitstop: number;
  shake: number;
  /** Winner of the round that just ended. -1 is a draw. */
  roundWinner: number;
  timeUp: boolean;
  /** -2 while the match is running, -1 for a drawn match. */
  matchWinner: number;
  finishKind: FinishKind;
  finisherFrame: number;
  /** Combo counters shown on the HUD, one per attacker. */
  combo: [{ hits: number; timer: number }, { hits: number; timer: number }];
  /** Things that happened this frame. The renderer and the sound code read them. */
  events: SimEvent[];
}

function makeFighter(char: number, side: number): Fighter {
  return {
    char,
    x: STAGE_W / 2 + (side === 0 ? -55 : 55),
    y: 0, vx: 0, vy: 0, kb: 0,
    facing: side === 0 ? 1 : -1,
    state: 'idle', stateFrame: 0,
    move: null, moveHit: false, crouching: false, jumpDir: 0, stun: 0,
    health: FIGHTERS[char]!.health,
    wins: 0, comboHits: 0,
    history: [], prevInput: 0, pendingBtn: 0, pendingSpecial: null, pendingFrame: 0,
  };
}

export function createWorld(char0: number, char1: number): World {
  const w: World = {
    frame: 0, phase: 'intro', phaseFrame: 0, round: 1, timer: ROUND_FRAMES,
    fighters: [makeFighter(char0, 0), makeFighter(char1, 1)],
    projectiles: [], hitstop: 0, shake: 0,
    roundWinner: -1, timeUp: false, matchWinner: -2, finishKind: 'none', finisherFrame: 0,
    combo: [{ hits: 0, timer: 0 }, { hits: 0, timer: 0 }],
    events: [],
  };
  emit(w, 'round', STAGE_W / 2, FLOOR_Y - 60);
  return w;
}

function startRound(w: World, round: number): void {
  for (let i = 0; i < 2; i++) {
    const old = w.fighters[i]!;
    const f = makeFighter(old.char, i);
    f.wins = old.wins;
    f.prevInput = old.prevInput;
    w.fighters[i] = f;
  }
  w.round = round;
  w.phase = 'intro';
  w.phaseFrame = 0;
  w.timer = ROUND_FRAMES;
  w.projectiles = [];
  w.hitstop = 0;
  w.roundWinner = -1;
  w.timeUp = false;
  w.combo[0].hits = w.combo[1].hits = 0;
  emit(w, 'round', STAGE_W / 2, FLOOR_Y - 60);
}

function emit(w: World, type: SimEventType, x: number, y: number, heavy = false, who = -1): void {
  w.events.push({ type, x, y, heavy, who });
}

export function defOf(f: Fighter): FighterDef {
  return FIGHTERS[f.char]!;
}

export function currentMove(f: Fighter): MoveDef | null {
  return f.state === 'attack' && f.move ? defOf(f).moves[f.move] : null;
}

export function isAirborne(f: Fighter): boolean {
  return f.y < 0 || f.vy < 0;
}

/** Which part of the attack the fighter is in, or null when not attacking. */
export function attackPhase(f: Fighter): AttackPhase | null {
  const m = currentMove(f);
  if (!m) return null;
  if (f.stateFrame < m.startup) return 'startup';
  if (f.stateFrame < m.startup + m.active) return 'active';
  return 'recovery';
}

export function comboScale(hits: number): number {
  return COMBO_SCALE[Math.min(hits, COMBO_SCALE.length - 1)]!;
}

/** The area where the fighter can be hit, in stage pixels. Null while invulnerable. */
export function hurtbox(f: Fighter): Rect | null {
  const def = defOf(f);
  switch (f.state) {
    case 'ko': case 'getup': case 'win': case 'dizzy': case 'finisher': case 'finished':
      return null;
    case 'knockdown':
      if (!isAirborne(f) || f.comboHits >= MAX_JUGGLE_HITS) return null;
      break;
    default:
  }
  const h = f.crouching && !isAirborne(f) ? Math.round(def.h * 0.62) : def.h;
  return { x: f.x - def.w / 2, y: FLOOR_Y + f.y - h, w: def.w, h };
}

/** The area the current attack hits, in stage pixels. Null unless the attack is active. */
export function hitbox(f: Fighter): Rect | null {
  const m = currentMove(f);
  if (!m || f.moveHit || m.projectile || attackPhase(f) !== 'active') return null;
  const b = m.box;
  const x = f.facing === 1 ? f.x + b.x : f.x - b.x - b.w;
  return { x, y: FLOOR_Y + f.y + b.y, w: b.w, h: b.h };
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Left edge of the visible part of the stage. */
export function cameraX(w: World): number {
  const mid = (w.fighters[0].x + w.fighters[1].x) / 2;
  return Math.max(0, Math.min(STAGE_W - VIEW_W, Math.round(mid - VIEW_W / 2)));
}

function enter(f: Fighter, s: FighterState): void {
  if (f.state !== s) {
    f.state = s;
    f.stateFrame = 0;
  }
}

function force(f: Fighter, s: FighterState): void {
  f.state = s;
  f.stateFrame = 0;
  f.move = null;
  f.moveHit = false;
}

function clearPending(f: Fighter): void {
  f.pendingBtn = 0;
  f.pendingSpecial = null;
}

function ownProjectile(w: World, i: number): boolean {
  return w.projectiles.some((p) => p.owner === i);
}

function findSpecial(w: World, i: number, token: Token): MoveKey | null {
  const f = w.fighters[i]!;
  const def = defOf(f);
  for (const key of ['sp1', 'sp2'] as const) {
    const m = def.moves[key];
    if (!m.motion || m.motion[m.motion.length - 1] !== token) continue;
    if (m.projectile && ownProjectile(w, i)) continue;
    if (matchMotion(f.history, m.motion, w.frame, MOTION_WINDOW_FRAMES)) return key;
  }
  return null;
}

/** Records this frame's key presses. Returns the tokens that were pressed. */
function readInput(w: World, i: number, bits: number): Token[] {
  const f = w.fighters[i]!;
  const tokens = recordInput(f.history, f.prevInput, bits, f.facing, w.frame);
  f.prevInput = bits;
  if (w.phase !== 'fight') return tokens;
  const punch = tokens.includes('P');
  const kick = tokens.includes('K');
  if (punch || kick) {
    const special = (punch ? findSpecial(w, i, 'P') : null) ?? (kick ? findSpecial(w, i, 'K') : null);
    f.pendingBtn = punch ? PUNCH : KICK;
    f.pendingSpecial = special;
    f.pendingFrame = w.frame;
  }
  return tokens;
}

function startMove(w: World, f: Fighter, key: MoveKey): void {
  const m = defOf(f).moves[key];
  f.state = 'attack';
  f.stateFrame = 0;
  f.move = key;
  f.moveHit = false;
  f.crouching = key === 'cP' || key === 'cK';
  if (!m.air) f.vx = 0;
  clearPending(f);
  emit(w, m.motion ? 'special' : 'whoosh', f.x, FLOOR_Y + f.y - defOf(f).h / 2, false, w.fighters.indexOf(f));
}

function tryAttack(w: World, f: Fighter, input: number): boolean {
  if (!f.pendingBtn) return false;
  if (w.frame - f.pendingFrame > PRESS_BUFFER_FRAMES) {
    clearPending(f);
    return false;
  }
  const punch = f.pendingBtn === PUNCH;
  let key: MoveKey;
  if (isAirborne(f)) key = punch ? 'jP' : 'jK';
  else if (f.pendingSpecial) key = f.pendingSpecial;
  else if (input & DOWN) key = punch ? 'cP' : 'cK';
  else key = punch ? 'sP' : 'sK';
  startMove(w, f, key);
  return true;
}

/** Standing, walking, crouching or holding block: the fighter is free to act. */
function neutral(w: World, f: Fighter, o: Fighter, input: number): void {
  if (o.x !== f.x) f.facing = o.x > f.x ? 1 : -1;
  f.vx = 0;
  f.move = null;
  if (tryAttack(w, f, input)) return;
  const down = (input & DOWN) !== 0;
  if (input & BLOCK) {
    enter(f, 'block');
    f.crouching = down;
    return;
  }
  if (input & UP) {
    force(f, 'jump');
    f.crouching = false;
    f.jumpDir = input & LEFT ? -1 : input & RIGHT ? 1 : 0;
    return;
  }
  f.crouching = down;
  if (down) {
    enter(f, 'crouch');
    return;
  }
  if (input & (LEFT | RIGHT)) {
    const dir = input & LEFT ? -1 : 1;
    enter(f, 'walk');
    // Walking backward is a little slower.
    f.vx = dir * defOf(f).walk * (dir === f.facing ? 1 : 0.8);
  } else {
    enter(f, 'idle');
  }
}

function land(w: World, f: Fighter): void {
  const m = currentMove(f);
  f.vx = 0;
  switch (f.state) {
    case 'jump':
      force(f, 'idle');
      emit(w, 'land', f.x, FLOOR_Y);
      break;
    case 'attack':
      if (m && m.launch) {
        // Launching specials recover on the ground, so a whiff can be punished.
        f.stateFrame = m.startup + m.active;
      } else {
        force(f, 'idle');
      }
      emit(w, 'land', f.x, FLOOR_Y);
      break;
    case 'knockdown':
      f.stun = KNOCKDOWN_LIE_FRAMES;
      f.kb = 0;
      emit(w, 'thud', f.x, FLOOR_Y);
      break;
    case 'ko':
      f.kb = 0;
      emit(w, 'thud', f.x, FLOOR_Y);
      break;
    default:
  }
}

function updateFighter(w: World, i: number, input: number): void {
  const f = w.fighters[i]!;
  const o = w.fighters[1 - i]!;
  const def = defOf(f);
  f.stateFrame++;

  switch (f.state) {
    case 'idle': case 'walk': case 'crouch': case 'block':
      neutral(w, f, o, input);
      break;

    case 'jump':
      if (f.stateFrame < PREJUMP_FRAMES) {
        f.vx = 0;
      } else if (f.stateFrame === PREJUMP_FRAMES) {
        f.vy = def.jumpVy;
        f.vx = f.jumpDir * def.jumpVx;
        emit(w, 'jump', f.x, FLOOR_Y);
      } else {
        tryAttack(w, f, input);
      }
      break;

    case 'attack': {
      const m = def.moves[f.move!];
      const t = f.stateFrame;
      if (t === m.startup) {
        if (m.launch) {
          f.vy = m.launch.vy;
          f.vx = m.launch.vx * f.facing;
        }
        if (m.projectile) {
          const p = m.projectile;
          w.projectiles.push({
            owner: i, x: f.x + f.facing * (def.w / 2 + 6), y: FLOOR_Y + p.y,
            vx: p.speed * f.facing, w: p.w, h: p.h, age: 0,
          });
          emit(w, 'shot', f.x + f.facing * def.w, FLOOR_Y + p.y, false, i);
        }
      }
      if (!m.air && !m.launch) {
        f.vx = m.vx && attackPhase(f) === 'active' ? m.vx * f.facing : 0;
      }
      const fresh = w.frame - f.pendingFrame <= PRESS_BUFFER_FRAMES;
      if (f.moveHit && m.cancel && f.pendingSpecial && fresh && !isAirborne(f)) {
        startMove(w, f, f.pendingSpecial);
      } else if (!m.air && !isAirborne(f) && t >= moveFrames(m)) {
        force(f, 'idle');
        neutral(w, f, o, input);
      }
      break;
    }

    case 'hitstun': case 'blockstun':
      f.vx = 0;
      if (--f.stun <= 0) {
        f.comboHits = 0;
        force(f, 'idle');
        neutral(w, f, o, input);
      }
      break;

    case 'knockdown':
      if (!isAirborne(f) && --f.stun <= 0) force(f, 'getup');
      break;

    case 'getup':
      if (f.stateFrame >= GETUP_FRAMES) {
        f.comboHits = 0;
        force(f, 'idle');
        neutral(w, f, o, input);
      }
      break;

    default:
      // ko, dizzy, win, finisher, finished: nothing to decide.
      f.vx = isAirborne(f) ? f.vx : 0;
  }

  f.x += f.vx + f.kb;
  f.kb *= KNOCKBACK_FRICTION;
  if (Math.abs(f.kb) < 0.05) f.kb = 0;
  if (isAirborne(f)) {
    f.y += f.vy;
    f.vy += GRAVITY;
    if (f.y >= 0) {
      f.y = 0;
      f.vy = 0;
      land(w, f);
    }
  }
}

function isSolid(f: Fighter): boolean {
  if (f.state === 'ko' || f.state === 'finished') return false;
  return !(f.state === 'knockdown' && !isAirborne(f));
}

function clampToStage(f: Fighter): void {
  const half = defOf(f).w / 2;
  f.x = Math.max(WALL + half, Math.min(STAGE_W - WALL - half, f.x));
}

/** Keeps the fighters from walking through each other, off the stage or too far apart. */
function resolvePositions(w: World): void {
  const [a, b] = w.fighters;
  const da = defOf(a);
  const db = defOf(b);
  for (let pass = 0; pass < 2; pass++) {
    const stacked = a.y > -db.h * 0.7 && b.y > -da.h * 0.7;
    if (isSolid(a) && isSolid(b) && stacked) {
      const dx = b.x - a.x;
      const min = (da.w + db.w) / 2;
      if (Math.abs(dx) < min) {
        const dir = dx > 0 ? 1 : dx < 0 ? -1 : a.facing;
        const fix = (min - Math.abs(dx)) / 2;
        a.x -= dir * fix;
        b.x += dir * fix;
      }
    }
    clampToStage(a);
    clampToStage(b);
  }
  const gap = Math.abs(b.x - a.x) - MAX_SEPARATION;
  if (gap > 0) {
    const dir = b.x > a.x ? 1 : -1;
    a.x += (dir * gap) / 2;
    b.x -= (dir * gap) / 2;
  }
}

interface PendingHit {
  attacker: number;
  move: MoveDef;
  x: number;
  y: number;
}

function applyHit(w: World, hit: PendingHit, melee: boolean): void {
  const a = w.fighters[hit.attacker]!;
  const d = w.fighters[1 - hit.attacker]!;
  const m = hit.move;
  const dir = d.x > a.x ? 1 : d.x < a.x ? -1 : a.facing;
  if (melee) a.moveHit = true;

  const guarding = (d.state === 'block' || d.state === 'blockstun') && !isAirborne(d);
  const wrongGuard = (d.crouching && m.level === 'overhead') || (!d.crouching && m.level === 'low');
  let push = m.push;

  if (guarding && !wrongGuard) {
    // Chip damage wears the defender down but never finishes a round.
    const chip = Math.floor(m.damage / CHIP_DIVISOR);
    d.health = Math.max(1, d.health - chip);
    d.state = 'blockstun';
    d.stateFrame = 0;
    d.stun = m.blockstun;
    push *= 0.8;
    w.hitstop = 4;
    emit(w, 'block', hit.x, hit.y, false, hit.attacker);
  } else {
    const inCombo = d.state === 'hitstun' || d.state === 'knockdown';
    d.comboHits = inCombo ? d.comboHits + 1 : 1;
    const dmg = Math.max(1, Math.round(m.damage * comboScale(d.comboHits)));
    d.health = Math.max(0, d.health - dmg);
    w.combo[hit.attacker]!.hits = d.comboHits;
    w.combo[hit.attacker]!.timer = 80;
    const air = isAirborne(d);
    d.move = null;
    d.moveHit = false;
    clearPending(d);
    if (m.knockdown || air || d.health <= 0) {
      d.state = 'knockdown';
      d.stateFrame = 0;
      d.crouching = false;
      d.vx = 0;
      d.vy = -4.6;
      push = Math.max(push, 2.2);
    } else {
      d.state = 'hitstun';
      d.stateFrame = 0;
      d.vx = 0;
      d.stun = m.hitstun;
    }
    w.hitstop = m.heavy ? 10 : 6;
    w.shake = Math.max(w.shake, m.heavy ? 8 : 3);
    emit(w, 'hit', hit.x, hit.y, m.heavy === true, hit.attacker);
  }

  d.kb = dir * push;
  // A defender with their back to the wall can not slide, so the attacker does.
  const half = defOf(d).w / 2;
  const cornered = dir === 1 ? d.x >= STAGE_W - WALL - half - 1 : d.x <= WALL + half + 1;
  if (cornered && melee && !isAirborne(a)) a.kb = -dir * push;
}

function projectileRect(p: Projectile): Rect {
  return { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
}

function moveProjectiles(w: World): void {
  for (const p of w.projectiles) {
    p.x += p.vx;
    p.age++;
  }
  w.projectiles = w.projectiles.filter((p) => p.x > -20 && p.x < STAGE_W + 20);
}

function resolveHits(w: World): void {
  const hits: PendingHit[] = [];
  const dead = new Set<Projectile>();

  for (let i = 0; i < w.projectiles.length; i++) {
    for (let j = i + 1; j < w.projectiles.length; j++) {
      const p = w.projectiles[i]!;
      const q = w.projectiles[j]!;
      if (p.owner !== q.owner && overlaps(projectileRect(p), projectileRect(q))) {
        dead.add(p);
        dead.add(q);
        emit(w, 'clash', (p.x + q.x) / 2, p.y);
      }
    }
  }

  // Collect everything first so two attacks that land on the same frame trade.
  for (let i = 0; i < 2; i++) {
    const a = w.fighters[i]!;
    const box = hitbox(a);
    const target = hurtbox(w.fighters[1 - i]!);
    if (box && target && overlaps(box, target)) {
      const x = Math.max(box.x, target.x) + (Math.min(box.x + box.w, target.x + target.w) - Math.max(box.x, target.x)) / 2;
      const y = Math.max(box.y, target.y) + (Math.min(box.y + box.h, target.y + target.h) - Math.max(box.y, target.y)) / 2;
      hits.push({ attacker: i, move: currentMove(a)!, x, y });
    }
  }
  const melee = hits.length;
  for (const p of w.projectiles) {
    if (dead.has(p)) continue;
    const target = hurtbox(w.fighters[1 - p.owner]!);
    if (target && overlaps(projectileRect(p), target)) {
      const owner = w.fighters[p.owner]!;
      const m = defOf(owner).moves.sp1.projectile ? defOf(owner).moves.sp1 : defOf(owner).moves.sp2;
      hits.push({ attacker: p.owner, move: m, x: p.x, y: p.y });
      dead.add(p);
    }
  }
  hits.forEach((h, n) => applyHit(w, h, n < melee));
  if (dead.size > 0) w.projectiles = w.projectiles.filter((p) => !dead.has(p));
}

function endRound(w: World, winner: number, timeUp: boolean): void {
  w.roundWinner = winner;
  w.timeUp = timeUp;
  w.phaseFrame = 0;
  w.phase = 'ko';
  for (const f of w.fighters) clearPending(f);
  if (winner >= 0) w.fighters[winner]!.wins++;
  const final = winner >= 0 && w.fighters[winner]!.wins >= WINS_NEEDED;

  if (timeUp) {
    for (let i = 0; i < 2; i++) {
      if (i !== winner) force(w.fighters[i]!, 'dizzy');
    }
    emit(w, 'timeup', STAGE_W / 2, FLOOR_Y - 60);
    return;
  }

  w.hitstop = 16;
  w.shake = 12;
  if (final) {
    // Match point by knockout: the loser stays on their feet for the finish window.
    const loser = w.fighters[1 - winner]!;
    force(loser, 'dizzy');
    loser.crouching = false;
    loser.kb *= 0.4;
    if (loser.y >= 0) loser.vy = 0;
    w.phase = 'finish';
    w.matchWinner = winner;
    for (const f of w.fighters) f.history.length = 0;
    emit(w, 'showtime', loser.x, FLOOR_Y - 40, true, winner);
    return;
  }
  for (const f of w.fighters) {
    if (f.health > 0) continue;
    const away = f.kb !== 0 ? Math.sign(f.kb) : -f.facing;
    force(f, 'ko');
    f.crouching = false;
    f.vy = -5;
    f.kb = away * 2.6;
    emit(w, 'ko', f.x, FLOOR_Y + f.y - 30, true, winner);
  }
}

function finishMatch(w: World): void {
  const [a, b] = w.fighters;
  w.matchWinner = a.wins > b.wins ? 0 : b.wins > a.wins ? 1 : -1;
  w.phase = 'matchEnd';
  w.phaseFrame = 0;
  emit(w, 'matchEnd', STAGE_W / 2, FLOOR_Y - 60, false, w.matchWinner);
}

function matchDecided(w: World): boolean {
  return w.fighters.some((f) => f.wins >= WINS_NEEDED) || w.round >= MAX_ROUNDS;
}

function canPose(f: Fighter): boolean {
  return (f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || f.state === 'block') && !isAirborne(f);
}

function fightFrame(w: World, in0: number, in1: number): void {
  updateFighter(w, 0, in0);
  updateFighter(w, 1, in1);
  resolvePositions(w);
  moveProjectiles(w);
  resolveHits(w);

  const [a, b] = w.fighters;
  const aDown = a.health <= 0;
  const bDown = b.health <= 0;
  if (aDown || bDown) {
    endRound(w, aDown && bDown ? -1 : aDown ? 1 : 0, false);
    return;
  }
  if (--w.timer <= 0) {
    w.timer = 0;
    const pa = a.health / defOf(a).health;
    const pb = b.health / defOf(b).health;
    endRound(w, pa > pb ? 0 : pb > pa ? 1 : -1, true);
  }
}

/** Fighters keep falling, landing and finishing their animations, but nobody can act or get hit. */
function idleFrame(w: World): void {
  updateFighter(w, 0, 0);
  updateFighter(w, 1, 0);
  resolvePositions(w);
  moveProjectiles(w);
}

function startFinisher(w: World, kind: FinishKind): void {
  const winner = w.fighters[w.matchWinner]!;
  const loser = w.fighters[1 - w.matchWinner]!;
  w.phase = 'finisher';
  w.phaseFrame = 0;
  w.finishKind = kind;
  w.finisherFrame = 0;
  w.projectiles = [];
  force(winner, 'finisher');
  force(loser, 'finished');
  loser.kb = 0;
  emit(w, 'finisher', loser.x, FLOOR_Y - 40, kind === 'overdrive', w.matchWinner);
}

/** Advances the match by one frame. `in0` and `in1` are the key bits of player 1 and 2. */
export function step(w: World, in0: number, in1: number): void {
  w.events.length = 0;
  w.frame++;
  const bits = [sanitize(in0), sanitize(in1)] as const;
  const pressed = [readInput(w, 0, bits[0]), readInput(w, 1, bits[1])] as const;
  if (w.shake > 0) w.shake--;
  for (const c of w.combo) {
    if (c.timer > 0 && --c.timer === 0) c.hits = 0;
  }

  // Hit-stop: the whole fight freezes for a few frames after a hit. Inputs are still recorded.
  if (w.hitstop > 0) {
    w.hitstop--;
    return;
  }

  switch (w.phase) {
    case 'intro':
      idleFrame(w);
      if (++w.phaseFrame >= INTRO_FRAMES) {
        w.phase = 'fight';
        w.phaseFrame = 0;
        emit(w, 'fight', STAGE_W / 2, FLOOR_Y - 60);
      }
      break;

    case 'fight':
      w.phaseFrame++;
      fightFrame(w, bits[0], bits[1]);
      break;

    case 'ko': {
      idleFrame(w);
      w.phaseFrame++;
      if (w.phaseFrame >= 50 && w.roundWinner >= 0) {
        const f = w.fighters[w.roundWinner]!;
        if (canPose(f)) force(f, 'win');
      }
      if (w.phaseFrame >= KO_FRAMES) {
        if (matchDecided(w)) finishMatch(w);
        else startRound(w, w.round + 1);
      }
      break;
    }

    case 'finish': {
      idleFrame(w);
      w.phaseFrame++;
      const winner = w.fighters[w.matchWinner]!;
      const loser = w.fighters[1 - w.matchWinner]!;
      const def = defOf(winner);
      if (pressed[w.matchWinner]!.length > 0 && canPose(winner) && !isAirborne(loser)) {
        if (matchMotion(winner.history, def.overdrive.seq, w.frame, OVERDRIVE_INPUT_FRAMES)) {
          startFinisher(w, 'overdrive');
          break;
        }
        if (matchMotion(winner.history, def.finisher.seq, w.frame, FINISHER_INPUT_FRAMES)) {
          startFinisher(w, 'finisher');
          break;
        }
      }
      if (w.phaseFrame >= FINISH_WINDOW_FRAMES) {
        // Nobody entered a finisher: the loser just drops.
        force(loser, 'ko');
        loser.vy = -3;
        loser.kb = -loser.facing * 1.2;
        w.phase = 'ko';
        w.phaseFrame = 0;
        emit(w, 'ko', loser.x, FLOOR_Y - 30, true, w.matchWinner);
      }
      break;
    }

    case 'finisher': {
      const winner = w.fighters[w.matchWinner]!;
      const def = defOf(winner);
      const fin = w.finishKind === 'overdrive' ? def.overdrive : def.finisher;
      w.fighters[0].stateFrame++;
      w.fighters[1].stateFrame++;
      w.finisherFrame++;
      if (fin.impacts.includes(w.finisherFrame)) {
        w.shake = 12;
        emit(w, 'impact', w.fighters[1 - w.matchWinner]!.x, FLOOR_Y - 30, true, w.matchWinner);
      }
      if (w.finisherFrame >= (w.finishKind === 'overdrive' ? OVERDRIVE_FRAMES : FINISHER_FRAMES)) {
        force(winner, 'win');
        finishMatch(w);
      }
      break;
    }

    case 'matchEnd':
      w.phaseFrame++;
      w.fighters[0].stateFrame++;
      w.fighters[1].stateFrame++;
      break;
  }
}
