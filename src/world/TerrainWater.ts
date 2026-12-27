import * as THREE from 'three';
import type { RoadNetwork } from './RoadNetwork';
import type { ProceduralTextures } from './ProceduralTextures';

/** Natural Istanbul topography (Bosphorus strait, Golden Horn inlet, hills on both shores). */
export function sampleNaturalLandHeight(x: number, z: number): number {
  const inGoldenHornZ = Math.exp(-Math.pow((z - 88) / 86, 4));
  const goldenHornChannel = inGoldenHornZ * (1 - THREE.MathUtils.smoothstep(x, -45, 95));

  const straitCenter = 560 + Math.sin(z * 0.0014) * 105 - (z + 650) * 0.14;
  const distFromStrait = Math.abs(x - straitCenter);
  const straitHalfWidth = 265;
  const isAsianSide = x > straitCenter;

  let landMask = THREE.MathUtils.smoothstep(distFromStrait, straitHalfWidth - 55, straitHalfWidth + 65);
  if (!isAsianSide && goldenHornChannel > 0.02) {
    landMask *= 1 - goldenHornChannel;
  }
  if (z > 310) {
    landMask *= 1 - THREE.MathUtils.smoothstep(z, 310, 440);
  }
  if (landMask <= 0.01) return -7.5;

  let elevation = 3.2;
  if (!isAsianSide) {
    const inlandDist = Math.max(0, straitCenter - straitHalfWidth - x);
    elevation += Math.min(54, inlandDist * 0.14);
    const taksimDist = Math.hypot((x + 310) / 360, (z + 590) / 340);
    elevation += Math.max(0, 1 - taksimDist) * 28;
    // Sultangazi / Cebeci elevated plateau (~76-82m) sloping into Alibeyköy valley
    const cebeciPlateau = Math.max(0, 1 - Math.hypot((x + 1140) / 480, (z + 1040) / 400));
    elevation = Math.max(elevation, 8.0 + cebeciPlateau * 76);
    // Historic peninsula (Fatih / Süleymaniye)
    if (z > 195 && x < -260) {
      const fatihHill = Math.max(0, 1 - Math.hypot((x + 680) / 340, (z - 280) / 180));
      elevation = Math.max(elevation, 4.0 + fatihHill * 34);
    }
    elevation += Math.sin(x * 0.008) * Math.cos(z * 0.009) * 4.2;
  } else {
    const asiaInland = Math.max(0, x - (straitCenter + straitHalfWidth));
    elevation += Math.min(82, asiaInland * 0.18 + 4);
    elevation += Math.sin(x * 0.007 + 1.2) * Math.cos(z * 0.008) * 6;
  }

  return THREE.MathUtils.lerp(-6.5, elevation, landMask);
}

export class TerrainWater {
  readonly group = new THREE.Group();
  readonly waterMaterial: THREE.MeshStandardMaterial;
  private readonly waterBump: THREE.CanvasTexture;

  constructor(network: RoadNetwork, textures: ProceduralTextures) {
    this.waterBump = textures.waterBump;

    // 1) Animated Bosphorus & Golden Horn water surface
    const waterGeo = new THREE.PlaneGeometry(5400, 5400, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMaterial = new THREE.MeshStandardMaterial({
      color: 0x164a6b,
      roughness: 0.18,
      metalness: 0.44,
      bumpMap: this.waterBump,
      bumpScale: 0.36,
    });
    const water = new THREE.Mesh(waterGeo, this.waterMaterial);
    water.position.set(160, 0, -400);
    water.receiveShadow = true;
    this.group.add(water);

    // 2) Vertex-colored terrain mesh expanded for 50H Cebeci/Sultangazi/Alibeyköy
    const geo = new THREE.PlaneGeometry(3600, 2600, 196, 148);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const centerX = -40;
    const centerZ = -520;
    const cSand = new THREE.Color(0x8e8677);
    const cUrban = new THREE.Color(0x6b7068);
    const cPark = new THREE.Color(0x4b6a44);
    const cRock = new THREE.Color(0x7c766e);
    const tmpC = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      pos.setX(i, wx);
      pos.setZ(i, wz);

      let h = sampleNaturalLandHeight(wx, wz);
      const corridor = network.getCorridorInfo(wx, wz, 64);
      if (corridor) {
        const targetY = corridor.roadY - 1.35;
        h = THREE.MathUtils.lerp(h, Math.min(h, targetY), corridor.blend);
      }
      pos.setY(i, h);

      if (h < 1.2) tmpC.copy(cSand);
      else if (h < 12) tmpC.copy(cUrban);
      else if (h < 42) tmpC.copy(Math.sin(wx * 0.015) * Math.cos(wz * 0.015) > 0.12 ? cPark : cUrban);
      else tmpC.copy(cPark).lerp(cRock, Math.min(1, (h - 42) / 45));

      colors[i * 3] = tmpC.r;
      colors[i * 3 + 1] = tmpC.g;
      colors[i * 3 + 2] = tmpC.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 }),
    );
    terrain.receiveShadow = true;
    this.group.add(terrain);

    // 3) Coastal stone quay walls (rıhtım)
    const quayMat = new THREE.MeshStandardMaterial({ color: 0x8d877d, roughness: 0.88 });
    const quayStrips = [
      { x: -580, z: 222, len: 260, yaw: 0.04 },
      { x: -350, z: -78, len: 260, yaw: -0.62 },
      { x: -55, z: -265, len: 280, yaw: -0.74 },
      { x: 165, z: -470, len: 180, yaw: -0.82 },
    ];
    for (const q of quayStrips) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(q.len, 6, 8), quayMat);
      m.position.set(q.x, 0.5, q.z);
      m.rotation.y = q.yaw;
      this.group.add(m);
    }
  }

  /** Fast terrain elevation estimate used to keep chase/orbit cameras above ground. */
  getHeightAt(x: number, z: number): number {
    return Math.max(0.2, sampleNaturalLandHeight(x, z));
  }

  update(elapsed: number): void {
    this.waterBump.offset.x = (elapsed * 0.018) % 1;
    this.waterBump.offset.y = (elapsed * 0.011) % 1;
  }
}
