import { describe, expect, it } from 'vitest';
import {
  GETUP_FRAMES, INTRO_FRAMES, MAX_SEPARATION, PREJUMP_FRAMES, STAGE_W, WALL,
} from '../src/sim/constants';
import { FIGHTERS, moveFrames } from '../src/sim/fighters';
import { BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP } from '../src/sim/input';
import { attackPhase, comboScale, createWorld, hitbox, hurtbox, isAirborne, step } from '../src/sim/match';
import { BRAKKA, ILVA, PIKKO, TALLOW, enter, fightWorld, play, run, runUntil, tap } from './helpers';

describe('movement and states', () => {
  it('ignores input during the round intro', () => {
    const w = createWorld(BRAKKA, ILVA);
    const x = w.fighters[0].x;
    run(w, INTRO_FRAMES - 1, RIGHT | PUNCH);
    expect(w.phase).toBe('intro');
    expect(w.fighters[0].x).toBe(x);
    expect(w.fighters[0].state).toBe('idle');
    step(w, 0, 0);
    expect(w.phase).toBe('fight');
  });

  it('walks, and walks slower backward', () => {
    const w = fightWorld(ILVA, ILVA, 120);
    const [a, b] = w.fighters;
    const ax = a.x;
    const bx = b.x;
    run(w, 10, LEFT, LEFT);
    expect(a.state).toBe('walk');
    // Player 1 retreats, player 2 advances.
    expect(ax - a.x).toBeCloseTo(10 * FIGHTERS[ILVA]!.walk * 0.8);
    expect(bx - b.x).toBeCloseTo(10 * FIGHTERS[ILVA]!.walk);
    run(w, 1);
    expect(a.state).toBe('idle');
  });

  it('keeps fighters on the stage and within the camera', () => {
    const w = fightWorld(PIKKO, PIKKO, 60);
    run(w, 400, LEFT, RIGHT);
    const [a, b] = w.fighters;
    expect(a.x).toBeGreaterThanOrEqual(WALL);
    expect(b.x).toBeLessThanOrEqual(STAGE_W - WALL);
    expect(b.x - a.x).toBeLessThanOrEqual(MAX_SEPARATION + 0.001);
  });

  it('does not let fighters walk through each other', () => {
    const w = fightWorld(BRAKKA, TALLOW, 100);
    run(w, 200, RIGHT, LEFT);
    const [a, b] = w.fighters;
    expect(b.x - a.x).toBeCloseTo((FIGHTERS[BRAKKA]!.w + FIGHTERS[TALLOW]!.w) / 2);
  });

  it('jumps after a short crouch and lands back in idle', () => {
    const w = fightWorld(ILVA, BRAKKA, 150);
    const f = w.fighters[0];
    run(w, PREJUMP_FRAMES, UP);
    expect(f.state).toBe('jump');
    expect(isAirborne(f)).toBe(false);
    run(w, 2);
    expect(isAirborne(f)).toBe(true);
    const frames = runUntil(w, () => f.state === 'idle', 100);
    expect(frames).toBeGreaterThan(25);
    expect(f.y).toBe(0);
  });

  it('can jump over the opponent and turns around after landing', () => {
    const w = fightWorld(PIKKO, PIKKO, 50);
    const f = w.fighters[0];
    run(w, 6, UP | RIGHT);
    runUntil(w, () => !isAirborne(f) && f.state === 'idle', 100);
    run(w, 2);
    expect(f.x).toBeGreaterThan(w.fighters[1].x);
    expect(f.facing).toBe(-1);
    expect(w.fighters[1].facing).toBe(1);
  });

  it('has a lower hurtbox while crouching', () => {
    const w = fightWorld();
    const f = w.fighters[0];
    const standing = hurtbox(f)!.h;
    run(w, 2, DOWN);
    expect(f.state).toBe('crouch');
    expect(hurtbox(f)!.h).toBeLessThan(standing * 0.7);
  });

  it('runs an attack through startup, active and recovery', () => {
    const w = fightWorld(ILVA, BRAKKA, 200);
    const f = w.fighters[0];
    const m = FIGHTERS[ILVA]!.moves.sK;
    step(w, KICK, 0);
    expect(f.state).toBe('attack');
    const seen: string[] = [];
    let frames = 0;
    while (f.state === 'attack') {
      const phase = attackPhase(f)!;
      if (seen[seen.length - 1] !== phase) seen.push(phase);
      expect(hitbox(f) !== null).toBe(phase === 'active');
      step(w, 0, 0);
      frames++;
    }
    expect(seen).toEqual(['startup', 'active', 'recovery']);
    expect(frames).toBe(moveFrames(m));
    expect(f.state).toBe('idle');
  });

  it('uses crouching and jumping versions of the buttons', () => {
    const w = fightWorld(TALLOW, BRAKKA, 200);
    const f = w.fighters[0];
    play(w, 0, [DOWN, DOWN | PUNCH]);
    expect(f.move).toBe('cP');
    runUntil(w, () => f.state !== 'attack', 60, DOWN);
    run(w, 8, UP);
    tap(w, 0, KICK);
    expect(f.move).toBe('jK');
    runUntil(w, () => f.state === 'idle', 100);
    expect(isAirborne(f)).toBe(false);
  });
});

describe('hits and blocking', () => {
  it('lands a punch in range: damage, hitstun, hit-stop', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    const [a, b] = w.fighters;
    const m = FIGHTERS[BRAKKA]!.moves.sP;
    tap(w, 0, PUNCH);
    runUntil(w, () => b.state === 'hitstun', 30);
    expect(b.health).toBe(FIGHTERS[ILVA]!.health - m.damage);
    expect(w.hitstop).toBeGreaterThan(0);
    expect(w.events.some((e) => e.type === 'hit')).toBe(true);
    expect(a.moveHit).toBe(true);
    // The same punch never hits twice.
    runUntil(w, () => a.state === 'idle', 60);
    expect(b.health).toBe(FIGHTERS[ILVA]!.health - m.damage);
  });

  it('whiffs when out of range', () => {
    const w = fightWorld(BRAKKA, ILVA, 140);
    tap(w, 0, KICK);
    run(w, 40);
    expect(w.fighters[1].health).toBe(FIGHTERS[ILVA]!.health);
  });

  it('pushes the defender back on hit', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    const x = w.fighters[1].x;
    tap(w, 0, KICK);
    run(w, 40);
    expect(w.fighters[1].x).toBeGreaterThan(x + 5);
  });

  it('pushes the attacker back instead when the defender is cornered', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    const [a, b] = w.fighters;
    b.x = STAGE_W - WALL - FIGHTERS[ILVA]!.w / 2;
    a.x = b.x - 36;
    const x = a.x;
    tap(w, 0, PUNCH);
    run(w, 40);
    expect(a.x).toBeLessThan(x - 4);
  });

  it('blocks a standing attack for chip damage only', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    const b = w.fighters[1];
    const m = FIGHTERS[BRAKKA]!.moves.sK;
    play(w, 0, [KICK, 0], BLOCK);
    runUntil(w, () => b.state === 'blockstun', 30, 0, BLOCK);
    expect(b.health).toBe(FIGHTERS[ILVA]!.health - Math.floor(m.damage / 8));
    expect(w.events.some((e) => e.type === 'block')).toBe(true);
    runUntil(w, () => b.state === 'block', 40, 0, BLOCK);
  });

  it('sweeps hit a standing guard but not a crouching one', () => {
    const standing = fightWorld(ILVA, TALLOW, 40);
    play(standing, 0, [DOWN, DOWN | KICK, DOWN], BLOCK);
    run(standing, 20, 0, BLOCK);
    expect(standing.fighters[1].state).toBe('knockdown');

    const crouching = fightWorld(ILVA, TALLOW, 40);
    play(crouching, 0, [DOWN, DOWN | KICK, DOWN], BLOCK | DOWN);
    run(crouching, 12, 0, BLOCK | DOWN);
    expect(crouching.fighters[1].health).toBe(FIGHTERS[TALLOW]!.health - 1);
    expect(['block', 'blockstun']).toContain(crouching.fighters[1].state);
  });

  it('jump attacks beat a crouching guard but not a standing one', () => {
    for (const guard of [BLOCK | DOWN, BLOCK]) {
      const w = fightWorld(ILVA, BRAKKA, 90);
      const b = w.fighters[1];
      run(w, 5, UP | RIGHT, guard);
      run(w, 12, 0, guard);
      play(w, 0, [KICK, 0], guard);
      runUntil(w, () => b.state === 'hitstun' || b.state === 'blockstun', 40, 0, guard);
      expect(b.state).toBe(guard & DOWN ? 'hitstun' : 'blockstun');
    }
  });

  it('never loses a round to chip damage', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    const b = w.fighters[1];
    b.health = 1;
    for (let i = 0; i < 6; i++) {
      play(w, 0, [KICK, 0], BLOCK);
      run(w, 40, 0, BLOCK);
      w.fighters[0].x = b.x - 40;
    }
    expect(b.health).toBe(1);
    expect(w.phase).toBe('fight');
  });

  it('knocks down with a sweep, then the fighter gets up and can not be hit meanwhile', () => {
    const w = fightWorld(ILVA, TALLOW, 40);
    const b = w.fighters[1];
    play(w, 0, [DOWN, DOWN | KICK, DOWN]);
    runUntil(w, () => b.state === 'knockdown', 30);
    runUntil(w, () => b.state === 'knockdown' && !isAirborne(b), 80);
    expect(hurtbox(b)).toBeNull();
    runUntil(w, () => b.state === 'getup', 80);
    expect(hurtbox(b)).toBeNull();
    const t = runUntil(w, () => b.state === 'idle', 40);
    expect(t).toBe(GETUP_FRAMES);
    expect(hurtbox(b)).not.toBeNull();
  });

  it('knocks an airborne fighter down with any hit', () => {
    const w = fightWorld(BRAKKA, PIKKO, 44);
    const b = w.fighters[1];
    run(w, 5, 0, UP);
    expect(b.state).toBe('jump');
    // Hold the jumper low enough for a standing punch to reach.
    b.y = -14;
    b.vy = -0.5;
    play(w, 0, [PUNCH, 0]);
    runUntil(w, () => b.state === 'knockdown' || (b.state === 'idle' && !isAirborne(b)), 60);
    expect(b.state).toBe('knockdown');
    expect(isAirborne(b)).toBe(true);
  });

  it('trades when both attacks land on the same frame', () => {
    const w = fightWorld(TALLOW, TALLOW, 36);
    step(w, PUNCH, PUNCH);
    run(w, 12);
    const max = FIGHTERS[TALLOW]!.health;
    expect(w.fighters[0].health).toBeLessThan(max);
    expect(w.fighters[1].health).toBeLessThan(max);
  });
});

describe('special moves and the input buffer', () => {
  it('fires a projectile from down, forward, punch', () => {
    const w = fightWorld(BRAKKA, ILVA, 160);
    const [a, b] = w.fighters;
    enter(w, 0, ['D', 'F', 'P']);
    expect(a.move).toBe('sp1');
    runUntil(w, () => w.projectiles.length === 1, 40);
    expect(w.projectiles[0]!.vx).toBeGreaterThan(0);
    runUntil(w, () => b.health < FIGHTERS[ILVA]!.health, 200);
    expect(w.projectiles.length).toBe(0);
    expect(FIGHTERS[ILVA]!.health - b.health).toBe(FIGHTERS[BRAKKA]!.moves.sp1.damage);
  });

  it('mirrors the motion for the fighter on the right', () => {
    const w = fightWorld(BRAKKA, ILVA, 160);
    const b = w.fighters[1];
    play(w, 1, [DOWN, DOWN, 0, LEFT, LEFT, 0, PUNCH]);
    expect(b.move).toBe('sp1');
    runUntil(w, () => w.projectiles.length === 1, 40);
    expect(w.projectiles[0]!.vx).toBeLessThan(0);
  });

  it('does a normal attack when the motion is wrong', () => {
    const w = fightWorld(BRAKKA, ILVA, 160);
    play(w, 0, [RIGHT, RIGHT, 0, DOWN, DOWN, 0, PUNCH]);
    expect(w.fighters[0].move).toBe('sP');
  });

  it('allows one projectile per fighter at a time', () => {
    const w = fightWorld(ILVA, BRAKKA, 200);
    w.fighters[0].x = 60;
    w.fighters[1].x = 300;
    enter(w, 0, ['D', 'F', 'P']);
    runUntil(w, () => w.fighters[0].state === 'idle', 80);
    expect(w.projectiles.length).toBe(1);
    enter(w, 0, ['D', 'F', 'P']);
    expect(w.fighters[0].move).not.toBe('sp1');
  });

  it('cancels two projectiles that meet', () => {
    const w = fightWorld(ILVA, TALLOW, 220);
    play(w, 0, [DOWN, DOWN, 0, RIGHT, RIGHT, 0, PUNCH], 0);
    play(w, 1, [DOWN, DOWN, 0, RIGHT, RIGHT, 0, PUNCH]);
    expect(w.fighters[1].move).toBe('sp1');
    let clashed = false;
    for (let i = 0; i < 120 && !clashed; i++) {
      step(w, 0, 0);
      clashed = w.events.some((e) => e.type === 'clash');
    }
    expect(clashed).toBe(true);
    expect(w.projectiles.length).toBe(0);
    expect(w.fighters[0].health).toBe(FIGHTERS[ILVA]!.health);
    expect(w.fighters[1].health).toBe(FIGHTERS[TALLOW]!.health);
  });

  it('gives every fighter two working special moves', () => {
    FIGHTERS.forEach((def, char) => {
      for (const key of ['sp1', 'sp2'] as const) {
        const w = fightWorld(char, BRAKKA, 200);
        enter(w, 0, def.moves[key].motion!);
        expect(w.fighters[0].move, `${def.name} ${key}`).toBe(key);
        runUntil(w, () => w.fighters[0].state === 'idle', 200);
        expect(isAirborne(w.fighters[0])).toBe(false);
      }
    });
  });

  it('recovers on the ground after a launching special whiffs', () => {
    const w = fightWorld(ILVA, BRAKKA, 200);
    const f = w.fighters[0];
    enter(w, 0, ['D', 'B', 'K']);
    runUntil(w, () => isAirborne(f), 20);
    runUntil(w, () => !isAirborne(f), 80);
    expect(f.state).toBe('attack');
    expect(attackPhase(f)).toBe('recovery');
    const t = runUntil(w, () => f.state === 'idle', 60);
    expect(t).toBe(FIGHTERS[ILVA]!.moves.sp2.recovery);
  });

  it('remembers a button pressed just before recovery ends', () => {
    const w = fightWorld(ILVA, BRAKKA, 200);
    const f = w.fighters[0];
    const m = FIGHTERS[ILVA]!.moves.sP;
    tap(w, 0, PUNCH);
    run(w, moveFrames(m) - 6);
    expect(f.move).toBe('sP');
    tap(w, 0, KICK);
    expect(f.move).toBe('sP');
    runUntil(w, () => f.move === 'sK', 10);
  });

  it('forgets a button pressed too early', () => {
    const w = fightWorld(ILVA, BRAKKA, 200);
    const f = w.fighters[0];
    tap(w, 0, KICK);
    tap(w, 0, PUNCH);
    runUntil(w, () => f.state === 'idle', 60);
    run(w, 3);
    expect(f.state).toBe('idle');
  });
});

describe('combos', () => {
  it('scales damage down as the combo grows', () => {
    expect(comboScale(1)).toBe(1);
    for (let n = 2; n < 8; n++) expect(comboScale(n)).toBeLessThanOrEqual(comboScale(n - 1));
    expect(comboScale(50)).toBeGreaterThan(0);
  });

  it('counts a cancel into a special as a two hit combo with scaled damage', () => {
    const w = fightWorld(TALLOW, BRAKKA, 40);
    const [a, b] = w.fighters;
    const def = FIGHTERS[TALLOW]!;
    // Buffer the motion during the punch so the special comes out the moment it connects.
    play(w, 0, [PUNCH, DOWN, DOWN, RIGHT, RIGHT, KICK, 0]);
    runUntil(w, () => a.move === 'sp2', 30);
    expect(b.comboHits).toBe(1);
    runUntil(w, () => b.comboHits === 2, 60);
    const expected = def.moves.sP.damage + Math.round(def.moves.sp2.damage * comboScale(2));
    expect(FIGHTERS[BRAKKA]!.health - b.health).toBe(expected);
    expect(w.combo[0].hits).toBe(2);
  });

  it('resets the combo once the defender recovers', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    const [a, b] = w.fighters;
    tap(w, 0, PUNCH);
    runUntil(w, () => b.state === 'hitstun', 30);
    runUntil(w, () => b.state === 'idle', 60);
    expect(b.comboHits).toBe(0);
    a.x = b.x - 40;
    tap(w, 0, PUNCH);
    runUntil(w, () => b.state === 'hitstun', 30);
    expect(b.comboHits).toBe(1);
  });

  it('can not cancel a normal that missed', () => {
    const w = fightWorld(TALLOW, BRAKKA, 200);
    const a = w.fighters[0];
    play(w, 0, [PUNCH, DOWN, DOWN, RIGHT, RIGHT, KICK, 0]);
    expect(a.move).toBe('sP');
  });
});
