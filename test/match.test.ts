import { describe, expect, it } from 'vitest';
import {
  FINISHER_FRAMES, FINISH_WINDOW_FRAMES, INTRO_FRAMES, KO_FRAMES, MAX_ROUNDS, OVERDRIVE_FRAMES, ROUND_FRAMES,
} from '../src/sim/constants';
import { FIGHTERS } from '../src/sim/fighters';
import { PUNCH, sequenceFrames, type Token } from '../src/sim/input';
import { createWorld, hurtbox, type World } from '../src/sim/match';
import { BRAKKA, ILVA, PIKKO, TALLOW, enter, fightWorld, matchPoint, play, run, runUntil, tap } from './helpers';

/** Player `who` lands one punch on an opponent with 1 health. */
function knockOut(w: World, who = 0): void {
  tap(w, who, PUNCH);
  runUntil(w, () => w.phase !== 'fight', 60);
}

describe('rounds', () => {
  it('ends the round on a knockout and starts the next one fresh', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    w.fighters[1].health = 1;
    w.fighters[0].health = 50;
    knockOut(w);
    expect(w.phase).toBe('ko');
    expect(w.roundWinner).toBe(0);
    expect(w.fighters[0].wins).toBe(1);
    expect(w.fighters[1].state).toBe('ko');
    runUntil(w, () => w.fighters[0].state === 'win', 120);
    runUntil(w, () => w.phase === 'intro', KO_FRAMES + 60);
    expect(w.round).toBe(2);
    expect(w.fighters[0].health).toBe(FIGHTERS[BRAKKA]!.health);
    expect(w.fighters[1].health).toBe(FIGHTERS[ILVA]!.health);
    expect(w.fighters[0].wins).toBe(1);
    expect(w.timer).toBe(ROUND_FRAMES);
    expect(w.fighters[1].x - w.fighters[0].x).toBe(110);
  });

  it('counts the timer down and gives a timeout to the healthier fighter', () => {
    const w = createWorld(BRAKKA, PIKKO);
    run(w, INTRO_FRAMES);
    // Compared as a share of each fighter's own maximum, not as raw points.
    w.fighters[0].health = 80;
    w.fighters[1].health = 70;
    run(w, 60);
    expect(w.timer).toBe(ROUND_FRAMES - 60);
    run(w, ROUND_FRAMES - 60);
    expect(w.phase).toBe('ko');
    expect(w.timeUp).toBe(true);
    expect(w.roundWinner).toBe(1);
    expect(w.fighters[1].wins).toBe(1);
  });

  it('replays a drawn round without giving anyone the win', () => {
    const w = createWorld(TALLOW, TALLOW);
    run(w, INTRO_FRAMES + ROUND_FRAMES);
    expect(w.roundWinner).toBe(-1);
    expect(w.fighters.map((f) => f.wins)).toEqual([0, 0]);
    runUntil(w, () => w.phase === 'intro', KO_FRAMES + 10);
    expect(w.round).toBe(2);
  });

  it('handles a double knockout as a draw', () => {
    const w = fightWorld(TALLOW, TALLOW, 36);
    w.fighters[0].health = 1;
    w.fighters[1].health = 1;
    play(w, 0, [PUNCH, 0], PUNCH);
    runUntil(w, () => w.phase !== 'fight', 30);
    expect(w.phase).toBe('ko');
    expect(w.roundWinner).toBe(-1);
    expect(w.fighters.map((f) => f.state)).toEqual(['ko', 'ko']);
  });

  it('stops a match that keeps drawing after the round limit', () => {
    const w = createWorld(TALLOW, TALLOW);
    runUntil(w, () => w.phase === 'matchEnd', MAX_ROUNDS * (INTRO_FRAMES + ROUND_FRAMES + KO_FRAMES) + 100);
    expect(w.round).toBe(MAX_ROUNDS);
    expect(w.matchWinner).toBe(-1);
  });

  it('plays best of three: two round wins take the match', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    w.fighters[1].health = 1;
    knockOut(w);
    runUntil(w, () => w.phase === 'fight', KO_FRAMES + INTRO_FRAMES + 60);
    expect(w.matchWinner).toBe(-2);
    w.fighters[0].x = 220;
    w.fighters[1].x = 260;
    w.fighters[1].health = 1;
    knockOut(w);
    expect(w.fighters[0].wins).toBe(2);
    expect(w.phase).toBe('finish');
    runUntil(w, () => w.phase === 'matchEnd', FINISH_WINDOW_FRAMES + KO_FRAMES + 20);
    expect(w.matchWinner).toBe(0);
    expect(w.round).toBe(2);
  });

  it('goes to a third round at one win each', () => {
    const w = fightWorld(BRAKKA, ILVA, 40);
    w.fighters[1].health = 1;
    knockOut(w, 0);
    runUntil(w, () => w.phase === 'fight', KO_FRAMES + INTRO_FRAMES + 60);
    w.fighters[0].x = 220;
    w.fighters[1].x = 260;
    w.fighters[0].health = 1;
    knockOut(w, 1);
    expect(w.phase).toBe('ko');
    runUntil(w, () => w.phase === 'fight', KO_FRAMES + INTRO_FRAMES + 60);
    expect(w.round).toBe(3);
    expect(w.fighters.map((f) => f.wins)).toEqual([1, 1]);
  });
});

describe('finishers', () => {
  it('opens the finish window only on a match point knockout', () => {
    const w = matchPoint(BRAKKA, ILVA);
    knockOut(w);
    expect(w.phase).toBe('finish');
    expect(w.matchWinner).toBe(0);
    expect(w.fighters[1].state).toBe('dizzy');
    expect(hurtbox(w.fighters[1])).toBeNull();
  });

  it('gives no finish window for a match won on time', () => {
    const w = createWorld(BRAKKA, ILVA);
    run(w, INTRO_FRAMES);
    w.fighters[0].wins = 1;
    w.fighters[1].health = 10;
    run(w, ROUND_FRAMES);
    expect(w.phase).toBe('ko');
    runUntil(w, () => w.phase === 'matchEnd', KO_FRAMES + 10);
    expect(w.matchWinner).toBe(0);
    expect(w.finishKind).toBe('none');
  });

  it('lets the loser drop when the window runs out', () => {
    const w = matchPoint(ILVA, TALLOW);
    knockOut(w);
    // Buttons do nothing but feed the finisher input during the window.
    run(w, 30, PUNCH);
    expect(w.fighters[0].state).toBe('idle');
    runUntil(w, () => w.phase === 'ko', FINISH_WINDOW_FRAMES + 40);
    expect(w.fighters[1].state).toBe('ko');
    runUntil(w, () => w.phase === 'matchEnd', KO_FRAMES + 10);
    expect(w.finishKind).toBe('none');
    expect(w.fighters[0].state).toBe('win');
  });

  it.each(FIGHTERS.map((d, i) => [d.name, i] as const))('%s can perform the finisher and the overdrive finisher', (_name, char) => {
    const def = FIGHTERS[char]!;
    for (const [kind, fin, frames] of [
      ['finisher', def.finisher, FINISHER_FRAMES],
      ['overdrive', def.overdrive, OVERDRIVE_FRAMES],
    ] as const) {
      const w = matchPoint(char, (char + 1) % FIGHTERS.length);
      knockOut(w);
      run(w, 30);
      enter(w, 0, fin.seq);
      expect(w.phase).toBe('finisher');
      expect(w.finishKind).toBe(kind);
      expect(w.fighters[0].state).toBe('finisher');
      expect(w.fighters[1].state).toBe('finished');
      let impacts = 0;
      runUntil(w, () => {
        impacts += w.events.filter((e) => e.type === 'impact').length;
        return w.phase === 'matchEnd';
      }, 400);
      expect(w.finisherFrame).toBe(frames);
      expect(impacts).toBe(fin.impacts.length);
      expect(w.matchWinner).toBe(0);
      expect(w.fighters[0].state).toBe('win');
    }
  });

  it('works for player 2, who faces the other way', () => {
    const w = matchPoint(PIKKO, TALLOW, 1);
    knockOut(w, 1);
    expect(w.phase).toBe('finish');
    expect(w.matchWinner).toBe(1);
    run(w, 30);
    enter(w, 1, FIGHTERS[TALLOW]!.finisher.seq);
    expect(w.phase).toBe('finisher');
  });

  it('does not accept another fighter\'s input or a half entered one', () => {
    const w = matchPoint(BRAKKA, ILVA);
    knockOut(w);
    run(w, 30);
    enter(w, 0, FIGHTERS[ILVA]!.finisher.seq);
    enter(w, 0, FIGHTERS[TALLOW]!.overdrive.seq);
    expect(w.phase).toBe('finish');
    const half = matchPoint(BRAKKA, ILVA);
    knockOut(half);
    run(half, 30);
    enter(half, 0, FIGHTERS[BRAKKA]!.finisher.seq.slice(1));
    expect(half.phase).toBe('finish');
  });

  it('rejects a finisher entered too slowly', () => {
    const w = matchPoint(BRAKKA, ILVA);
    knockOut(w);
    play(w, 0, sequenceFrames(FIGHTERS[BRAKKA]!.finisher.seq, 1, 3, 40));
    expect(w.phase).toBe('finish');
  });

  it('never fires the plain finisher halfway through the overdrive input', () => {
    FIGHTERS.forEach((def, char) => {
      const last = def.finisher.seq[def.finisher.seq.length - 1] as Token;
      expect(def.overdrive.seq.includes(last), def.name).toBe(false);
      expect(def.overdrive.seq.length).toBeGreaterThan(def.finisher.seq.length);
      const w = matchPoint(char, (char + 2) % FIGHTERS.length);
      knockOut(w);
      run(w, 30);
      enter(w, 0, def.overdrive.seq.slice(0, -1));
      expect(w.phase, def.name).toBe('finish');
    });
  });

  it('ignores finisher inputs outside the finish window', () => {
    const w = fightWorld(BRAKKA, ILVA, 200);
    enter(w, 0, FIGHTERS[BRAKKA]!.finisher.seq);
    expect(w.phase).toBe('fight');
    const lost = matchPoint(BRAKKA, ILVA);
    knockOut(lost);
    // The loser can not steal it.
    enter(lost, 1, FIGHTERS[ILVA]!.finisher.seq);
    expect(lost.phase).toBe('finish');
  });
});
