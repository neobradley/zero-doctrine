import * as THREE from 'three';
import type { SceneMood } from '../data/types';

export interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const cache = new Map<string, TexturePair>();
let armorBumpCache: THREE.CanvasTexture | null = null;
let pedestalCache: THREE.CanvasTexture | null = null;
const skyCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function makeDummyTexture(isColor: boolean): THREE.CanvasTexture {
  const data = new Uint8Array([128, 128, 128, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex as unknown as THREE.CanvasTexture;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getHelideckTextures(): TexturePair {
  const key = 'helideck';
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 512;
  const colCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  if (!colCanvas || !bumpCanvas) {
    const pair = { map: makeDummyTexture(true), bumpMap: makeDummyTexture(false) };
    cache.set(key, pair);
    return pair;
  }

  const ctx = colCanvas.getContext('2d')!;
  const bctx = bumpCanvas.getContext('2d')!;
  const rng = seededRand(4041);

  // Base dark weathered naval non-skid steel deck
  ctx.fillStyle = '#24303c';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Steel plate grid seams & slight panel tonal variation
  const cols = 8;
  const rows = 6;
  const pw = size / cols;
  const ph = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = Math.round((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${36 + shade}, ${48 + shade}, ${60 + shade})`;
      ctx.fillRect(c * pw + 1, r * ph + 1, pw - 2, ph - 2);

      // Plate seam groove
      ctx.strokeStyle = 'rgba(10, 16, 22, 0.58)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c * pw, r * ph, pw, ph);

      bctx.strokeStyle = '#383838';
      bctx.lineWidth = 2;
      bctx.strokeRect(c * pw, r * ph, pw, ph);

      // Corner tie-down bolts
      ctx.fillStyle = 'rgba(130, 150, 170, 0.24)';
      bctx.fillStyle = '#c8c8c8';
      for (const [bx, by] of [
        [c * pw + 6, r * ph + 6],
        [(c + 1) * pw - 6, r * ph + 6],
        [c * pw + 6, (r + 1) * ph - 6],
        [(c + 1) * pw - 6, (r + 1) * ph - 6],
      ]) {
        ctx.beginPath();
        ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
        ctx.fill();
        bctx.beginPath();
        bctx.arc(bx, by, 1.8, 0, Math.PI * 2);
        bctx.fill();
      }
    }
  }

  // Fine non-skid diamond grit noise
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = rng() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.025 + rng() * 0.04})`;
    ctx.fillRect(x, y, 1.5, 1.5);
    const bv = 105 + Math.floor(rng() * 48);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Deck perimeter yellow/black hazard stripe border
  const drawHazardBar = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#1b222a';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(217, 161, 59, 0.72)';
    ctx.lineWidth = 10;
    for (let d = -size; d < size * 2; d += 22) {
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d - 28, y + h + 28);
      ctx.stroke();
    }
    ctx.restore();
  };
  drawHazardBar(10, 10, size - 20, 12);
  drawHazardBar(10, size - 22, size - 20, 12);

  // Subtle grime & scuff marks across landing circle
  const cx = size / 2;
  const cy = size / 2;
  const radGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 175);
  radGrad.addColorStop(0, 'rgba(10, 14, 18, 0.34)');
  radGrad.addColorStop(0.75, 'rgba(14, 20, 26, 0.14)');
  radGrad.addColorStop(1, 'rgba(14, 20, 26, 0)');
  ctx.fillStyle = radGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 175, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed safety ring
  ctx.save();
  ctx.strokeStyle = 'rgba(229, 178, 76, 0.42)';
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.arc(cx, cy, 144, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Inner solid weathered yellow helipad circle
  ctx.strokeStyle = 'rgba(229, 178, 76, 0.78)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.stroke();

  // Center "H" stencil
  ctx.fillStyle = 'rgba(235, 188, 86, 0.8)';
  ctx.fillRect(cx - 38, cy - 54, 16, 108);
  ctx.fillRect(cx + 22, cy - 54, 16, 108);
  ctx.fillRect(cx - 30, cy - 8, 60, 16);

  // Subtle paint wear scuffs on helipad markings
  for (let i = 0; i < 420; i++) {
    const x = cx + (rng() - 0.5) * 260;
    const y = cy + (rng() - 0.5) * 260;
    ctx.fillStyle = `rgba(36, 48, 60, ${0.18 + rng() * 0.3})`;
    ctx.fillRect(x, y, 2 + rng() * 5, 1 + rng() * 3);
  }

  // Tactical white stencils
  ctx.fillStyle = 'rgba(203, 213, 225, 0.52)';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DECK-04', cx, 56);
  ctx.fillText('HELIPAD · 15M MAX', cx, size - 42);

  // Alignment centerline ticks
  ctx.fillStyle = 'rgba(226, 232, 240, 0.32)';
  for (let x = 44; x < size - 44; x += 28) {
    if (Math.abs(x - cx) < 126) continue;
    ctx.fillRect(x, cy - 2, 16, 4);
  }

  const pair = {
    map: finalizeTexture(colCanvas, true),
    bumpMap: finalizeTexture(bumpCanvas, false),
  };
  cache.set(key, pair);
  return pair;
}

export function getContainerTextures(baseHex: number, code: string): TexturePair {
  const key = `container_${baseHex.toString(16)}_${code}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const w = 256;
  const h = 256;
  const colCanvas = makeCanvas(w, h);
  const bumpCanvas = makeCanvas(w, h);
  if (!colCanvas || !bumpCanvas) {
    const pair = { map: makeDummyTexture(true), bumpMap: makeDummyTexture(false) };
    cache.set(key, pair);
    return pair;
  }

  const ctx = colCanvas.getContext('2d')!;
  const bctx = bumpCanvas.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  const r0 = Math.round(col.r * 255);
  const g0 = Math.round(col.g * 255);
  const b0 = Math.round(col.b * 255);
  const rng = seededRand(baseHex ^ code.length * 91);

  ctx.fillStyle = `rgb(${r0},${g0},${b0})`;
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Vertical corrugated steel ribs
  const ribCount = 16;
  const rw = w / ribCount;
  for (let i = 0; i < ribCount; i++) {
    const x = i * rw;
    const grad = ctx.createLinearGradient(x, 0, x + rw, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.28)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.03)');
    grad.addColorStop(0.82, 'rgba(0,0,0,0.24)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 14, rw, h - 28);

    const bgrad = bctx.createLinearGradient(x, 0, x + rw, 0);
    bgrad.addColorStop(0, '#363636');
    bgrad.addColorStop(0.3, '#e2e2e2');
    bgrad.addColorStop(0.7, '#d0d0d0');
    bgrad.addColorStop(1, '#303030');
    bctx.fillStyle = bgrad;
    bctx.fillRect(x, 14, rw, h - 28);
  }

  // Subtle vertical weathering / rust streaks from top rail
  for (let i = 0; i < 24; i++) {
    const sx = rng() * w;
    const sh = 24 + rng() * 90;
    const rg = ctx.createLinearGradient(sx, 14, sx, 14 + sh);
    rg.addColorStop(0, `rgba(92, 42, 24, ${0.18 + rng() * 0.22})`);
    rg.addColorStop(1, 'rgba(92, 42, 24, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(sx, 14, 2 + rng() * 4, sh);
  }

  // Top and bottom structural frame rails
  ctx.fillStyle = 'rgba(12, 18, 26, 0.56)';
  ctx.fillRect(0, 0, w, 16);
  ctx.fillRect(0, h - 16, w, 16);
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(w - 12, 0, 12, h);

  bctx.fillStyle = '#f0f0f0';
  bctx.fillRect(0, 0, w, 16);
  bctx.fillRect(0, h - 16, w, 16);

  // Subtle bottom grime
  const grime = ctx.createLinearGradient(0, h - 58, 0, h);
  grime.addColorStop(0, 'rgba(8, 12, 18, 0)');
  grime.addColorStop(1, 'rgba(8, 12, 18, 0.42)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h - 58, w, 58);

  // Crisp stencil shipping code
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(code, 26, 62);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.35)';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('MARITIME FREIGHT', 26, 82);
  ctx.fillRect(w - 46, 36, 22, 14);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
  ctx.fillRect(w - 46, 56, 22, 6);

  const pair = {
    map: finalizeTexture(colCanvas, true),
    bumpMap: finalizeTexture(bumpCanvas, false),
  };
  cache.set(key, pair);
  return pair;
}

export function getBarrierTextures(): TexturePair {
  const key = 'barrier';
  const hit = cache.get(key);
  if (hit) return hit;

  const w = 256;
  const h = 128;
  const colCanvas = makeCanvas(w, h);
  const bumpCanvas = makeCanvas(w, h);
  if (!colCanvas || !bumpCanvas) {
    const pair = { map: makeDummyTexture(true), bumpMap: makeDummyTexture(false) };
    cache.set(key, pair);
    return pair;
  }

  const ctx = colCanvas.getContext('2d')!;
  const bctx = bumpCanvas.getContext('2d')!;
  const rng = seededRand(8812);

  // Concrete base gradient (darker grime near deck)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#68737e');
  bg.addColorStop(0.65, '#525d68');
  bg.addColorStop(1, '#323a42');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Concrete mottling & grit speckles
  for (let i = 0; i < 1600; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = 1 + rng() * 3;
    const alpha = 0.04 + rng() * 0.07;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, sz, sz);
    const bv = 95 + Math.floor(rng() * 68);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, sz, sz);
  }

  // Yellow/black diagonal hazard chevron lip along top edge
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, 24);
  ctx.clip();
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, w, 24);
  ctx.strokeStyle = 'rgba(234, 179, 8, 0.85)';
  ctx.lineWidth = 10;
  for (let x = -32; x < w + 32; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 20, 28);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle vertical expansion seam
  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.fillRect(w / 2 - 1, 24, 2, h - 24);
  bctx.fillStyle = '#383838';
  bctx.fillRect(w / 2 - 1, 24, 2, h - 24);

  const pair = {
    map: finalizeTexture(colCanvas, true),
    bumpMap: finalizeTexture(bumpCanvas, false),
  };
  cache.set(key, pair);
  return pair;
}

export function getArmorBumpTexture(): THREE.CanvasTexture {
  if (armorBumpCache) return armorBumpCache;
  const size = 128;
  const canvas = makeCanvas(size, size);
  if (!canvas) {
    armorBumpCache = makeDummyTexture(false);
    return armorBumpCache;
  }

  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, size, size);

  // Ripstop tactical carbon-weave micro-pattern
  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const checker = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = checker ? '#929292' : '#646464';
      ctx.fillRect(x, y, step - 1, step - 1);
      ctx.fillStyle = '#505050';
      ctx.fillRect(x + step - 1, y, 1, step);
      ctx.fillRect(x, y + step - 1, step, 1);
    }
  }
  // Major ripstop reinforcement cross threads
  ctx.strokeStyle = '#a8a8a8';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  armorBumpCache = finalizeTexture(canvas, false, 3, 3);
  return armorBumpCache;
}

export function getPedestalTexture(): THREE.CanvasTexture {
  if (pedestalCache) return pedestalCache;
  const size = 512;
  const canvas = makeCanvas(size, size);
  if (!canvas) {
    pedestalCache = makeDummyTexture(true);
    return pedestalCache;
  }

  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, size / 2);
  grad.addColorStop(0, '#16283a');
  grad.addColorStop(0.55, '#0c1622');
  grad.addColorStop(1, '#08101a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle tactical grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Concentric range rings
  for (const [r, alpha, width] of [
    [64, 0.16, 1.5],
    [122, 0.25, 2],
    [176, 0.18, 1.5],
    [226, 0.36, 3],
  ] as [number, number, number][]) {
    ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Compass degree ticks (5° minor, 15° major)
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 15 === 0;
    const rIn = isMajor ? 200 : 210;
    const rOut = 222;
    ctx.strokeStyle = isMajor ? 'rgba(45, 212, 191, 0.65)' : 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = isMajor ? 2.2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rIn, cy + Math.sin(rad) * rIn);
    ctx.lineTo(cx + Math.cos(rad) * rOut, cy + Math.sin(rad) * rOut);
    ctx.stroke();
  }

  // Cardinal crosshairs
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 210, cy);
  ctx.lineTo(cx + 210, cy);
  ctx.moveTo(cx, cy - 210);
  ctx.lineTo(cx, cy + 210);
  ctx.stroke();

  // Inner hex accent
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const rad = (i * Math.PI) / 3 - Math.PI / 6;
    const hx = cx + Math.cos(rad) * 92;
    const hy = cy + Math.sin(rad) * 92;
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.closePath();
  ctx.stroke();

  pedestalCache = finalizeTexture(canvas, true);
  return pedestalCache;
}

export type SkyDomeMood =
  | SceneMood
  | 'roster'
  | 'general_skyeye'
  | 'general_shadownet'
  | 'general_ironclad'
  | 'general_redvolt';

export function createSkyDomeTexture(mood: SkyDomeMood): THREE.CanvasTexture {
  const hit = skyCache.get(mood);
  if (hit) return hit;

  const canvas = makeCanvas(32, 256);
  if (!canvas) {
    const t = makeDummyTexture(true);
    skyCache.set(mood, t);
    return t;
  }

  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  if (mood === 'general_skyeye') {
    grad.addColorStop(0.0, '#040d1a');
    grad.addColorStop(0.38, '#0c2842');
    grad.addColorStop(0.56, '#14486b');
    grad.addColorStop(0.75, '#091b2e');
    grad.addColorStop(1.0, '#040b14');
  } else if (mood === 'general_shadownet') {
    grad.addColorStop(0.0, '#030d0f');
    grad.addColorStop(0.38, '#08272b');
    grad.addColorStop(0.56, '#0f4240');
    grad.addColorStop(0.75, '#061c1d');
    grad.addColorStop(1.0, '#030a0c');
  } else if (mood === 'general_ironclad') {
    grad.addColorStop(0.0, '#0f0909');
    grad.addColorStop(0.38, '#2b1214');
    grad.addColorStop(0.56, '#4a2216');
    grad.addColorStop(0.75, '#220e0f');
    grad.addColorStop(1.0, '#0c0606');
  } else if (mood === 'general_redvolt') {
    grad.addColorStop(0.0, '#0a0616');
    grad.addColorStop(0.38, '#221040');
    grad.addColorStop(0.56, '#3a1868');
    grad.addColorStop(0.75, '#170b2b');
    grad.addColorStop(1.0, '#070410');
  } else if (mood === 'dusk') {
    grad.addColorStop(0.0, '#07101c');
    grad.addColorStop(0.32, '#12263a');
    grad.addColorStop(0.49, '#2b3d4f');
    grad.addColorStop(0.55, '#4a3b34');
    grad.addColorStop(0.65, '#162738');
    grad.addColorStop(1.0, '#070f18');
  } else if (mood === 'fog') {
    grad.addColorStop(0.0, '#0e1c26');
    grad.addColorStop(0.38, '#1b313f');
    grad.addColorStop(0.54, '#2c4654');
    grad.addColorStop(0.68, '#182b36');
    grad.addColorStop(1.0, '#0c1820');
  } else if (mood === 'night') {
    grad.addColorStop(0.0, '#040810');
    grad.addColorStop(0.4, '#091524');
    grad.addColorStop(0.55, '#12263c');
    grad.addColorStop(0.7, '#091320');
    grad.addColorStop(1.0, '#03060c');
  } else if (mood === 'storm') {
    grad.addColorStop(0.0, '#080a18');
    grad.addColorStop(0.38, '#151832');
    grad.addColorStop(0.55, '#292146');
    grad.addColorStop(0.72, '#111328');
    grad.addColorStop(1.0, '#060712');
  } else {
    grad.addColorStop(0.0, '#070d16');
    grad.addColorStop(0.42, '#0f1d2e');
    grad.addColorStop(0.58, '#162b40');
    grad.addColorStop(1.0, '#060b12');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);

  const tex = finalizeTexture(canvas, true);
  skyCache.set(mood, tex);
  return tex;
}
