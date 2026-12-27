import * as THREE from 'three';
import { BUS_STOPS } from '../sim/RouteDefinitions';
import type { BusState } from '../types';
import { type RoadNetwork, yawForward, yawRight } from '../world/RoadNetwork';

interface Pedestrian {
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  phase: number;
  isStroller: boolean;
  state?: 'waiting' | 'boarding' | 'riding' | 'alighting' | 'gone';
  boardedVisit?: number;
  slot?: number;
  segmentId?: string;
  s?: number;
  dir?: 1 | -1;
  lat?: number;
}

const SHIRT_COLORS = [0xc0392b, 0x2980b9, 0x27ae60, 0x8e44ad, 0xd35400, 0x34495e, 0xecf0f1, 0x16a085];

export class PedestrianManager {
  readonly group = new THREE.Group();
  private readonly pedestrians: Pedestrian[] = [];
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpDoor = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly lastBusPos = new THREE.Vector3();
  private doorsWereOpen = false;
  private visit = 0;
  private boardTimer = 0;

  constructor(private readonly network: RoadNetwork) {
    const bodyGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.92, 6);
    const headGeo = new THREE.SphereGeometry(0.16, 7, 6);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xdfb79a, roughness: 0.78 });

    let colorIdx = 0;
    const makePerson = (): THREE.Group => {
      const g = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({ color: SHIRT_COLORS[colorIdx++ % SHIRT_COLORS.length], roughness: 0.85 });
      const body = new THREE.Mesh(bodyGeo, shirtMat);
      body.position.y = 0.92;
      body.castShadow = true;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 1.54;
      g.add(body, head);
      return g;
    };

    for (const stop of BUS_STOPS) {
      const seg = network.getSegment(stop.segmentId);
      const count = Math.min(7, Math.max(3, Math.round(stop.initialQueue * 0.6)));
      for (let i = 0; i < count; i++) {
        const sPos = stop.s - 2.5 + i * 1.1;
        const lat = stop.direction * (seg.halfWidth + 1.45 + (i % 2) * 0.55);
        const f = network.sampleFrame(stop.segmentId, sPos, lat);
        const p = makePerson();
        const base = f.position.clone().add(new THREE.Vector3(0, 0.22, 0));
        p.position.copy(base);
        this.group.add(p);
        this.pedestrians.push({ mesh: p, basePos: base, phase: i * 1.3, isStroller: false });
      }
    }

    const strollSegs = [
      'sultangazi_cebeci_cad',
      'alibeykoy_arterial',
      'eminonu_sahil',
      'karakoy_kabatas',
      'dolmabahce_besiktas',
      'mecidiyekoy_sisli',
    ];
    for (const segId of strollSegs) {
      const seg = network.getSegment(segId);
      for (let i = 0; i < 6; i++) {
        const s = 25 + i * (seg.length / 7);
        const side = i % 2 === 0 ? 1 : -1;
        const lat = side * (seg.halfWidth + 2.2);
        const f = network.sampleFrame(segId, s, lat);
        const p = makePerson();
        const base = f.position.clone().add(new THREE.Vector3(0, 0.22, 0));
        p.position.copy(base);
        this.group.add(p);
        this.pedestrians.push({
          mesh: p,
          basePos: base,
          phase: i * 0.9,
          isStroller: true,
          segmentId: segId,
          s,
          dir: i % 2 === 0 ? 1 : -1,
          lat,
        });
      }
    }
  }

  /** Moves at walking pace and reports arrival. */
  private walk(pos: THREE.Vector3, target: THREE.Vector3, dt: number): boolean {
    const dist = pos.distanceTo(target);
    if (dist < 0.15) return true;
    pos.lerp(target, Math.min(1, (1.7 * dt) / dist));
    return false;
  }

  private freeSlot(): number {
    const used = new Set(this.pedestrians.filter((p) => p.state === 'riding').map((p) => p.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    return slot;
  }

  /** Sends every passenger back to their shelter (new shift, route or variant). */
  reset(): void {
    this.doorsWereOpen = false;
    this.boardTimer = 0;
    for (const p of this.pedestrians) {
      if (p.isStroller) continue;
      p.state = 'waiting';
      p.mesh.visible = true;
      p.mesh.position.copy(p.basePos);
    }
  }

  get count(): number {
    return this.pedestrians.length;
  }

  private readonly tmpMidDoor = new THREE.Vector3();

  update(dt: number, elapsed: number, bus: BusState): void {
    // True right-hand kerbside doors: front boarding (+fwd*4.0), mid alighting (+fwd*0.2)
    yawForward(bus.yaw, this.tmpFwd);
    yawRight(bus.yaw, this.tmpRight);
    this.tmpDoor.copy(bus.position).addScaledVector(this.tmpRight, 1.35).addScaledVector(this.tmpFwd, 4.0);
    this.tmpMidDoor.copy(bus.position).addScaledVector(this.tmpRight, 1.45).addScaledVector(this.tmpFwd, 0.2);

    // A jump means restart or route change: everyone returns to their shelter
    if (this.lastBusPos.distanceTo(bus.position) > 20) {
      for (const p of this.pedestrians) {
        if (p.isStroller) continue;
        p.state = 'waiting';
        p.mesh.visible = true;
        p.mesh.position.copy(p.basePos);
      }
    }
    this.lastBusPos.copy(bus.position);
    const open = bus.doorsOpen && Math.abs(bus.speed) < 0.8;
    if (open && !this.doorsWereOpen) this.visit++;
    this.doorsWereOpen = open;
    this.boardTimer = Math.max(0, this.boardTimer - dt);
    let inLine = 0;

    for (const p of this.pedestrians) {
      if (p.isStroller && p.segmentId && p.s !== undefined && p.dir && p.lat !== undefined) {
        const seg = this.network.getSegment(p.segmentId);
        p.s += p.dir * 1.35 * dt;
        if (p.s > seg.length - 12) p.dir = -1;
        if (p.s < 12) p.dir = 1;
        const f = this.network.sampleFrame(p.segmentId, p.s, p.lat);
        p.mesh.position.set(
          f.position.x,
          f.position.y + 0.22 + Math.abs(Math.sin(elapsed * 5.2 + p.phase)) * 0.06,
          f.position.z,
        );
        p.mesh.rotation.z = Math.sin(elapsed * 5.2 + p.phase) * 0.04;
      } else {
        const state = p.state ?? 'waiting';
        const pos = p.mesh.position;
        p.mesh.rotation.set(0, 0, 0);
        if (state === 'waiting') {
          p.mesh.visible = true;
          if (open && p.basePos.distanceTo(this.tmpDoor) < 14) {
            // Line up at the kerb, then step aboard one at a time
            this.tmpTarget.copy(this.tmpDoor).addScaledVector(this.tmpRight, 0.7 + inLine * 0.55);
            this.tmpTarget.y = p.basePos.y;
            this.walk(pos, this.tmpTarget, dt);
            if (inLine === 0 && this.boardTimer === 0 && pos.distanceTo(this.tmpTarget) < 0.2) {
              p.state = 'boarding';
              this.boardTimer = 0.8;
            }
            inLine++;
          } else {
            this.walk(pos, p.basePos, dt);
          }
        } else if (state === 'boarding') {
          if (!open) p.state = 'waiting';
          else if (this.walk(pos, this.tmpDoor, dt)) {
            p.state = 'riding';
            p.boardedVisit = this.visit;
            p.slot = this.freeSlot();
          }
        } else if (state === 'riding') {
          const slot = p.slot ?? 0;
          const seated = slot < 12;
          // Seats along both walls, then standing passengers holding the rails
          const x = seated ? (slot % 2 ? 0.8 : -0.8) : slot % 2 ? 0.25 : -0.25;
          const z = seated ? 1.8 - Math.floor(slot / 2) * 1.0 : 1.2 - (slot - 12) * 0.7;
          const sway = seated ? 0.3 : 1;
          pos
            .copy(bus.position)
            .addScaledVector(this.tmpRight, x + bus.cabinSwayX * sway * 0.5)
            .addScaledVector(this.tmpFwd, z + bus.cabinSwayZ * sway);
          pos.y += seated ? -0.02 : 0.28;
          if (open && this.visit > (p.boardedVisit ?? 0) && (slot + this.visit) % 2 === 0) {
            p.state = 'alighting';
            pos.copy(this.tmpMidDoor);
          }
        } else if (state === 'alighting') {
          this.tmpTarget.copy(this.tmpMidDoor).addScaledVector(this.tmpRight, 3);
          if (this.walk(pos, this.tmpTarget, dt)) {
            p.state = 'gone';
            p.mesh.visible = false;
          }
        } else if (p.basePos.distanceTo(bus.position) > 60) {
          p.state = 'waiting';
          pos.copy(p.basePos);
        }
      }
    }
  }
}
