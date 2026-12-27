import * as THREE from 'three';
import { BUS_STOPS } from '../sim/RouteDefinitions';
import type { BusState } from '../types';
import { type RoadNetwork, yawForward, yawRight } from '../world/RoadNetwork';

interface Pedestrian {
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  phase: number;
  isStroller: boolean;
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
        const distToDoor = p.basePos.distanceTo(this.tmpDoor);
        if (bus.doorsOpen && Math.abs(bus.speed) < 0.8 && distToDoor < 11.5) {
          // Alternate boarding toward front door & subtle alighting sway near mid door
          const target = Math.floor(p.phase) % 3 === 0 ? this.tmpMidDoor : this.tmpDoor;
          p.mesh.position.lerp(target, Math.min(1, dt * 1.4));
          p.mesh.position.y = p.basePos.y + Math.abs(Math.sin(elapsed * 6 + p.phase)) * 0.055;
          p.mesh.rotation.z = Math.sin(elapsed * 6 + p.phase) * 0.05;
        } else {
          p.mesh.position.lerp(p.basePos, Math.min(1, dt * 2.0));
          p.mesh.position.y = p.basePos.y + Math.sin(elapsed * 1.8 + p.phase) * 0.02;
          p.mesh.rotation.z = 0;
        }
      }
    }
  }
}
