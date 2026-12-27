// Controller+ compact pad. Keep transitions, including releases between two
// taps in one display frame. Sample one snapshot per simulation step.
import { BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP } from '../sim/input';

export type PhoneScreen = 'title' | 'controls' | 'select' | 'fight' | 'pause' | 'end';
const START = 128;
const CHOOSE = 256;
const BITS = [PUNCH, KICK, BLOCK, CHOOSE, 0, 0, 0, 0, 0, START, 0, 0, UP, DOWN, LEFT, RIGHT];

export class PhonePad {
  private queue: { bits: number; recovered: boolean }[] = [];
  private held = 0;
  private ignored = 0;

  push(buttons: number[], recovered = false): void {
    let bits = 0;
    BITS.forEach((bit, i) => { if (buttons[i]! > 0.5) bits |= bit; });
    if (bits === (this.queue.at(-1)?.bits ?? this.held)) return;
    // After a stall prefer current input over playing back a long backlog.
    if (this.queue.length >= 8) this.queue.length = 0;
    this.queue.push({ bits, recovered });
  }

  reset(): void {
    this.queue.length = 0;
    this.held = this.ignored = 0;
  }

  changeScreen(): void {
    // A held confirmation must not punch, resume or choose again.
    this.held = this.queue.at(-1)?.bits ?? this.held;
    this.ignored = this.held;
    this.queue.length = 0;
  }

  read(screen: PhoneScreen, seat: number): { bits: number; code?: string } {
    const sample = this.queue.shift();
    const next = sample?.bits ?? this.held;
    // After a safety release, restore movement and guard without a new menu press, jump or attack.
    const press = sample?.recovered ? 0 : next & ~this.held;
    if (sample?.recovered) this.ignored |= next & (UP | PUNCH | KICK);
    this.held = next;
    this.ignored &= next;
    if (screen === 'fight') return { bits: next & ~this.ignored & 127, code: press & START ? 'KeyP' : undefined };
    // Use the game's existing menu bindings, including seat-specific confirm
    // in fighter select and a separate confirm button on the pause screen.
    let code;
    if (screen === 'pause' && (press & START)) code = 'Escape';
    else if (screen === 'pause' && (press & CHOOSE)) code = 'Enter';
    else if (screen !== 'pause' && (press & PUNCH)) code = seat ? 'KeyJ' : 'KeyF';
    else if (screen === 'select' && (press & KICK)) code = 'Escape';
    else if (press & UP) code = 'ArrowUp';
    else if (press & DOWN) code = 'ArrowDown';
    else if (press & LEFT) code = seat ? 'ArrowLeft' : 'KeyA';
    else if (press & RIGHT) code = seat ? 'ArrowRight' : 'KeyD';
    return { bits: 0, code };
  }
}
