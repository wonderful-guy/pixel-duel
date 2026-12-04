// Turns indexed sprites into canvases and caches them, one per palette variant.

import { FIGHTERS } from '../sim/fighters';
import { PALETTES, buildSprite, usesTick, type Sprite } from './sprites';

/** main and alt are the fighter colors. The rest are used by finishers and flashes. */
export type Variant = 'main' | 'alt' | 'stone' | 'wax' | 'white' | 'dark';

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function tint(colors: string[], variant: Variant): [number, number, number][] {
  return colors.map((hex, i) => {
    const [r, g, b] = hexToRgb(hex);
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    if (i === 1 && variant !== 'white') return [r, g, b];
    switch (variant) {
      case 'stone': {
        const v = Math.round(70 + lum * 0.55);
        return [v, v, Math.round(v * 1.06)];
      }
      case 'wax': {
        const v = 150 + lum * 0.4;
        return [Math.round(v), Math.round(v * 0.94), Math.round(v * 0.74)];
      }
      case 'white': return [255, 255, 255];
      case 'dark': return [21, 17, 31];
      default: return [r, g, b];
    }
  });
}

const spriteCache = new Map<string, Sprite>();
const canvasCache = new Map<string, HTMLCanvasElement>();
const paletteCache = new Map<string, [number, number, number][]>();

export function paletteFor(char: number, variant: Variant): [number, number, number][] {
  const key = `${char}|${variant}`;
  let p = paletteCache.get(key);
  if (!p) {
    const set = PALETTES[FIGHTERS[char]!.id]!;
    p = tint(variant === 'alt' ? set.alt : set.main, variant);
    paletteCache.set(key, p);
  }
  return p;
}

export function getSprite(char: number, anim: string, frame: number, tick: number): Sprite {
  const t = usesTick(char) ? tick & 3 : 0;
  const key = `${char}|${anim}|${frame}|${t}`;
  let s = spriteCache.get(key);
  if (!s) {
    s = buildSprite(char, anim, frame, t);
    spriteCache.set(key, s);
  }
  return s;
}

export function getSpriteCanvas(char: number, variant: Variant, anim: string, frame: number, tick: number): HTMLCanvasElement {
  const t = usesTick(char) ? tick & 3 : 0;
  const key = `${char}|${variant}|${anim}|${frame}|${t}`;
  let c = canvasCache.get(key);
  if (!c) {
    const s = getSprite(char, anim, frame, t);
    const palette = paletteFor(char, variant);
    c = document.createElement('canvas');
    c.width = s.w;
    c.height = s.h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(s.w, s.h);
    for (let i = 0; i < s.px.length; i++) {
      const idx = s.px[i]!;
      if (idx === 0) continue;
      const rgb = palette[idx]!;
      img.data[i * 4] = rgb[0];
      img.data[i * 4 + 1] = rgb[1];
      img.data[i * 4 + 2] = rgb[2];
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    canvasCache.set(key, c);
  }
  return c;
}
