// Entry point: canvas setup, the fixed 60 Hz loop and the screens around the
// fight (title, controls, fighter select, pause, match end).

import '@fontsource-variable/inter';
import './style.css';
import { Keyboard, type MenuKey } from './app/keyboard';
import { initPage, type StatusTone } from './app/page';
import { Sound } from './audio/sound';
import { getSpriteCanvas } from './render/atlas';
import { FightView } from './render/fightview';
import { drawText, drawTextOutlined } from './render/font';
import { SPR_OX, SPR_OY } from './render/sprites';
import { buildStages, drawStage } from './render/stage';
import { FLOOR_Y, VIEW_H, VIEW_W } from './sim/constants';
import { createCpu, cpuInput, type CpuState } from './sim/cpu';
import { FIGHTERS, type FighterDef } from './sim/fighters';
import type { Token } from './sim/input';
import { createWorld, step, type World } from './sim/match';

type Screen = 'title' | 'controls' | 'select' | 'fight';

const STEP_MS = 1000 / 60;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
ctx.imageSmoothingEnabled = false;

declare const PHONE_CONTROLS: boolean;
let phones: ReturnType<typeof import('./app/phones').initPhones> | undefined;
if (PHONE_CONTROLS) void import('./app/phones').then(({ initPhones }) => { phones = initPhones(canvas); });

const keys = new Keyboard(window);
const sound = new Sound();
const stages = buildStages();
const view = new FightView(stages[0]!);

let screen: Screen = 'title';
let frame = 0;
let menuIndex = 0;
let vsCpu = true;
let stageIndex = 0;
let world: World | null = null;
let cpu: CpuState | null = null;
let paused = false;
const pick = [0, 1];
const locked = [false, false];
let startDelay = 0;

keys.onFirstKey = () => {
  sound.unlock();
  sound.startMusic();
};
keys.onBlur = () => {
  if (screen === 'fight' && world && world.phase !== 'matchEnd') paused = true;
};

/** Scales the canvas to its frame. Whole multiples when there is room, so pixels stay square and even. */
function fit(): void {
  const frameBox = canvas.parentElement!;
  const style = getComputedStyle(frameBox);
  const roomW = frameBox.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  // Leave room for the top bar and the toolbar under the screen.
  const roomH = Math.max(VIEW_H, window.innerHeight - 170);
  const raw = Math.min(roomW / VIEW_W, roomH / VIEW_H);
  const scale = raw >= 2 ? Math.floor(raw) : raw;
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
window.addEventListener('resize', fit);
if ('ResizeObserver' in window) new ResizeObserver(fit).observe(canvas.parentElement!);
fit();

function go(next: Screen): void {
  screen = next;
  menuIndex = 0;
  paused = false;
}

function startMatch(): void {
  world = createWorld(pick[0]!, pick[1]!);
  cpu = vsCpu ? createCpu(Math.floor(Math.random() * 0xffffffff)) : null;
  view.reset(stages[stageIndex]!);
  go('fight');
}

function openSelect(cpuMode: boolean): void {
  vsCpu = cpuMode;
  locked[0] = locked[1] = false;
  startDelay = 0;
  go('select');
}

/** Moves a menu cursor and reports whether the current item was chosen. */
function menu(key: MenuKey | null, count: number): boolean {
  if (key === 'up') {
    menuIndex = (menuIndex + count - 1) % count;
    sound.play('move');
  } else if (key === 'down') {
    menuIndex = (menuIndex + 1) % count;
    sound.play('move');
  } else if (key === 'ok') {
    sound.play('select');
    return true;
  }
  return false;
}

const TITLE_ITEMS = ['1 PLAYER VS CPU', '2 PLAYERS', 'CONTROLS'];
const PAUSE_ITEMS = ['RESUME', 'RESTART MATCH', 'FIGHTER SELECT', 'QUIT TO TITLE'];
const END_ITEMS = ['REMATCH', 'FIGHTER SELECT', 'QUIT TO TITLE'];

function updateTitle(code: string): void {
  if (menu(Keyboard.menuKey(code), TITLE_ITEMS.length)) {
    if (menuIndex === 2) go('controls');
    else openSelect(menuIndex === 0);
  }
}

function updateSelect(code: string): void {
  const key = Keyboard.menuKey(code);
  if (key === 'back') {
    sound.play('back');
    go('title');
    return;
  }
  if (key === 'up' || key === 'down') {
    stageIndex = (stageIndex + 1) % stages.length;
    sound.play('move');
    return;
  }
  // Against the CPU, player 1 picks both fighters, one after the other, with any keys.
  let who = Keyboard.owner(code);
  if (code === 'Enter' || code === 'Space') who = locked[0] ? 1 : 0;
  if (vsCpu) who = locked[0] ? 1 : 0;
  if (who < 0 || locked[who]) return;
  if (key === 'left' || key === 'right') {
    pick[who] = (pick[who]! + (key === 'left' ? FIGHTERS.length - 1 : 1)) % FIGHTERS.length;
    sound.play('move');
  } else if (key === 'ok') {
    locked[who] = true;
    sound.play('select');
  }
}

function updateFightKeys(code: string): void {
  const w = world!;
  if (w.phase === 'matchEnd') {
    if (w.phaseFrame < 80) return;
    if (menu(Keyboard.menuKey(code), END_ITEMS.length)) {
      if (menuIndex === 0) startMatch();
      else if (menuIndex === 1) openSelect(vsCpu);
      else go('title');
    }
    return;
  }
  if (!paused) {
    if (code === 'Escape' || code === 'KeyP' || code === 'Enter') {
      paused = true;
      menuIndex = 0;
      sound.play('back');
    }
    return;
  }
  if (code === 'Escape' || code === 'KeyP') {
    paused = false;
    return;
  }
  if (code === 'KeyR') {
    startMatch();
    return;
  }
  // Only Enter and Space confirm here, so mashing attack buttons can not quit a match.
  const key = code === 'Enter' || code === 'Space' ? 'ok' : Keyboard.menuKey(code);
  if (key === 'ok' && code !== 'Enter' && code !== 'Space') return;
  if (menu(key, PAUSE_ITEMS.length)) {
    if (menuIndex === 0) paused = false;
    else if (menuIndex === 1) startMatch();
    else if (menuIndex === 2) openSelect(vsCpu);
    else go('title');
  }
}

/** True while a match is running and the pause menu can be opened. */
function canPause(): boolean {
  return screen === 'fight' && world !== null && world.phase !== 'matchEnd';
}

const syncPage = initPage(canvas, {
  chooseMode(cpuMode) {
    if (canPause() && !paused) return;
    keys.onFirstKey?.();
    sound.play('select');
    openSelect(cpuMode);
  },
  togglePause() {
    if (!canPause()) return;
    keys.onFirstKey?.();
    paused = !paused;
    if (paused) {
      menuIndex = 0;
      sound.play('back');
    }
  },
  toggleMute() {
    sound.toggleMute();
  },
});

const PHASE_WORDS: Record<string, string> = {
  ko: 'Round over', finish: 'Showtime', finisher: 'Finisher', matchEnd: 'Match over',
};

function pageStatus(): { status: string; tone: StatusTone } {
  if (screen === 'title') return { status: 'Title screen', tone: 'menu' };
  if (screen === 'controls') return { status: 'Controls', tone: 'menu' };
  if (screen === 'select') return { status: vsCpu ? 'Fighter select, 1 player' : 'Fighter select, 2 players', tone: 'menu' };
  if (!world) return { status: '', tone: 'idle' };
  const names = `${FIGHTERS[world.fighters[0].char]!.name} vs ${FIGHTERS[world.fighters[1].char]!.name}`;
  if (paused) return { status: `Paused, ${names}`, tone: 'paused' };
  const word = PHASE_WORDS[world.phase] ?? `Round ${world.round}`;
  return { status: `${word}, ${names}`, tone: world.phase === 'matchEnd' ? 'menu' : 'live' };
}

const EVENT_SOUNDS: Record<string, string> = {
  round: 'round', fight: 'fight', whoosh: 'whoosh', special: 'special', shot: 'shot', block: 'block', clash: 'clash',
  jump: 'jump', land: 'land', thud: 'thud', ko: 'ko', timeup: 'timeup', showtime: 'showtime', finisher: 'finisher',
  impact: 'impact',
};

function update(): void {
  frame++;
  const codes = keys.drain();
  const mode = screen !== 'fight' ? screen : paused ? 'pause' : world?.phase === 'matchEnd' ? 'end' : 'fight';
  const pads = phones?.(mode, vsCpu, codes);
  for (const code of codes) {
    if (code === 'KeyM') {
      sound.toggleMute();
      continue;
    }
    if (screen === 'title') updateTitle(code);
    else if (screen === 'controls') {
      if (Keyboard.menuKey(code) === 'ok' || Keyboard.menuKey(code) === 'back') {
        sound.play('back');
        go('title');
      }
    } else if (screen === 'select') updateSelect(code);
    else if (screen === 'fight') updateFightKeys(code);
  }

  if (screen === 'select' && locked[0] && locked[1] && ++startDelay > 40) startMatch();

  if (screen === 'fight' && world && !paused) {
    // Against the CPU the arrow keys and J/K/L also drive player 1.
    const in0 = keys.p1() | (vsCpu ? keys.p2() : 0) | (pads?.[0] ?? 0);
    const in1 = cpu ? cpuInput(world, 1, cpu) : keys.p2() | (pads?.[1] ?? 0);
    step(world, in0, in1);
    view.tick(world);
    for (const e of world.events) {
      if (e.type === 'hit') sound.play(e.heavy ? 'heavy' : 'hit');
      else if (e.type === 'matchEnd') {
        if (e.who >= 0) sound.play('win');
      } else sound.play(EVENT_SOUNDS[e.type] ?? '');
    }
  }
}

function drawPortrait(char: number, x: number, y: number, facing: number, anim = 'idle', variant: 'main' | 'alt' = 'main'): void {
  const c = getSpriteCanvas(char, variant, anim, Math.floor(frame / 8) % (anim === 'idle' ? 4 : 2), Math.floor(frame / 7));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.drawImage(c, -SPR_OX, -SPR_OY);
  ctx.restore();
}

function drawMenu(items: string[], x: number, y: number): void {
  items.forEach((item, i) => {
    const on = i === menuIndex;
    if (on) drawTextOutlined(ctx, '>', x - 12 + (Math.floor(frame / 12) % 2), y + i * 14, '#ffe76a');
    drawTextOutlined(ctx, item, x, y + i * 14, on ? '#ffe76a' : '#ffffff');
  });
}

function drawBackdrop(dim: number): void {
  drawStage(ctx, stages[stageIndex]!, 80 + Math.round(Math.sin(frame / 240) * 40), frame);
  ctx.fillStyle = `rgba(10, 8, 24, ${dim})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(): void {
  drawBackdrop(0.35);
  drawPortrait(0, 62, FLOOR_Y, 1);
  drawPortrait(1, 258, FLOOR_Y, -1);
  const bob = Math.round(Math.sin(frame / 30) * 2);
  drawTextOutlined(ctx, 'PIXEL', VIEW_W / 2, 26 + bob, '#ffe76a', 5, 'center');
  drawTextOutlined(ctx, 'DUEL', VIEW_W / 2, 68 + bob, '#ff6a5e', 5, 'center');
  drawMenu(TITLE_ITEMS, 118, 124);
  drawTextOutlined(ctx, `M: SOUND ${sound.muted ? 'OFF' : 'ON'}`, VIEW_W / 2, 176, '#bff7ee', 1, 'center');
  drawTextOutlined(ctx, 'BY ROMAN BARANOV', VIEW_W / 2, 210, '#ffffff', 1, 'center');
}

function drawControls(): void {
  drawBackdrop(0.78);
  drawTextOutlined(ctx, 'CONTROLS', VIEW_W / 2, 10, '#ffe76a', 2, 'center');
  const rows: [string, string, string][] = [
    ['', 'PLAYER 1', 'PLAYER 2'],
    ['MOVE', 'A / D', 'LEFT / RIGHT'],
    ['JUMP', 'W', 'UP'],
    ['CROUCH', 'S', 'DOWN'],
    ['PUNCH', 'F', 'J OR NUMPAD 1'],
    ['KICK', 'G', 'K OR NUMPAD 2'],
    ['BLOCK', 'H', 'L OR NUMPAD 3'],
  ];
  rows.forEach(([a, b, c], i) => {
    const y = 34 + i * 12;
    const color = i === 0 ? '#bff7ee' : '#ffffff';
    drawText(ctx, a, 30, y, '#ffe76a');
    drawText(ctx, b, 96, y, color);
    drawText(ctx, c, 180, y, color);
  });
  const notes = [
    'HOLD BLOCK TO GUARD. CROUCH TO GUARD LOW HITS.',
    'JUMP ATTACKS MUST BE GUARDED STANDING.',
    'SPECIALS: TAP A MOTION, THEN A BUTTON.',
    'EXAMPLE: DOWN, FORWARD, PUNCH.',
    'WIN THE MATCH BY KNOCKOUT AND YOU GET A',
    'FEW SECONDS TO ENTER A FINISHER.',
    'PAUSE (ESC OR P) SHOWS EVERY MOVE LIST.',
    'M: SOUND ON/OFF.   R WHILE PAUSED: RESTART.',
  ];
  notes.forEach((n, i) => drawText(ctx, n, 30, 124 + i * 10, '#d8d2ec'));
  drawTextOutlined(ctx, 'PRESS ENTER OR ESC TO GO BACK', VIEW_W / 2, 210, '#ffe76a', 1, 'center');
}

function statBar(label: string, value: number, x: number, y: number): void {
  drawText(ctx, label, x, y, '#bff7ee');
  ctx.fillStyle = '#15111f';
  ctx.fillRect(x + 44, y, 62, 7);
  ctx.fillStyle = '#ffe76a';
  ctx.fillRect(x + 45, y + 1, Math.round(60 * Math.max(0.08, Math.min(1, value))), 5);
}

function drawFighterCard(def: FighterDef, x: number, label: string, color: string, isLocked: boolean): void {
  drawTextOutlined(ctx, label, x, 132, color);
  drawTextOutlined(ctx, def.name, x, 144, '#ffffff', 2);
  drawText(ctx, def.tagline, x, 163, '#d8d2ec');
  statBar('HEALTH', (def.health - 70) / 50, x, 175);
  statBar('SPEED', (def.walk - 1) / 1.1, x, 185);
  statBar('POWER', (def.moves.sK.damage - 6) / 5, x, 195);
  statBar('REACH', (def.moves.sK.box.w - 20) / 26, x, 205);
  if (isLocked) drawTextOutlined(ctx, 'READY', x + 110, 132, '#7bff8a', 1, 'right');
}

function drawSelect(): void {
  drawBackdrop(0.7);
  drawTextOutlined(ctx, 'CHOOSE YOUR FIGHTER', VIEW_W / 2, 8, '#ffe76a', 2, 'center');
  FIGHTERS.forEach((_def, i) => {
    const x = 28 + i * 68;
    ctx.fillStyle = '#15111f';
    ctx.fillRect(x - 2, 30, 64, 84);
    ctx.fillStyle = '#2a2440';
    ctx.fillRect(x, 32, 60, 80);
    ctx.fillStyle = '#3a3358';
    ctx.fillRect(x, 96, 60, 16);
    const taken = (locked[0] && pick[0] === i) || (locked[1] && pick[1] === i);
    drawPortrait(i, x + 28, 106, 1, taken ? 'win' : 'idle');
    const blink = Math.floor(frame / 10) % 2 === 0;
    const mark = (who: number, color: string, dy: number) => {
      if (pick[who] !== i) return;
      if (locked[who] || blink) {
        ctx.fillStyle = color;
        const o = who * 2;
        ctx.fillRect(x - 2 - o, 30 - o, 64 + o * 2, 2);
        ctx.fillRect(x - 2 - o, 112 + o, 64 + o * 2, 2);
        ctx.fillRect(x - 2 - o, 30 - o, 2, 84 + o * 2);
        ctx.fillRect(x + 60 + o, 30 - o, 2, 84 + o * 2);
      }
      drawTextOutlined(ctx, who === 0 ? 'P1' : vsCpu ? 'CPU' : 'P2', x + (who === 0 ? 2 : 58), 34 + dy, color, 1, who === 0 ? 'left' : 'right');
    };
    mark(0, '#5ec8ff', 0);
    if (!vsCpu || locked[0]) mark(1, '#ff6a5e', 0);
  });
  drawFighterCard(FIGHTERS[pick[0]!]!, 28, 'PLAYER 1', '#5ec8ff', locked[0]!);
  if (!vsCpu || locked[0]) drawFighterCard(FIGHTERS[pick[1]!]!, 182, vsCpu ? 'CPU (YOU PICK)' : 'PLAYER 2', '#ff6a5e', locked[1]!);
  drawTextOutlined(ctx, `STAGE: ${stages[stageIndex]!.name}  (UP/DOWN)`, VIEW_W / 2, 119, '#bff7ee', 1, 'center');
  const hint = vsCpu ? 'LEFT/RIGHT, THEN PUNCH OR ENTER' : 'P1: A/D + F     P2: ARROWS + J';
  drawText(ctx, hint, VIEW_W / 2, 216, '#d8d2ec', 1, 'center');
}

const TOKEN_WORDS: Record<Token, string> = { U: 'UP', D: 'DOWN', F: 'FWD', B: 'BACK', P: 'PUNCH', K: 'KICK', L: 'BLOCK' };

function moveList(def: FighterDef, x: number, y: number, color: string): void {
  drawText(ctx, def.name, x, y, color);
  const lines: [string, readonly Token[]][] = [
    [def.moves.sp1.name, def.moves.sp1.motion!],
    [def.moves.sp2.name, def.moves.sp2.motion!],
    [`${def.finisher.name} (FINISHER)`, def.finisher.seq],
    [`${def.overdrive.name} (OVERDRIVE)`, def.overdrive.seq],
  ];
  lines.forEach(([name, seq], i) => {
    drawText(ctx, name, x, y + 11 + i * 21, '#ffe76a');
    drawText(ctx, seq.map((t) => TOKEN_WORDS[t]).join(' '), x, y + 20 + i * 21, '#ffffff');
  });
}

function drawPause(w: World): void {
  ctx.fillStyle = 'rgba(10, 8, 24, 0.86)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawTextOutlined(ctx, 'PAUSED', VIEW_W / 2, 8, '#ffe76a', 2, 'center');
  drawMenu(PAUSE_ITEMS, 116, 30);
  moveList(FIGHTERS[w.fighters[0].char]!, 3, 96, '#5ec8ff');
  moveList(FIGHTERS[w.fighters[1].char]!, 163, 96, '#ff6a5e');
  drawText(ctx, 'FWD IS TOWARD THE OPPONENT. TAP ONE KEY AT A TIME.', VIEW_W / 2, 198, '#d8d2ec', 1, 'center');
  drawText(ctx, 'ENTER: CHOOSE   ESC: RESUME   R: RESTART   M: SOUND', VIEW_W / 2, 210, '#bff7ee', 1, 'center');
}

function draw(): void {
  ctx.fillStyle = '#0b0a12';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (screen === 'title') drawTitle();
  else if (screen === 'controls') drawControls();
  else if (screen === 'select') drawSelect();
  else if (world) {
    view.draw(ctx, world);
    if (world.phase === 'matchEnd' && world.phaseFrame >= 80) {
      ctx.fillStyle = 'rgba(10, 8, 24, 0.6)';
      ctx.fillRect(92, 76, 136, 48);
      drawMenu(END_ITEMS, 118, 82);
    }
    if (paused) drawPause(world);
  }
}

let last = performance.now();
let acc = 0;

function loop(now: number): void {
  // Fixed timestep: the simulation always advances in 1/60 s steps, however
  // fast the display refreshes. After a long stall, drop the backlog.
  acc += Math.min(250, now - last);
  last = now;
  let steps = 0;
  while (acc >= STEP_MS && steps < 5) {
    update();
    acc -= STEP_MS;
    steps++;
  }
  if (steps === 5) acc = 0;
  draw();
  syncPage({
    vsCpu,
    muted: sound.muted,
    paused,
    canPause: canPause(),
    canChooseMode: !canPause() || paused,
    ...pageStatus(),
  });
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Read-only handle for automated play tests: open the page with ?debug.
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as Record<string, unknown>).pixelDuel = {
    screen: () => screen,
    world: () => world,
    paused: () => paused,
  };
}
