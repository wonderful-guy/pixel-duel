import { describe, expect, it, vi } from 'vitest';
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

  it('restores holds after a safety release without repeating commands or attacks', () => {
    const pad = new PhonePad();
    pad.push(buttons(15));
    expect(pad.read('select', 0).code).toBe('KeyD');
    pad.push(buttons());
    pad.push(buttons(15), true);
    pad.push(buttons(15, 0));
    expect(pad.read('select', 0).code).toBeUndefined();
    expect(pad.read('select', 0).code).toBeUndefined();
    expect(pad.read('select', 0).code).toBe('KeyF');

    pad.reset();
    const fight = () => pad.read('fight', 1).bits;
    pad.push(buttons(0, 13, 2));
    expect(fight()).toBe(PUNCH | DOWN | BLOCK);
    pad.push(buttons());
    pad.push(buttons(0, 13, 2), true);
    pad.push(buttons(0, 13, 2, 1));
    expect(fight()).toBe(0);
    expect(fight()).toBe(DOWN | BLOCK);
    expect(fight()).toBe(DOWN | BLOCK | KICK);
    pad.push(buttons());
    pad.push(buttons(0));
    expect(fight()).toBe(0);
    expect(fight()).toBe(PUNCH);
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

// TEST_PHONES=1 after a phones build exercises the pinned host without a live relay.
it.runIf(process.env.TEST_PHONES === '1')('closes a pending socket before retry and ignores a late welcome', async () => {
  const { initPhones } = await import('../src/app/phones');
  const hellos: Socket[] = [];
  class Socket extends EventTarget {
    readyState = 1;
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    send(text: string) {
      if (JSON.parse(text).type === 'hello') hellos.push(this);
    }
    welcome() {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ v: 1, type: 'welcome' }) }));
    }
    close() {
      this.readyState = 3;
      this.dispatchEvent(new Event('close'));
    }
  }

  const button = { textContent: '', onclick: (_: object) => {} };
  const code = { textContent: '' };
  const fields: Record<string, object> = {
    button, b: code, p: {}, '.invite': {}, img: { removeAttribute() {} }, ul: { replaceChildren() {} },
  };
  const click = () => button.onclick({});
  const connect = async (count: number) => {
    click();
    await vi.waitFor(() => expect(hellos.length).toBe(count));
  };
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', {
    createElement: () => ({ querySelector: (selector: string) => fields[selector] }),
    querySelector: () => ({ prepend() {} }),
  });
  vi.stubGlobal('location', { href: new URL('../dist/index.html', import.meta.url).href });
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('fetch', async () => Response.json({ endpoint: 'wss://relay.invalid', joinCode: 'SAMPLE' }));
  try {
    initPhones({} as HTMLCanvasElement);
    await connect(1);
    click();
    expect(hellos[0]!.readyState).toBe(3);
    await connect(2);
    hellos[0]!.welcome();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button.textContent).toBe('Cancel');
    expect(code.textContent).toBe('');
    hellos[1]!.welcome();
    await vi.waitFor(() => expect(button.textContent).toBe('Disconnect'));
    expect(code.textContent).toBe('Enter code: SAMPLE');
    click();
    expect(hellos[1]!.readyState).toBe(3);
    expect(code.textContent).toBe('');
    await connect(3);
    page.dispatchEvent(new Event('pagehide'));
    expect(hellos[2]!.readyState).toBe(3);
  } finally {
    page.dispatchEvent(new Event('pagehide'));
    vi.unstubAllGlobals();
  }
});
