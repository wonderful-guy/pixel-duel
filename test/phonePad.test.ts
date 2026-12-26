import { describe, expect, it } from 'vitest';
import { PhonePad } from '../src/app/phonePad';
import { BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP } from '../src/sim/input';
import { step } from '../src/sim/match';
import { fightWorld } from './helpers';

function buttons(...indices: number[]): number[] {
  return Array.from({ length: 16 }, (_, i) => indices.includes(i) ? 1 : 0);
}

describe('phone input', () => {
  it('keeps both motions in order between ticks, relative to each fighter', () => {
    const w = fightWorld();
    const a = new PhonePad();
    const b = new PhonePad();
    for (const [pad, forward] of [[a, 15], [b, 14]] as const) {
      pad.push(buttons(13));
      pad.push(buttons(13, forward));
      pad.push(buttons(forward, 0));
      pad.push(buttons());
    }
    for (let i = 0; i < 4; i++) step(w, a.read('fight', 0).bits, b.read('fight', 1).bits);
    for (const fighter of w.fighters) {
      expect(fighter.move).toBe('sp1');
      expect(fighter.prevInput).toBe(0);
    }
  });

  it('holds a low guard, releases one thumb and drops even queued presses on disconnect', () => {
    const pad = new PhonePad();
    const read = () => pad.read('fight', 1).bits;
    pad.push(buttons(13, 2));
    expect(read()).toBe(DOWN | BLOCK);
    expect(read()).toBe(DOWN | BLOCK);
    pad.push(buttons(2));
    expect(read()).toBe(BLOCK);
    pad.push(buttons(12, 14, 1));
    expect(read()).toBe(UP | LEFT | KICK);
    pad.push(buttons(15, 0));
    pad.reset();
    expect(read()).toBe(0);
    pad.push(buttons(15, 0));
    expect(read()).toBe(RIGHT | PUNCH);
  });

  it('uses the right select cursor and requires fresh presses across menus', () => {
    const pad = new PhonePad();
    pad.push(buttons(0));
    expect(pad.read('select', 1).code).toBe('KeyJ');
    expect(pad.read('select', 1).code).toBeUndefined();
    pad.changeScreen();
    expect(pad.read('fight', 1).bits).toBe(0);
    pad.push(buttons(9));
    expect(pad.read('fight', 1).code).toBe('KeyP');
    pad.changeScreen();
    expect(pad.read('pause', 1).code).toBeUndefined();
    pad.push(buttons(0, 1));
    expect(pad.read('pause', 1).code).toBeUndefined();
    pad.push(buttons(3));
    expect(pad.read('pause', 1).code).toBe('Enter');
  });
});
