import { createStoneMaps, createWornPaintTexture } from './ProceduralTextures';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BUS_STOPS, TRAFFIC_LIGHTS } from '../sim/RouteDefinitions';
import type { BakedSegment, RoadNetwork } from './RoadNetwork';
import type { ProceduralTextures } from './ProceduralTextures';

/** Builds an upward-facing (+Y, CCW winding) ribbon along a baked road segment. */
function buildRibbon(
  seg: BakedSegment,
  leftOffset: number,
  rightOffset: number,
  yOffset: number,
  uScale: number,
  vScale: number,
): THREE.BufferGeometry {
  const n = seg.samples.length;
  const positions = new Float32Array(n * 2 * 3);
  const normals = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    const f = seg.samples[i];
    const vi = i * 6;
    positions[vi] = f.position.x + f.right.x * leftOffset;
    positions[vi + 1] = f.position.y + f.up.y * yOffset;
    positions[vi + 2] = f.position.z + f.right.z * leftOffset;
    positions[vi + 3] = f.position.x + f.right.x * rightOffset;
    positions[vi + 4] = f.position.y + f.up.y * yOffset;
    positions[vi + 5] = f.position.z + f.right.z * rightOffset;

    normals[vi] = f.up.x;
    normals[vi + 1] = f.up.y;
    normals[vi + 2] = f.up.z;
    normals[vi + 3] = f.up.x;
    normals[vi + 4] = f.up.y;
    normals[vi + 5] = f.up.z;

    const ui = i * 4;
    uvs[ui] = 0;
    uvs[ui + 1] = f.s / vScale;
    uvs[ui + 2] = (rightOffset - leftOffset) / uScale;
    uvs[ui + 3] = f.s / vScale;

    if (i < n - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildVerticalRibbon(
  seg: BakedSegment,
  lateralOffset: number,
  bottomYOffset: number,
  topYOffset: number,
): THREE.BufferGeometry {
  const n = seg.samples.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    const f = seg.samples[i];
    const x = f.position.x + f.right.x * lateralOffset;
    const z = f.position.z + f.right.z * lateralOffset;
    const vi = i * 6;
    positions[vi] = x;
    positions[vi + 1] = f.position.y + bottomYOffset;
    positions[vi + 2] = z;
    positions[vi + 3] = x;
    positions[vi + 4] = f.position.y + topYOffset;
    positions[vi + 5] = z;

    const ui = i * 4;
    uvs[ui] = f.s / 6;
    uvs[ui + 1] = 0;
    uvs[ui + 2] = f.s / 6;
    uvs[ui + 3] = 1;

    if (i < n - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPartialMarkingRibbon(
  seg: BakedSegment,
  startS: number,
  endS: number,
  leftOffset: number,
  rightOffset: number,
  yOffset: number,
): THREE.BufferGeometry {
  const steps = Math.max(2, Math.ceil((endS - startS) / 2.2));
  const positions = new Float32Array((steps + 1) * 2 * 3);
  const normals = new Float32Array((steps + 1) * 2 * 3);
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= steps; i++) {
    const s = startS + ((endS - startS) * i) / steps;
    const u = THREE.MathUtils.clamp(s / seg.length, 0, 1);
    const p = seg.curve.getPointAt(u);
    const tan = seg.curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tan, up).normalize();

    const vi = i * 6;
    positions[vi] = p.x + right.x * leftOffset;
    positions[vi + 1] = p.y + yOffset;
    positions[vi + 2] = p.z + right.z * leftOffset;
    positions[vi + 3] = p.x + right.x * rightOffset;
    positions[vi + 4] = p.y + yOffset;
    positions[vi + 5] = p.z + right.z * rightOffset;

    normals[vi] = 0;
    normals[vi + 1] = 1;
    normals[vi + 2] = 0;
    normals[vi + 3] = 0;
    normals[vi + 4] = 1;
    normals[vi + 5] = 0;

    if (i < steps) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

export class RoadGeometry {
  readonly group = new THREE.Group();
  readonly asphaltMaterial: THREE.MeshStandardMaterial;
  readonly bridgeLightMat: THREE.MeshBasicMaterial;
  private readonly whiteMarkingMat: THREE.MeshStandardMaterial;
  private readonly yellowMarkingMat: THREE.MeshStandardMaterial;
  private readonly stopBayMat: THREE.MeshStandardMaterial;
  private readonly sidewalkMat: THREE.MeshStandardMaterial;
  private readonly curbMat: THREE.MeshStandardMaterial;
  private readonly guardrailMat: THREE.MeshStandardMaterial;
  private readonly railSteelMat: THREE.MeshStandardMaterial;
  private readonly bridgeSteelMat: THREE.MeshStandardMaterial;
  private readonly bridgeCableMat: THREE.MeshStandardMaterial;

  constructor(private readonly network: RoadNetwork, textures: ProceduralTextures) {
    this.asphaltMaterial = new THREE.MeshStandardMaterial({
      map: textures.asphalt.map,
      roughnessMap: textures.asphalt.roughnessMap,
      normalMap: textures.asphalt.normalMap,
      aoMap: textures.asphalt.aoMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.88,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    const paving = createStoneMaps(146, 32);
    const granite = createStoneMaps(150, 128);
    const wornPaint = createWornPaintTexture();

    this.sidewalkMat = new THREE.MeshStandardMaterial({
      ...paving,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    this.curbMat = new THREE.MeshStandardMaterial({
      ...granite,
      roughness: 0.84,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    this.whiteMarkingMat = new THREE.MeshStandardMaterial({
      color: 0xedece6,
      map: wornPaint,
      roughness: 0.65,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.yellowMarkingMat = new THREE.MeshStandardMaterial({
      color: 0xf0b918,
      map: wornPaint,
      roughness: 0.6,
      metalness: 0.05,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.stopBayMat = new THREE.MeshStandardMaterial({
      color: 0xf4be17,
      roughness: 0.56,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });

    this.guardrailMat = new THREE.MeshStandardMaterial({
      color: 0xc2c9d0,
      roughness: 0.42,
      metalness: 0.68,
      side: THREE.DoubleSide,
    });

    this.railSteelMat = new THREE.MeshStandardMaterial({
      color: 0x767f8a,
      roughness: 0.32,
      metalness: 0.9,
      side: THREE.DoubleSide,
    });

    this.bridgeSteelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5de,
      roughness: 0.46,
      metalness: 0.48,
    });

    this.bridgeCableMat = new THREE.MeshStandardMaterial({
      color: 0xdde5ec,
      roughness: 0.38,
      metalness: 0.62,
    });

    this.bridgeLightMat = new THREE.MeshBasicMaterial({ color: 0x8fd3ff });

    this.buildAllSegments();
    this.buildJunctionAprons();
    this.buildManholeCovers(textures);
    this.buildStopBays();
    this.buildCrosswalks();
    this.buildBosphorusBridgeStructure();
    this.buildGalataBridgeStructure();
  }

  /** Instanced cast-iron İSKİ manhole covers flush on urban asphalt. */
  private buildManholeCovers(textures: ProceduralTextures): void {
    const mats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (const seg of this.network.getAllSegments()) {
      if (seg.def.bridgeType) continue;
      for (let s = 38; s < seg.length - 30; s += 78) {
        const lat = seg.def.laneWidth * 0.85;
        const f = this.network.sampleFrame(seg.def.id, s, lat);
        dummy.position.set(f.position.x, f.position.y + 0.032, f.position.z);
        dummy.rotation.set(-Math.PI * 0.5, 0, Math.atan2(f.tangent.x, f.tangent.z));
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
      }
    }
    if (mats.length === 0) return;
    const mh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.46, 12),
      new THREE.MeshStandardMaterial({
        map: textures.manholeMap,
        roughness: 0.55,
        metalness: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      mats.length,
    );
    mats.forEach((m, i) => mh.setMatrixAt(i, m));
    mh.instanceMatrix.needsUpdate = true;
    this.group.add(mh);

    // Instanced kerbside stormwater drainage grates (mazgal)
    const grateMats: THREE.Matrix4[] = [];
    for (const seg of this.network.getAllSegments()) {
      if (seg.def.bridgeType) continue;
      for (let s = 26; s < seg.length - 20; s += 56) {
        const f = this.network.sampleFrame(seg.def.id, s, seg.halfWidth - 0.52);
        dummy.position.set(f.position.x, f.position.y + 0.028, f.position.z);
        dummy.rotation.set(-Math.PI * 0.5, 0, Math.atan2(f.tangent.x, f.tangent.z));
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        grateMats.push(dummy.matrix.clone());
      }
    }
    if (grateMats.length > 0) {
      const grates = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.48, 0.92),
        new THREE.MeshStandardMaterial({
          map: textures.drainGrateMap,
          roughness: 0.6,
          metalness: 0.75,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
        grateMats.length,
      );
      grateMats.forEach((m, i) => grates.setMatrixAt(i, m));
      grates.instanceMatrix.needsUpdate = true;
      this.group.add(grates);
    }
  }

  private buildAllSegments(): void {
    const medianMat = new THREE.MeshStandardMaterial({ color: 0x7a766e, roughness: 0.9, side: THREE.DoubleSide });
    const underDeckMat = new THREE.MeshStandardMaterial({ color: 0x525860, roughness: 0.86, metalness: 0.25, side: THREE.DoubleSide });
    const tramStripMat = new THREE.MeshStandardMaterial({
      color: 0x43484f,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const roadGeos: THREE.BufferGeometry[] = [];
    const sidewalkGeos: THREE.BufferGeometry[] = [];
    const curbGeos: THREE.BufferGeometry[] = [];
    const medianGeos: THREE.BufferGeometry[] = [];
    const skirtGeos: THREE.BufferGeometry[] = [];
    const whiteRibbonGeos: THREE.BufferGeometry[] = [];
    const whiteDashGeos: THREE.BufferGeometry[] = [];
    const yellowRibbonGeos: THREE.BufferGeometry[] = [];
    const tramStripGeos: THREE.BufferGeometry[] = [];
    const tramRailGeos: THREE.BufferGeometry[] = [];
    const guardrailRibbonGeos: THREE.BufferGeometry[] = [];
    const guardrailPostMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const seg of this.network.getAllSegments()) {
      const def = seg.def;
      const hw = seg.halfWidth;
      const sw = def.sidewalkWidth;

      roadGeos.push(buildRibbon(seg, -hw, hw, 0, 7.2, 8.5));

      if (
        def.bridgeType ||
        def.id === 'barbaros_climb' ||
        def.id === 'gumussuyu_descent' ||
        def.id === 'besiktas_bridge_approach' ||
        def.id === 'beylerbeyi_loop' ||
        def.id === 'eminonu_return'
      ) {
        const drop = def.bridgeType ? -2.8 : -5.5;
        skirtGeos.push(buildVerticalRibbon(seg, -hw - sw, drop, 0.22));
        skirtGeos.push(buildVerticalRibbon(seg, hw + sw, drop, 0.22));
        skirtGeos.push(buildRibbon(seg, -hw - sw, hw + sw, drop, 10, 10));
      } else {
        // Solid retaining-wall outer sidewalk skirts prevent cantilevered gaps on curved/sloped avenues
        skirtGeos.push(buildVerticalRibbon(seg, -hw - sw, -4.8, 0.22));
        skirtGeos.push(buildVerticalRibbon(seg, hw + sw, -4.8, 0.22));
      }

      for (const side of [-1, 1] as const) {
        const inner = side * hw;
        const outer = side * (hw + sw);
        sidewalkGeos.push(buildRibbon(seg, Math.min(inner, outer), Math.max(inner, outer), 0.22, 4, 4));
        curbGeos.push(buildVerticalRibbon(seg, inner, -0.05, 0.22));
      }

      if (def.hasMedian) {
        medianGeos.push(buildRibbon(seg, -0.7, 0.7, 0.24, 2, 4));
        curbGeos.push(buildVerticalRibbon(seg, -0.7, 0, 0.24));
        curbGeos.push(buildVerticalRibbon(seg, 0.7, 0, 0.24));
      }

      const markY = 0.042;
      for (const side of [-1, 1] as const) {
        const off = side * (hw - 0.22);
        whiteRibbonGeos.push(buildRibbon(seg, off - 0.08, off + 0.08, markY, 1, 1));
      }

      if (!def.hasMedian) {
        yellowRibbonGeos.push(buildRibbon(seg, -0.22, -0.07, markY, 1, 1));
        yellowRibbonGeos.push(buildRibbon(seg, 0.07, 0.22, markY, 1, 1));
      }

      const dashOffsets: number[] = [];
      const medHalf = def.hasMedian ? 0.7 : 0;
      for (let i = 1; i < def.forwardLanes; i++) dashOffsets.push(medHalf + i * def.laneWidth);
      for (let i = 1; i < def.backwardLanes; i++) dashOffsets.push(-(medHalf + i * def.laneWidth));

      for (const off of dashOffsets) {
        for (let s = 4; s < seg.length - 6; s += 11) {
          whiteDashGeos.push(buildPartialMarkingRibbon(seg, s, Math.min(seg.length - 2, s + 4.5), off - 0.08, off + 0.08, markY));
        }
      }

      if (def.hasTram) {
        const tramCenter = def.hasMedian ? 0 : -hw + 2.3;
        if (!def.hasMedian) {
          tramStripGeos.push(buildRibbon(seg, tramCenter - 1.15, tramCenter + 1.15, 0.02, 2, 2));
        }
        tramRailGeos.push(buildRibbon(seg, tramCenter - 0.77, tramCenter - 0.67, 0.055, 1, 1));
        tramRailGeos.push(buildRibbon(seg, tramCenter + 0.67, tramCenter + 0.77, 0.055, 1, 1));
      }

      if (def.hasGuardrail) {
        for (const side of [-1, 1] as const) {
          const lat = side * (hw + 0.35);
          guardrailRibbonGeos.push(buildVerticalRibbon(seg, lat, 0.62, 0.9));
          for (let s = 3; s < seg.length - 2; s += 6) {
            const f = this.network.sampleFrame(def.id, s, lat);
            dummy.position.set(f.position.x, f.position.y + 0.48, f.position.z);
            dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            guardrailPostMats.push(dummy.matrix.clone());
          }
        }
      }
    }

    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, receiveShadow = false) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.receiveShadow = receiveShadow;
      this.group.add(mesh);
      geos.forEach((g) => g.dispose());
    };

    addMerged(roadGeos, this.asphaltMaterial, true);
    addMerged(sidewalkGeos, this.sidewalkMat, true);
    addMerged(curbGeos, this.curbMat, false);
    addMerged(medianGeos, medianMat, true);
    addMerged(skirtGeos, underDeckMat, false);
    addMerged(whiteRibbonGeos, this.whiteMarkingMat, false);
    addMerged(whiteDashGeos, this.whiteMarkingMat, false);
    addMerged(yellowRibbonGeos, this.yellowMarkingMat, false);
    addMerged(tramStripGeos, tramStripMat, true);
    addMerged(tramRailGeos, this.railSteelMat, false);
    addMerged(guardrailRibbonGeos, this.guardrailMat, false);

    if (guardrailPostMats.length > 0) {
      const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.92, 0.14), this.guardrailMat, guardrailPostMats.length);
      guardrailPostMats.forEach((m, i) => posts.setMatrixAt(i, m));
      posts.instanceMatrix.needsUpdate = true;
      this.group.add(posts);
    }
  }

  /** Smooth paved circular aprons at every road junction so corners never show gaps. */
  private buildJunctionAprons(): void {
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x353b42,
      roughness: 0.88,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    for (const node of this.network.nodes) {
      if (node.ends.length < 2) continue;
      let maxHw = 8;
      for (const e of node.ends) {
        const seg = this.network.getSegment(e.segmentId);
        maxHw = Math.max(maxHw, seg.halfWidth + 2.5);
      }
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(maxHw, maxHw + 1.5, 0.5, 20), apronMat);
      cyl.position.set(node.position.x, node.position.y - 0.27, node.position.z);
      cyl.receiveShadow = true;
      this.group.add(cyl);
    }
  }

  private buildStopBays(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (const stop of BUS_STOPS) {
      const seg = this.network.getSegment(stop.segmentId);
      const hw = seg.halfWidth;
      const laneW = seg.def.laneWidth;
      const startS = Math.max(2, stop.s - 14);
      const endS = Math.min(seg.length - 2, stop.s + 14);
      const dir = stop.direction;
      const inner = dir * (hw - laneW + 0.25);
      const outer = dir * (hw - 0.18);
      const l = Math.min(inner, outer);
      const r = Math.max(inner, outer);

      geos.push(buildPartialMarkingRibbon(seg, startS, endS, l, l + 0.22, 0.052));
      geos.push(buildPartialMarkingRibbon(seg, startS, endS, r - 0.22, r, 0.052));
      geos.push(buildPartialMarkingRibbon(seg, startS, startS + 0.35, l, r, 0.052));
      geos.push(buildPartialMarkingRibbon(seg, endS - 0.35, endS, l, r, 0.052));
      for (let s = startS + 3; s < endS - 3; s += 5.5) {
        geos.push(buildPartialMarkingRibbon(seg, s, s + 0.42, l + 0.3, r - 0.3, 0.05));
      }
    }
    const merged = mergeGeometries(geos, false);
    if (merged) this.group.add(new THREE.Mesh(merged, this.stopBayMat));
    geos.forEach((g) => g.dispose());
  }

  private buildCrosswalks(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (const tl of TRAFFIC_LIGHTS) {
      const seg = this.network.getSegment(tl.segmentId);
      const hw = seg.halfWidth;
      const sLine = Math.max(4, tl.s - 4);
      geos.push(buildPartialMarkingRibbon(seg, sLine, sLine + 0.55, 0.2, hw - 0.3, 0.054));
      for (let lat = -hw + 1.0; lat <= hw - 1.0; lat += 1.4) {
        geos.push(buildPartialMarkingRibbon(seg, tl.s - 2.2, tl.s + 1.4, lat - 0.35, lat + 0.35, 0.048));
      }
    }
    const merged = mergeGeometries(geos, false);
    if (merged) this.group.add(new THREE.Mesh(merged, this.whiteMarkingMat));
    geos.forEach((g) => g.dispose());
  }

  /** Iconic 15 Temmuz Şehitler (Bosphorus) Suspension Bridge with twin braced H-towers & LEDs. */
  private buildBosphorusBridgeStructure(): void {
    const bridgeSeg = this.network.getSegment('bosphorus_bridge');
    const towerXs = [435, 845];
    const centerZ = -720;
    const deckHalfW = bridgeSeg.halfWidth + bridgeSeg.def.sidewalkWidth + 1.2;
    const towerH = 152;

    for (const tx of towerXs) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, centerZ);

      const pier = new THREE.Mesh(new THREE.BoxGeometry(19, 16, deckHalfW * 2 + 12), this.curbMat);
      pier.position.y = 4;
      tower.add(pier);

      for (const side of [-1, 1] as const) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(6.5, towerH, 5.2), this.bridgeSteelMat);
        leg.position.set(0, towerH * 0.5 + 4, side * (deckHalfW + 2.6));
        leg.castShadow = true;
        tower.add(leg);
      }

      for (const beamY of [42, 92, 140]) {
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(4.6, beamY === 140 ? 7.5 : 5.5, (deckHalfW + 3) * 2),
          this.bridgeSteelMat,
        );
        beam.position.set(0, beamY, 0);
        beam.castShadow = true;
        tower.add(beam);
      }

      // Diagonal X-bracing between upper tower bays
      for (const baseY of [46, 96]) {
        const spanZ = (deckHalfW + 2.6) * 2;
        const braceLen = Math.hypot(spanZ, 44);
        const ang = Math.atan2(44, spanZ);
        for (const sgn of [-1, 1] as const) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, braceLen), this.bridgeSteelMat);
          brace.position.set(0, baseY + 22, 0);
          brace.rotation.x = sgn * ang;
          tower.add(brace);
        }
      }

      const led = new THREE.Mesh(new THREE.BoxGeometry(5.1, 1.5, (deckHalfW + 3.2) * 2), this.bridgeLightMat);
      led.position.set(0, 145, 0);
      tower.add(led);

      this.group.add(tower);
    }

    const suspenderTransforms: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const cableYAt = (x: number): number => {
      if (x >= 435 && x <= 845) {
        const t = (x - 640) / 205;
        return 56 + t * t * (148 - 56);
      }
      if (x < 435) return 48 + THREE.MathUtils.clamp((x - 350) / 85, 0, 1) * (148 - 48);
      return 48 + THREE.MathUtils.clamp((930 - x) / 85, 0, 1) * (148 - 48);
    };

    for (const side of [-1, 1] as const) {
      const z = centerZ + side * (deckHalfW + 2.4);
      const pts: THREE.Vector3[] = [];
      for (let x = 350; x <= 930; x += 12) pts.push(new THREE.Vector3(x, cableYAt(x), z));
      const cableCurve = new THREE.CatmullRomCurve3(pts);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 64, 0.65, 8, false), this.bridgeCableMat));
      const ledCable = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 48, 0.28, 5, false), this.bridgeLightMat);
      ledCable.position.y += 0.6;
      this.group.add(ledCable);

      for (let x = 368; x <= 912; x += 14) {
        if (Math.abs(x - 435) < 8 || Math.abs(x - 845) < 8) continue;
        const topY = cableYAt(x);
        const len = Math.max(2, topY - 48.5);
        dummy.position.set(x, 48.5 + len * 0.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, len, 1);
        dummy.updateMatrix();
        suspenderTransforms.push(dummy.matrix.clone());
      }
    }

    const suspenders = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.18, 1, 5),
      this.bridgeCableMat,
      suspenderTransforms.length,
    );
    suspenderTransforms.forEach((m, i) => suspenders.setMatrixAt(i, m));
    suspenders.instanceMatrix.needsUpdate = true;
    this.group.add(suspenders);
  }

  /** Galata Bridge lower restaurant promenade & piers spanning the Golden Horn. */
  private buildGalataBridgeStructure(): void {
    const seg = this.network.getSegment('galata_bridge');
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x626b73, roughness: 0.78 });
    const arcadeMat = new THREE.MeshStandardMaterial({
      color: 0x26323c,
      emissive: 0xffb35c,
      emissiveIntensity: 0.45,
      roughness: 0.5,
    });
    const pierGeo = new THREE.CylinderGeometry(1.4, 1.8, 12, 8);
    const cafeGeo = new THREE.BoxGeometry(seg.totalWidth + 6.5, 2.2, 24);

    for (let s = 32; s < seg.length - 30; s += 34) {
      const f = this.network.sampleFrame('galata_bridge', s, 0);
      const cafe = new THREE.Mesh(cafeGeo, arcadeMat);
      cafe.position.set(f.position.x, f.position.y - 3.6, f.position.z);
      this.group.add(cafe);

      for (const side of [-1, 1] as const) {
        const p = new THREE.Mesh(pierGeo, pierMat);
        p.position.set(
          f.position.x + f.right.x * side * (seg.halfWidth + 2),
          1.2,
          f.position.z + f.right.z * side * (seg.halfWidth + 2),
        );
        this.group.add(p);
      }
    }
  }
}
