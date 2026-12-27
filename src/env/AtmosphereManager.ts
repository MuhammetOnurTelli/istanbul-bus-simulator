import * as THREE from 'three';
import type { WeatherPreset } from '../types';

export interface AtmosphereConfig {
  label: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  waterColor: number;
  waterRoughness: number;
  asphaltRoughness: number;
  asphaltMetalness: number;
  nightFactor: number;
  rainActive: boolean;
  autoHeadlights: boolean;
  autoWipers: boolean;
  bridgeLedColor: number;
}

export const WEATHER_PRESETS: Record<WeatherPreset, AtmosphereConfig> = {
  morning: {
    label: 'Morning Rush',
    skyHex: 0x8cb8e0,
    fogHex: 0xaac6dc,
    fogDensity: 0.0005,
    sunColor: 0xfff3de,
    sunIntensity: 2.25,
    sunPos: [380, 320, 210],
    hemiSky: 0x9cc7f0,
    hemiGround: 0x4c524a,
    hemiIntensity: 0.96,
    exposure: 1.06,
    waterColor: 0x1a5d85,
    waterRoughness: 0.2,
    asphaltRoughness: 0.88,
    asphaltMetalness: 0.06,
    nightFactor: 0.0,
    rainActive: false,
    autoHeadlights: false,
    autoWipers: false,
    bridgeLedColor: 0x98d8ff,
  },
  golden: {
    label: 'Golden Hour',
    skyHex: 0xd98f5c,
    fogHex: 0xdba06e,
    fogDensity: 0.00058,
    sunColor: 0xffb36b,
    sunIntensity: 2.45,
    sunPos: [-480, 130, -240],
    hemiSky: 0xffcca3,
    hemiGround: 0x4c3f34,
    hemiIntensity: 0.82,
    exposure: 1.08,
    waterColor: 0x204d69,
    waterRoughness: 0.14,
    asphaltRoughness: 0.82,
    asphaltMetalness: 0.08,
    nightFactor: 0.26,
    rainActive: false,
    autoHeadlights: true,
    autoWipers: false,
    bridgeLedColor: 0xffb35c,
  },
  night_rain: {
    label: 'Night Rain',
    skyHex: 0x0b1320,
    fogHex: 0x0e1828,
    fogDensity: 0.0009,
    sunColor: 0x769fd1,
    sunIntensity: 0.6,
    sunPos: [200, 340, -180],
    hemiSky: 0x274066,
    hemiGround: 0x141920,
    hemiIntensity: 0.62,
    exposure: 1.18,
    waterColor: 0x0c2133,
    waterRoughness: 0.08,
    asphaltRoughness: 0.2,
    asphaltMetalness: 0.56,
    nightFactor: 1.0,
    rainActive: true,
    autoHeadlights: true,
    autoWipers: true,
    bridgeLedColor: 0x3ec5ff,
  },
  fog: {
    label: 'Overcast Fog',
    skyHex: 0x9aa4ad,
    fogHex: 0x9ba5ae,
    fogDensity: 0.00215,
    sunColor: 0xd9e1e8,
    sunIntensity: 1.0,
    sunPos: [240, 420, 120],
    hemiSky: 0xb5bec7,
    hemiGround: 0x4b5156,
    hemiIntensity: 0.92,
    exposure: 1.0,
    waterColor: 0x354f5e,
    waterRoughness: 0.28,
    asphaltRoughness: 0.62,
    asphaltMetalness: 0.16,
    nightFactor: 0.2,
    rainActive: false,
    autoHeadlights: true,
    autoWipers: false,
    bridgeLedColor: 0xffd082,
  },
};

export class AtmosphereManager {
  preset: WeatherPreset = 'golden';
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainCount = 720;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.fog = new THREE.FogExp2(0xdba06e, 0.00058);
    scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight(0xffcca3, 0x4c3f34, 0.82);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb36b, 2.45);
    this.sunLight.position.set(-480, 130, -240);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 1100;
    const sc = 195;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.06;
    scene.add(this.sunLight, this.sunLight.target);

    this.rainPositions = new Float32Array(this.rainCount * 2 * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const x = (Math.random() - 0.5) * 60;
      const y = Math.random() * 28;
      const z = (Math.random() - 0.5) * 60;
      const idx = i * 6;
      this.rainPositions[idx] = x;
      this.rainPositions[idx + 1] = y;
      this.rainPositions[idx + 2] = z;
      this.rainPositions[idx + 3] = x - 0.12;
      this.rainPositions[idx + 4] = y - 1.3;
      this.rainPositions[idx + 5] = z;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({ color: 0xaad4f5, transparent: true, opacity: 0.48, depthWrite: false }),
    );
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);
  }

  apply(
    preset: WeatherPreset,
    asphaltMat: THREE.MeshStandardMaterial,
    waterMat: THREE.MeshStandardMaterial,
    bridgeLightMat: THREE.MeshBasicMaterial,
  ): AtmosphereConfig {
    this.preset = preset;
    const cfg = WEATHER_PRESETS[preset];
    this.scene.background = new THREE.Color(cfg.skyHex);
    this.fog.color.setHex(cfg.fogHex);
    this.fog.density = cfg.fogDensity;

    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity;
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.renderer.toneMappingExposure = cfg.exposure;

    waterMat.color.setHex(cfg.waterColor);
    waterMat.roughness = cfg.waterRoughness;
    asphaltMat.roughness = cfg.asphaltRoughness;
    asphaltMat.metalness = cfg.asphaltMetalness;
    bridgeLightMat.color.setHex(cfg.bridgeLedColor);

    this.rainLines.visible = cfg.rainActive;
    return cfg;
  }

  get config(): AtmosphereConfig {
    return WEATHER_PRESETS[this.preset];
  }

  update(dt: number, anchorPos: THREE.Vector3): void {
    const cfg = WEATHER_PRESETS[this.preset];
    this.sunLight.target.position.copy(anchorPos);
    this.sunLight.position.set(
      anchorPos.x + cfg.sunPos[0] * 0.45,
      anchorPos.y + cfg.sunPos[1] * 0.65,
      anchorPos.z + cfg.sunPos[2] * 0.45,
    );

    if (cfg.rainActive) {
      this.rainLines.position.copy(anchorPos);
      const pos = this.rainPositions;
      const fall = 38 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        pos[idx + 1] -= fall;
        pos[idx + 4] -= fall;
        if (pos[idx + 1] < -2) {
          pos[idx + 1] = 26 + Math.random() * 6;
          pos[idx + 4] = pos[idx + 1] - 1.3;
        }
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
