import * as THREE from 'three';
import type { BusStopDef, DistrictType } from '../types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface AsphaltTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

export interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

/** Converts a grayscale height canvas into a tileable tangent-space normal map. */
function heightToNormal(src: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const { width: w, height: h } = src;
  const input = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const at = (x: number, y: number) => input[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Darkens recesses (values below mid grey) for an ambient occlusion map. */
function heightToAO(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d')!;
  const img = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 255 - Math.max(0, 128 - img.data[i]) * 1.6;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export interface StoneMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

/** Speckled stone with recessed joints every \`joint\` pixels. */
export function createStoneMaps(base: number, joint: number): StoneMaps {
  const size = 256;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return [c, c.getContext('2d')!] as const;
  };
  const [albedo, a] = make();
  const [height, h] = make();
  const [rough, r] = make();
  a.fillStyle = `rgb(${base},${base - 3},${base - 8})`;
  h.fillStyle = '#808080';
  r.fillStyle = '#e8e8e8';
  for (const g of [a, h, r]) g.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(base - 40 + Math.random() * 80);
    a.fillStyle = `rgba(${v},${v},${v},0.45)`;
    a.fillRect(x, y, 2, 2);
    h.fillStyle = v > base ? '#8c8c8c' : '#747474';
    h.fillRect(x, y, 2, 2);
  }
  a.fillStyle = 'rgba(40,38,34,0.6)';
  h.fillStyle = '#303030';
  for (let p = 0; p < size; p += joint) {
    for (const g of [a, h]) {
      g.fillRect(p, 0, 2, size);
      g.fillRect(0, p, size, 2);
    }
  }
  const tex = (c: HTMLCanvasElement, srgb = false) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(albedo, true), normalMap: tex(heightToNormal(height, 2), false), roughnessMap: tex(rough), aoMap: tex(heightToAO(height)) };
}

/** Mostly white paint with scuffed patches, multiplied over the marking colour. */
export function createWornPaintTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(70,70,72,${0.15 + Math.random() * 0.4})`;
    g.fillRect(2 + Math.random() * 124, 2 + Math.random() * 124, 1 + Math.random() * 4, 1 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ProceduralTextures {
  readonly asphalt: AsphaltTextureSet;
  readonly sidewalk: THREE.CanvasTexture;
  readonly waterBump: THREE.CanvasTexture;
  readonly manholeMap: THREE.CanvasTexture;
  readonly drainGrateMap: THREE.CanvasTexture;
  readonly seatFabricMap: THREE.CanvasTexture;
  readonly facades: Record<'historic' | 'waterfront' | 'urban' | 'modern' | 'asian', FacadeTextureSet>;
  private readonly stopBoardCache = new Map<string, THREE.CanvasTexture>();
  private readonly gantrySignCache = new Map<string, THREE.CanvasTexture>();

  constructor() {
    this.asphalt = this.createAsphaltTextures();
    this.sidewalk = this.createSidewalkTexture();
    this.waterBump = this.createWaterBumpTexture();
    this.manholeMap = this.createManholeTexture();
    this.drainGrateMap = this.createDrainGrateTexture();
    this.seatFabricMap = this.createSeatFabricTexture();
    this.facades = {
      historic: this.createFacadeTexture('historic', 101),
      waterfront: this.createFacadeTexture('waterfront', 202),
      urban: this.createFacadeTexture('urban', 303),
      modern: this.createFacadeTexture('modern', 404),
      asian: this.createFacadeTexture('asian', 505),
    };
  }

  private createManholeTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = '#2d3238';
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4e5660';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#1b1f24';
    ctx.lineWidth = 2;
    for (let r = 18; r <= 44; r += 12) {
      ctx.beginPath();
      ctx.arc(64, 64, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#6c7580';
    ctx.font = 'bold 16px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('İSKİ', 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private createDrainGrateTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(64, 128);
    ctx.fillStyle = '#25292e';
    ctx.fillRect(0, 0, 64, 128);
    ctx.strokeStyle = '#555d66';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 60, 124);
    ctx.fillStyle = '#0d0f12';
    for (let y = 12; y < 116; y += 14) {
      ctx.fillRect(10, y, 44, 7);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private createSeatFabricTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#1b497a';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      for (let x = 0; x < 128; x += 16) {
        const idx = (x / 16 + y / 16) % 3;
        ctx.fillStyle = idx === 0 ? '#c92a37' : idx === 1 ? '#5c728a' : '#265c96';
        ctx.fillRect(x + 2, y + 2, 10, 6);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 4, y + 10, 8, 3);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  private createAsphaltTextures(): AsphaltTextureSet {
    const size = 512;
    const [cMap, ctx] = makeCanvas(size, size);
    const [cRough, rCtx] = makeCanvas(size, size);
    const [cBump, bCtx] = makeCanvas(size, size);
    const rng = seededRandom(42);

    ctx.fillStyle = '#363c44';
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Subtle longitudinal tire tracks (slightly darker and smoother — catches wet rain glints)
    for (const tx of [128, 384]) {
      const grad = ctx.createLinearGradient(tx - 68, 0, tx + 68, 0);
      grad.addColorStop(0, 'rgba(18,22,26,0)');
      grad.addColorStop(0.5, 'rgba(18,22,26,0.24)');
      grad.addColorStop(1, 'rgba(18,22,26,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tx - 68, 0, 136, size);

      const rGrad = rCtx.createLinearGradient(tx - 68, 0, tx + 68, 0);
      rGrad.addColorStop(0, 'rgba(110,110,110,0)');
      rGrad.addColorStop(0.5, 'rgba(92,92,92,0.52)');
      rGrad.addColorStop(1, 'rgba(110,110,110,0)');
      rCtx.fillStyle = rGrad;
      rCtx.fillRect(tx - 68, 0, 136, size);
    }

    // Fine stone aggregate + roughness variation
    for (let i = 0; i < 20000; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const v = 38 + Math.floor(rng() * 40);
      const alpha = 0.25 + rng() * 0.35;
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},${alpha})`;
      const s = rng() > 0.85 ? 2 : 1;
      ctx.fillRect(x, y, s, s);

      const bv = 86 + Math.floor(rng() * 88);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, s, s);

      if (i % 5 === 0) {
        const rv = 175 + Math.floor(rng() * 72);
        rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.4)`;
        rCtx.fillRect(x, y, 2, 2);
      }
    }

    // Subtle puddle patches (smoother roughness in Night Rain!)
    for (let p = 0; p < 5; p++) {
      const px = rng() * size;
      const py = rng() * size;
      const pr = 34 + rng() * 58;
      const pGrad = rCtx.createRadialGradient(px, py, 4, px, py, pr);
      pGrad.addColorStop(0, 'rgba(38,38,38,0.65)');
      pGrad.addColorStop(1, 'rgba(38,38,38,0)');
      rCtx.fillStyle = pGrad;
      rCtx.beginPath();
      rCtx.arc(px, py, pr, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Patched bitumen crack line
    ctx.strokeStyle = 'rgba(18,20,24,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 178);
    for (let x = 24; x <= size; x += 24) {
      ctx.lineTo(x, 178 + (rng() - 0.5) * 18);
    }
    ctx.stroke();

    // Tar-sealed cracks: dark, recessed and glossier than the aggregate
    for (let c = 0; c < 6; c++) {
      let x = rng() * size;
      let y = rng() * size;
      const path = new Path2D();
      path.moveTo(x, y);
      for (let step = 0; step < 9; step++) {
        x += (rng() - 0.5) * 34;
        y += 8 + rng() * 16;
        path.lineTo(x, y);
      }
      for (const [g, color, width] of [[ctx, 'rgba(12,13,15,0.7)', 2.2], [rCtx, '#6a6a6a', 3], [bCtx, '#303030', 2.5]] as const) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke(path);
      }
    }

    const makeTex = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    return {
      map: makeTex(cMap, true),
      roughnessMap: makeTex(cRough, false),
      normalMap: makeTex(heightToNormal(cBump, 2.2), false),
      aoMap: makeTex(heightToAO(cBump), false),
    };
  }

  private createSidewalkTexture(): THREE.CanvasTexture {
    const size = 256;
    const [c, ctx] = makeCanvas(size, size);
    const rng = seededRandom(77);
    ctx.fillStyle = '#8b867e';
    ctx.fillRect(0, 0, size, size);
    const tile = 32;
    for (let y = 0; y < size; y += tile) {
      for (let x = 0; x < size; x += tile) {
        const shade = 152 + Math.floor((rng() - 0.5) * 24);
        ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
        ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
        // Subtle tactile paving groove highlight
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x + 2, y + 2, tile - 4, 2);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  private createWaterBumpTexture(): THREE.CanvasTexture {
    const size = 256;
    const [c, ctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const w =
          Math.sin(u * 4 + v * 2) * 0.34 +
          Math.sin(u * 9 - v * 6) * 0.25 +
          Math.cos(u * 3 + v * 11) * 0.22 +
          Math.sin(u * 15 + v * 13) * 0.19;
        const val = Math.floor(128 + w * 96);
        const i = (y * size + x) * 4;
        img.data[i] = val;
        img.data[i + 1] = val;
        img.data[i + 2] = val;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(36, 36);
    return t;
  }

  private createFacadeTexture(
    kind: 'historic' | 'waterfront' | 'urban' | 'modern' | 'asian',
    seed: number,
  ): FacadeTextureSet {
    const w = 256;
    const h = 512;
    const [c, ctx] = makeCanvas(w, h);
    const [e, eCtx] = makeCanvas(w, h);
    const rng = seededRandom(seed);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, w, h);

    const palettes: Record<typeof kind, { wall: string; trim: string; glass: string; shop: string; litProb: number }> = {
      historic: { wall: '#d6c1a2', trim: '#8a725c', glass: '#25323d', shop: '#4d3b2c', litProb: 0.45 },
      waterfront: { wall: '#e5dfd3', trim: '#989083', glass: '#2a4152', shop: '#3e4750', litProb: 0.5 },
      urban: { wall: '#cec8be', trim: '#78746d', glass: '#263746', shop: '#3d3935', litProb: 0.48 },
      modern: { wall: '#2e4154', trim: '#6f879e', glass: '#4b7699', shop: '#1b2834', litProb: 0.62 },
      asian: { wall: '#e0d5c3', trim: '#8b8074', glass: '#2b3e4c', shop: '#443e38', litProb: 0.42 },
    };

    const p = palettes[kind];
    ctx.fillStyle = p.wall;
    ctx.fillRect(0, 0, w, h);

    const floors = kind === 'modern' ? 12 : 7;
    const cols = kind === 'modern' ? 6 : 4;
    const floorH = h / floors;
    const colW = w / cols;

    // Ground storefront band
    ctx.fillStyle = p.shop;
    ctx.fillRect(0, h - floorH, w, floorH);

    for (let f = 0; f < floors; f++) {
      const y = f * floorH;
      ctx.fillStyle = p.trim;
      ctx.fillRect(0, y, w, kind === 'modern' ? 2 : 4);

      if (f === floors - 1) {
        for (let col = 0; col < cols; col++) {
          const x = col * colW + 6;
          ctx.fillStyle = '#2d3f4d';
          ctx.fillRect(x, y + 10, colW - 12, floorH - 14);
          // Balanced warm shopfront emissive (prevents blown-out white UnrealBloomPass glare)
          if (rng() < 0.65) {
            eCtx.fillStyle = rng() > 0.35 ? '#c48f4d' : '#a8875a';
            eCtx.fillRect(x + 2, y + 12, colW - 16, floorH - 18);
            eCtx.fillStyle = '#000000';
            eCtx.fillRect(x + (colW - 12) * 0.5 - 1, y + 12, 2, floorH - 18);
          }
        }
        continue;
      }

      for (let col = 0; col < cols; col++) {
        const wx = col * colW + (kind === 'modern' ? 4 : 11);
        const ww = colW - (kind === 'modern' ? 8 : 22);
        const wy = y + (kind === 'modern' ? 6 : 12);
        const wh = floorH - (kind === 'modern' ? 10 : 20);

        if (kind !== 'modern') {
          ctx.fillStyle = p.trim;
          ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        }
        ctx.fillStyle = p.glass;
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle window mullion & sky sheen
        ctx.fillStyle = 'rgba(185,220,248,0.18)';
        ctx.fillRect(wx + 2, wy + 2, ww * 0.38, wh - 4);
        if (kind !== 'modern') {
          ctx.fillStyle = 'rgba(20,26,32,0.45)';
          ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
        }

        if (rng() < p.litProb) {
          const warm = rng();
          eCtx.fillStyle =
            kind === 'modern'
              ? warm > 0.45 ? '#c7e3ff' : '#ffe0a3'
              : warm > 0.25 ? '#ffd082' : '#fff0c8';
          eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
        }
      }
    }

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;

    const emissiveMap = new THREE.CanvasTexture(e);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.wrapT = THREE.RepeatWrapping;

    return { map, emissiveMap };
  }

  getStopBoardTexture(stop: BusStopDef): THREE.CanvasTexture {
    const cached = this.stopBoardCache.get(stop.id);
    if (cached) return cached;

    const [c, ctx] = makeCanvas(512, 256);
    ctx.fillStyle = '#141f2b';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#d62839';
    ctx.fillRect(0, 0, 512, 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px "Space Grotesk", sans-serif';
    ctx.fillText('D', 24, 40);
    ctx.font = 'bold 26px "Space Grotesk", sans-serif';
    ctx.fillText(stop.name.toUpperCase(), 66, 38);

    ctx.fillStyle = '#9aa8b8';
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText(`${stop.districtLabel.toUpperCase()}  •  İETT DURAK`, 24, 88);

    let bx = 24;
    for (const r of stop.routes) {
      ctx.fillStyle = '#f4be17';
      ctx.fillRect(bx, 116, 92, 46);
      ctx.fillStyle = '#101418';
      ctx.font = 'bold 28px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(r, bx + 46, 148);
      ctx.textAlign = 'left';
      bx += 108;
    }

    ctx.fillStyle = '#d8e0e8';
    ctx.font = '500 20px "IBM Plex Mono", monospace';
    ctx.fillText('İSTANBULKART İLE BİNİŞ', 24, 212);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.stopBoardCache.set(stop.id, t);
    return t;
  }

  getGantrySignTexture(title: string, subtitle: string, bg: '#155c3c' | '#154d8a' = '#155c3c'): THREE.CanvasTexture {
    const key = `${bg}:${title}:${subtitle}`;
    const cached = this.gantrySignCache.get(key);
    if (cached) return cached;

    const [c, ctx] = makeCanvas(512, 160);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 140);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 76);
    ctx.fillStyle = '#f4be17';
    ctx.font = '600 27px "IBM Plex Mono", monospace';
    ctx.fillText(subtitle, 256, 124);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.gantrySignCache.set(key, t);
    return t;
  }

  getFacadeForDistrict(d: DistrictType): FacadeTextureSet {
    if (d === 'historic') return this.facades.historic;
    if (d === 'waterfront') return this.facades.waterfront;
    if (d === 'modern') return this.facades.modern;
    if (d === 'asian') return this.facades.asian;
    return this.facades.urban;
  }

  dispose(): void {
    this.asphalt.map.dispose();
    this.asphalt.roughnessMap.dispose();
    this.asphalt.aoMap.dispose();
    this.asphalt.normalMap.dispose();
    this.sidewalk.dispose();
    this.waterBump.dispose();
    this.manholeMap.dispose();
    this.drainGrateMap.dispose();
    this.seatFabricMap.dispose();
    Object.values(this.facades).forEach((f) => {
      f.map.dispose();
      f.emissiveMap.dispose();
    });
    this.stopBoardCache.forEach((t) => t.dispose());
    this.gantrySignCache.forEach((t) => t.dispose());
  }
}

export function createLicensePlateTexture(plate: string, fleetNo: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#154d9a';
  ctx.fillRect(0, 0, 34, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TR', 17, 46);
  ctx.fillStyle = '#111418';
  ctx.font = 'bold 34px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(plate, 144, 42);
  ctx.strokeStyle = '#111418';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  void fleetNo;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createRearRouteTexture(code: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(160, 80);
  ctx.fillStyle = '#090a0c';
  ctx.fillRect(0, 0, 160, 80);
  ctx.fillStyle = '#ff9f1c';
  ctx.font = 'bold 52px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 80, 42);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSeatFabricTextureDirect(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#1b497a';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    for (let x = 0; x < 128; x += 16) {
      const idx = (x / 16 + y / 16) % 3;
      ctx.fillStyle = idx === 0 ? '#c92a37' : idx === 1 ? '#5c728a' : '#265c96';
      ctx.fillRect(x + 2, y + 2, 10, 6);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createGlowSpriteTexture(innerRgba = 'rgba(255,245,210,0.9)', midRgba = 'rgba(255,210,120,0.28)'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.35, midRgba);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFleetDecalTexture(fleetNo: string, isRed: boolean): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 80);
  ctx.clearRect(0, 0, 256, 80);
  ctx.fillStyle = isRed ? '#ffffff' : '#12151a';
  ctx.font = 'bold 42px "Space Grotesk", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('İETT', 14, 42);
  ctx.fillStyle = isRed ? 'rgba(255,255,255,0.88)' : '#252a32';
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillText(fleetNo, 128, 44);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createLedMatrixTexture(code: string, destination: string): THREE.CanvasTexture {
  const cols = 160;
  const rows = 30;
  const pitch = 4;

  // Draw the message at LED resolution, then light one round diode per covered cell
  const [mask, m] = makeCanvas(cols, rows);
  m.fillStyle = '#fff';
  m.textBaseline = 'middle';
  m.font = 'bold 19px "IBM Plex Mono", monospace';
  m.fillText(code, 3, 16, 36);
  m.font = 'bold 15px "IBM Plex Mono", monospace';
  m.fillText(destination.toLocaleUpperCase('tr-TR'), 45, 16, cols - 48);
  const lit = m.getImageData(0, 0, mask.width, mask.height).data;

  const [c, ctx] = makeCanvas(cols * pitch, rows * pitch);
  ctx.fillStyle = '#060708';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const on = lit[(y * cols + x) * 4 + 3] > 100;
      ctx.fillStyle = on ? '#ffac26' : '#17140f';
      ctx.beginPath();
      ctx.arc(x * pitch + 2, y * pitch + 2, on ? 1.8 : 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
