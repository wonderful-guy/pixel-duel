// Draws a running match: stage, fighters, projectiles, sparks, HUD and the
// finisher scenes. It only reads the world. Particles and other eye candy live
// here, outside the simulation, so they can use Math.random freely.

import { FINISH_WINDOW_FRAMES, FLOOR_Y, INTRO_FRAMES, VIEW_H, VIEW_W, WINS_NEEDED } from '../sim/constants';
import { cameraX, defOf, type World } from '../sim/match';
import { getSprite, getSpriteCanvas, paletteFor, type Variant } from './atlas';
import { drawText, drawTextOutlined } from './font';
import { SPR_H, SPR_OX, SPR_OY, SPR_W, animFor } from './sprites';
import { drawStage, type Stage } from './stage';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  size: number;
  color: string;
  kind: 'dot' | 'star' | 'ring' | 'leaf';
  /** Chunks that pile up on the floor instead of fading. */
  rests?: boolean;
  orbit?: { cx: number; cy: number; r: number; a: number; speed: number };
}

/** How the loser is drawn during a finisher. */
interface LoserView {
  visible: boolean;
  variant: Variant;
  over?: { variant: Variant; from: 'top' | 'bottom'; frac: number };
  cutTop: number;
  sx: number;
  sy: number;
  dx: number;
  dy: number;
  flip: boolean;
}

const HOLD = 100000;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class FightView {
  private particles: Particle[] = [];
  private ghost = [1, 1];
  private flash = 0;
  private tickCount = 0;
  stage: Stage;

  constructor(stage: Stage) {
    this.stage = stage;
  }

  reset(stage: Stage): void {
    this.stage = stage;
    this.particles = [];
    this.ghost = [1, 1];
    this.flash = 0;
  }

  /** Call once after every simulation step. */
  tick(w: World): void {
    this.tickCount++;
    for (const e of w.events) {
      switch (e.type) {
        case 'hit':
          this.burst(e.x, e.y, e.heavy ? 14 : 8, e.heavy ? 3.4 : 2.4, ['#ffffff', '#ffe76a', '#ff9a2e']);
          this.particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, g: 0, life: e.heavy ? 9 : 6, size: e.heavy ? 9 : 6, color: '#ffffff', kind: 'star' });
          if (e.heavy) this.flash = 2;
          break;
        case 'block':
          this.burst(e.x, e.y, 5, 1.8, ['#ffffff', '#8cd8ff', '#4a9fe0']);
          this.particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, g: 0, life: 6, size: 5, color: '#8cd8ff', kind: 'ring' });
          break;
        case 'clash':
          this.burst(e.x, e.y, 12, 2.6, ['#ffffff', '#bff7ee', '#ffe76a']);
          this.particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, g: 0, life: 10, size: 8, color: '#ffffff', kind: 'ring' });
          break;
        case 'jump': case 'land':
          this.dust(e.x, 4);
          break;
        case 'thud':
          this.dust(e.x, 9);
          break;
        case 'ko': case 'showtime':
          this.flash = 4;
          this.burst(e.x, e.y, 18, 3.6, ['#ffffff', '#ffe76a']);
          break;
        case 'round':
          this.particles = [];
          this.ghost = [1, 1];
          break;
        default:
      }
    }
    for (let i = 0; i < 2; i++) {
      const f = w.fighters[i]!;
      const frac = f.health / defOf(f).health;
      if (this.ghost[i]! > frac) this.ghost[i] = Math.max(frac, this.ghost[i]! - 0.008);
      else this.ghost[i] = frac;
    }
    if (this.flash > 0) this.flash--;
    if (w.phase === 'finisher') this.finisherTick(w);

    for (const p of this.particles) {
      if (p.orbit) {
        p.orbit.a += p.orbit.speed;
        p.x = p.orbit.cx + Math.cos(p.orbit.a) * p.orbit.r;
        p.y = p.orbit.cy + Math.sin(p.orbit.a) * p.orbit.r * 0.45;
      } else {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.g;
        if (p.kind === 'leaf') p.vy += Math.sin((this.tickCount + p.x) / 9) * 0.05;
        if (p.rests && p.y >= FLOOR_Y + 4) {
          p.y = FLOOR_Y + 4 - Math.random() * 6;
          p.vx = p.vy = p.g = 0;
          p.rests = false;
          p.life = HOLD;
        }
      }
      p.life--;
    }
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < VIEW_H + 20 && p.y > -80);
  }

  private burst(x: number, y: number, n: number, speed: number, colors: string[]): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = rnd(0.4, 1) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6, g: 0.12, life: Math.round(rnd(10, 22)),
        size: Math.random() < 0.3 ? 2 : 1, color: colors[i % colors.length]!, kind: 'dot',
      });
    }
  }

  private dust(x: number, n: number): void {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: x + rnd(-8, 8), y: FLOOR_Y + 2, vx: rnd(-1, 1), vy: rnd(-0.9, -0.1), g: 0.02,
        life: Math.round(rnd(10, 20)), size: 2, color: i % 2 ? '#cfc8dc' : '#9a93ad', kind: 'dot',
      });
    }
  }

  /** Breaks the loser's current sprite into loose pixels. */
  private shatter(w: World, variant: Variant, make: (x: number, y: number) => Partial<Particle>, dy = 0, sy = 1): void {
    const f = w.fighters[1 - w.matchWinner]!;
    const a = animFor(f);
    const spr = getSprite(f.char, a.anim, a.frame, 0);
    const palette = paletteFor(f.char, variant);
    for (let y = 1; y < SPR_H; y += 3) {
      for (let x = 1; x < SPR_W; x += 3) {
        const idx = spr.px[y * SPR_W + x]!;
        if (idx === 0) continue;
        const rgb = palette[idx]!;
        const wx = f.x + f.facing * (x - SPR_OX);
        const wy = FLOOR_Y + (y - SPR_OY) * sy + dy;
        this.particles.push({
          x: wx, y: wy, vx: 0, vy: 0, g: 0.2, life: 90, size: 3, kind: 'dot',
          color: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`, ...make(wx, wy),
        });
      }
    }
  }

  private finisherKey(w: World): string {
    return `${defOf(w.fighters[w.matchWinner]!).id}:${w.finishKind}`;
  }

  /** Spawns the particles a finisher needs on its key frames. */
  private finisherTick(w: World): void {
    const t = w.finisherFrame;
    const winner = w.fighters[w.matchWinner]!;
    const loser = w.fighters[1 - w.matchWinner]!;
    const H = defOf(loser).h + 10;
    const mid = FLOOR_Y - H / 2;
    switch (this.finisherKey(w)) {
      case 'brakka:finisher':
        if (t === 62) this.dust(loser.x, 14);
        if (t === 124) {
          this.shatter(w, 'main', (x) => ({ y: FLOOR_Y - rnd(0, 6), vx: (x - loser.x) * 0.12 + rnd(-1, 1), vy: rnd(-6.5, -3), life: 80 }));
        }
        break;
      case 'brakka:overdrive':
        if (t === 100) {
          this.shatter(w, 'main', (x, y) => {
            const a = Math.atan2(y - (mid - 40), x - loser.x);
            return { g: 0, life: HOLD, orbit: { cx: loser.x, cy: mid - 40, r: rnd(14, 44), a, speed: rnd(0.08, 0.2) } };
          }, -40);
        }
        if (t === 170) {
          for (const p of this.particles) {
            if (!p.orbit) continue;
            p.vx = Math.cos(p.orbit.a) * rnd(3, 6);
            p.vy = Math.sin(p.orbit.a) * rnd(2, 5);
            p.g = 0.1;
            p.life = 70;
            p.orbit = undefined;
          }
        }
        break;
      case 'ilva:finisher':
        if (t === 72) this.dust(loser.x, 10);
        if (t === 118) {
          this.shatter(w, 'stone', () => ({ vx: rnd(-1.4, 1.4), vy: rnd(-2.5, 0.5), g: 0.3, rests: true, life: HOLD }));
          this.dust(loser.x, 14);
        }
        break;
      case 'ilva:overdrive':
        if (t >= 30 && t < 210) {
          const dir = winner.facing;
          for (let i = 0; i < 2; i++) {
            this.particles.push({
              x: cameraX(w) + (dir === 1 ? -6 : VIEW_W + 6), y: rnd(20, FLOOR_Y), vx: dir * rnd(4, 7), vy: rnd(-0.4, 0.4), g: 0,
              life: 90, size: 2, color: ['#7bc74d', '#c9d94a', '#e8a53a'][Math.floor(rnd(0, 3))]!, kind: 'leaf',
            });
          }
          if (t >= 40 && t < 160) {
            const line = FLOOR_Y - H + ((t - 40) / 120) * H;
            for (let i = 0; i < 3; i++) {
              this.particles.push({
                x: loser.x + rnd(-10, 10), y: line + rnd(-2, 2), vx: dir * rnd(2, 5), vy: rnd(-1.2, 0.2), g: 0,
                life: 50, size: 2, color: ['#7bc74d', '#c9d94a', '#e8a53a', '#ffffff'][Math.floor(rnd(0, 4))]!, kind: 'leaf',
              });
            }
          }
        }
        break;
      case 'tallow:finisher':
        if (t > 30 && t < 84 && t % 5 === 0) {
          this.particles.push({ x: loser.x + rnd(-9, 9), y: FLOOR_Y - H + ((t - 30) / 54) * H, vx: 0, vy: 0.4, g: 0.05, life: 26, size: 2, color: '#f3e6c0', kind: 'dot' });
        }
        break;
      case 'tallow:overdrive':
        if (t === 136) {
          for (let i = 0; i < 10; i++) {
            this.particles.push({ x: loser.x + rnd(-6, 6), y: FLOOR_Y - 12, vx: rnd(-0.3, 0.3), vy: rnd(-1, -0.3), g: -0.004, life: 60, size: 2, color: i % 2 ? '#cfc8dc' : '#8a84a0', kind: 'dot' });
          }
        }
        break;
      case 'pikko:finisher':
        if (t === 136) {
          const y = mid - 76 * 0.9;
          this.burst(loser.x, y, 30, 3.4, ['#ffffff', '#8cd8ff', '#bff7ee']);
          for (let i = 0; i < 12; i++) {
            this.particles.push({ x: loser.x + rnd(-14, 14), y: y + rnd(-14, 14), vx: rnd(-0.6, 0.6), vy: 0, g: 0.15, life: 70, size: 2, color: '#8cd8ff', kind: 'dot' });
          }
        }
        break;
      case 'pikko:overdrive':
        if (t === 76) this.dust(loser.x, 14);
        break;
      default:
    }
  }

  private loserView(w: World, t: number): LoserView {
    const v: LoserView = { visible: true, variant: 'main', cutTop: 0, sx: 1, sy: 1, dx: 0, dy: 0, flip: false };
    const loser = w.fighters[1 - w.matchWinner]!;
    const H = defOf(loser).h + 10;
    switch (this.finisherKey(w)) {
      case 'brakka:finisher': {
        const bottom = this.pressBottom(t);
        v.sy = Math.max(0.1, Math.min(1, (FLOOR_Y - bottom) / H));
        if (t > 62) v.sy = 0.1;
        v.sx = 1 + (1 - v.sy) * 0.7;
        v.visible = t < 124;
        break;
      }
      case 'brakka:overdrive':
        v.dy = -Math.min(40, Math.max(0, t - 30) * 0.8);
        v.flip = t > 40 && Math.floor(t / 5) % 2 === 0;
        if (t > 30 && Math.floor(t / 4) % 3 === 0) v.variant = 'white';
        v.visible = t < 100;
        break;
      case 'ilva:finisher':
        v.over = { variant: 'stone', from: 'bottom', frac: clamp01((t - 30) / 42) };
        if (t > 96 && t < 118) v.dx = Math.floor(t / 2) % 2 ? 1 : -1;
        v.visible = t < 118;
        break;
      case 'ilva:overdrive':
        v.cutTop = clamp01((t - 40) / 120);
        v.visible = t < 160;
        break;
      case 'tallow:finisher':
        v.over = { variant: 'wax', from: 'top', frac: clamp01((t - 30) / 54) };
        break;
      case 'tallow:overdrive':
        v.visible = t < 110;
        break;
      case 'pikko:finisher':
        if (t > 60) {
          v.dy = -(Math.min(t, 136) - 60) * 0.9;
          v.dx = Math.round(Math.sin(t / 8) * 3);
        }
        v.visible = t < 136;
        break;
      case 'pikko:overdrive':
        if (t >= 56 && t < 76) {
          v.sy = 1 - ((t - 56) / 20) * 0.25;
          v.sx = 1 + ((t - 56) / 20) * 0.15;
        }
        if (t >= 76) {
          const k = t - 76;
          v.dy = -(k * 7 + k * k * 0.5);
          v.flip = Math.floor(t / 3) % 2 === 0;
          v.sy = 1.15;
          v.sx = 0.9;
        }
        v.visible = v.dy > -260;
        break;
      default:
    }
    return v;
  }

  /** Bottom edge of the press block in the Scrap Press finisher. */
  private pressBottom(t: number): number {
    if (t < 30) return -20;
    if (t < 62) return -20 + ((t - 30) / 32) ** 2 * (FLOOR_Y - 7 + 20);
    if (t < 100) return FLOOR_Y - 7;
    return FLOOR_Y - 7 - Math.min(1, (t - 100) / 24) * (FLOOR_Y + 20);
  }

  private drawFighter(ctx: CanvasRenderingContext2D, w: World, i: number, cam: number, view: LoserView | null): void {
    const f = w.fighters[i]!;
    const other = w.fighters[1 - i]!;
    const base: Variant = i === 1 && other.char === f.char ? 'alt' : 'main';
    const a = animFor(f);
    const tick = Math.floor(w.frame / 7);
    const x = Math.round(f.x - cam);
    const y = Math.round(FLOOR_Y + f.y);

    if (!view || view.visible) {
      // Shadow shrinks as the fighter leaves the ground.
      const sw = Math.max(6, defOf(f).w + 6 + Math.round(f.y / 6) + (view ? Math.round(view.dy / 6) : 0));
      ctx.fillStyle = 'rgba(10, 8, 20, 0.4)';
      ctx.fillRect(x - sw / 2 + 2, FLOOR_Y, sw - 4, 1);
      ctx.fillRect(x - sw / 2, FLOOR_Y + 1, sw, 2);
      ctx.fillRect(x - sw / 2 + 2, FLOOR_Y + 3, sw - 4, 1);
    }
    if (view && !view.visible) return;

    let variant: Variant = base;
    const stunned = (f.state === 'hitstun' || f.state === 'knockdown' || f.state === 'ko') && f.stateFrame < 2 && w.hitstop > 0;
    if (stunned && w.hitstop % 2 === 0) variant = 'white';
    if (view && view.variant !== 'main') variant = view.variant;

    const facing = f.facing * (view?.flip ? -1 : 1);
    const H = defOf(f).h + 10;
    const top = SPR_OY - H - 6;
    const row0 = view ? Math.round(top + view.cutTop * (H + 6)) : 0;
    const draw = (vr: Variant, from: number, to: number) => {
      if (to <= from) return;
      const c = getSpriteCanvas(f.char, vr, a.anim, a.frame, tick);
      ctx.save();
      ctx.translate(x + (view?.dx ?? 0), y + (view?.dy ?? 0));
      ctx.scale(facing * (view?.sx ?? 1), view?.sy ?? 1);
      ctx.drawImage(c, 0, from, SPR_W, to - from, -SPR_OX, from - SPR_OY, SPR_W, to - from);
      ctx.restore();
    };
    draw(variant, row0, SPR_H);
    if (view?.over && view.over.frac > 0) {
      const span = Math.round(view.over.frac * (H + 8));
      if (view.over.from === 'top') draw(view.over.variant, 0, top + span);
      else draw(view.over.variant, SPR_OY + 2 - span, SPR_H);
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, w: World, cam: number): void {
    for (const p of w.projectiles) {
      const x = Math.round(p.x - cam);
      const y = Math.round(p.y);
      const dir = Math.sign(p.vx);
      const id = defOf(w.fighters[p.owner]!).id;
      if (id === 'brakka') {
        ctx.fillStyle = '#2b3038';
        ctx.fillRect(x - 7, y - 4, 14, 8);
        ctx.fillStyle = '#9aa5b1';
        ctx.fillRect(x - 6, y - 3, 12, 6);
        ctx.fillStyle = '#eef6ff';
        ctx.fillRect(x - 5, y - 3, 10, 1);
        ctx.fillStyle = '#f2d14a';
        ctx.fillRect(x + dir * 5 - 1, y - 4, 3, 8);
        ctx.fillStyle = p.age % 4 < 2 ? '#ff9a2e' : '#ffe76a';
        ctx.fillRect(x - dir * 10 - 1, y - 1 + (p.age % 3) - 1, 3, 2);
        ctx.fillRect(x - dir * 14, y + 1 - (p.age % 3), 2, 1);
      } else if (id === 'ilva') {
        for (let dy = -7; dy <= 7; dy++) {
          const bend = Math.round(5 - (dy * dy) / 8);
          ctx.fillStyle = '#15111f';
          ctx.fillRect(x + dir * bend - 3, y + dy, 6, 1);
        }
        for (let dy = -6; dy <= 6; dy++) {
          const bend = Math.round(5 - (dy * dy) / 8);
          ctx.fillStyle = '#62cdbd';
          ctx.fillRect(x + dir * bend - 2, y + dy, 4, 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x + dir * bend + (dir === 1 ? 0 : -1), y + dy, 2, 1);
        }
        ctx.fillStyle = '#bff7ee';
        ctx.fillRect(x - dir * (8 + (p.age % 4)), y - 3, 3, 1);
        ctx.fillRect(x - dir * (11 - (p.age % 3)), y + 3, 4, 1);
      } else {
        const wob = p.age % 4 < 2 ? 0 : 1;
        this.disc(ctx, x, y, 7, '#15111f');
        this.disc(ctx, x, y, 6, '#d9482a');
        this.disc(ctx, x + dir, y, 4 + wob, '#ff8a2a');
        this.disc(ctx, x + dir * 2, y, 2, '#ffe76a');
        ctx.fillStyle = '#ff8a2a';
        ctx.fillRect(x - dir * 9, y - 3 + wob * 4, 3, 2);
        ctx.fillStyle = '#d9482a';
        ctx.fillRect(x - dir * 13, y + 1 - wob * 3, 2, 2);
      }
    }
  }

  private disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
    ctx.fillStyle = color;
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r - y * y));
      ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1);
    }
  }

  private circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
    ctx.fillStyle = color;
    const n = Math.max(12, Math.round(r * 5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, cam: number): void {
    for (const p of this.particles) {
      const x = Math.round(p.x - cam);
      const y = Math.round(p.y);
      ctx.fillStyle = p.color;
      if (p.kind === 'star') {
        const r = Math.max(1, Math.round((p.size * p.life) / 7));
        ctx.fillRect(x - r, y, r * 2 + 1, 1);
        ctx.fillRect(x, y - r, 1, r * 2 + 1);
        ctx.fillRect(x - 1, y - 1, 3, 3);
      } else if (p.kind === 'ring') {
        this.circle(ctx, x, y, p.size + (8 - p.life), p.color);
      } else if (p.kind === 'leaf') {
        ctx.fillRect(x, y, 3, 1);
        ctx.fillRect(x + 1, y - 1, 1, 3);
      } else {
        ctx.fillRect(x, y, p.size, p.size);
      }
    }
  }

  /** Things a finisher draws behind the fighters. */
  private finisherBack(ctx: CanvasRenderingContext2D, w: World, t: number, cam: number): void {
    const loser = w.fighters[1 - w.matchWinner]!;
    const winner = w.fighters[w.matchWinner]!;
    const lx = Math.round(loser.x - cam);
    ctx.fillStyle = `rgba(10, 8, 24, ${(0.4 * clamp01(t / 20)).toFixed(2)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (this.finisherKey(w) === 'pikko:overdrive') {
      // The lily pad slides in under the loser, dips, then springs.
      const from = Math.round(winner.x - cam);
      const px = t < 56 ? from + (lx - from) * clamp01((t - 30) / 26) : lx;
      if (t >= 30) {
        const dip = t >= 56 && t < 76 ? 2 : 0;
        ctx.fillStyle = '#1d5a2c';
        ctx.fillRect(px - 22, FLOOR_Y + dip, 44, 4);
        ctx.fillStyle = '#3f9a4a';
        ctx.fillRect(px - 20, FLOOR_Y - 1 + dip, 40, 3);
        ctx.fillStyle = '#7bc74d';
        ctx.fillRect(px - 16, FLOOR_Y - 1 + dip, 22, 1);
        ctx.fillStyle = '#1d5a2c';
        ctx.fillRect(px + 8, FLOOR_Y - 1 + dip, 5, 2);
      }
      if (t >= 150 && t < 186) {
        const r = Math.round(7 * Math.sin(((t - 150) / 36) * Math.PI));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(lx - r, 22, r * 2 + 1, 1);
        ctx.fillRect(lx, 22 - r, 1, r * 2 + 1);
        ctx.fillStyle = '#ffe76a';
        ctx.fillRect(lx - 1, 21, 3, 3);
      }
    }
  }

  /** Things a finisher draws in front of the fighters. */
  private finisherFront(ctx: CanvasRenderingContext2D, w: World, t: number, cam: number): void {
    const loser = w.fighters[1 - w.matchWinner]!;
    const winner = w.fighters[w.matchWinner]!;
    const lx = Math.round(loser.x - cam);
    const wx = Math.round(winner.x - cam);
    const H = defOf(loser).h + 10;
    switch (this.finisherKey(w)) {
      case 'brakka:finisher': {
        const bottom = Math.round(this.pressBottom(t));
        if (bottom > -10) {
          ctx.fillStyle = '#2b3038';
          ctx.fillRect(lx - 6, 0, 12, Math.max(0, bottom - 40));
          ctx.fillStyle = '#15111f';
          ctx.fillRect(lx - 27, bottom - 42, 54, 42);
          ctx.fillStyle = '#5e6875';
          ctx.fillRect(lx - 25, bottom - 40, 50, 38);
          ctx.fillStyle = '#9aa5b1';
          ctx.fillRect(lx - 25, bottom - 40, 50, 3);
          ctx.fillRect(lx - 25, bottom - 40, 3, 38);
          ctx.fillStyle = '#f2d14a';
          for (let k = -24; k < 24; k += 8) ctx.fillRect(lx + k, bottom - 8, 4, 6);
          ctx.fillStyle = '#2b3038';
          for (const [ox, oy] of [[-21, -36], [18, -36], [-21, -16], [18, -16]] as const) ctx.fillRect(lx + ox, bottom + oy, 3, 3);
        }
        break;
      }
      case 'brakka:overdrive':
        if (t > 30 && t < 170) {
          // Jagged arcs from Brakka's hands to the floating target.
          const ty = FLOOR_Y - H / 2 - Math.min(40, (t - 30) * 0.8);
          for (let k = 0; k < 2; k++) {
            let x = wx + winner.facing * 22;
            let y = FLOOR_Y - 46 + k * 6;
            ctx.fillStyle = k ? '#7df9ff' : '#ffffff';
            for (let s = 1; s <= 8; s++) {
              const nx = wx + winner.facing * 22 + ((lx - wx - winner.facing * 22) * s) / 8;
              const ny = FLOOR_Y - 46 + ((ty - (FLOOR_Y - 46)) * s) / 8 + (s < 8 ? rnd(-7, 7) : 0);
              const steps = Math.max(1, Math.round(Math.hypot(nx - x, ny - y)));
              for (let q = 0; q <= steps; q++) ctx.fillRect(Math.round(x + ((nx - x) * q) / steps), Math.round(y + ((ny - y) * q) / steps), 1, 1);
              x = nx;
              y = ny;
            }
          }
        }
        break;
      case 'ilva:finisher':
        if (t > 84 && t < 118) {
          // Cracks spread over the statue before it falls apart.
          const n = Math.min(26, t - 84);
          ctx.fillStyle = '#15111f';
          let x = lx - 2;
          let y = FLOOR_Y - H + 8;
          for (let s = 0; s < n; s++) {
            x += s % 2 ? 2 : -1;
            y += 2;
            ctx.fillRect(x, y, 1, 2);
            if (s % 5 === 2) ctx.fillRect(x + 1, y, 4, 1);
            if (s % 7 === 4) ctx.fillRect(x - 4, y + 1, 4, 1);
          }
        }
        break;
      case 'ilva:overdrive':
        if (t > 30 && t < 240) {
          ctx.fillStyle = 'rgba(191, 247, 238, 0.5)';
          for (let k = 0; k < 6; k++) {
            const y = 30 + ((k * 37 + t * 3) % 150);
            const x = (k * 97 + t * 9 * winner.facing + 4000) % (VIEW_W + 80) - 40;
            ctx.fillRect(x, y, 30, 1);
          }
        }
        break;
      case 'tallow:finisher':
        if (t >= 84) {
          const fy = FLOOR_Y - defOf(loser).h - 9;
          const wob = Math.floor(t / 6) % 2;
          this.disc(ctx, lx, fy - wob, 4, '#d9482a');
          this.disc(ctx, lx, fy + 1, 3, '#ff8a2a');
          this.disc(ctx, lx, fy + 2, 1, '#ffe76a');
        }
        break;
      case 'tallow:overdrive': {
        if (t >= 110) {
          // All that is left: a small candle stub.
          ctx.fillStyle = '#15111f';
          ctx.fillRect(lx - 5, FLOOR_Y - 10, 10, 11);
          ctx.fillStyle = '#f3e6c0';
          ctx.fillRect(lx - 4, FLOOR_Y - 9, 8, 9);
          ctx.fillStyle = '#c9b486';
          ctx.fillRect(lx - 4, FLOOR_Y - 9, 2, 9);
          ctx.fillStyle = '#15111f';
          ctx.fillRect(lx, FLOOR_Y - 12, 1, 3);
        }
        const dark = t < 30 ? 0 : t < 50 ? (t - 30) / 20 : t < 120 ? 1 : clamp01(1 - (t - 120) / 20);
        if (dark > 0) {
          ctx.fillStyle = `rgba(5, 4, 12, ${dark.toFixed(2)})`;
          ctx.fillRect(0, 0, VIEW_W, VIEW_H);
          // Only Tallow's flame can be seen in the dark.
          const fy = FLOOR_Y - defOf(winner).h - 2;
          const wob = Math.floor(t / 5) % 2;
          this.disc(ctx, wx + winner.facing * 4, fy - wob, 5, '#d9482a');
          this.disc(ctx, wx + winner.facing * 4, fy + 1, 3, '#ff8a2a');
          this.disc(ctx, wx + winner.facing * 4, fy + 2, 1, '#ffe76a');
          for (const hit of [72, 88, 104]) {
            if (t >= hit && t < hit + 3) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, VIEW_W, VIEW_H);
              const sx = lx + (hit % 3) * 8 - 8;
              ctx.fillStyle = '#ff8a2a';
              for (let k = -20; k <= 20; k++) ctx.fillRect(sx + k, FLOOR_Y - 40 + ((hit / 8) % 2 ? k : -k), 3, 3);
            }
          }
        }
        break;
      }
      case 'pikko:finisher':
        if (t >= 30 && t < 136) {
          const r = Math.round(Math.min(1, (t - 30) / 30) * (H * 0.62));
          const cy = FLOOR_Y - H / 2 + (t > 60 ? -(t - 60) * 0.9 : 0);
          const cx = lx + (t > 60 ? Math.round(Math.sin(t / 8) * 3) : 0);
          this.circle(ctx, cx, cy, r, '#bff7ee');
          this.circle(ctx, cx, cy, r - 1, 'rgba(140, 216, 255, 0.6)');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cx - Math.round(r * 0.5), cy - Math.round(r * 0.6), 3, 2);
          ctx.fillRect(cx - Math.round(r * 0.62), cy - Math.round(r * 0.44), 2, 3);
        }
        break;
      default:
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D, w: World): void {
    const barW = 124;
    for (let i = 0; i < 2; i++) {
      const f = w.fighters[i]!;
      const def = defOf(f);
      const frac = f.health / def.health;
      const x0 = i === 0 ? 14 : VIEW_W - 14 - barW;
      ctx.fillStyle = '#15111f';
      ctx.fillRect(x0 - 2, 12, barW + 4, 12);
      ctx.fillStyle = '#f4f0ff';
      ctx.fillRect(x0 - 1, 13, barW + 2, 10);
      ctx.fillStyle = '#3a1a2c';
      ctx.fillRect(x0, 14, barW, 8);
      // Health hugs the timer side and drains from the outside in.
      const fill = (fr: number, color: string, y: number, h: number) => {
        const wpx = Math.round(barW * fr);
        ctx.fillStyle = color;
        ctx.fillRect(i === 0 ? x0 + barW - wpx : x0, y, wpx, h);
      };
      fill(this.ghost[i]!, '#e0483e', 14, 8);
      fill(frac, frac > 0.25 ? '#f2d14a' : '#ff9a2e', 14, 8);
      fill(frac, frac > 0.25 ? '#fff6b0' : '#ffd08a', 14, 2);

      const nameX = i === 0 ? x0 : x0 + barW;
      drawTextOutlined(ctx, def.name, nameX, 27, '#ffffff', 1, i === 0 ? 'left' : 'right');
      for (let k = 0; k < WINS_NEEDED; k++) {
        const px = i === 0 ? x0 + barW - 7 - k * 9 : x0 + 1 + k * 9;
        ctx.fillStyle = '#15111f';
        ctx.fillRect(px - 1, 26, 8, 8);
        ctx.fillStyle = k < f.wins ? '#f2d14a' : '#4a4560';
        ctx.fillRect(px, 27, 6, 6);
        if (k < f.wins) {
          ctx.fillStyle = '#fff6b0';
          ctx.fillRect(px + 1, 28, 2, 2);
        }
      }
      const c = w.combo[i]!;
      if (c.hits >= 2) {
        const cx = i === 0 ? 14 : VIEW_W - 14;
        drawTextOutlined(ctx, `${c.hits} HITS`, cx, 44, '#ffe76a', 2, i === 0 ? 'left' : 'right');
      }
    }
    const secs = Math.ceil(w.timer / 60);
    ctx.fillStyle = '#15111f';
    ctx.fillRect(VIEW_W / 2 - 15, 9, 30, 20);
    ctx.fillStyle = '#2a2440';
    ctx.fillRect(VIEW_W / 2 - 13, 11, 26, 16);
    drawText(ctx, String(secs).padStart(2, '0'), VIEW_W / 2 + 1, 12, secs <= 10 ? '#ff6a5e' : '#ffffff', 2, 'center');
  }

  private drawMessages(ctx: CanvasRenderingContext2D, w: World): void {
    const mid = VIEW_W / 2;
    const big = (text: string, y: number, color: string, scale = 3) => drawTextOutlined(ctx, text, mid, y, color, scale, 'center');
    const winnerName = w.roundWinner >= 0 ? defOf(w.fighters[w.roundWinner]!).name : '';
    switch (w.phase) {
      case 'intro':
        if (w.phaseFrame < INTRO_FRAMES - 40) big(`ROUND ${w.round}`, 80, '#ffffff');
        else big('DUEL!', 76, '#ffe76a', 4);
        break;
      case 'fight':
        if (w.phaseFrame < 24) big('DUEL!', 76, '#ffe76a', 4);
        break;
      case 'ko':
        if (w.phaseFrame < 70) {
          big(w.timeUp ? 'TIME' : w.roundWinner < 0 ? 'DOUBLE KNOCKOUT' : 'KNOCKOUT', 80, '#ff6a5e', w.roundWinner < 0 && !w.timeUp ? 2 : 3);
        } else if (w.roundWinner < 0) {
          big('DRAW', 80, '#ffffff');
        } else {
          big(`${winnerName} WINS`, 80, '#ffffff', 2);
          const f = w.fighters[w.roundWinner]!;
          if (f.health === defOf(f).health) big('UNTOUCHED', 102, '#ffe76a', 2);
        }
        break;
      case 'finish': {
        if (Math.floor(w.phaseFrame / 8) % 2 === 0) big('SHOWTIME!', 70, '#ff6a5e');
        drawTextOutlined(ctx, 'ENTER YOUR FINISHER', mid, 100, '#ffffff', 1, 'center');
        const left = 1 - w.phaseFrame / FINISH_WINDOW_FRAMES;
        ctx.fillStyle = '#15111f';
        ctx.fillRect(mid - 51, 111, 102, 6);
        ctx.fillStyle = '#ffe76a';
        ctx.fillRect(mid - 50, 112, Math.round(100 * left), 4);
        break;
      }
      case 'finisher': {
        const def = defOf(w.fighters[w.matchWinner]!);
        const fin = w.finishKind === 'overdrive' ? def.overdrive : def.finisher;
        if (w.finisherFrame > 8) {
          big(fin.name, 44, '#ffe76a', 2);
          drawTextOutlined(ctx, w.finishKind === 'overdrive' ? 'OVERDRIVE FINISHER' : 'FINISHER', mid, 64, '#ffffff', 1, 'center');
        }
        break;
      }
      case 'matchEnd':
        if (w.matchWinner < 0) big('DRAW', 44, '#ffffff');
        else big(`${defOf(w.fighters[w.matchWinner]!).name} WINS`, 44, '#ffe76a', 2);
        if (w.finishKind !== 'none') {
          const def = defOf(w.fighters[w.matchWinner]!);
          const fin = w.finishKind === 'overdrive' ? def.overdrive : def.finisher;
          drawTextOutlined(ctx, `${w.finishKind === 'overdrive' ? 'OVERDRIVE FINISHER' : 'FINISHER'}: ${fin.name}`, mid, 64, '#ffffff', 1, 'center');
        }
        break;
    }
  }

  draw(ctx: CanvasRenderingContext2D, w: World): void {
    const cam = cameraX(w);
    const shakeX = w.shake > 0 ? Math.round(Math.sin(w.frame * 12.9898) * Math.min(4, w.shake * 0.5)) : 0;
    const shakeY = w.shake > 0 ? Math.round(Math.cos(w.frame * 78.233) * Math.min(3, w.shake * 0.4)) : 0;
    const finishing = w.phase === 'finisher' || (w.phase === 'matchEnd' && w.finishKind !== 'none');
    const t = w.phase === 'finisher' ? w.finisherFrame : HOLD;

    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawStage(ctx, this.stage, cam, w.frame);
    if (finishing && w.phase === 'finisher') this.finisherBack(ctx, w, t, cam);

    // The attacker is drawn last so a punch is never hidden behind its target.
    const order = w.fighters[0].state === 'attack' && w.fighters[1].state !== 'attack' ? [1, 0] : [0, 1];
    for (const i of order) {
      const view = finishing && i !== w.matchWinner ? this.loserView(w, t) : null;
      this.drawFighter(ctx, w, i, cam, view);
    }
    this.drawProjectiles(ctx, w, cam);
    this.drawParticles(ctx, cam);
    if (finishing) this.finisherFront(ctx, w, t, cam);
    ctx.restore();

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.2 * this.flash).toFixed(2)})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    this.drawHud(ctx, w);
    this.drawMessages(ctx, w);
  }
}
