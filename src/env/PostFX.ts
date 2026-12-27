import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GraphicsQuality, WeatherPreset } from '../types';

// Threshold is in linear HDR: high by day so only very bright pixels glow.
const BLOOM: Record<WeatherPreset, { strength: number; threshold: number }> = {
  morning: { strength: 0.18, threshold: 2.0 },
  golden: { strength: 0.28, threshold: 1.35 },
  night_rain: { strength: 0.55, threshold: 0.82 },
  fog: { strength: 0.3, threshold: 1.3 },
};

export class PostFX {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private quality: GraphicsQuality = 'high';

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.45, 1.3);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  setQuality(q: GraphicsQuality): void {
    this.quality = q;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      rt.samples = q === 'high' ? 4 : 2;
      rt.dispose();
    }
    this.resize();
  }

  resize(): void {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  render(preset: WeatherPreset): void {
    this.renderer.info.reset();
    if (this.quality === 'low') {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.bloom.strength = BLOOM[preset].strength;
    this.bloom.threshold = BLOOM[preset].threshold;
    this.composer.render();
  }
}
