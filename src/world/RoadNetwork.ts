import * as THREE from 'three';
import type { Direction, RoadFrame, RoadProjection, RoadSegmentDef, SegmentExit } from '../types';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Shared junction anchors — connected splines reference the SAME object so endpoints coincide.
 * Coordinates in metres, Y-up:
 *   +X = east (Asian shore), -Z = north (up Bosphorus / Sultangazi), +Z = south (Eminönü / Haliç).
 */
const A = {
  EMINONU_WEST: { x: -760, y: 3.4, z: 222 },
  EMINONU_PIER: { x: -460, y: 3.4, z: 228 },
  GALATA_NORTH: { x: -460, y: 3.8, z: -24 },
  KABATAS: { x: -165, y: 3.6, z: -210 },
  BESIKTAS: { x: 145, y: 4.0, z: -485 },
  MECIDIYEKOY: { x: -180, y: 56.0, z: -835 },
  TAKSIM: { x: -345, y: 54.0, z: -415 },
  BRIDGE_WEST: { x: 350, y: 46.0, z: -720 },
  BRIDGE_EAST: { x: 930, y: 46.0, z: -720 },
  // 50H Sultangazi / Cebeci / Alibeyköy Metro Corridor
  CEBECI_ENTRY: { x: -1210, y: 78.0, z: -1080 },
  SULTANGAZI_EAST: { x: -860, y: 62.0, z: -960 },
  YESILPINAR_SOUTH: { x: -640, y: 34.0, z: -590 },
  ALIBEYKOY_METRO: { x: -820, y: 8.0, z: -260 },
};

export const ROAD_SEGMENTS: RoadSegmentDef[] = [
  {
    id: 'eminonu_sahil',
    name: 'Eminönü — Sirkeci Sahil',
    points: [A.EMINONU_WEST, { x: -670, y: 3.4, z: 268 }, { x: -545, y: 3.4, z: 266 }, A.EMINONU_PIER],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.7,
    sidewalkWidth: 3.2,
    hasMedian: false,
    hasTram: true,
    hasGuardrail: false,
    speedLimitKmh: 50,
    district: 'historic',
  },
  {
    id: 'galata_bridge',
    name: 'Galata Köprüsü',
    points: [A.EMINONU_PIER, { x: -460, y: 5.6, z: 150 }, { x: -460, y: 6.2, z: 60 }, A.GALATA_NORTH],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.6,
    sidewalkWidth: 4.0,
    hasMedian: true,
    hasTram: true,
    hasGuardrail: true,
    bridgeType: 'galata',
    speedLimitKmh: 50,
    district: 'historic',
  },
  {
    id: 'karakoy_kabatas',
    name: 'Karaköy — Kabataş Sahil',
    points: [A.GALATA_NORTH, { x: -395, y: 3.8, z: -98 }, { x: -290, y: 3.6, z: -160 }, A.KABATAS],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.7,
    sidewalkWidth: 3.5,
    hasMedian: false,
    hasTram: true,
    hasGuardrail: false,
    speedLimitKmh: 50,
    district: 'waterfront',
    shoreOffset: 20,
  },
  {
    id: 'dolmabahce_besiktas',
    name: 'Dolmabahçe — Beşiktaş',
    points: [A.KABATAS, { x: -65, y: 3.8, z: -290 }, { x: 45, y: 4.0, z: -385 }, A.BESIKTAS],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.8,
    sidewalkWidth: 3.5,
    hasMedian: true,
    hasTram: false,
    hasGuardrail: false,
    speedLimitKmh: 50,
    district: 'waterfront',
    shoreOffset: 62,
  },
  {
    id: 'barbaros_climb',
    name: 'Barbaros Bulvarı',
    points: [A.BESIKTAS, { x: 75, y: 18.0, z: -610 }, { x: -25, y: 40.0, z: -745 }, A.MECIDIYEKOY],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.8,
    sidewalkWidth: 3.0,
    hasMedian: true,
    hasTram: false,
    hasGuardrail: false,
    speedLimitKmh: 60,
    district: 'modern',
  },
  {
    id: 'mecidiyekoy_sisli',
    name: 'Mecidiyeköy — Şişli — Taksim',
    points: [A.MECIDIYEKOY, { x: -295, y: 55.0, z: -760 }, { x: -350, y: 55.0, z: -600 }, A.TAKSIM],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.7,
    sidewalkWidth: 3.4,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: false,
    speedLimitKmh: 50,
    district: 'urban',
  },
  {
    id: 'gumussuyu_descent',
    name: 'Gümüşsuyu — İnönü Cad.',
    points: [A.TAKSIM, { x: -315, y: 42.0, z: -315 }, { x: -245, y: 20.0, z: -250 }, A.KABATAS],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.6,
    sidewalkWidth: 3.0,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 50,
    district: 'urban',
  },
  {
    id: 'eminonu_return',
    name: 'Unkapanı Bağlantısı',
    points: [
      A.GALATA_NORTH,
      { x: -600, y: 4.6, z: -44 },
      { x: -770, y: 8.5, z: 20 },
      { x: -800, y: 9.0, z: 105 },
      { x: -792, y: 7.0, z: 175 },
      A.EMINONU_WEST,
    ],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.6,
    sidewalkWidth: 2.6,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 50,
    district: 'historic',
  },
  {
    id: 'besiktas_bridge_approach',
    name: 'Ortaköy — Köprü Bağlantısı',
    points: [A.BESIKTAS, { x: 205, y: 12.0, z: -575 }, { x: 255, y: 28.0, z: -670 }, { x: 305, y: 41.5, z: -718 }, A.BRIDGE_WEST],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.7,
    sidewalkWidth: 2.2,
    hasMedian: true,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 70,
    district: 'waterfront',
    shoreOffset: 24,
  },
  {
    id: 'bosphorus_bridge',
    name: '15 Temmuz Şehitler Köprüsü',
    points: [A.BRIDGE_WEST, { x: 495, y: 49.0, z: -720 }, { x: 640, y: 50.8, z: -720 }, { x: 785, y: 49.0, z: -720 }, A.BRIDGE_EAST],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.9,
    sidewalkWidth: 1.8,
    hasMedian: true,
    hasTram: false,
    hasGuardrail: true,
    bridgeType: 'bosphorus',
    speedLimitKmh: 80,
    district: 'bridge',
  },
  {
    id: 'beylerbeyi_loop',
    name: 'Beylerbeyi (Anadolu Yakası)',
    points: [
      A.BRIDGE_EAST,
      { x: 1055, y: 26.0, z: -722 },
      { x: 1185, y: 10.0, z: -785 },
      { x: 1200, y: 9.0, z: -875 },
      { x: 1080, y: 14.0, z: -900 },
      { x: 975, y: 34.0, z: -825 },
      A.BRIDGE_EAST,
    ],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.7,
    sidewalkWidth: 2.8,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 50,
    district: 'asian',
  },
  // === 50H (İBB Cebeci Peronlar – Alibeyköy Metro) Corridor ===
  {
    id: 'cebeci_peronlar_loop',
    name: 'İBB Cebeci Peronlar',
    points: [
      A.CEBECI_ENTRY,
      { x: -1315, y: 78.0, z: -1115 },
      { x: -1355, y: 78.0, z: -1035 },
      { x: -1290, y: 78.0, z: -990 },
      A.CEBECI_ENTRY,
    ],
    forwardLanes: 2,
    backwardLanes: 1,
    laneWidth: 3.6,
    sidewalkWidth: 3.6,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: false,
    speedLimitKmh: 30,
    district: 'urban',
  },
  {
    id: 'sultangazi_cebeci_cad',
    name: 'Cebeci — Sultangazi Caddesi',
    points: [
      A.CEBECI_ENTRY,
      { x: -1095, y: 74.0, z: -1060 },
      { x: -975, y: 68.0, z: -1020 },
      A.SULTANGAZI_EAST,
    ],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.55,
    sidewalkWidth: 3.2,
    hasMedian: true,
    hasTram: false,
    hasGuardrail: false,
    speedLimitKmh: 50,
    district: 'urban',
  },
  {
    id: 'habibler_yokus_baglanti',
    name: 'Habibler — Gazi — Yeşilpınar',
    points: [
      A.SULTANGAZI_EAST,
      { x: -790, y: 74.0, z: -865 },
      { x: -715, y: 64.0, z: -745 },
      { x: -660, y: 46.0, z: -660 },
      A.YESILPINAR_SOUTH,
    ],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.55,
    sidewalkWidth: 2.8,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 50,
    district: 'urban',
  },
  {
    id: 'alibeykoy_arterial',
    name: 'Vardar Bulvarı — Alibeyköy',
    points: [
      A.YESILPINAR_SOUTH,
      { x: -675, y: 24.0, z: -490 },
      { x: -735, y: 14.0, z: -380 },
      A.ALIBEYKOY_METRO,
    ],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.65,
    sidewalkWidth: 3.2,
    hasMedian: true,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 55,
    district: 'urban',
  },
  {
    id: 'alibeykoy_metro_loop',
    name: 'Alibeyköy Metro Peronlar',
    points: [
      A.ALIBEYKOY_METRO,
      { x: -910, y: 8.5, z: -290 },
      { x: -935, y: 9.0, z: -365 },
      { x: -865, y: 8.5, z: -385 },
      A.ALIBEYKOY_METRO,
    ],
    forwardLanes: 2,
    backwardLanes: 1,
    laneWidth: 3.6,
    sidewalkWidth: 3.6,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: false,
    speedLimitKmh: 30,
    district: 'modern',
  },
  {
    id: 'alibeykoy_halic_link',
    name: 'Alibeyköy — Haliç Bağlantısı',
    points: [
      A.ALIBEYKOY_METRO,
      { x: -840, y: 6.5, z: -120 },
      { x: -825, y: 5.5, z: 65 },
      A.EMINONU_WEST,
    ],
    forwardLanes: 2,
    backwardLanes: 2,
    laneWidth: 3.6,
    sidewalkWidth: 2.5,
    hasMedian: false,
    hasTram: false,
    hasGuardrail: true,
    speedLimitKmh: 60,
    district: 'waterfront',
  },
];

export interface BakedSegment {
  def: RoadSegmentDef;
  index: number;
  curve: THREE.CatmullRomCurve3;
  length: number;
  halfWidth: number;
  totalWidth: number;
  samples: RoadFrame[];
  sampleStep: number;
  bounds: THREE.Box3;
}

export interface RoadNode {
  id: number;
  position: THREE.Vector3;
  ends: Array<{ segmentId: string; atEnd: boolean }>;
}

interface HashedSample {
  seg: BakedSegment;
  frame: RoadFrame;
}

const HASH_CELL = 40;

export class RoadNetwork {
  readonly segments = new Map<string, BakedSegment>();
  readonly segmentList: BakedSegment[] = [];
  readonly nodes: RoadNode[] = [];
  private readonly hash = new Map<string, HashedSample[]>();

  constructor(defs: RoadSegmentDef[] = ROAD_SEGMENTS) {
    defs.forEach((def, index) => this.bakeSegment(def, index));
    this.buildNodes();
  }

  private bakeSegment(def: RoadSegmentDef, index: number): void {
    const vecs = def.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.5);
    curve.arcLengthDivisions = 600;
    const length = curve.getLength();
    const totalWidth = (def.forwardLanes + def.backwardLanes) * def.laneWidth + (def.hasMedian ? 1.4 : 0);
    const halfWidth = totalWidth * 0.5;
    const count = Math.max(8, Math.ceil(length / 2.5));
    const step = length / count;
    const samples: RoadFrame[] = [];
    const bounds = new THREE.Box3();

    const baked: BakedSegment = { def, index, curve, length, halfWidth, totalWidth, samples, sampleStep: step, bounds };
    for (let i = 0; i <= count; i++) {
      const frame = this.frameAt(baked, i * step);
      samples.push(frame);
      bounds.expandByPoint(frame.position);
      const key = this.cellKey(frame.position.x, frame.position.z);
      let bucket = this.hash.get(key);
      if (!bucket) {
        bucket = [];
        this.hash.set(key, bucket);
      }
      bucket.push({ seg: baked, frame });
    }
    bounds.expandByScalar(halfWidth + def.sidewalkWidth + 8);
    this.segments.set(def.id, baked);
    this.segmentList.push(baked);
  }

  private cellKey(x: number, z: number): string {
    return `${Math.floor(x / HASH_CELL)},${Math.floor(z / HASH_CELL)}`;
  }

  private buildNodes(): void {
    for (const seg of this.segmentList) {
      for (const atEnd of [false, true]) {
        const p = atEnd ? seg.samples[seg.samples.length - 1].position : seg.samples[0].position;
        let node = this.nodes.find((n) => n.position.distanceTo(p) < 1.0);
        if (!node) {
          node = { id: this.nodes.length, position: p.clone(), ends: [] };
          this.nodes.push(node);
        }
        node.ends.push({ segmentId: seg.def.id, atEnd });
      }
    }
  }

  private frameAt(seg: BakedSegment, s: number): RoadFrame {
    const clamped = THREE.MathUtils.clamp(s, 0, seg.length);
    const u = seg.length > 0 ? clamped / seg.length : 0;
    const position = seg.curve.getPointAt(u);
    const tangent = seg.curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, WORLD_UP);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    const horiz = Math.hypot(tangent.x, tangent.z) || 1;
    return { position, tangent, right, up, slope: tangent.y / horiz, s: clamped, segmentId: seg.def.id };
  }

  getSegment(id: string): BakedSegment {
    const seg = this.segments.get(id);
    if (!seg) throw new Error(`Unknown road segment: ${id}`);
    return seg;
  }

  getAllSegments(): BakedSegment[] {
    return this.segmentList;
  }

  sampleFrame(segmentId: string, s: number, lateralOffset = 0): RoadFrame {
    const frame = this.frameAt(this.getSegment(segmentId), s);
    if (lateralOffset !== 0) frame.position.addScaledVector(frame.right, lateralOffset);
    return frame;
  }

  laneCount(segmentId: string, direction: Direction): number {
    const def = this.getSegment(segmentId).def;
    return direction === 1 ? def.forwardLanes : def.backwardLanes;
  }

  getLaneCenterOffset(segmentId: string, direction: Direction, laneIndex: number): number {
    const def = this.getSegment(segmentId).def;
    const medianHalf = def.hasMedian ? 0.7 : 0;
    const count = Math.max(1, direction === 1 ? def.forwardLanes : def.backwardLanes);
    const idx = THREE.MathUtils.clamp(laneIndex, 0, count - 1);
    return direction * (medianHalf + (count - idx - 0.5) * def.laneWidth);
  }

  getNodeAt(segmentId: string, atEnd: boolean): RoadNode {
    const node = this.nodes.find((n) => n.ends.some((e) => e.segmentId === segmentId && e.atEnd === atEnd));
    if (!node) throw new Error(`No node at ${segmentId}`);
    return node;
  }

  getExits(segmentId: string, direction: Direction): SegmentExit[] {
    const node = this.getNodeAt(segmentId, direction === 1);
    const exits: SegmentExit[] = [];
    for (const e of node.ends) {
      if (e.segmentId === segmentId) continue;
      const seg = this.getSegment(e.segmentId);
      const dir: Direction = e.atEnd ? -1 : 1;
      if (this.laneCount(e.segmentId, dir) <= 0) continue;
      exits.push({ segmentId: e.segmentId, direction: dir, s: e.atEnd ? seg.length : 0 });
    }
    return exits;
  }

  nodeDegree(segmentId: string, atEnd: boolean): number {
    return this.getNodeAt(segmentId, atEnd).ends.length;
  }

  forEachSampleNear(x: number, z: number, radius: number, cb: (seg: BakedSegment, frame: RoadFrame) => void): void {
    const c0x = Math.floor((x - radius) / HASH_CELL);
    const c1x = Math.floor((x + radius) / HASH_CELL);
    const c0z = Math.floor((z - radius) / HASH_CELL);
    const c1z = Math.floor((z + radius) / HASH_CELL);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const bucket = this.hash.get(`${cx},${cz}`);
        if (!bucket) continue;
        for (const h of bucket) cb(h.seg, h.frame);
      }
    }
  }

  projectPoint(pos: THREE.Vector3, hintSegmentId?: string): RoadProjection {
    let bestSeg: BakedSegment | null = null;
    let bestSample: RoadFrame | null = null;
    let bestScore = Infinity;
    const consider = (seg: BakedSegment, f: RoadFrame) => {
      const dx = pos.x - f.position.x;
      const dz = pos.z - f.position.z;
      const dy = pos.y - f.position.y;
      let score = dx * dx + dz * dz + dy * dy * 4;
      if (seg.def.id === hintSegmentId) score *= 0.8;
      if (score < bestScore) {
        bestScore = score;
        bestSeg = seg;
        bestSample = f;
      }
    };
    this.forEachSampleNear(pos.x, pos.z, 30, consider);
    if (!bestSeg) {
      for (const seg of this.segmentList) for (const f of seg.samples) consider(seg, f);
    }
    const seg = bestSeg as unknown as BakedSegment;
    const base = bestSample as unknown as RoadFrame;

    let s = base.s;
    let frame = base;
    for (let i = 0; i < 2; i++) {
      const ds = (pos.x - frame.position.x) * frame.tangent.x + (pos.z - frame.position.z) * frame.tangent.z;
      const horiz = Math.hypot(frame.tangent.x, frame.tangent.z) || 1;
      s = THREE.MathUtils.clamp(s + ds / horiz, 0, seg.length);
      frame = this.frameAt(seg, s);
    }
    const rx = pos.x - frame.position.x;
    const rz = pos.z - frame.position.z;
    return {
      segmentId: seg.def.id,
      s,
      lateralOffset: rx * frame.right.x + rz * frame.right.z,
      frame,
      distanceSq: rx * rx + rz * rz,
    };
  }

  getClearanceFromRoads(x: number, z: number, searchRadius = 90): { distToEdge: number; nearestY: number } {
    let minEdge = Infinity;
    let nearestY = 3.5;
    this.forEachSampleNear(x, z, searchRadius, (seg, f) => {
      const d = Math.hypot(x - f.position.x, z - f.position.z) - (seg.halfWidth + seg.def.sidewalkWidth);
      if (d < minEdge) {
        minEdge = d;
        nearestY = f.position.y;
      }
    });
    return { distToEdge: minEdge, nearestY };
  }

  getCorridorInfo(x: number, z: number, blendDist: number): { blend: number; roadY: number; edgeDist: number } | null {
    let best = Infinity;
    let roadY = 0;
    this.forEachSampleNear(x, z, blendDist + 30, (seg, f) => {
      const core = seg.halfWidth + seg.def.sidewalkWidth + 4;
      const d = Math.max(0, Math.hypot(x - f.position.x, z - f.position.z) - core);
      if (d < best) {
        best = d;
        roadY = f.position.y;
      }
    });
    if (best >= blendDist) return null;
    const t = 1 - best / blendDist;
    return { blend: t * t * (3 - 2 * t), roadY, edgeDist: best };
  }
}

export function yawForward(yaw: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(Math.sin(yaw), 0, Math.cos(yaw));
}

export function yawRight(yaw: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(-Math.cos(yaw), 0, Math.sin(yaw));
}
