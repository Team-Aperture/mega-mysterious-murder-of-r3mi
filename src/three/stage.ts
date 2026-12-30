import * as THREE from 'three';
import {
  BloomEffect, DepthOfFieldEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset,
  ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';
import { buildEnvironment } from './env';

/**
 * The renderer: WebGL2 through three.js, physically based materials, one image-based light
 * (a small procedural studio that is rendered once), soft shadows, and a post-processing chain
 * (bloom for everything that glows, depth of field for the miniature look, vignette, filmic
 * tone mapping).
 *
 * Three quality tiers keep it playable on phones. `auto` starts from a guess and steps down
 * when frames get slow; it never steps up by itself.
 */
export type Quality = 'low' | 'mid' | 'high';
export type QualitySetting = Quality | 'auto';

export interface Tier {
  /** Upper bound for the device pixel ratio. */
  dpr: number;
  /** Shadow map size; 0 = no shadow maps (characters get blob shadows). */
  shadows: number;
  /** MSAA samples in the composer (0 = SMAA instead). */
  msaa: number;
  bloomScale: number;
  dof: boolean;
  /** Small coloured point lights on eyes and lamps. */
  glowLights: boolean;
}

export const TIERS: Record<Quality, Tier> = {
  low: { dpr: 1, shadows: 0, msaa: 0, bloomScale: 0.35, dof: false, glowLights: false },
  mid: { dpr: 1.5, shadows: 1024, msaa: 2, bloomScale: 0.5, dof: false, glowLights: true },
  high: { dpr: 2, shadows: 2048, msaa: 4, bloomScale: 0.5, dof: true, glowLights: true },
};
const ORDER: Quality[] = ['low', 'mid', 'high'];

export function guessQuality(): Quality {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (coarse) return cores >= 8 ? 'mid' : 'low';
  return cores >= 6 ? 'high' : 'mid';
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 150);
  readonly canvas: HTMLCanvasElement;
  /** World point the depth of field keeps sharp. */
  readonly focus = new THREE.Vector3(0, 1.1, 0);
  /** 0 = no blur, 1 = full miniature blur. Shots set this. */
  dofAmount = 1;
  quality: Quality;
  tier: Tier;
  width = 1;
  height = 1;
  /** Called after the tier changed (the set rebuilds shadows and lights). */
  onQuality: ((t: Tier) => void) | null = null;

  private composer!: EffectComposer;
  private bloom!: BloomEffect;
  private dof: DepthOfFieldEffect | null = null;
  private vignette!: VignetteEffect;
  private auto: boolean;
  private slow = 0;
  private frames = 0;
  private lastDrop = 0;
  private clock = 0;

  constructor(readonly host: HTMLElement, setting: QualitySetting = 'auto') {
    this.auto = setting === 'auto';
    this.quality = setting === 'auto' ? guessQuality() : setting;
    this.tier = TIERS[this.quality];
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'stage3d';
    host.appendChild(this.canvas);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // the composer tone-maps
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x04050a);
    this.scene.environment = buildEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.55;
    this.buildComposer();
    this.resize();
    addEventListener('resize', this.resize);
    addEventListener('orientationchange', this.resize);
  }

  get exposure(): number { return this.renderer.toneMappingExposure; }
  set exposure(v: number) { this.renderer.toneMappingExposure = v; }
  get bloomIntensity(): number { return this.bloom.intensity; }
  set bloomIntensity(v: number) { this.bloom.intensity = v; }
  get vignetteDarkness(): number { return this.vignette.darkness; }
  set vignetteDarkness(v: number) { this.vignette.darkness = v; }

  private buildComposer(): void {
    const t = this.tier;
    this.renderer.shadowMap.enabled = t.shadows > 0;
    this.composer?.dispose();
    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: t.msaa });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.3, intensity: 0.62, radius: 0.7, levels: 6, resolutionScale: t.bloomScale });
    this.vignette = new VignetteEffect({ offset: 0.28, darkness: 0.62 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.dof = null;
    if (t.dof) {
      this.dof = new DepthOfFieldEffect(this.camera, { worldFocusRange: 3.2, bokehScale: 3.2, resolutionScale: 0.5 });
      this.dof.target = this.focus;
      // depth of field first, on its own pass: bloom then also blooms the blurred highlights
      this.composer.addPass(new EffectPass(this.camera, this.dof));
    }
    const fx = t.msaa > 0 ? [this.bloom, this.vignette, tone] : [this.bloom, this.vignette, tone, new SMAAEffect({ preset: SMAAPreset.MEDIUM })];
    this.composer.addPass(new EffectPass(this.camera, ...fx));
  }

  setQuality(setting: QualitySetting): void {
    this.auto = setting === 'auto';
    const q = setting === 'auto' ? guessQuality() : setting;
    if (q === this.quality) return;
    this.applyQuality(q);
  }

  private applyQuality(q: Quality): void {
    this.quality = q;
    this.tier = TIERS[q];
    this.buildComposer();
    this.resize();
    this.onQuality?.(this.tier);
  }

  readonly resize = (): void => {
    const w = Math.max(1, this.host.clientWidth || innerWidth);
    const h = Math.max(1, this.host.clientHeight || innerHeight);
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.tier.dpr));
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  /** Renders one frame. `dt` is real time, used for the adaptive quality only. */
  render(dt: number): void {
    if (this.dof) {
      this.dof.bokehScale = 3.2 * this.dofAmount;
    }
    this.composer.render(dt);
    this.clock += dt;
    if (!this.auto || this.quality === 'low' || document.hidden) return;
    // step down one tier when most of the last 90 frames took longer than ~30 ms
    this.frames++;
    if (dt > 0.03) this.slow++;
    if (this.frames >= 90) {
      if (this.slow > 60 && this.clock - this.lastDrop > 4) {
        this.lastDrop = this.clock;
        this.applyQuality(ORDER[ORDER.indexOf(this.quality) - 1]);
      }
      this.frames = 0;
      this.slow = 0;
    }
  }

  /** Projects a world point to CSS pixels (and tells whether it is in front of the camera). */
  project(p: THREE.Vector3, out = { x: 0, y: 0, visible: true }): { x: number; y: number; visible: boolean } {
    const v = TMP.copy(p).project(this.camera);
    out.x = (v.x * 0.5 + 0.5) * this.width;
    out.y = (-v.y * 0.5 + 0.5) * this.height;
    out.visible = v.z > -1 && v.z < 1;
    return out;
  }

  dispose(): void {
    removeEventListener('resize', this.resize);
    removeEventListener('orientationchange', this.resize);
    this.composer.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

const TMP = new THREE.Vector3();
