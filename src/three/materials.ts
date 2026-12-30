import * as THREE from 'three';
import { Rng } from '../engine/math';

/**
 * Colours and materials shared by the whole game.
 *
 * The palette of the two robots is canon (sampled from their portraits, see
 * docs/REFERENCE_GUIDE.md); the ochre and amber of ICH follow the KA-III player sprite.
 * Everything is physically based: shells are a satin lacquer under a clear coat, limbs are
 * dark anodised metal, joints are polished black, glass is glass.
 */
export const PAL = {
  // robots (canon)
  shell: 0xe2ddd1,
  shellV: 0xded9d0,
  limb: 0x302d39,
  limbHi: 0x4b4756,
  joint: 0x17141c,
  navy: 0x1f2a44,
  r3Accent: 0x2ecf62,
  r3Eye: 0x5dff9a,
  r3Fluid: 0x45e07a,
  vtAccent: 0xc0322c,
  vtEye: 0xff6f61,
  vtFluid: 0xd8443c,
  // ICH
  coat: 0xb9852c,
  coatDark: 0x8a5f1c,
  hoodIn: 0x0b0a0e,
  strap: 0x2b2420,
  amber: 0xffb22e,
  glove: 0x2a2320,
  boot: 0x1d1917,
  trouser: 0x2f3440,
  hat: 0x6b5236,
  brass: 0xc9952f,
  handle: 0x1f7a4a,
  // T-R0LL1
  alu: 0xb9bec6,
  aluDark: 0x6e737c,
  trollBlue: 0x8fd8ff,
  // cabin
  wall: 0xd9dbe0,
  wallShade: 0xb5b9c2,
  seat: 0x27407a,
  seatDark: 0x1b2c57,
  leather: 0x2a2f3c,
  carpet: 0x1a2238,
  trim: 0x9aa0aa,
  bin: 0xe4e6ea,
  signGreen: 0x3dff8a,
  signAmber: 0xffb648,
  night: 0x0a1230,
} as const;

const cache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) { m = make(); m.name = key; cache.set(key, m); }
  return m;
}

/* ------------------------------------------------------------------ procedural textures */

const texCache = new Map<string, THREE.CanvasTexture>();

function canvasTex(key: string, size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, colour = false): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

/** Soft cloudy noise in a grey range (lo..hi, 0..255), tileable. Used for roughness and wear. */
function cloud(ctx: CanvasRenderingContext2D, s: number, seed: number, lo: number, hi: number, scratches = 0): void {
  const rng = new Rng(seed);
  const img = ctx.createImageData(s, s);
  // value noise, 3 octaves, wrapped
  const grids = [8, 16, 48].map((n) => ({ n, v: Array.from({ length: n * n }, () => rng.next()) }));
  const at = (g: { n: number; v: number[] }, x: number, y: number): number => {
    const fx = (x / s) * g.n, fy = (y / s) * g.n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const i = (xx: number, yy: number) => g.v[((yy + g.n) % g.n) * g.n + ((xx + g.n) % g.n)];
    const a = i(x0, y0) + (i(x0 + 1, y0) - i(x0, y0)) * sx;
    const b = i(x0, y0 + 1) + (i(x0 + 1, y0 + 1) - i(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const v = at(grids[0], x, y) * 0.5 + at(grids[1], x, y) * 0.3 + at(grids[2], x, y) * 0.2;
    const g = Math.round(lo + (hi - lo) * v);
    const i = (y * s + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // fine scratches
  ctx.lineCap = 'round';
  for (let i = 0; i < scratches; i++) {
    const x = rng.range(0, s), y = rng.range(0, s), a = rng.range(0, Math.PI), l = rng.range(4, 26);
    ctx.strokeStyle = `rgba(${rng.next() < 0.5 ? '255,255,255' : '0,0,0'},${rng.range(0.05, 0.22).toFixed(2)})`;
    ctx.lineWidth = rng.range(0.4, 1.1);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}

/** Roughness variation for lacquered shells (subtle; `worn` adds scratches). */
export function wearTexture(worn = false): THREE.CanvasTexture {
  return canvasTex(worn ? 'wear.worn' : 'wear.clean', 256, (c, s) => cloud(c, s, worn ? 77 : 31, worn ? 120 : 150, worn ? 235 : 215, worn ? 260 : 40));
}

/** A woven fabric pattern (colour map, tileable). */
export function fabricTexture(base: number, accent: number, key: string): THREE.CanvasTexture {
  return canvasTex(`fabric.${key}`, 128, (c, s) => {
    const b = new THREE.Color(base), a = new THREE.Color(accent);
    c.fillStyle = `#${b.getHexString()}`;
    c.fillRect(0, 0, s, s);
    const rng = new Rng(base ^ accent);
    // weave: short horizontal and vertical dashes
    for (let y = 0; y < s; y += 4) for (let x = 0; x < s; x += 4) {
      const k = rng.range(-0.06, 0.06);
      const col = b.clone().offsetHSL(0, 0, k);
      c.fillStyle = `#${col.getHexString()}`;
      if (((x + y) / 4) % 2 === 0) c.fillRect(x, y + 1, 4, 2); else c.fillRect(x + 1, y, 2, 4);
    }
    // sparse accent flecks
    c.fillStyle = `#${a.getHexString()}`;
    for (let i = 0; i < 46; i++) c.fillRect(Math.floor(rng.range(0, s / 4)) * 4, Math.floor(rng.range(0, s / 4)) * 4, 2, 2);
  }, true);
}

/* ------------------------------------------------------------------ materials */

/** Lacquered robot shell: satin base under a clear coat. */
export function shell(color: number = PAL.shell, worn = false): THREE.MeshPhysicalMaterial {
  return cached(`shell.${color.toString(16)}.${worn ? 'w' : 'c'}`, () => new THREE.MeshPhysicalMaterial({
    color, roughness: worn ? 0.62 : 0.5, metalness: 0.02,
    roughnessMap: wearTexture(worn),
    clearcoat: worn ? 0.35 : 0.6, clearcoatRoughness: worn ? 0.38 : 0.22,
    envMapIntensity: 1,
  }));
}

/** Dark anodised limb metal. */
export function graphite(color: number = PAL.limb): THREE.MeshStandardMaterial {
  return cached(`graphite.${color.toString(16)}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.44, metalness: 0.55, envMapIntensity: 1.2 }));
}

/** Polished black joint discs and caps. */
export function joint(): THREE.MeshStandardMaterial {
  return cached('joint', () => new THREE.MeshStandardMaterial({ color: PAL.joint, roughness: 0.28, metalness: 0.85, envMapIntensity: 1.3 }));
}

export function rubber(color = 0x121116): THREE.MeshStandardMaterial {
  return cached(`rubber.${color.toString(16)}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.05 }));
}

export function metal(color: number, roughness = 0.35): THREE.MeshStandardMaterial {
  return cached(`metal.${color.toString(16)}.${roughness}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness: 1, envMapIntensity: 1.2 }));
}

export function plastic(color: number, roughness = 0.6): THREE.MeshStandardMaterial {
  return cached(`plastic.${color.toString(16)}.${roughness}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }));
}

/** Cloth with a woven texture (seats, coat, carpet). `repeat` is tiles per metre of UV. */
export function cloth(color: number, accent: number, key: string, roughness = 0.92): THREE.MeshStandardMaterial {
  return cached(`cloth.${key}`, () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: fabricTexture(color, accent, key), roughness, metalness: 0 }));
}

/** Thin clear glass: mostly reflection, a little tint. Cheap (no transmission pass). */
export function glass(tint = 0xdff6ff, opacity = 0.22): THREE.MeshPhysicalMaterial {
  return cached(`glass.${tint.toString(16)}.${opacity}`, () => new THREE.MeshPhysicalMaterial({
    color: tint, roughness: 0.04, metalness: 0, transparent: true, opacity, depthWrite: false,
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.9, side: THREE.DoubleSide,
  }));
}

/**
 * A light-emitting surface. Not cached: callers animate `emissiveIntensity` (LEDs dim, signs
 * switch). Intensities above 1 bloom.
 */
export function glow(color: number, intensity = 2.5, base = 0x050505): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0 });
}

/** An unlit colour (sign faces, screens drawn on a canvas). */
export function unlit(color: number, map?: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, map });
}

/** Text or drawings on a canvas, as a texture (labels, signs, screens, paper). */
export function drawTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
