// The page around the canvas: mode switch, pause and sound buttons, the status
// line, keycaps that light up and the move list. It only reads game state and
// calls the actions it is given.

import { FIGHTERS, type FighterDef } from '../sim/fighters';
import type { Token } from '../sim/input';

export interface PageActions {
  chooseMode(vsCpu: boolean): void;
  togglePause(): void;
  toggleMute(): void;
}

export type StatusTone = 'menu' | 'live' | 'paused' | 'idle';

export interface PageState {
  vsCpu: boolean;
  muted: boolean;
  paused: boolean;
  /** A match is running and can be paused. */
  canPause: boolean;
  /** The mode switch is locked while a round is being played. */
  canChooseMode: boolean;
  status: string;
  tone: StatusTone;
}

const ARROWS: Partial<Record<Token, string>> = {
  U: 'M10 15.5v-11M5.5 9 10 4.5 14.5 9',
  D: 'M10 4.5v11M5.5 11l4.5 4.5 4.5-4.5',
  F: 'M4.5 10h11M11 5.5l4.5 4.5-4.5 4.5',
  B: 'M15.5 10h-11M9 5.5 4.5 10 9 14.5',
};
const WORDS: Record<Token, string> = { U: 'Up', D: 'Down', F: 'Fwd', B: 'Back', P: 'Punch', K: 'Kick', L: 'Block' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function tokenChip(t: Token): HTMLElement {
  const path = ARROWS[t];
  const chip = el('span', path ? 'tok' : 'tok btn-tok');
  if (path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', path);
    svg.append(p);
    chip.append(svg);
  }
  chip.append(WORDS[t]);
  return chip;
}

function moveRow(name: string, kind: 'special' | 'finisher' | 'overdrive', seq: readonly Token[]): HTMLElement {
  const li = el('li');
  const label = kind === 'special' ? 'Special' : kind === 'finisher' ? 'Finisher' : 'Overdrive';
  const seqBox = el('span', 'seq');
  seqBox.append(...seq.map(tokenChip));
  li.append(el('span', 'move-name', name), el('span', `pill ${kind}`, label), seqBox);
  return li;
}

function fighterPanel(def: FighterDef): HTMLElement {
  const list = el('ul', 'moves');
  list.append(
    moveRow(def.moves.sp1.name, 'special', def.moves.sp1.motion ?? []),
    moveRow(def.moves.sp2.name, 'special', def.moves.sp2.motion ?? []),
    moveRow(def.finisher.name, 'finisher', def.finisher.seq),
    moveRow(def.overdrive.name, 'overdrive', def.overdrive.seq),
  );
  const box = el('div');
  box.append(el('p', 'panel-tag', def.tagline), list);
  return box;
}

function basicsPanel(): HTMLElement {
  const rows: [string, string][] = [
    ['Guard', 'Hold Block. Standing guard stops everything except sweeps. Crouching guard stops sweeps but not jump attacks.'],
    ['Specials', 'Tap the motion one key at a time, then the button, inside about half a second.'],
    ['Combos', 'Standing and crouching punches and the standing kick cancel into a special once they hit. Each extra hit does less damage.'],
    ['Finishers', 'Win the last round by knockout, then enter a finisher during Showtime.'],
  ];
  const list = el('ul', 'moves basics');
  for (const [title, text] of rows) {
    const li = el('li');
    li.append(el('strong', '', `${title}. `), text);
    list.append(li);
  }
  return list;
}

/** Moves the sliding thumb of a segmented control under its active button. */
function slideThumb(group: HTMLElement, active: HTMLElement | null): void {
  const thumb = group.querySelector<HTMLElement>('.seg-thumb');
  if (!thumb || !active) return;
  thumb.style.width = `${active.offsetWidth}px`;
  thumb.style.transform = `translateX(${active.offsetLeft}px)`;
}

function buildMoveTabs(): () => void {
  const tabs = document.getElementById('move-tabs')!;
  const panels = document.getElementById('move-panels')!;
  const entries: { name: string; body: HTMLElement }[] = [
    ...FIGHTERS.map((def) => ({ name: def.name, body: fighterPanel(def) })),
    { name: 'Basics', body: basicsPanel() },
  ];
  const buttons: HTMLButtonElement[] = [];
  const boxes: HTMLElement[] = [];

  const select = (index: number, focus = false): void => {
    buttons.forEach((b, i) => {
      b.setAttribute('aria-selected', String(i === index));
      b.tabIndex = i === index ? 0 : -1;
    });
    boxes.forEach((p, i) => {
      p.hidden = i !== index;
      p.classList.toggle('is-in', i === index);
    });
    slideThumb(tabs, buttons[index]!);
    if (focus) buttons[index]!.focus();
  };

  entries.forEach((entry, i) => {
    const tab = el('button', 'seg', entry.name);
    tab.type = 'button';
    tab.id = `tab-${i}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `panel-${i}`);
    tab.addEventListener('click', () => select(i));
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step === 0) return;
      e.preventDefault();
      select((i + step + entries.length) % entries.length, true);
    });
    buttons.push(tab);
    tabs.append(tab);

    const panel = el('div', 'panel');
    panel.id = `panel-${i}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.append(entry.body);
    boxes.push(panel);
    panels.append(panel);
  });
  select(0);
  return () => slideThumb(tabs, buttons.find((b) => b.getAttribute('aria-selected') === 'true') ?? null);
}

/** Lights the on-page keycaps while the real keys are held. */
function bindKeycaps(): void {
  const caps = new Map<string, HTMLElement[]>();
  for (const cap of document.querySelectorAll<HTMLElement>('[data-code]')) {
    for (const code of [cap.dataset.code, cap.dataset.alt]) {
      if (!code) continue;
      const list = caps.get(code) ?? [];
      list.push(cap);
      caps.set(code, list);
    }
  }
  const set = (code: string, down: boolean): void => {
    for (const cap of caps.get(code) ?? []) cap.classList.toggle('is-down', down);
  };
  window.addEventListener('keydown', (e) => set(e.code, true));
  window.addEventListener('keyup', (e) => set(e.code, false));
  window.addEventListener('blur', () => {
    for (const list of caps.values()) for (const cap of list) cap.classList.remove('is-down');
  });
}

export function initPage(canvas: HTMLCanvasElement, actions: PageActions): (state: PageState) => void {
  const mode = document.getElementById('mode')!;
  const modeButtons = [...mode.querySelectorAll<HTMLButtonElement>('.seg')];
  const pause = document.getElementById('btn-pause') as HTMLButtonElement;
  const pauseLabel = document.getElementById('pause-label')!;
  const mute = document.getElementById('btn-mute') as HTMLButtonElement;
  const status = document.getElementById('status')!;
  const statusText = document.getElementById('status-text')!;
  const bezel = document.getElementById('bezel')!;

  // After a mouse click the keyboard goes back to the game. Keyboard users keep their place.
  const act = (e: MouseEvent, run: () => void): void => {
    run();
    if (e.detail > 0) canvas.focus({ preventScroll: true });
  };
  for (const b of modeButtons) b.addEventListener('click', (e) => act(e, () => actions.chooseMode(b.dataset.mode === 'cpu')));
  pause.addEventListener('click', (e) => act(e, actions.togglePause));
  mute.addEventListener('click', (e) => act(e, actions.toggleMute));

  // Full screen shows only the game screen. Browsers without the API hide the button.
  const full = document.getElementById('btn-full') as HTMLButtonElement;
  if (!bezel.requestFullscreen) full.hidden = true;
  full.addEventListener('click', (e) =>
    act(e, () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void bezel.requestFullscreen().catch(() => undefined);
    }),
  );

  bindKeycaps();
  const refreshTabs = buildMoveTabs();

  let last: PageState | null = null;
  const refreshThumbs = (): void => {
    slideThumb(mode, modeButtons.find((b) => b.getAttribute('aria-pressed') === 'true') ?? null);
    refreshTabs();
  };
  window.addEventListener('resize', refreshThumbs);
  // Button widths change when the bundled font finishes loading.
  void document.fonts?.ready.then(refreshThumbs);

  return (s: PageState): void => {
    if (last && (Object.keys(s) as (keyof PageState)[]).every((k) => last![k] === s[k])) return;
    for (const b of modeButtons) {
      b.setAttribute('aria-pressed', String((b.dataset.mode === 'cpu') === s.vsCpu));
      b.disabled = !s.canChooseMode;
    }
    slideThumb(mode, modeButtons.find((b) => b.getAttribute('aria-pressed') === 'true') ?? null);

    pause.disabled = !s.canPause;
    pause.classList.toggle('is-paused', s.paused);
    pauseLabel.textContent = s.paused ? 'Resume' : 'Pause';
    bezel.classList.toggle('is-paused', s.paused);

    mute.setAttribute('aria-pressed', String(!s.muted));
    mute.title = s.muted ? 'Sound is off' : 'Sound is on';

    status.dataset.tone = s.tone;
    if (statusText.textContent !== s.status) {
      statusText.textContent = s.status;
      statusText.classList.remove('swap');
      void statusText.offsetWidth;
      statusText.classList.add('swap');
    }
    last = { ...s };
  };
}
