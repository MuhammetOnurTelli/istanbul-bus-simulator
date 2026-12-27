import * as THREE from 'three';
import { BUS_STOPS, TRAFFIC_LIGHTS } from '../sim/RouteDefinitions';
import type { DistrictType, TrafficLightState } from '../types';
import type { ProceduralTextures } from './ProceduralTextures';
import { createGlowSpriteTexture } from './ProceduralTextures';
import type { RoadNetwork } from './RoadNetwork';
import { sampleNaturalLandHeight } from './TerrainWater';

function seededRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface TrafficLightVisual {
  id: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  redMat: THREE.MeshBasicMaterial;
  yellowMat: THREE.MeshBasicMaterial;
  greenMat: THREE.MeshBasicMaterial;
  lastKey: string;
}

export class CityProps {
  readonly group = new THREE.Group();
  private readonly buildingMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly lampGlowMat: THREE.MeshBasicMaterial;
  private readonly lampPoolGroup = new THREE.Group();
  private readonly tlVisuals = new Map<string, TrafficLightVisual>();
  private allowGlows = true;
  private lastNightFactor = 0;

  constructor(network: RoadNetwork, textures: ProceduralTextures) {
    this.lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    this.buildDistrictBuildings(network, textures);
    this.buildTreesAndLamps(network);
    this.buildBusStops(network, textures);
    this.buildStreetProps(network);
    this.buildTrafficLightGantries(network);
    this.group.add(this.lampPoolGroup);
  }

  /** Instanced Istanbul curbside bollards & trash bins around stops. */
  private buildStreetProps(network: RoadNetwork): void {
    const bollardMats: THREE.Matrix4[] = [];
    const binMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const stop of BUS_STOPS) {
      const seg = network.getSegment(stop.segmentId);
      for (const ds of [-11, -7, 7, 11]) {
        const f = network.sampleFrame(stop.segmentId, stop.s + ds, stop.direction * (seg.halfWidth + 0.55));
        dummy.position.set(f.position.x, f.position.y + 0.62, f.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bollardMats.push(dummy.matrix.clone());
      }
      const fb = network.sampleFrame(stop.segmentId, stop.s - 4.8, stop.direction * (seg.halfWidth + 2.3));
      dummy.position.set(fb.position.x, fb.position.y + 0.65, fb.position.z);
      dummy.updateMatrix();
      binMats.push(dummy.matrix.clone());
    }

    if (bollardMats.length > 0) {
      const bMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.08, 0.1, 0.85, 6),
        new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.5, metalness: 0.65 }),
        bollardMats.length,
      );
      bollardMats.forEach((m, i) => bMesh.setMatrixAt(i, m));
      bMesh.instanceMatrix.needsUpdate = true;
      this.group.add(bMesh);
    }

    if (binMats.length > 0) {
      const tMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.24, 0.2, 0.86, 8),
        new THREE.MeshStandardMaterial({ color: 0x265c8a, roughness: 0.55 }),
        binMats.length,
      );
      binMats.forEach((m, i) => tMesh.setMatrixAt(i, m));
      tMesh.instanceMatrix.needsUpdate = true;
      this.group.add(tMesh);
    }

    // Grounded parked residential cars tucked onto wide sidewalk aprons (never blocking travel lanes!)
    const parkedMats: THREE.Matrix4[] = [];
    for (const seg of network.getAllSegments()) {
      if (seg.def.bridgeType || seg.def.id === 'cebeci_peronlar_loop' || seg.def.id === 'alibeykoy_metro_loop') continue;
      if (seg.def.sidewalkWidth < 3.0) continue;
      for (let s = 48; s < seg.length - 48; s += 88) {
        if (BUS_STOPS.some((st) => st.segmentId === seg.def.id && Math.abs(st.s - s) < 28)) continue;
        const f = network.sampleFrame(seg.def.id, s, -(seg.halfWidth + 2.25));
        dummy.position.set(f.position.x, f.position.y + 0.88, f.position.z);
        dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        parkedMats.push(dummy.matrix.clone());
      }
    }
    if (parkedMats.length > 0) {
      const pMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.78, 1.32, 4.15),
        new THREE.MeshPhysicalMaterial({ color: 0x455364, roughness: 0.36, metalness: 0.35, clearcoat: 0.8 }),
        parkedMats.length,
      );
      parkedMats.forEach((m, i) => pMesh.setMatrixAt(i, m));
      pMesh.instanceMatrix.needsUpdate = true;
      pMesh.castShadow = true;
      this.group.add(pMesh);
    }
  }

  private buildDistrictBuildings(network: RoadNetwork, textures: ProceduralTextures): void {
    const rng = seededRng(2026);
    const buckets: Record<'historic' | 'waterfront' | 'urban' | 'modern' | 'asian', THREE.Matrix4[]> = {
      historic: [],
      waterfront: [],
      urban: [],
      modern: [],
      asian: [],
    };
    const dummy = new THREE.Object3D();
    const mapDistrict = (d: DistrictType): keyof typeof buckets =>
      d === 'historic' || d === 'waterfront' || d === 'modern' || d === 'asian' ? d : 'urban';

    for (const seg of network.getAllSegments()) {
      if (seg.def.bridgeType) continue;
      // Keep terminal canopies clear of adjacent building walls
      if (seg.def.id === 'cebeci_peronlar_loop' || seg.def.id === 'alibeykoy_metro_loop') continue;
      const key = mapDistrict(seg.def.district);
      const step = seg.def.district === 'modern' ? 30 : 23;

      for (let s = 14; s < seg.length - 14; s += step) {
        const f = network.sampleFrame(seg.def.id, s, 0);
        const yaw = Math.atan2(f.tangent.x, f.tangent.z);

        for (const side of [-1, 1] as const) {
          // Open Bosphorus & Golden Horn waterfront vistas on the sea side
          if (seg.def.district === 'waterfront' && side === 1 && rng() < 0.8) continue;
          if (seg.def.id === 'eminonu_sahil' && side === -1) continue;

          const w = 13 + rng() * 14;
          const d = 12 + rng() * 10;
          const h =
            seg.def.district === 'modern'
              ? 36 + rng() * 70
              : seg.def.district === 'urban'
                ? 20 + rng() * 28
                : seg.def.district === 'historic'
                  ? 13 + rng() * 15
                  : 12 + rng() * 18;

          const offset = seg.halfWidth + seg.def.sidewalkWidth + d * 0.5 + 4.8 + rng() * 7;
          const bx = f.position.x + f.right.x * side * offset;
          const bz = f.position.z + f.right.z * side * offset;
          const natY = sampleNaturalLandHeight(bx, bz);
          if (natY < 1.8) continue;
          const clr = network.getClearanceFromRoads(bx, bz);
          if (clr.distToEdge < d * 0.45 + 2.5) continue;

          // Anchor foundation below sea level (-10m) so NO building can ever float on slopes
          const topY = Math.max(f.position.y, natY) + h;
          const baseY = -10;
          const totalH = topY - baseY;
          dummy.position.set(bx, baseY + totalH * 0.5, bz);
          dummy.rotation.set(0, yaw + (rng() - 0.5) * 0.05, 0);
          dummy.scale.set(w, totalH, d);
          dummy.updateMatrix();
          buckets[key].push(dummy.matrix.clone());

          if (rng() < 0.62) {
            const off2 = offset + d + 9 + rng() * 14;
            const bx2 = f.position.x + f.right.x * side * off2;
            const bz2 = f.position.z + f.right.z * side * off2;
            const natY2 = sampleNaturalLandHeight(bx2, bz2);
            if (natY2 > 2.2) {
              const clr2 = network.getClearanceFromRoads(bx2, bz2);
              if (clr2.distToEdge > 11) {
                const topY2 = Math.max(natY2, clr2.nearestY) + h * (0.72 + rng() * 0.5);
                const baseY2 = -10;
                const h2 = topY2 - baseY2;
                dummy.position.set(bx2, baseY2 + h2 * 0.5, bz2);
                dummy.rotation.set(0, yaw + (rng() - 0.5) * 0.2, 0);
                dummy.scale.set(w * 1.15, h2, d * 1.1);
                dummy.updateMatrix();
                buckets[key].push(dummy.matrix.clone());
              }
            }
          }
        }
      }
    }

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (const key of Object.keys(buckets) as Array<keyof typeof buckets>) {
      const mats = buckets[key];
      if (mats.length === 0) continue;
      const texSet = textures.getFacadeForDistrict(key);
      const mat = new THREE.MeshStandardMaterial({
        map: texSet.map,
        emissive: 0xffffff,
        emissiveMap: texSet.emissiveMap,
        emissiveIntensity: 0.12,
        roughness: key === 'modern' ? 0.34 : 0.82,
        metalness: key === 'modern' ? 0.45 : 0.05,
      });
      this.buildingMaterials.push(mat);

      const im = new THREE.InstancedMesh(boxGeo, mat, mats.length);
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      this.group.add(im);
    }
  }

  private buildTreesAndLamps(network: RoadNetwork): void {
    const trunkMats: THREE.Matrix4[] = [];
    const crownMats: THREE.Matrix4[] = [];
    const poleMats: THREE.Matrix4[] = [];
    const armMats: THREE.Matrix4[] = [];
    const lampMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const rng = seededRng(55);

    for (const seg of network.getAllSegments()) {
      const hw = seg.halfWidth;
      for (let s = 18; s < seg.length - 12; s += 32) {
        const f = network.sampleFrame(seg.def.id, s, 0);
        const yaw = Math.atan2(f.tangent.x, f.tangent.z);
        for (const side of [-1, 1] as const) {
          const lat = side * (hw + 1.0);
          const lx = f.position.x + f.right.x * lat;
          const lz = f.position.z + f.right.z * lat;

          dummy.position.set(lx, f.position.y + 4.3, lz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          poleMats.push(dummy.matrix.clone());

          dummy.position.set(lx - f.right.x * side * 0.72, f.position.y + 8.6, lz - f.right.z * side * 0.72);
          dummy.updateMatrix();
          armMats.push(dummy.matrix.clone());

          dummy.position.set(lx - f.right.x * side * 1.25, f.position.y + 8.48, lz - f.right.z * side * 1.25);
          dummy.updateMatrix();
          lampMats.push(dummy.matrix.clone());
        }
      }

      if (seg.def.bridgeType) continue;
      const treeStep = seg.def.id === 'dolmabahce_besiktas' ? 20 : 34;
      for (let s = 12; s < seg.length - 12; s += treeStep) {
        const f = network.sampleFrame(seg.def.id, s, 0);
        for (const side of [-1, 1] as const) {
          if (rng() > 0.72) continue;
          // Keep bus stop shelters and terminal signage completely unobstructed by trees
          const nearStop = BUS_STOPS.some((st) => st.segmentId === seg.def.id && Math.abs(st.s - s) < 26);
          if (nearStop) continue;
          const lat = side * (hw + seg.def.sidewalkWidth - 0.8);
          const tx = f.position.x + f.right.x * lat;
          const tz = f.position.z + f.right.z * lat;
          const sc = 0.85 + rng() * 0.45;
          dummy.position.set(tx, f.position.y + 2.4 * sc, tz);
          dummy.rotation.set(0, rng() * Math.PI, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          trunkMats.push(dummy.matrix.clone());

          dummy.position.set(tx, f.position.y + 6.1 * sc, tz);
          dummy.scale.set(sc * (0.95 + rng() * 0.25), sc * 0.85, sc * (0.95 + rng() * 0.25));
          dummy.updateMatrix();
          crownMats.push(dummy.matrix.clone());
        }
      }
    }

    const trunkMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.22, 0.34, 4.8, 7),
      new THREE.MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.94 }),
      trunkMats.length,
    );
    trunkMats.forEach((m, i) => trunkMesh.setMatrixAt(i, m));
    trunkMesh.instanceMatrix.needsUpdate = true;
    this.group.add(trunkMesh);

    const crownMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(3.1, 1),
      new THREE.MeshStandardMaterial({ color: 0x3b6338, roughness: 0.88 }),
      crownMats.length,
    );
    crownMats.forEach((m, i) => crownMesh.setMatrixAt(i, m));
    crownMesh.instanceMatrix.needsUpdate = true;
    crownMesh.castShadow = true;
    this.group.add(crownMesh);

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a414a, roughness: 0.55, metalness: 0.65 });
    const poleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 8.6, 6), poleMat, poleMats.length);
    poleMats.forEach((m, i) => poleMesh.setMatrixAt(i, m));
    poleMesh.instanceMatrix.needsUpdate = true;
    this.group.add(poleMesh);

    const armMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.45, 0.14, 0.14), poleMat, armMats.length);
    armMats.forEach((m, i) => armMesh.setMatrixAt(i, m));
    armMesh.instanceMatrix.needsUpdate = true;
    this.group.add(armMesh);

    const lampMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.76, 0.18, 0.38), this.lampGlowMat, lampMats.length);
    lampMats.forEach((m, i) => lampMesh.setMatrixAt(i, m));
    lampMesh.instanceMatrix.needsUpdate = true;
    this.group.add(lampMesh);

    // Lightweight soft amber glow halo sprites beneath streetlamp heads for night rain atmosphere
    const haloTex = createGlowSpriteTexture('rgba(255,220,145,0.62)', 'rgba(255,175,75,0.18)');
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pos = new THREE.Vector3();
    for (let i = 0; i < lampMats.length; i += 2) {
      pos.setFromMatrixPosition(lampMats[i]);
      const sp = new THREE.Sprite(haloMat);
      sp.position.set(pos.x, pos.y - 0.15, pos.z);
      sp.scale.set(5.4, 5.4, 1);
      this.lampPoolGroup.add(sp);
    }
    this.lampPoolGroup.visible = false;
  }

  private buildBusStops(network: RoadNetwork, textures: ProceduralTextures): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.45, metalness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xaad4ec, roughness: 0.12, transparent: true, opacity: 0.42 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd62839, roughness: 0.48 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.55 });

    for (const stop of BUS_STOPS) {
      const seg = network.getSegment(stop.segmentId);
      const lat = stop.direction * (seg.halfWidth + 2.0);
      const f = network.sampleFrame(stop.segmentId, stop.s, lat);
      const yaw = Math.atan2(f.tangent.x, f.tangent.z) + (stop.direction === -1 ? Math.PI : 0);

      const g = new THREE.Group();
      g.position.set(f.position.x, f.position.y + 0.22, f.position.z);
      g.rotation.y = yaw;

      // Remember local -X faces the road curb when aligned with +tangent!
      const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 5.4), glassMat);
      backGlass.position.set(-0.9, 1.35, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 5.8), roofMat);
      roof.position.set(-0.1, 2.65, 0);
      roof.castShadow = true;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 3.0), steelMat);
      bench.position.set(-0.45, 0.5, 0);
      g.add(backGlass, roof, bench);

      for (const pz of [-2.6, 2.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.65, 6), steelMat);
        post.position.set(-0.9, 1.32, pz);
        g.add(post);
      }

      const totemPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.3, 8), steelMat);
      totemPole.position.set(1.2, 1.65, 3.8);
      const boardTex = textures.getStopBoardTexture(stop);
      const boardMat = new THREE.MeshStandardMaterial({
        map: boardTex,
        emissive: 0xffffff,
        emissiveMap: boardTex,
        emissiveIntensity: 0.28,
        roughness: 0.35,
      });
      const totemBoard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 1.85), boardMat);
      totemBoard.position.set(1.2, 2.75, 3.8);
      totemBoard.rotation.y = Math.PI * 0.5;
      const redCap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), redMat);
      redCap.position.set(1.2, 3.45, 3.8);
      g.add(totemPole, totemBoard, redCap);

      this.group.add(g);
    }
  }

  private buildTrafficLightGantries(network: RoadNetwork): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b424b, roughness: 0.5, metalness: 0.68 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.6 });

    for (const tl of TRAFFIC_LIGHTS) {
      const seg = network.getSegment(tl.segmentId);
      const f = network.sampleFrame(tl.segmentId, tl.s, 0);
      const g = new THREE.Group();
      g.position.copy(f.position);
      g.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);

      // Right-hand side in local space is -X!
      const span = -(seg.halfWidth + 1.8);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8), steelMat);
      pole.position.set(span, 3.1, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(seg.halfWidth + 2.2, 0.26, 0.26), steelMat);
      arm.position.set(-(seg.halfWidth * 0.5 + 0.5), 5.9, 0);
      const headX = -seg.def.laneWidth * 0.9;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.65, 0.42), housingMat);
      head.position.set(headX, 5.25, -0.2);

      const redMat = new THREE.MeshBasicMaterial({ color: 0x3b0f0f });
      const yellowMat = new THREE.MeshBasicMaterial({ color: 0x3b2f0b });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x0d3a1a });
      const bulbGeo = new THREE.CircleGeometry(0.2, 12);
      const rBulb = new THREE.Mesh(bulbGeo, redMat);
      rBulb.position.set(headX, 5.72, -0.42);
      rBulb.rotation.y = Math.PI;
      const yBulb = new THREE.Mesh(bulbGeo, yellowMat);
      yBulb.position.set(headX, 5.25, -0.42);
      yBulb.rotation.y = Math.PI;
      const gBulb = new THREE.Mesh(bulbGeo, greenMat);
      gBulb.position.set(headX, 4.78, -0.42);
      gBulb.rotation.y = Math.PI;

      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const timerScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.76),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      timerScreen.position.set(headX - 0.82, 5.25, -0.42);
      timerScreen.rotation.y = Math.PI;

      g.add(pole, arm, head, rBulb, yBulb, gBulb, timerScreen);
      this.tlVisuals.set(tl.id, { id: tl.id, canvas, ctx, tex, redMat, yellowMat, greenMat, lastKey: '' });
      this.group.add(g);
    }
  }

  updateTrafficLights(states: TrafficLightState[]): void {
    for (const st of states) {
      const v = this.tlVisuals.get(st.def.id);
      if (!v) continue;
      const sec = Math.max(0, Math.ceil(st.remainingSec));
      const key = `${st.color}:${sec}`;
      if (v.lastKey === key) continue;
      v.lastKey = key;

      v.redMat.color.setHex(st.color === 'red' ? 0xff2a2a : 0x3a1010);
      v.yellowMat.color.setHex(st.color === 'yellow' ? 0xffcb1c : 0x3a2f0e);
      v.greenMat.color.setHex(st.color === 'green' ? 0x22f56b : 0x0d381b);

      v.ctx.fillStyle = '#090b0e';
      v.ctx.fillRect(0, 0, 96, 96);
      v.ctx.strokeStyle = '#333b45';
      v.ctx.lineWidth = 4;
      v.ctx.strokeRect(4, 4, 88, 88);
      v.ctx.fillStyle = st.color === 'red' ? '#ff3a3a' : st.color === 'yellow' ? '#ffcc22' : '#28f570';
      v.ctx.font = 'bold 50px "IBM Plex Mono", monospace';
      v.ctx.textAlign = 'center';
      v.ctx.textBaseline = 'middle';
      v.ctx.fillText(String(sec), 48, 50);
      v.tex.needsUpdate = true;
    }
  }

  setNightFactor(nightFactor: number): void {
    this.lastNightFactor = nightFactor;
    for (const mat of this.buildingMaterials) {
      mat.emissiveIntensity = 0.08 + nightFactor * 0.92;
    }
    this.lampGlowMat.color.setHex(nightFactor > 0.35 ? 0xffdfa0 : 0x9aa4ae);
    this.lampPoolGroup.visible = this.allowGlows && nightFactor > 0.32;
  }

  setQuality(q: 'high' | 'medium' | 'low'): void {
    this.allowGlows = q !== 'low';
    this.lampPoolGroup.visible = this.allowGlows && this.lastNightFactor > 0.32;
  }
}
