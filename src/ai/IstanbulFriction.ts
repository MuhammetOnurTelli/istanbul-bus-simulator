import * as THREE from 'three';
import { DOUBLE_PARKED_SPOTS, TRAFFIC_LIGHTS } from '../sim/RouteDefinitions';
import type { DoubleParkedSpot, OBB2, TrafficLightColor, TrafficLightState } from '../types';
import type { RoadNetwork } from '../world/RoadNetwork';

export interface DoubleParkedObstacle {
  def: DoubleParkedSpot;
  lateralOffset: number;
  worldPos: THREE.Vector3;
  yaw: number;
  obb: OBB2;
  hazardMats: THREE.MeshBasicMaterial[];
}

export class IstanbulFriction {
  readonly group = new THREE.Group();
  readonly lightStates: TrafficLightState[] = [];
  readonly doubleParked: DoubleParkedObstacle[] = [];

  constructor(private readonly network: RoadNetwork) {
    for (const def of TRAFFIC_LIGHTS) {
      const f = network.sampleFrame(def.segmentId, def.s, 0);
      this.lightStates.push({
        def,
        color: 'green',
        remainingSec: def.greenDuration,
        worldPos: f.position.clone(),
      });
    }

    for (const dp of DOUBLE_PARKED_SPOTS) {
      const lat = network.getLaneCenterOffset(dp.segmentId, dp.direction, 0);
      const f = network.sampleFrame(dp.segmentId, dp.s, lat);
      const dirVec = dp.direction === 1 ? f.tangent : f.tangent.clone().negate();
      const yaw = Math.atan2(dirVec.x, dirVec.z);

      const g = new THREE.Group();
      g.position.copy(f.position);
      g.rotation.y = yaw;

      const isVan = dp.vehicleType === 'van';
      const bodyColor = isVan ? 0xeef1f4 : dp.vehicleType === 'taxi' ? 0xf6c114 : 0x627382;
      const bodyLen = isVan ? 5.2 : 4.2;
      const bodyH = isVan ? 2.15 : 1.38;
      const bodyW = isVan ? 2.02 : 1.78;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, bodyH, bodyLen),
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45, metalness: 0.25 }),
      );
      body.position.y = 0.42 + bodyH * 0.5;
      body.castShadow = true;
      g.add(body);

      if (!isVan) {
        const cab = new THREE.Mesh(
          new THREE.BoxGeometry(bodyW * 0.88, 0.55, bodyLen * 0.5),
          new THREE.MeshStandardMaterial({ color: 0x222c36, roughness: 0.2 }),
        );
        cab.position.set(0, 0.42 + bodyH + 0.12, -0.2);
        g.add(cab);
      }

      const hMat = new THREE.MeshBasicMaterial({ color: 0xffa818 });
      const bGeo = new THREE.BoxGeometry(0.18, 0.14, 0.08);
      for (const sx of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          const m = new THREE.Mesh(bGeo, hMat);
          m.position.set(sx * (bodyW * 0.42), 0.78, sz * (bodyLen * 0.5 + 0.02));
          g.add(m);
        }
      }

      this.group.add(g);
      this.doubleParked.push({
        def: dp,
        lateralOffset: lat,
        worldPos: f.position.clone(),
        yaw,
        obb: { cx: f.position.x, cz: f.position.z, hx: bodyW * 0.5, hz: bodyLen * 0.5, yaw },
        hazardMats: [hMat],
      });
    }
  }

  getObstacleOBBs(): OBB2[] {
    return this.doubleParked.map((d) => d.obb);
  }

  update(elapsed: number): void {
    for (const st of this.lightStates) {
      const def = st.def;
      const total = def.greenDuration + def.yellowDuration + def.redDuration;
      const t = (elapsed + def.phaseOffset) % total;
      let color: TrafficLightColor = 'green';
      let rem = 0;
      if (t < def.greenDuration) {
        color = 'green';
        rem = def.greenDuration - t;
      } else if (t < def.greenDuration + def.yellowDuration) {
        color = 'yellow';
        rem = def.greenDuration + def.yellowDuration - t;
      } else {
        color = 'red';
        rem = total - t;
      }
      st.color = color;
      st.remainingSec = rem;
    }

    const on = Math.floor(elapsed * 3.6) % 2 === 0;
    for (const obs of this.doubleParked) {
      for (const m of obs.hazardMats) m.color.setHex(on ? 0xffae19 : 0x3b2608);
    }
  }

  getUpcomingLight(
    segmentId: string,
    s: number,
    direction: 1 | -1,
    lookAhead: number,
  ): { state: TrafficLightState; dist: number } | null {
    if (direction !== 1) return null;
    let best: { state: TrafficLightState; dist: number } | null = null;
    for (const st of this.lightStates) {
      if (st.def.segmentId !== segmentId) continue;
      const dist = st.def.s - 4.5 - s;
      if (dist > -2 && dist < lookAhead) {
        if (!best || dist < best.dist) best = { state: st, dist };
      }
    }
    return best;
  }

  getUpcomingDoubleParked(
    segmentId: string,
    s: number,
    direction: 1 | -1,
    lateralOffset: number,
    lookAhead: number,
  ): DoubleParkedObstacle | null {
    for (const obs of this.doubleParked) {
      if (obs.def.segmentId !== segmentId || obs.def.direction !== direction) continue;
      const dist = (obs.def.s - s) * direction;
      if (dist > -3 && dist < lookAhead && Math.abs(obs.lateralOffset - lateralOffset) < 2.2) {
        return obs;
      }
    }
    return null;
  }
}
