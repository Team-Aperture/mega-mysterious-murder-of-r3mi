import * as THREE from 'three';
import { Rng } from '../engine/math';
import { mesh } from '../three/geo';
import { drawTexture } from '../three/materials';
import type { Build } from './build';
import { bakeParts, lift, paint, rbox, roundRect, slab, strip } from './kit';
import { CABIN, ROWS, rowX } from './layout';
import { liningUv, WIN_HOLE } from './shell';

/**
 * The cabin windows: a recessed reveal in the lining, a roll-down shade, and a pane that shows
 * the night outside.
 *
 * The pane is one small shader. It draws the apron at night on a virtual backdrop a little
 * behind the glass (so it shifts slightly when the camera moves, as things far away do), and
 * rain on the glass: beads that sit still, and drops that slide down fixed tracks and leave
 * a thin trail. Nothing in it has a sideways component: the rain runs straight down, the
 * lights outside never move. Through two windows a vending machine at the gate is in view,
 * a tiny lit rectangle with one light that blinks.
 */
const PANE_Z = CABIN.wallZ - 0.075;
const SHADE_Z = CABIN.wallZ - 0.068;
const SHADE_H = CABIN.winH + 0.03;
/** Virtual distance of the backdrop behind the pane, and the camera distance it is tuned for. */
const DEPTH = 1.0;
const VIEW = 6.6 - CABIN.wallZ;
/**
 * Windows through which the vending machine is seen, and where the camera stands (x) when it
 * is in the middle of that window. The ranges do not overlap, so it never shows twice.
 */
const VENDING: Record<number, number> = { 11: rowX(11) + 0.05, 13: rowX(13) + 0.45 };
/** Shade positions at the start: 0 = up, 1 = down. */
export const SHADES: Record<number, number> = { 10: 1, 11: 0, 12: 1, 13: 0, 14: 1, 15: 0, 16: 1, 17: 0.52, 18: 1 };

/** The apron at night, as a strip that repeats sideways: sky, a far terminal, light masts, wet ground. */
function panorama(): THREE.CanvasTexture {
  const t = drawTexture(512, 256, (c, w, h) => {
    const hz = h * 0.5;
    const sky = c.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#060b20');
    sky.addColorStop(0.5, '#0b1536');
    sky.addColorStop(0.86, '#1a2550');
    sky.addColorStop(1, '#2a3160');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, hz);
    const ground = c.createLinearGradient(0, hz, 0, h);
    ground.addColorStop(0, '#101832');
    ground.addColorStop(0.35, '#0a1024');
    ground.addColorStop(1, '#050816');
    c.fillStyle = ground;
    c.fillRect(0, hz, w, h - hz);
    const rng = new Rng(3033);
    const tiled = (x: number, fn: (x: number) => void): void => { for (const o of [-w, 0, w]) fn(x + o); };
    // the terminal across the apron: a long low block with a few lit windows
    c.fillStyle = '#070a16';
    c.fillRect(0, hz - 11, w, 11);
    for (let i = 0; i < 8; i++) {
      const x = rng.range(0, w), bw = rng.range(30, 80), bh = rng.range(4, 11);
      tiled(x, (xx) => c.fillRect(xx, hz - 11 - bh, bw, bh));
    }
    for (let i = 0; i < 46; i++) {
      const x = Math.floor(rng.range(0, w / 6)) * 6, y = hz - 3 - Math.floor(rng.range(0, 3)) * 3;
      c.fillStyle = rng.next() < 0.7 ? `rgba(255,214,150,${rng.range(0.25, 0.65).toFixed(2)})` : `rgba(170,200,255,${rng.range(0.25, 0.55).toFixed(2)})`;
      c.fillRect(x, y, 3, 1.6);
    }
    // light masts with their reflections on the wet ground
    const lamp = (x: number, y: number, r: number, col: string, refl: number): void => tiled(x, (xx) => {
      const g = c.createRadialGradient(xx, y, 0, xx, y, r);
      g.addColorStop(0, `rgba(${col},1)`);
      g.addColorStop(0.2, `rgba(${col},0.5)`);
      g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g;
      c.fillRect(xx - r, y - r, r * 2, r * 2);
      c.fillStyle = 'rgba(255,255,255,1)';
      c.fillRect(xx - 1, y - 1, 2, 2);
      if (refl > 0) {
        const rg = c.createLinearGradient(0, hz, 0, hz + refl);
        rg.addColorStop(0, `rgba(${col},0.4)`);
        rg.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = rg;
        for (let k = 0; k < refl; k += 3) c.fillRect(xx - 2 - (k % 2), hz + k, 4 + (k % 4), 2);
      }
    });
    for (let i = 0; i < 6; i++) {
      const x = (i + rng.range(0.2, 0.8)) * (w / 6), top = hz - rng.range(17, 34);
      tiled(x, (xx) => { c.fillStyle = '#04050b'; c.fillRect(xx - 0.75, top, 1.5, hz - top); });
      lamp(x - 2.5, top, rng.range(8, 12), i % 3 === 1 ? '255,196,120' : '232,238,255', rng.range(34, 60));
      if (rng.next() < 0.5) lamp(x + 3, top + 1, rng.range(6, 9), '232,238,255', 0);
    }
    // blue taxiway edge lights, low on the ground
    for (let i = 0; i < 14; i++) {
      const x = rng.range(0, w), y = hz + rng.range(8, 40);
      lamp(x, y, rng.range(3.5, 5), '80,130,255', 0);
    }
    // a faint painted line and puddle shine
    c.fillStyle = 'rgba(210,190,90,0.12)';
    c.fillRect(0, hz + 26, w, 1.5);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = `rgba(120,150,220,${rng.range(0.04, 0.1).toFixed(2)})`;
      const x = rng.range(0, w), y = hz + rng.range(6, 90), l = rng.range(14, 60);
      tiled(x, (xx) => c.fillRect(xx, y, l, 1));
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const VERT = /* glsl */`
attribute vec4 aWin;
varying vec2 vP;
varying vec3 vWorld;
varying vec4 vWin;
void main() {
  vP = position.xy;
  vWin = aWin;
  #ifdef USE_INSTANCING
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  #else
    vec4 w = modelMatrix * vec4(position, 1.0);
  #endif
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
uniform sampler2D uPano;
uniform float uTime;
uniform float uBlink;
uniform vec3 uCabin;
uniform float uDepth;
uniform vec2 uHalf;
varying vec2 vP;
varying vec3 vWorld;
varying vec4 vWin;

float h11(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }

// Drops that sit still, one per cell at most. Returns the offset from the drop's centre in
// units of its radius (xy) and how much of the pixel it covers (z). 'px' = metres per pixel:
// drops smaller than a pixel fade out instead of turning into sparkle.
vec3 beads(vec2 p, float cell, float seed, float density, float rmin, float rmax, float px) {
  vec2 g = p / cell;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 r = h22(id + seed);
  float on = step(1.0 - density, h21(id * 1.37 + seed + 5.0));
  float rad = mix(rmin, rmax, r.x * r.x);
  vec2 c = (h22(id * 2.3 + seed) - 0.5) * (0.94 - 2.0 * rad);
  vec2 d = (f - c) / rad;
  d.y *= 0.84 + 0.1 * step(0.0, d.y);            // heavier below: a drop hangs
  float m = smoothstep(1.0, 0.82, length(d)) * on;
  m *= smoothstep(rad * cell * 1.6, rad * cell * 0.45, px);
  return vec3(d, m);
}

// Drops that slide down a fixed track and leave a thin trail. A track has one x for ever:
// the rain runs straight down.
vec4 runners(vec2 p, float colW, float seed, float t, float px) {
  float gx = p.x / colW;
  float id = floor(gx);
  float r1 = h11(id + seed), r2 = h11(id * 1.7 + seed + 3.0), r3 = h11(id * 2.9 + seed + 11.0);
  float on = step(0.38, r3);
  float x = (fract(gx) - 0.5 - (r1 - 0.5) * 0.5) * colW;
  float span = mix(0.55, 1.0, r2);
  float speed = mix(0.009, 0.022, r1);
  float u = t * speed / span + r2 * 7.0;
  u += 0.11 * sin(6.2832 * u * 3.0 + r3 * 6.0) / 3.0;   // sticks and slips: slower, faster, never back
  float head = (0.5 - fract(u)) * span;
  float dy = p.y - head;
  float rad = mix(0.0028, 0.0042, r3);
  // far away a drop is smaller than a pixel: it is drawn one pixel wide and fainter (a slow glint)
  float rr = max(rad, px * 0.85);
  float near = rad / rr;
  vec2 d = vec2(x / rr, dy / (rr * 1.35));
  d.y *= 1.0 - 0.22 * step(0.0, d.y);             // drawn out upward, into its trail
  float mh = smoothstep(1.0, mix(0.15, 0.82, near), length(d)) * near * near;
  float w = rad * 0.36;
  float ww = max(w, px * 0.6);
  float len = mix(0.07, 0.2, r2);
  float along = clamp(dy / len, 0.0, 1.0);
  float broken = smoothstep(0.15, 0.6, sin(p.y * 1500.0 + id * 31.0) * 0.5 + 0.5 + (0.7 - along * 1.2));
  broken = mix(1.0, broken, smoothstep(0.004, 0.001, px));
  float mt = smoothstep(ww, ww * 0.4, abs(x)) * step(0.0, dy) * (1.0 - along) * broken * (w / ww);
  return vec4(mix(vec2(x / ww, 0.25), d, step(0.001, mh)), mh * on, mt * on);
}

vec3 night(vec2 q, float bias) {
  vec2 uv = vec2(vWin.x + q.x / 1.6, 0.5 + (q.y + 0.07) / 0.8);
  vec3 c = texture2D(uPano, uv, bias).rgb;
  c *= 1.0 + 3.4 * smoothstep(0.4, 1.0, max(c.r, max(c.g, c.b)));
  // the vending machine at the gate: a tiny lit rectangle and one light that blinks
  vec2 m = q - vec2(vWin.y, -0.078);
  vec2 dd = abs(m) - vec2(0.0085, 0.0165);
  float sd = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0);
  float body = smoothstep(0.0011, -0.0005, sd) * vWin.w;
  vec3 face = mix(vec3(0.5, 0.82, 1.0), vec3(0.92, 0.97, 1.0), smoothstep(-0.016, 0.012, m.y));
  face *= 0.7 + 0.3 * step(0.45, fract(m.y * 160.0 + 0.3));
  face *= 1.0 - 0.75 * step(0.0035, m.x) * step(m.y, 0.006);      // the dark panel with the coin slot
  c = mix(c, face * 1.55, body);
  c += vec3(0.3, 0.55, 0.85) * 0.5 * exp(-max(sd, 0.0) * 60.0) * vWin.w * (1.0 - body);
  vec2 lp = m - vec2(0.0056, -0.004);
  float lamp = smoothstep(0.0026, 0.0012, length(lp)) * vWin.w;
  c = mix(c, vec3(1.0, 0.42, 0.1) * (0.12 + 2.4 * uBlink), lamp);
  c += vec3(1.0, 0.42, 0.1) * 0.55 * uBlink * exp(-length(lp) * 190.0) * vWin.w;
  return c;
}

void main() {
  vec3 V = normalize(vWorld - cameraPosition);
  vec2 q = vP + V.xy / max(-V.z, 0.08) * uDepth;
  float px = max(fwidth(vP.x), fwidth(vP.y));
  float seed = vWin.z;

  // three sizes of still drops, two sets of runners
  vec3 b1 = beads(vP, 0.0064, seed, 0.24, 0.14, 0.34, px);
  vec3 b2 = beads(vP + 0.0131, 0.0125, seed + 17.0, 0.3, 0.16, 0.36, px);
  vec3 b3 = beads(vP + 0.0277, 0.0235, seed + 29.0, 0.2, 0.18, 0.33, px);
  vec4 r1 = runners(vP, 0.0185, seed, uTime, px);
  vec4 r2 = runners(vP + vec2(0.0071, 0.0), 0.031, seed + 41.0, uTime * 0.8 + 30.0, px);
  vec2 n = b1.xy;
  float drop = b1.z;
  n = mix(n, b2.xy, step(0.001, b2.z)); drop = max(drop, b2.z);
  n = mix(n, b3.xy, step(0.001, b3.z)); drop = max(drop, b3.z);
  // a runner wipes its track clean: its trail and its head replace what was there
  float trail = max(r1.w, r2.w);
  vec2 tn = r1.w > r2.w ? r1.xy : r2.xy;
  n = mix(n, tn, step(0.001, trail)); drop *= 1.0 - step(0.001, trail);
  float head = max(r1.z, r2.z);
  vec2 hn = r1.z > r2.z ? r1.xy : r2.xy;
  n = mix(n, hn, step(0.001, head)); drop = max(drop * (1.0 - step(0.001, head)), head);

  // the glass is misted with fine rain: through it the night is soft
  vec3 col = night(q, 1.9) * 0.92;
  // every drop is a small lens that shows the night upside down, with a dark rim below
  float l = clamp(length(n), 0.0, 1.0);
  vec3 lens = night(q - n * (0.035 + 0.03 * l), 1.5);
  lens *= 1.12 - 0.55 * smoothstep(0.5, 1.0, l) * (0.6 - 0.4 * n.y);
  col = mix(col, lens, drop);
  // a trail is a strip of clear wet glass: a little sharper and a little brighter
  vec3 wet = night(q - vec2(n.x * 0.004, 0.0), 0.8) * 1.08;
  col = mix(col, wet, trail * (1.0 - step(0.001, head)) * 0.85);
  // the cabin's light catches every drop: a pale rim, brightest on the upper left, and a
  // small crescent; a trail is a thin wet line with one bright edge
  vec2 nd = n / max(length(n), 0.001);
  float rim = smoothstep(0.3, 1.0, l) * (0.35 + 0.65 * max(dot(nd, vec2(-0.62, 0.78)), 0.0));
  vec3 N = normalize(vec3(n, 1.0));
  float spec = pow(max(dot(N, normalize(vec3(-0.55, 0.6, 0.58))), 0.0), 18.0);
  col += uCabin * drop * (0.03 + 0.14 * rim + 0.7 * spec);
  // (seen from across the cabin a trail is thinner than a pixel: it is brightened so the streaks still read)
  float far = smoothstep(0.0015, 0.005, px);
  col += uCabin * trail * (1.0 - step(0.001, head)) * (0.045 + 0.16 * smoothstep(0.1, 0.9, -n.x)) * (1.0 + 5.0 * far);
  // the glass itself: a faint reflection of the lit cabin, darker toward the seal
  float edge = smoothstep(0.0, 0.03, min(uHalf.x - abs(vP.x), uHalf.y - abs(vP.y)));
  col += uCabin * (0.012 + 0.03 * smoothstep(-0.3, 0.22, vP.y + vP.x * 0.35));
  col *= mix(0.5, 1.0, edge);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface Windows {
  setShade(row: number, k: number): void;
  /** `time` in seconds, `blink` 0..1. */
  update(time: number, blink: number): void;
  reset(): void;
}

export function buildWindows(b: Build): Windows {
  const rows: number[] = [];
  for (let n: number = ROWS.first; n <= ROWS.last; n++) rows.push(n);

  /* ---- reveals: a low bezel on the lining and a funnel down to the pane ---- */
  const o2 = roundRect(WIN_HOLE.w + 0.034, WIN_HOLE.h + 0.034, WIN_HOLE.r + 0.017, 8);
  const o1 = roundRect(WIN_HOLE.w + 0.012, WIN_HOLE.h + 0.012, WIN_HOLE.r + 0.006, 8);
  const o0 = roundRect(WIN_HOLE.w - 0.004, WIN_HOLE.h - 0.004, WIN_HOLE.r - 0.002, 8);
  const oi = roundRect(CABIN.winW, CABIN.winH, 0.078, 8);
  for (const n of rows) {
    const cx = rowX(n) + CABIN.winDX, cy = CABIN.winY, z = CABIN.wallZ;
    const at = (o: THREE.Vector2[], dz: number): THREE.Vector3[] => lift(o, (p) => [cx + p.x, cy + p.y, z + dz]);
    // (the reveal is part of the lining: same panel colour, same wash of light)
    const wall = b.shared.liningWall;
    mesh(liningUv(strip(at(o2, 0.0005), at(o1, 0.007))), wall, b.S).castShadow = false;
    mesh(liningUv(strip(at(o1, 0.007), at(o0, 0.004))), wall, b.S).castShadow = false;
    mesh(liningUv(strip(at(o0, 0.004), at(oi, -0.064), true, 80)), wall, b.S).castShadow = false;
    b.mark(`window${n}`, [cx, cy, PANE_Z]);
  }

  /* ---- shades: one instanced plate with a grip ---- */
  const proto = new THREE.Group();
  slab(paint(0xdedcd4, 'matte'), proto, [0, 0, 0], CABIN.winW + 0.04, SHADE_H, 0.004).castShadow = false;
  rbox(paint(0xc2c0b8, 'satin'), proto, [0, -SHADE_H / 2 + 0.008, 0.004], 0.1, 0.012, 0.01, 0.004).castShadow = false;
  // faint ribs, so that a half-open shade reads as a roller blind
  for (let i = 1; i < 5; i++) slab(paint(0xcfcdc5, 'matte'), proto, [0, -SHADE_H / 2 + i * (SHADE_H / 5), 0.0022], CABIN.winW + 0.04, 0.003, 0.001).castShadow = false;
  const shadeParts = bakeParts(proto);
  const shades = shadeParts.map((p) => {
    const im = new THREE.InstancedMesh(p.geometry, p.material, rows.length);
    im.name = 'set.shades';
    im.castShadow = false;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.userData.keep = true;
    b.live.add(im);
    return im;
  });
  const state: Record<number, number> = {};
  const M = new THREE.Matrix4();
  // an open window lets a little of the night in: a faint blue glow on the wall around it
  const glows = rows.map((n) => b.pools.add([rowX(n) + CABIN.winDX, CABIN.winY, CABIN.wallZ + 0.012], 1.25, 1.35, [0, 0, 0]));
  const out = [0, 0, 0];
  const glow = (row: number): void => {
    const i = rows.indexOf(row);
    const open = 1 - (state[row] ?? 1);
    b.rig.chan('outside', out);
    b.pools.set(glows[i], out[0] * open * 0.06, out[1] * open * 0.06, out[2] * open * 0.06);
  };
  const setShade = (row: number, k: number): void => {
    const i = rows.indexOf(row);
    if (i < 0) return;
    const kk = Math.min(1, Math.max(0, k));
    state[row] = kk;
    M.makeTranslation(rowX(row) + CABIN.winDX, CABIN.winY + (1 - kk) * (CABIN.winH + 0.012), SHADE_Z);
    for (const im of shades) { im.setMatrixAt(i, M); im.instanceMatrix.needsUpdate = true; }
    glow(row);
  };
  b.rig.listen(() => { for (const n of rows) glow(n); });

  /* ---- panes ---- */
  const pw = CABIN.winW + 0.03, ph = CABIN.winH + 0.03;
  const geo = new THREE.PlaneGeometry(pw, ph);
  const win = new Float32Array(rows.length * 4);
  rows.forEach((n, i) => {
    const cx = rowX(n) + CABIN.winDX;
    const stand = VENDING[n];
    win[i * 4] = ((n * 0.377) % 1);
    win[i * 4 + 1] = stand === undefined ? 0 : (cx - stand) * (DEPTH / VIEW);
    win[i * 4 + 2] = n * 7.31;
    win[i * 4 + 3] = stand === undefined ? 0 : 1;
  });
  geo.setAttribute('aWin', new THREE.InstancedBufferAttribute(win, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPano: { value: panorama() },
      uTime: { value: 0 },
      uBlink: { value: 0 },
      uCabin: { value: new THREE.Color(0, 0, 0) },
      uDepth: { value: DEPTH },
      uHalf: { value: new THREE.Vector2(pw / 2, ph / 2) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  mat.name = 'set.pane';
  b.followColor(mat.uniforms.uCabin.value as THREE.Color, 'cabin', 0xffffff, 1);
  const panes = new THREE.InstancedMesh(geo, mat, rows.length);
  panes.name = 'set.panes';
  rows.forEach((n, i) => { M.makeTranslation(rowX(n) + CABIN.winDX, CABIN.winY, PANE_Z); panes.setMatrixAt(i, M); });
  panes.castShadow = false;
  panes.receiveShadow = false;
  panes.frustumCulled = false;
  panes.userData.keep = true;
  b.live.add(panes);

  const reset = (): void => { for (const n of rows) setShade(n, SHADES[n] ?? 1); };
  reset();
  return {
    setShade,
    update(time, blink) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uBlink.value = blink;
    },
    reset,
  };
}
