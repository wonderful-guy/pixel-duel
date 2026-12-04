import { describe, expect, it } from 'vitest';
import { INPUT_HISTORY } from '../src/sim/constants';
import {
  DOWN, KICK, LEFT, PUNCH, RIGHT, UP, matchMotion, recordInput, sanitize, sequenceFrames, type InputEvent,
} from '../src/sim/input';

function feed(frames: number[], facing = 1): { history: InputEvent[]; frame: number } {
  const history: InputEvent[] = [];
  let prev = 0;
  let frame = 0;
  for (const bits of frames) {
    frame++;
    recordInput(history, prev, bits, facing, frame);
    prev = bits;
  }
  return { history, frame };
}

describe('sanitize', () => {
  it('cancels opposite directions held together', () => {
    expect(sanitize(LEFT | RIGHT | PUNCH)).toBe(PUNCH);
    expect(sanitize(UP | DOWN | LEFT)).toBe(LEFT);
  });

  it('drops bits it does not know', () => {
    expect(sanitize(1024 | KICK)).toBe(KICK);
  });
});

describe('recordInput', () => {
  it('records only new presses, not held keys', () => {
    const { history } = feed([DOWN, DOWN, DOWN | PUNCH, DOWN | PUNCH]);
    expect(history.map((e) => e.t)).toEqual(['D', 'P']);
    expect(history.map((e) => e.frame)).toEqual([1, 3]);
  });

  it('stores left and right relative to facing', () => {
    expect(feed([RIGHT, 0, LEFT], 1).history.map((e) => e.t)).toEqual(['F', 'B']);
    expect(feed([RIGHT, 0, LEFT], -1).history.map((e) => e.t)).toEqual(['B', 'F']);
  });

  it('keeps a bounded history', () => {
    const frames: number[] = [];
    for (let i = 0; i < 40; i++) frames.push(PUNCH, 0);
    expect(feed(frames).history.length).toBe(INPUT_HISTORY);
  });
});

describe('matchMotion', () => {
  it('matches down, forward, punch tapped in order', () => {
    const { history, frame } = feed([DOWN, DOWN, RIGHT, RIGHT, PUNCH]);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(true);
  });

  it('matches a rolled motion where the keys overlap', () => {
    const { history, frame } = feed([DOWN, DOWN | RIGHT, RIGHT, RIGHT | PUNCH]);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(true);
  });

  it('accepts the last direction and the button on the same frame', () => {
    const { history, frame } = feed([DOWN, 0, RIGHT | PUNCH]);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(true);
  });

  it('rejects the wrong order', () => {
    const { history, frame } = feed([RIGHT, 0, DOWN, 0, PUNCH]);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(false);
  });

  it('rejects a motion that took too long', () => {
    const slow = [DOWN, ...new Array<number>(30).fill(0), RIGHT, 0, PUNCH];
    const { history, frame } = feed(slow);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(false);
  });

  it('only fires on the frame the button goes down', () => {
    const { history, frame } = feed([DOWN, 0, RIGHT, 0, PUNCH, PUNCH]);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(false);
    expect(matchMotion(history, ['D', 'F', 'P'], frame - 1, 28)).toBe(true);
  });

  it('needs repeated tokens to be pressed again', () => {
    expect(matchMotion(feed([DOWN, DOWN, RIGHT, 0, PUNCH]).history, ['D', 'D', 'F', 'P'], 5, 60)).toBe(false);
    expect(matchMotion(feed([DOWN, 0, DOWN, 0, RIGHT, 0, PUNCH]).history, ['D', 'D', 'F', 'P'], 7, 60)).toBe(true);
  });

  it('ignores stray presses in between', () => {
    const { history, frame } = feed([DOWN, 0, UP, 0, RIGHT, 0, PUNCH]);
    expect(matchMotion(history, ['D', 'F', 'P'], frame, 28)).toBe(true);
  });
});

describe('sequenceFrames', () => {
  it('produces frames that match the same sequence for either facing', () => {
    for (const facing of [1, -1]) {
      const frames = sequenceFrames(['B', 'F', 'D', 'U', 'K', 'K'], facing);
      const history: InputEvent[] = [];
      let prev = 0;
      let hit = 0;
      frames.forEach((bits, i) => {
        recordInput(history, prev, bits, facing, i + 1);
        prev = bits;
        if (matchMotion(history, ['B', 'F', 'D', 'U', 'K', 'K'], i + 1, 150)) hit++;
      });
      expect(hit).toBe(1);
    }
  });
});
