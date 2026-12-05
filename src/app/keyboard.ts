// Keyboard state. Keys are tracked by physical position (event.code), so the
// layout works the same on QWERTY, AZERTY and friends.

import { BLOCK, DOWN, KICK, LEFT, PUNCH, RIGHT, UP } from '../sim/input';

const P1: Record<string, number> = {
  KeyW: UP, KeyS: DOWN, KeyA: LEFT, KeyD: RIGHT, KeyF: PUNCH, KeyG: KICK, KeyH: BLOCK,
};
// Player 2 can use J/K/L or the numpad. Two sets of buttons also helps on
// keyboards that drop keys when too many in one area are held (ghosting).
const P2: Record<string, number> = {
  ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT,
  KeyJ: PUNCH, KeyK: KICK, KeyL: BLOCK, Numpad1: PUNCH, Numpad2: KICK, Numpad3: BLOCK,
};
const OTHER = ['Enter', 'Space', 'Escape', 'Backspace', 'KeyP', 'KeyM', 'KeyR'];
const HANDLED = new Set([...Object.keys(P1), ...Object.keys(P2), ...OTHER]);

export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';

const MENU: Record<string, MenuKey> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right', Enter: 'ok', Space: 'ok', KeyF: 'ok', KeyJ: 'ok', Numpad1: 'ok',
  Escape: 'back', Backspace: 'back',
};

export class Keyboard {
  private held = new Set<string>();
  private queue: string[] = [];
  onFirstKey: (() => void) | null = null;
  onBlur: (() => void) | null = null;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!HANDLED.has(e.code)) return;
      // A focused page button or link keeps its own keys, so the page stays usable from the keyboard.
      if (e.target instanceof Element && e.target.closest('button, a')) return;
      // Stops the arrow keys and space from scrolling the page.
      e.preventDefault();
      if (e.repeat) return;
      this.onFirstKey?.();
      this.held.add(e.code);
      this.queue.push(e.code);
    });
    target.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
    });
    // A key released while the window is not focused never sends keyup, so
    // forget everything on blur instead of leaving a fighter walking forever.
    target.addEventListener('blur', () => {
      this.held.clear();
      this.onBlur?.();
    });
  }

  private bits(map: Record<string, number>): number {
    let b = 0;
    for (const code of this.held) b |= map[code] ?? 0;
    return b;
  }

  p1(): number {
    return this.bits(P1);
  }

  p2(): number {
    return this.bits(P2);
  }

  /** Key presses since the last call, oldest first. */
  drain(): string[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  static menuKey(code: string): MenuKey | null {
    return MENU[code] ?? null;
  }

  /** Which player a key belongs to: 0, 1 or -1. */
  static owner(code: string): number {
    return code in P1 ? 0 : code in P2 ? 1 : -1;
  }
}
