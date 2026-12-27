import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BusState, Direction, GraphicsQuality, OBB2 } from '../types';
import { type RoadNetwork, yawForward, yawRight } from '../world/RoadNetwork';
import type { IstanbulFriction } from './IstanbulFriction';

type VehicleKind = 'taxi' | 'dolmus' | 'van' | 'bus' | 'car';

interface AIVehicle {
  id: number;
  kind: VehicleKind;
  mesh: THREE.Group;
  brakeMat: THREE.MeshBasicMaterial;
  headMat: THREE.MeshBasicMaterial;
  leftSignalMat: THREE.MeshBasicMaterial;
  rightSignalMat: THREE.MeshBasicMaterial;
  segmentId: string;
  s: number;
  direction: Direction;
  laneIndex: number;
  targetLaneIndex: number;
  lateralOffset: number;
  speed: number;
  desiredSpeed: number;
  length: number;
  width: number;
  worldPos: THREE.Vector3;
  yaw: number;
  stuckTimer: number;
  dwellTimer: number;
  dwellCooldown: number;
  pullOutSignalTimer: number;
  waitingAtLight: boolean;
  braking: boolean;
  nextChoiceId: string | null;
}

const CAR_COLORS = [0xd4d8dc, 0x2c3b4c, 0x7c2d2d, 0x3b5c49, 0x565c66, 0xe8e4dc, 0x1e252e];

export class TrafficManager {
  readonly group = new THREE.Group();
  private readonly vehicles: AIVehicle[] = [];
  private nextId = 1;
  private stuckCount = 0;
  private activeLimit = 44;
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();

  constructor(
    private readonly network: RoadNetwork,
    private readonly friction: IstanbulFriction,
  ) {
    this.spawnFleet(44);
  }

  get activeCount(): number {
    return Math.min(this.vehicles.length, this.activeLimit);
  }

  get currentStuckCount(): number {
    return this.stuckCount;
  }

  setDensity(quality: GraphicsQuality): void {
    this.activeLimit = quality === 'high' ? 44 : quality === 'medium' ? 28 : 16;
    for (let i = 0; i < this.vehicles.length; i++) {
      this.vehicles[i].mesh.visible = i < this.activeLimit;
    }
  }

  getVehicleOBBs(): OBB2[] {
    const out: OBB2[] = [];
    const lim = this.activeCount;
    for (let i = 0; i < lim; i++) {
      const v = this.vehicles[i];
      out.push({ cx: v.worldPos.x, cz: v.worldPos.z, hx: v.width * 0.48, hz: v.length * 0.48, yaw: v.yaw });
    }
    return out;
  }

  /** Relocate any AI vehicle that spawned too close to the player on shift start/restart. */
  resetAroundPlayer(player: BusState): void {
    for (const v of this.vehicles) {
      if (v.worldPos.distanceTo(player.position) < 28) {
        const seg = this.network.getSegment(v.segmentId);
        v.s = (v.s + 60) % Math.max(40, seg.length - 20);
        const f = this.network.sampleFrame(v.segmentId, v.s, v.lateralOffset);
        v.worldPos.copy(f.position);
        v.mesh.position.copy(f.position);
        v.speed = v.desiredSpeed * 0.6;
        v.stuckTimer = 0;
      }
    }
  }

  private spawnFleet(count: number): void {
    const segs = this.network.getAllSegments();
    const kinds: VehicleKind[] = ['taxi', 'car', 'dolmus', 'car', 'van', 'taxi', 'bus', 'car'];

    for (let i = 0; i < count; i++) {
      const seg = segs[i % segs.length];
      const direction: Direction = seg.def.backwardLanes > 0 && i % 3 === 0 ? -1 : 1;
      const maxLanes = Math.max(1, this.network.laneCount(seg.def.id, direction));
      const laneIndex = i % maxLanes;
      let s = 24 + ((i * 79) % Math.max(44, seg.length - 48));
      const lat = this.network.getLaneCenterOffset(seg.def.id, direction, laneIndex);

      // Avoid spawning right on top of a double-parked van
      if (this.friction.getUpcomingDoubleParked(seg.def.id, s, direction, lat, 12)) {
        s = (s + 30) % Math.max(44, seg.length - 20);
      }

      // Never spawn inside another vehicle
      const span = Math.max(1, seg.length - 48);
      for (let tries = 0; tries < 20 && !this.isSpotClear(seg.def.id, direction, s, lat, 10.4, -1); tries++) {
        s = 24 + ((s - 24 + 17) % span);
      }

      this.vehicles.push(this.createVehicle(kinds[i % kinds.length], seg.def.id, s, direction, laneIndex));
    }
  }

  private createVehicle(
    kind: VehicleKind,
    segmentId: string,
    s: number,
    direction: Direction,
    laneIndex: number,
  ): AIVehicle {
    const g = new THREE.Group();
    const specs: Record<VehicleKind, { l: number; w: number; h: number; color: number; speed: number }> = {
      taxi: { l: 4.3, w: 1.78, h: 1.42, color: 0xf6c114, speed: 12.8 },
      dolmus: { l: 5.4, w: 2.02, h: 2.28, color: 0xf2c94c, speed: 11.2 },
      van: { l: 5.0, w: 1.98, h: 2.15, color: 0xe6ebef, speed: 10.6 },
      bus: { l: 10.4, w: 2.48, h: 3.05, color: this.nextId % 2 === 0 ? 0xb91c28 : 0xf4be17, speed: 9.8 },
      car: { l: 4.35, w: 1.8, h: 1.42, color: CAR_COLORS[this.nextId % CAR_COLORS.length], speed: 12.2 },
    };
    const sp = specs[kind];

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: sp.color,
      roughness: 0.34,
      metalness: 0.45,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e2c3a, roughness: 0.14, metalness: 0.35 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.9 });

    if (kind === 'car' || kind === 'taxi') {
      const lower = new THREE.Mesh(new RoundedBoxGeometry(sp.w, 0.68, sp.l, 3, 0.22), bodyMat);
      lower.position.y = 0.68;
      lower.castShadow = true;
      const cabin = new THREE.Mesh(new RoundedBoxGeometry(sp.w * 0.86, 0.56, sp.l * 0.54, 3, 0.2), glassMat);
      cabin.position.set(0, 1.24, -0.15);
      const roof = new THREE.Mesh(new RoundedBoxGeometry(sp.w * 0.84, 0.12, sp.l * 0.48, 2, 0.05), bodyMat);
      roof.position.set(0, 1.54, -0.15);
      g.add(lower, cabin, roof);
      if (kind === 'taxi') {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.22), new THREE.MeshBasicMaterial({ color: 0xffe484 }));
        sign.position.set(0, 1.66, 0.05);
        g.add(sign);
      }
    } else if (kind === 'dolmus') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(sp.w, sp.h - 0.38, sp.l), bodyMat);
      body.position.y = 0.38 + (sp.h - 0.38) * 0.5;
      body.castShadow = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.04, 0.62, sp.l * 0.86), glassMat);
      band.position.y = 1.65;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.05, 0.2, sp.l + 0.04), new THREE.MeshStandardMaterial({ color: 0x162436 }));
      stripe.position.y = 1.02;
      g.add(body, band, stripe);
    } else if (kind === 'bus') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(sp.w, 2.55, sp.l), bodyMat);
      body.position.y = 1.72;
      body.castShadow = true;
      const win = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.04, 1.05, sp.l - 0.4), glassMat);
      win.position.y = 2.08;
      g.add(body, win);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(sp.w, sp.h - 0.4, sp.l), bodyMat);
      body.position.y = 0.4 + (sp.h - 0.4) * 0.5;
      body.castShadow = true;
      const ws = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.9, 0.58, 0.14), glassMat);
      ws.position.set(0, 1.56, sp.l * 0.46);
      g.add(body, ws);
    }

    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const sx of [-1, 1] as const) {
      for (const sz of [-sp.l * 0.32, sp.l * 0.32]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(sx * (sp.w * 0.48), 0.35, sz);
        g.add(w);
      }
    }

    const headMat = new THREE.MeshBasicMaterial({ color: 0xe6e6e0 });
    const brakeMat = new THREE.MeshBasicMaterial({ color: 0x4a0f0f });
    const leftSignalMat = new THREE.MeshBasicMaterial({ color: 0x3b2806 });
    const rightSignalMat = new THREE.MeshBasicMaterial({ color: 0x3b2806 });
    for (const sx of [-1, 1] as const) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.05), headMat);
      hl.position.set(sx * (sp.w * 0.34), 0.72, sp.l * 0.5 + 0.02);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.05), brakeMat);
      bl.position.set(sx * (sp.w * 0.34), 0.78, -sp.l * 0.5 - 0.02);
      const sigMat = sx === 1 ? leftSignalMat : rightSignalMat;
      const sf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05), sigMat);
      sf.position.set(sx * (sp.w * 0.44), 0.88, sp.l * 0.5 + 0.02);
      const sr = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05), sigMat);
      sr.position.set(sx * (sp.w * 0.44), 0.94, -sp.l * 0.5 - 0.02);
      g.add(hl, bl, sf, sr);
    }

    const lat = this.network.getLaneCenterOffset(segmentId, direction, laneIndex);
    const frame = this.network.sampleFrame(segmentId, s, lat);
    const dirVec = direction === 1 ? frame.tangent : frame.tangent.clone().negate();
    const yaw = Math.atan2(dirVec.x, dirVec.z);
    g.position.copy(frame.position);
    g.rotation.y = yaw;
    this.group.add(g);

    return {
      id: this.nextId++,
      kind,
      mesh: g,
      brakeMat,
      headMat,
      leftSignalMat,
      rightSignalMat,
      segmentId,
      s,
      direction,
      laneIndex,
      targetLaneIndex: laneIndex,
      lateralOffset: lat,
      speed: sp.speed * 0.7,
      desiredSpeed: sp.speed + (Math.random() - 0.5) * 2.4,
      length: sp.l,
      width: sp.w,
      worldPos: frame.position.clone(),
      yaw,
      stuckTimer: 0,
      dwellTimer: 0,
      dwellCooldown: 12 + Math.random() * 18,
      pullOutSignalTimer: 0,
      waitingAtLight: false,
      braking: false,
      nextChoiceId: null,
    };
  }

  /** True when no vehicle occupies the stretch around this lane position. */
  private isSpotClear(segmentId: string, direction: Direction, s: number, lat: number, length: number, selfId: number): boolean {
    return !this.vehicles.some(
      (o) =>
        o.id !== selfId &&
        o.segmentId === segmentId &&
        o.direction === direction &&
        Math.abs(o.lateralOffset - lat) < 2.2 &&
        Math.abs(o.s - s) < (o.length + length) * 0.5 + 2,
    );
  }

  private laneClearForChange(v: AIVehicle, newLane: number): boolean {
    const newLat = this.network.getLaneCenterOffset(v.segmentId, v.direction, newLane);
    for (const other of this.vehicles) {
      if (other.id === v.id || other.segmentId !== v.segmentId || other.direction !== v.direction) continue;
      const otherTarget = this.network.getLaneCenterOffset(other.segmentId, other.direction, other.targetLaneIndex);
      if (Math.abs(other.lateralOffset - newLat) < 2.2 || Math.abs(otherTarget - newLat) < 0.5) {
        const ds = Math.abs(other.s - v.s);
        if (ds < (other.length + v.length) * 0.5 + 5.5) return false;
      }
    }
    return true;
  }

  update(dt: number, player: BusState, nightFactor: number): void {
    let stuck = 0;
    const lim = this.activeCount;
    const blinkOn = Math.floor(performance.now() / 320) % 2 === 0;

    for (let vi = 0; vi < lim; vi++) {
      const v = this.vehicles[vi];
      const seg = this.network.getSegment(v.segmentId);
      const maxLanes = Math.max(1, this.network.laneCount(v.segmentId, v.direction));
      const speedLimitMs = (seg.def.speedLimitKmh / 3.6) * 0.92;
      let targetSpeed = Math.min(v.desiredSpeed, speedLimitMs);
      let mustStop = false;
      v.waitingAtLight = false;

      // Authentic Istanbul Taxi hail & AI İETT Bus kerbside stop dwell with flashing blinkers
      v.dwellCooldown = Math.max(0, v.dwellCooldown - dt);
      v.pullOutSignalTimer = Math.max(0, v.pullOutSignalTimer - dt);
      if (v.dwellTimer > 0) {
        v.dwellTimer = Math.max(0, v.dwellTimer - dt);
        targetSpeed = 0;
        mustStop = true;
        if (v.dwellTimer === 0) v.pullOutSignalTimer = 3.2;
      } else if (
        (v.kind === 'taxi' || v.kind === 'bus') &&
        v.laneIndex === 0 &&
        v.dwellCooldown <= 0 &&
        v.s > 40 &&
        v.s < seg.length - 45 &&
        !seg.def.bridgeType &&
        Math.random() < 0.0022
      ) {
        v.dwellTimer = 3.2;
        v.dwellCooldown = 26 + Math.random() * 24;
      }

      // 1) Double-parked obstacle lane change with safe gap check
      const obstacle = this.friction.getUpcomingDoubleParked(v.segmentId, v.s, v.direction, v.lateralOffset, 30);
      if (obstacle) {
        if (maxLanes > 1 && v.laneIndex === 0) {
          if (this.laneClearForChange(v, 1)) v.targetLaneIndex = 1;
          else {
            targetSpeed = 0;
            mustStop = true;
          }
        } else {
          targetSpeed = Math.min(targetSpeed, 4.2);
        }
      } else if (v.targetLaneIndex !== 0 && maxLanes > 1 && v.kind === 'bus' && this.laneClearForChange(v, 0)) {
        v.targetLaneIndex = 0;
      }

      const targetLat = this.network.getLaneCenterOffset(v.segmentId, v.direction, v.targetLaneIndex);
      v.lateralOffset = THREE.MathUtils.lerp(v.lateralOffset, targetLat, Math.min(1, dt * 2.4));
      if (Math.abs(v.lateralOffset - targetLat) < 0.25) v.laneIndex = v.targetLaneIndex;

      // 2) Traffic light obedience (including cross-segment lookahead when approaching junction)
      const light = this.friction.getUpcomingLight(v.segmentId, v.s, v.direction, 32);
      if (light && (light.state.color === 'red' || (light.state.color === 'yellow' && light.dist > 6))) {
        v.waitingAtLight = true;
        if (light.dist < 10) {
          targetSpeed = 0;
          mustStop = true;
        } else {
          targetSpeed = Math.min(targetSpeed, (light.dist - 5) * 0.55);
        }
      }

      // 3) Lead vehicle check (same segment + cross-segment via getExits)
      let minGap = Infinity;
      let leadSpeed = targetSpeed;
      for (const other of this.vehicles) {
        if (other.id === v.id) continue;
        if (other.segmentId === v.segmentId && other.direction === v.direction) {
          const ds = (other.s - v.s) * v.direction - (other.length + v.length) * 0.5;
          if (ds > -1 && ds < 34 && Math.abs(other.lateralOffset - v.lateralOffset) < 2.2 && ds < minGap) {
            minGap = ds;
            leadSpeed = other.speed;
          }
        }
      }

      // Look across the junction so queues on the next segment are respected
      const remaining = v.direction === 1 ? seg.length - v.s : v.s;
      if (remaining < 34) {
        for (const exit of this.network.getExits(v.segmentId, v.direction)) {
          const length = this.network.getSegment(exit.segmentId).length;
          for (const other of this.vehicles) {
            if (other.id === v.id || other.segmentId !== exit.segmentId || other.direction !== exit.direction) continue;
            if (other.laneIndex !== v.laneIndex) continue;
            const fromEntry = exit.direction === 1 ? other.s : length - other.s;
            const ds = remaining + fromEntry - (other.length + v.length) * 0.5;
            if (ds < minGap) {
              minGap = ds;
              leadSpeed = other.speed;
            }
          }
        }
      }

      // 4) Player bus tractor + trailer collision avoidance & courtesy pull-out yield
      yawForward(v.yaw, this.tmpFwd);
      yawRight(v.yaw, this.tmpRight);
      const playerParts =
        player.variant === 'articulated'
          ? [
              { x: player.position.x, z: player.position.z, len: 8.8 },
              { x: player.trailerPos.x, z: player.trailerPos.z, len: 6.4 },
            ]
          : [{ x: player.position.x, z: player.position.z, len: 11.4 }];

      for (const pc of playerParts) {
        const dx = pc.x - v.worldPos.x;
        const dz = pc.z - v.worldPos.z;
        const along = dx * this.tmpFwd.x + dz * this.tmpFwd.z - (pc.len + v.length) * 0.5;
        const lat = Math.abs(dx * this.tmpRight.x + dz * this.tmpRight.z);
        if (along > -1.5 && along < 26 && lat < 2.9 && along < minGap) {
          minGap = along;
          leadSpeed = Math.max(0, player.speed);
        }
        // Yield politely to player signalling left out of a stop
        if (player.signal === 'left' && along > 0 && along < 19 && lat < 4.8 && Math.abs(player.speed) < 6) {
          targetSpeed = Math.min(targetSpeed, 2.0);
        }
      }

      // IDM-style car following
      if (minGap < 28) {
        const safeGap = 4.5 + v.speed * 0.85;
        if (minGap < 2.8) {
          targetSpeed = 0;
          mustStop = true;
        } else if (minGap < safeGap) {
          targetSpeed = Math.min(targetSpeed, leadSpeed * ((minGap - 2.0) / safeGap));
        }
      }

      const prevSpeed = v.speed;
      if (v.speed < targetSpeed) v.speed = Math.min(targetSpeed, v.speed + dt * 3.1);
      else v.speed = Math.max(targetSpeed, v.speed - dt * (mustStop ? 8.4 : 5.2));
      v.braking = v.speed < prevSpeed - 0.04 || (v.speed < 0.2 && mustStop);

      // Advance along spline & seamlessly pick valid exits from RoadNetwork.getExits()
      v.s += v.speed * v.direction * dt;
      if ((v.direction === 1 && v.s >= seg.length) || (v.direction === -1 && v.s <= 0)) {
        const exits = this.network.getExits(v.segmentId, v.direction);
        // Choose among exits with room; otherwise wait at the junction line
        const open = exits.filter((e) => {
          const length = this.network.getSegment(e.segmentId).length;
          const lanes = Math.max(1, this.network.laneCount(e.segmentId, e.direction));
          const lat = this.network.getLaneCenterOffset(e.segmentId, e.direction, Math.min(v.laneIndex, lanes - 1));
          return this.isSpotClear(e.segmentId, e.direction, e.direction === 1 ? 2 : length - 2, lat, v.length, v.id);
        });
        if (open.length > 0) {
          const exit = open[Math.floor(Math.random() * open.length)];
          const nextSeg = this.network.getSegment(exit.segmentId);
          v.segmentId = exit.segmentId;
          v.direction = exit.direction;
          v.s = exit.direction === 1 ? 2 : nextSeg.length - 2;
          const nl = Math.max(1, this.network.laneCount(exit.segmentId, exit.direction));
          v.laneIndex = Math.min(v.laneIndex, nl - 1);
          v.targetLaneIndex = v.laneIndex;
          v.lateralOffset = this.network.getLaneCenterOffset(v.segmentId, v.direction, v.laneIndex);
        } else {
          const back = (v.direction === 1 ? -1 : 1) as Direction;
          const at = THREE.MathUtils.clamp(v.s, 2, seg.length - 2);
          const lat = this.network.getLaneCenterOffset(v.segmentId, back, v.laneIndex);
          if (exits.length === 0 && this.isSpotClear(v.segmentId, back, at, lat, v.length, v.id)) {
            v.direction = back;
            v.lateralOffset = lat;
          } else {
            v.speed = 0;
          }
          v.s = at;
        }
      }

      // Anti-stuck watchdog (valid red-light or kerbside taxi/bus dwell never counted as stuck)
      if (v.speed < 0.25 && !v.waitingAtLight && v.dwellTimer <= 0) {
        v.stuckTimer += dt;
        if (v.stuckTimer > 5.0) {
          stuck++;
          // Queued vehicles wait their turn; only a long freeze counts as deadlock
          if (v.stuckTimer > (minGap < 6 ? 20 : 6.8)) {
            const ahead = THREE.MathUtils.clamp(v.s + 18 * v.direction, 4, seg.length - 4);
            if (this.isSpotClear(v.segmentId, v.direction, ahead, v.lateralOffset, v.length, v.id)) {
              v.s = ahead;
              v.speed = 4.2;
              v.stuckTimer = 0;
            }
          }
        }
      } else {
        v.stuckTimer = 0;
      }

      const frame = this.network.sampleFrame(v.segmentId, v.s, v.lateralOffset);
      const dirVec = v.direction === 1 ? frame.tangent : frame.tangent.clone().negate();
      v.yaw = Math.atan2(dirVec.x, dirVec.z);
      v.worldPos.copy(frame.position);
      v.mesh.position.copy(frame.position);
      v.mesh.rotation.set(-Math.atan(frame.slope * v.direction), v.yaw, 0);

      v.brakeMat.color.setHex(v.braking ? 0xff2626 : 0x4a0f0f);
      v.headMat.color.setHex(nightFactor > 0.25 ? 0xfff0c4 : 0xd2d6dc);
      const sigLeft = (v.targetLaneIndex > v.laneIndex || v.pullOutSignalTimer > 0) && blinkOn;
      const sigRight = (v.targetLaneIndex < v.laneIndex || v.dwellTimer > 0) && blinkOn;
      v.leftSignalMat.color.setHex(sigLeft ? 0xffb319 : 0x3b2806);
      v.rightSignalMat.color.setHex(sigRight ? 0xffb319 : 0x3b2806);
    }

    this.stuckCount = stuck;
  }
}
