// The two stages. Each one is painted once into a far layer and a near layer,
// which scroll at different speeds, plus a few things animated every frame.

import { STAGE_W, VIEW_H, VIEW_W } from '../sim/constants';

const FAR_SCROLL = 0.4;
const FAR_W = VIEW_W + Math.ceil((STAGE_W - VIEW_W) * FAR_SCROLL);

export interface Stage {
  name: string;
  far: HTMLCanvasElement;
  near: HTMLCanvasElement;
  /** Draws the moving bits. `ctx` is already translated to stage coordinates of the near layer. */
  animate(ctx: CanvasRenderingContext2D, frame: number): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function bands(ctx: CanvasRenderingContext2D, w: number, colors: string[], top: number, bottom: number): void {
  const h = (bottom - top) / colors.length;
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(0, Math.round(top + i * h), w, Math.ceil(h) + 1);
  });
  // A dithered row between bands softens the steps.
  for (let i = 1; i < colors.length; i++) {
    ctx.fillStyle = colors[i]!;
    const y = Math.round(top + i * h) - 1;
    for (let x = i % 2; x < w; x += 2) ctx.fillRect(x, y, 1, 1);
  }
}

function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1);
  }
}

function signalYard(): Stage {
  const [far, f] = makeCanvas(FAR_W, VIEW_H);
  const [near, n] = makeCanvas(STAGE_W, VIEW_H);
  const r = rng(7);

  bands(f, FAR_W, ['#241a4a', '#3a2260', '#5e2b6e', '#8f3a72', '#c4506a', '#e87461', '#f59a5e', '#f9c97a'], 0, 170);
  disc(f, 236, 128, 36, '#ffe9a8');
  f.fillStyle = '#f59a5e';
  for (let i = 0; i < 5; i++) f.fillRect(196, 132 + i * 7, 82, 1 + Math.floor(i / 2));
  // Far skyline.
  for (let x = 0; x < FAR_W; ) {
    const w = 14 + Math.floor(r() * 22);
    const h = 30 + Math.floor(r() * 62);
    f.fillStyle = '#4a2a5e';
    f.fillRect(x, 172 - h, w, h + 60);
    f.fillStyle = '#f9c97a';
    for (let wy = 172 - h + 4; wy < 168; wy += 6) {
      for (let wx = x + 3; wx < x + w - 3; wx += 5) if (r() < 0.22) f.fillRect(wx, wy, 2, 3);
    }
    x += w + Math.floor(r() * 5);
  }

  // Near buildings behind the roof.
  const towers: [number, number][] = [];
  for (let x = -6; x < STAGE_W; ) {
    const w = 30 + Math.floor(r() * 40);
    const h = 26 + Math.floor(r() * 54);
    n.fillStyle = '#2a1b3f';
    n.fillRect(x, 178 - h, w, h);
    n.fillStyle = '#3a2756';
    n.fillRect(x, 178 - h, w, 2);
    n.fillStyle = '#f0a96a';
    for (let wy = 178 - h + 6; wy < 172; wy += 8) {
      for (let wx = x + 4; wx < x + w - 4; wx += 7) if (r() < 0.18) n.fillRect(wx, wy, 3, 4);
    }
    if (r() < 0.6) {
      // Antenna mast with cross bars.
      const mx = x + Math.floor(w / 2);
      const mh = 22 + Math.floor(r() * 26);
      n.fillStyle = '#1a1128';
      n.fillRect(mx, 178 - h - mh, 2, mh);
      for (let k = 6; k < mh; k += 7) n.fillRect(mx - 4, 178 - h - k, 10, 1);
      towers.push([mx, 178 - h - mh - 2]);
    }
    x += w + 4 + Math.floor(r() * 16);
  }
  // Parapet wall and the roof the fight happens on.
  n.fillStyle = '#35294f';
  n.fillRect(0, 172, STAGE_W, 14);
  n.fillStyle = '#5a4a7a';
  n.fillRect(0, 170, STAGE_W, 3);
  n.fillStyle = '#241a38';
  for (let x = 10; x < STAGE_W; x += 48) n.fillRect(x, 173, 2, 13);
  n.fillStyle = '#4d4666';
  n.fillRect(0, 186, STAGE_W, VIEW_H - 186);
  n.fillStyle = '#7d769a';
  n.fillRect(0, 186, STAGE_W, 1);
  n.fillStyle = '#3d3754';
  for (let y = 192, k = 0; y < VIEW_H; y += 5 + k, k += 2) n.fillRect(0, y, STAGE_W, 1);
  for (let x = -40; x < STAGE_W + 40; x += 40) {
    // Tile seams fan out toward the viewer.
    for (let y = 187; y < VIEW_H; y++) n.fillRect(Math.round(x + (x - STAGE_W / 2) * (y - 187) * 0.012), y, 1, 1);
  }

  return {
    name: 'Signal Yard',
    far, near,
    animate(ctx, frame) {
      towers.forEach(([x, y], i) => {
        if (Math.floor((frame + i * 23) / 30) % 2 === 0) {
          ctx.fillStyle = '#ff4d5e';
          ctx.fillRect(x - 1, y - 1, 4, 4);
          ctx.fillStyle = '#ffd0c0';
          ctx.fillRect(x, y, 2, 2);
        }
      });
    },
  };
}

function lanternGrove(): Stage {
  const [far, f] = makeCanvas(FAR_W, VIEW_H);
  const [near, n] = makeCanvas(STAGE_W, VIEW_H);
  const r = rng(21);

  bands(f, FAR_W, ['#070b24', '#0b1232', '#101c40', '#15294c', '#1a3856', '#1f4a5c'], 0, 176);
  f.fillStyle = '#dfe9ff';
  for (let i = 0; i < 70; i++) f.fillRect(Math.floor(r() * FAR_W), Math.floor(r() * 110), 1, 1);
  disc(f, 92, 46, 20, '#e8f0d8');
  disc(f, 99, 41, 17, '#101c40');
  // Far tree line.
  for (let x = -10; x < FAR_W; x += 14 + Math.floor(r() * 12)) {
    const h = 40 + Math.floor(r() * 46);
    disc(f, x, 176 - h, 12 + Math.floor(r() * 9), '#0f2a3a');
    f.fillStyle = '#0f2a3a';
    f.fillRect(x - 6, 176 - h, 12, h + 50);
  }

  // Near trunks, canopy and the lantern rope.
  const lanterns: [number, number][] = [];
  n.fillStyle = '#0b2029';
  n.fillRect(0, 160, STAGE_W, 30);
  for (let x = 20; x < STAGE_W; x += 70 + Math.floor(r() * 30)) {
    const w = 10 + Math.floor(r() * 8);
    n.fillStyle = '#08161d';
    n.fillRect(x, 0, w, 186);
    n.fillStyle = '#0e2a33';
    n.fillRect(x + w - 3, 0, 2, 186);
    for (let k = 0; k < 5; k++) disc(n, x + Math.floor(r() * 60) - 26, Math.floor(r() * 26), 14 + Math.floor(r() * 10), '#0c2a2a');
  }
  for (let x = 0; x < STAGE_W; x++) {
    const sag = Math.round(58 + Math.sin((x / 96) * Math.PI) ** 2 * 14);
    n.fillStyle = '#2a2018';
    n.fillRect(x, sag, 1, 1);
    if (x % 48 === 24) lanterns.push([x, sag + 1]);
  }
  for (const [x, y] of lanterns) {
    n.fillStyle = '#2a2018';
    n.fillRect(x, y, 1, 4);
    n.fillStyle = '#c4502a';
    n.fillRect(x - 3, y + 4, 7, 10);
    n.fillStyle = '#ffb14a';
    n.fillRect(x - 2, y + 5, 5, 8);
    n.fillStyle = '#ffe9a0';
    n.fillRect(x - 1, y + 7, 3, 4);
    n.fillStyle = '#2a2018';
    n.fillRect(x - 3, y + 4, 7, 1);
    n.fillRect(x - 3, y + 13, 7, 1);
  }
  // Grass edge and a packed dirt path.
  n.fillStyle = '#1c5238';
  n.fillRect(0, 183, STAGE_W, 5);
  n.fillStyle = '#2f7a4a';
  for (let x = 0; x < STAGE_W; x += 3) n.fillRect(x, 181 + Math.floor(r() * 3), 1, 3);
  n.fillStyle = '#4a3a30';
  n.fillRect(0, 188, STAGE_W, VIEW_H - 188);
  n.fillStyle = '#5e4a3c';
  n.fillRect(0, 188, STAGE_W, 1);
  n.fillStyle = '#3a2d26';
  for (let i = 0; i < 160; i++) n.fillRect(Math.floor(r() * STAGE_W), 190 + Math.floor(r() * 32), 2 + Math.floor(r() * 4), 1);

  return {
    name: 'Lantern Grove',
    far, near,
    animate(ctx, frame) {
      lanterns.forEach(([x, y], i) => {
        const pulse = 0.1 + 0.05 * Math.sin(frame / 20 + i);
        ctx.fillStyle = `rgba(255, 190, 90, ${pulse.toFixed(3)})`;
        ctx.fillRect(x - 9, y - 2, 19, 22);
        ctx.fillRect(x - 6, y + 1, 13, 16);
      });
      for (let i = 0; i < 9; i++) {
        const x = (i * 57 + Math.sin(frame / 50 + i * 2) * 18 + 30) % STAGE_W;
        const y = 120 + Math.sin(frame / 37 + i * 1.7) * 30 + (i % 3) * 12;
        if (Math.floor(frame / 12 + i) % 3 !== 0) {
          ctx.fillStyle = '#d8ff8a';
          ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
        }
      }
    },
  };
}

export function buildStages(): Stage[] {
  return [signalYard(), lanternGrove()];
}

export function drawStage(ctx: CanvasRenderingContext2D, stage: Stage, cam: number, frame: number): void {
  ctx.drawImage(stage.far, -Math.round(cam * FAR_SCROLL), 0);
  ctx.drawImage(stage.near, -cam, 0);
  ctx.save();
  ctx.translate(-cam, 0);
  stage.animate(ctx, frame);
  ctx.restore();
}
