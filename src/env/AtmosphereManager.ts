import * as THREE from 'three';
import type { GraphicsQuality, WeatherPreset } from '../types';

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
    waterRoughness: 0.18,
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
    waterRoughness: 0.12,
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
    sunIntensity: 0.62,
    sunPos: [200, 340, -180],
    hemiSky: 0x2b4670,
    hemiGround: 0x161b24,
    hemiIntensity: 0.66,
    exposure: 1.2,
    waterColor: 0x0c2133,
    waterRoughness: 0.06,
    asphaltRoughness: 0.42, // puddles stay glossy, dry asphalt keeps contrast
    asphaltMetalness: 0.12,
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
    waterRoughness: 0.26,
    asphaltRoughness: 0.6,
    asphaltMetalness: 0.18,
    nightFactor: 0.2,
    rainActive: false,
    autoHeadlights: true,
    autoWipers: false,
    bridgeLedColor: 0xffd082,
  },
};

function createProceduralEnvTexture(preset: WeatherPreset): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);

  if (preset === 'morning') {
    grad.addColorStop(0.0, '#4a8fd4');
    grad.addColorStop(0.45, '#a8d0f2');
    grad.addColorStop(0.55, '#eef3f7');
    grad.addColorStop(0.68, '#5b7285');
    grad.addColorStop(1.0, '#313a40');
  } else if (preset === 'golden') {
    grad.addColorStop(0.0, '#4e5478');
    grad.addColorStop(0.35, '#d47c54');
    grad.addColorStop(0.5, '#ffbe6e');
    grad.addColorStop(0.65, '#614a3b');
    grad.addColorStop(1.0, '#2a2420');
  } else if (preset === 'night_rain') {
    grad.addColorStop(0.0, '#070e1c');
    grad.addColorStop(0.4, '#152540');
    grad.addColorStop(0.52, '#283d59');
    grad.addColorStop(0.68, '#131922');
    grad.addColorStop(1.0, '#090c12');
  } else {
    grad.addColorStop(0.0, '#939da8');
    grad.addColorStop(0.48, '#c5cdd4');
    grad.addColorStop(0.58, '#8a949e');
    grad.addColorStop(1.0, '#434a50');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Add subtle horizon specular bokeh bands (warm streetlamps & crimson brake glow in Night Rain!)
  if (preset === 'night_rain') {
    const spots: Array<[number, number, number, string]> = [
      [34, 62, 16, 'rgba(255,196,105,0.55)'],
      [88, 60, 14, 'rgba(255,75,85,0.42)'],
      [142, 62, 18, 'rgba(255,212,135,0.5)'],
      [198, 61, 15, 'rgba(90,195,255,0.42)'],
      [230, 62, 12, 'rgba(255,80,90,0.36)'],
    ];
    for (const [x, y, r, color] of spots) {
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === 'golden' || preset === 'morning') {
    const sx = preset === 'golden' ? 68 : 185;
    const sy = preset === 'golden' ? 54 : 38;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 32);
    g.addColorStop(0, 'rgba(255,244,214,0.9)');
    g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, 32, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export class AtmosphereManager {
  preset: WeatherPreset = 'golden';
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainCount = 720;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envCache = new Map<WeatherPreset, THREE.WebGLRenderTarget>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.fog = new THREE.FogExp2(0xdba06e, 0.00058);
    scene.fog = this.fog;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.hemiLight = new THREE.HemisphereLight(0xffcca3, 0x4c3f34, 0.82);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb36b, 2.45);
    this.sunLight.position.set(-480, 130, -240);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(4096, 4096);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 1100;
    const sc = 80; // tight frustum following the bus: sharper shadows
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.12;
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

  private getEnvRT(preset: WeatherPreset): THREE.WebGLRenderTarget {
    const cached = this.envCache.get(preset);
    if (cached) return cached;
    const eq = createProceduralEnvTexture(preset);
    const rt = this.pmrem.fromEquirectangular(eq);
    eq.dispose();
    this.envCache.set(preset, rt);
    return rt;
  }

  setGraphicsQuality(q: GraphicsQuality): void {
    const envIntensity = q === 'high' ? 1.0 : q === 'medium' ? 0.65 : 0.25;
    this.scene.environmentIntensity = envIntensity;

    const rainCount = q === 'high' ? this.rainCount : q === 'medium' ? 400 : 180;
    this.rainLines.geometry.setDrawRange(0, rainCount * 2);

    const targetMap = q === 'high' ? 4096 : 2048;
    this.sunLight.castShadow = q !== 'low';
    if (q !== 'low' && this.sunLight.shadow.mapSize.x !== targetMap) {
      this.sunLight.shadow.mapSize.set(targetMap, targetMap);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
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
    this.scene.environment = this.getEnvRT(preset).texture;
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
