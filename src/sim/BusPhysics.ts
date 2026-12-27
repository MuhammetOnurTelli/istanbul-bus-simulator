import * as THREE from 'three';
import type { BusState, BusVariant, GearMode, InputState, OBB2 } from '../types';
import { type RoadNetwork, yawForward, yawRight } from '../world/RoadNetwork';

const GRAVITY = 9.81;
const MAX_HITCH_ANGLE = THREE.MathUtils.degToRad(48);
const GEAR_RATIOS = [0, 3.36, 1.91, 1.42, 1.0, 0.72, 0.62];
const FINAL_DRIVE = 5.12;
const WHEEL_RADIUS = 0.51;
const MAX_STEER_ANGLE = THREE.MathUtils.degToRad(42);

/** 2D Separating Axis Theorem penetration resolver between two OBBs. */
function satPushOut(a: OBB2, b: OBB2): { nx: number; nz: number; depth: number } | null {
  const axes: Array<[number, number]> = [
    [Math.sin(a.yaw), Math.cos(a.yaw)],
    [-Math.cos(a.yaw), Math.sin(a.yaw)],
    [Math.sin(b.yaw), Math.cos(b.yaw)],
    [-Math.cos(b.yaw), Math.sin(b.yaw)],
  ];
  const dx = a.cx - b.cx;
  const dz = a.cz - b.cz;
  let minDepth = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  const project = (o: OBB2, ax: number, az: number): number => {
    const fx = Math.sin(o.yaw);
    const fz = Math.cos(o.yaw);
    const rx = -Math.cos(o.yaw);
    const rz = Math.sin(o.yaw);
    return Math.abs(ax * fx + az * fz) * o.hz + Math.abs(ax * rx + az * rz) * o.hx;
  };

  for (const [ax, az] of axes) {
    const ra = project(a, ax, az);
    const rb = project(b, ax, az);
    const dist = Math.abs(dx * ax + dz * az);
    const depth = ra + rb - dist;
    if (depth <= 0) return null;
    if (depth < minDepth) {
      minDepth = depth;
      const sign = dx * ax + dz * az >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNz = az * sign;
    }
  }
  return { nx: bestNx, nz: bestNz, depth: minDepth };
}

export class BusPhysics {
  readonly state: BusState;
  private onAirBrakeRelease?: (intensity: number) => void;
  private onCollision?: (impactSpeed: number) => void;
  private prevBrakeActive = false;
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpFrontPos = new THREE.Vector3();
  private readonly tmpRearPos = new THREE.Vector3();

  constructor(private readonly network: RoadNetwork, variant: BusVariant = 'solo') {
    this.state = this.createInitialState(variant);
  }

  setAirBrakeCallback(cb: (intensity: number) => void): void {
    this.onAirBrakeRelease = cb;
  }

  setCollisionCallback(cb: (impactSpeed: number) => void): void {
    this.onCollision = cb;
  }

  private createInitialState(variant: BusVariant): BusState {
    const startSeg = 'eminonu_sahil';
    const laneOffset = this.network.getLaneCenterOffset(startSeg, 1, 0);
    const frame = this.network.sampleFrame(startSeg, 48, laneOffset);
    const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);
    const trailerDist = variant === 'articulated' ? 7.8 : 0;
    const fwd = yawForward(yaw);

    return {
      variant,
      livery: 'red_iett',
      position: frame.position.clone(),
      yaw,
      pitch: -Math.atan(frame.slope),
      roll: 0,
      heave: 0,
      speed: 0,
      speedKmh: 0,
      acceleration: 0,
      lateralAccel: 0,
      jerk: 0,
      steeringAngle: 0,
      steeringWheelAngle: 0,
      wheelRotation: 0,
      rpm: 650,
      gearMode: 'D',
      gear: 1,
      shiftTimer: 0,
      airPressureBar: 8.3,
      fuelPct: 86,
      retarderLevel: 0,
      handbrake: false,
      hillHold: false,
      kneeling: false,
      kneelProgress: 0,
      doorsOpen: false,
      doorProgress: 0,
      signal: 'off',
      headlights: false,
      wipersOn: false,
      wiperPhase: 0,
      braking: false,
      hornActive: false,
      throttlePedal: 0,
      brakePedal: 0,
      cabinSwayX: 0,
      cabinSwayZ: 0,
      trailerYaw: yaw,
      trailerPitch: -Math.atan(frame.slope),
      hitchAngle: 0,
      trailerPos: frame.position.clone().addScaledVector(fwd, -trailerDist),
      currentSegmentId: startSeg,
      currentS: 48,
      travelSign: 1,
      lateralOffset: laneOffset,
      roadSlope: frame.slope,
      speedLimitKmh: this.network.getSegment(startSeg).def.speedLimitKmh,
      suspPitchVel: 0,
      suspRollVel: 0,
      suspHeaveVel: 0,
      suspPitchOffset: 0,
      suspRollOffset: 0,
      lastImpact: 0,
      curbScrape: false,
    };
  }

  placeOnRoad(segmentId: string, s: number, direction: 1 | -1 = 1): void {
    const laneOffset = this.network.getLaneCenterOffset(segmentId, direction, 0);
    const frame = this.network.sampleFrame(segmentId, s, laneOffset);
    const dirVec = direction === 1 ? frame.tangent : frame.tangent.clone().negate();
    const yaw = Math.atan2(dirVec.x, dirVec.z);
    const st = this.state;

    st.position.copy(frame.position);
    st.yaw = yaw;
    st.pitch = -Math.atan(frame.slope * direction);
    st.roll = 0;
    st.heave = 0;
    st.speed = 0;
    st.speedKmh = 0;
    st.acceleration = 0;
    st.lateralAccel = 0;
    st.jerk = 0;
    st.steeringAngle = 0;
    st.steeringWheelAngle = 0;
    st.rpm = 650;
    st.gearMode = 'D';
    st.gear = 1;
    st.shiftTimer = 0;
    st.airPressureBar = 8.3;
    st.fuelPct = 86;
    st.retarderLevel = 0;
    st.doorsOpen = false;
    st.doorProgress = 0;
    st.handbrake = false;
    st.hillHold = false;
    st.kneeling = false;
    st.kneelProgress = 0;
    st.signal = 'off';
    st.throttlePedal = 0;
    st.brakePedal = 0;
    st.cabinSwayX = 0;
    st.cabinSwayZ = 0;
    st.trailerYaw = yaw;
    st.trailerPitch = st.pitch;
    st.hitchAngle = 0;
    const trailerDist = st.variant === 'articulated' ? 7.8 : 0;
    st.trailerPos.copy(frame.position).addScaledVector(yawForward(yaw), -trailerDist);
    st.currentSegmentId = segmentId;
    st.currentS = s;
    st.travelSign = direction;
    st.lateralOffset = laneOffset;
    st.roadSlope = frame.slope * direction;
    st.speedLimitKmh = this.network.getSegment(segmentId).def.speedLimitKmh;
    st.suspPitchOffset = 0;
    st.suspRollOffset = 0;
    st.suspPitchVel = 0;
    st.suspRollVel = 0;
    st.suspHeaveVel = 0;
    st.lastImpact = 0;
    st.curbScrape = false;
  }

  setVariant(variant: BusVariant): void {
    this.state.variant = variant;
    const trailerDist = variant === 'articulated' ? 7.8 : 0;
    this.state.trailerYaw = this.state.yaw;
    this.state.trailerPitch = this.state.pitch;
    this.state.hitchAngle = 0;
    this.state.trailerPos.copy(this.state.position).addScaledVector(yawForward(this.state.yaw), -trailerDist);
  }

  /** World-space 2D oriented bounding boxes for collision detection (1 for solo, 2 for articulated). */
  getBusOBBs(): OBB2[] {
    const s = this.state;
    const fwd = yawForward(s.yaw);
    if (s.variant === 'solo') {
      return [{ cx: s.position.x + fwd.x * 0.1, cz: s.position.z + fwd.z * 0.1, hx: 1.28, hz: 5.7, yaw: s.yaw }];
    }
    const tfwd = yawForward(s.trailerYaw);
    return [
      { cx: s.position.x + fwd.x * 1.15, cz: s.position.z + fwd.z * 1.15, hx: 1.28, hz: 4.25, yaw: s.yaw },
      { cx: s.trailerPos.x + tfwd.x * 0.4, cz: s.trailerPos.z + tfwd.z * 0.4, hx: 1.28, hz: 3.1, yaw: s.trailerYaw },
    ];
  }

  /** Softly push the bus out of overlapping static/AI vehicles without teleporting or exploding. */
  resolveObstacleCollisions(obstacles: OBB2[]): void {
    const s = this.state;
    const busBoxes = this.getBusOBBs();
    const tractor = busBoxes[0];

    for (const obs of obstacles) {
      const dx = tractor.cx - obs.cx;
      const dz = tractor.cz - obs.cz;
      if (dx * dx + dz * dz > 14 * 14) continue;
      const hit = satPushOut(tractor, obs);
      if (!hit) continue;

      const push = Math.min(0.65, hit.depth * 0.85);
      s.position.x += hit.nx * push;
      s.position.z += hit.nz * push;

      const speedAbs = Math.abs(s.speed);
      if (speedAbs > 1.2) {
        s.lastImpact = Math.max(s.lastImpact, speedAbs);
        this.onCollision?.(speedAbs);
        s.speed *= 0.62;
      } else {
        s.speed *= 0.3;
      }
    }
  }

  step(dt: number, input: InputState): void {
    const s = this.state;
    s.lastImpact = 0;
    s.curbScrape = false;
    const isArtic = s.variant === 'articulated';
    const mass = isArtic ? 19500 : 13200;
    const wheelbase = isArtic ? 5.65 : 5.95;

    // 1) Pneumatic door animation & kerbside air-suspension kneeling
    const doorTarget = s.doorsOpen ? 1 : 0;
    const doorRate = 1 / 0.85;
    if (s.doorProgress < doorTarget) s.doorProgress = Math.min(doorTarget, s.doorProgress + dt * doorRate);
    else if (s.doorProgress > doorTarget) s.doorProgress = Math.max(doorTarget, s.doorProgress - dt * doorRate);

    const kneelTarget = (s.kneeling || (s.doorsOpen && Math.abs(s.speed) < 0.5)) && Math.abs(s.speed) < 1.2 ? 1 : 0;
    if (Math.abs(s.speed) > 2.2) s.kneeling = false;
    s.kneelProgress = THREE.MathUtils.lerp(s.kneelProgress, kneelTarget, Math.min(1, dt * 3.2));

    // 2) Windshield wiper cycle
    if (s.wipersOn || (s.wiperPhase % (Math.PI * 2)) > 0.08) {
      s.wiperPhase += dt * 4.4;
      if (!s.wipersOn && Math.sin(s.wiperPhase) < 0.08 && Math.cos(s.wiperPhase) > 0) {
        s.wiperPhase = 0;
      }
    }

    // 3) Smooth steering with speed-sensitive lock
    const speedAbs = Math.abs(s.speed);
    const speedFactor = THREE.MathUtils.clamp(1 - speedAbs / 34, 0.34, 1.0);
    const maxAngleNow = MAX_STEER_ANGLE * speedFactor;
    const steerCmd = input.steerLeft - input.steerRight; // +left, -right
    const targetSteer = steerCmd * maxAngleNow;
    const maxSteerStep = (steerCmd !== 0 ? 1.85 : 2.35) * dt;
    const deltaSteer = targetSteer - s.steeringAngle;
    s.steeringAngle = Math.abs(deltaSteer) <= maxSteerStep ? targetSteer : s.steeringAngle + Math.sign(deltaSteer) * maxSteerStep;
    s.steeringWheelAngle = s.steeringAngle * 9.5;

    // 4) Progressive pedals & door safety interlock
    const doorInterlock = s.doorProgress > 0.08;
    const targetThrottle = doorInterlock ? 0 : THREE.MathUtils.clamp(input.throttle, 0, 1);
    const targetBrake = input.emergencyBrake ? 1 : THREE.MathUtils.clamp(input.brake, 0, 1);
    s.throttlePedal = THREE.MathUtils.lerp(s.throttlePedal, targetThrottle, Math.min(1, dt * 10));
    s.brakePedal = THREE.MathUtils.lerp(s.brakePedal, targetBrake, Math.min(1, dt * 12));
    s.hornActive = input.horn;

    // Hill-hold keeps bus steady on steep slopes (Barbaros/Gümüşsuyu) until throttle is pressed
    s.hillHold = !s.handbrake && speedAbs < 0.2 && Math.abs(s.roadSlope) > 0.025 && targetThrottle < 0.05;

    // 5) Diesel torque curve + 6-speed ZF EcoLife automatic transmission with shift dip
    if (s.shiftTimer > 0) s.shiftTimer = Math.max(0, s.shiftTimer - dt);
    const rpmNorm = THREE.MathUtils.clamp((s.rpm - 650) / (2300 - 650), 0, 1);
    const torqueNm = 1320 * (0.68 + 0.56 * Math.sin(rpmNorm * Math.PI * 0.85));
    const shiftMul = s.shiftTimer > 0 ? 0.35 : 1.0;

    let driveForce = 0;
    if (s.gearMode === 'D') {
      if (s.gear <= 0) s.gear = 1;
      const ratio = GEAR_RATIOS[s.gear];
      const wheelRpm = (Math.max(0, s.speed) / (2 * Math.PI * WHEEL_RADIUS)) * 60;
      const targetRpm = Math.max(650, wheelRpm * ratio * FINAL_DRIVE) + s.throttlePedal * 240;
      s.rpm = THREE.MathUtils.lerp(s.rpm, targetRpm, Math.min(1, dt * 7.5));

      if (s.shiftTimer <= 0) {
        if (s.rpm > 1920 && s.gear < 6 && s.speed > 4.2) {
          s.gear++;
          s.shiftTimer = 0.26;
        } else if (s.rpm < 1010 && s.gear > 1) {
          s.gear--;
          s.shiftTimer = 0.22;
        }
      }
      driveForce = (s.throttlePedal * torqueNm * ratio * FINAL_DRIVE * 0.88 * shiftMul) / WHEEL_RADIUS;
      if (s.speed > 23.8) driveForce *= THREE.MathUtils.clamp(1 - (s.speed - 23.8) / 2.2, 0, 1);
    } else if (s.gearMode === 'R') {
      s.gear = -1;
      const wheelRpm = (Math.max(0, -s.speed) / (2 * Math.PI * WHEEL_RADIUS)) * 60;
      s.rpm = THREE.MathUtils.lerp(s.rpm, Math.max(650, wheelRpm * 3.6 * FINAL_DRIVE) + s.throttlePedal * 220, dt * 7.5);
      driveForce = (-s.throttlePedal * torqueNm * 2.9 * FINAL_DRIVE * 0.82) / WHEEL_RADIUS;
      if (s.speed < -6.2) driveForce = 0;
    } else {
      s.gear = 0;
      s.rpm = THREE.MathUtils.lerp(s.rpm, 650 + s.throttlePedal * 1550, dt * 6);
    }

    // 6) Air brakes, retarder, hill gravity & aero drag
    const airEff = THREE.MathUtils.clamp((s.airPressureBar - 4.0) / 3.0, 0.4, 1.0);
    const maxBrakeForce = (isArtic ? 115000 : 90000) * airEff;
    const brakeForce = s.brakePedal * maxBrakeForce;
    const handbrakeForce = s.handbrake || s.hillHold ? maxBrakeForce * 0.85 : 0;
    const interlockBrakeForce = doorInterlock && speedAbs < 5 ? maxBrakeForce * 0.55 : 0;
    const retarderForce = s.retarderLevel * (speedAbs > 1.5 ? 14800 : 0);

    s.airPressureBar = THREE.MathUtils.clamp(
      s.airPressureBar + dt * (0.28 + (s.rpm - 650) * 0.00018) - s.brakePedal * dt * 0.4,
      5.8,
      8.6,
    );
    // Gentle realistic diesel consumption proportional to RPM & throttle
    s.fuelPct = Math.max(2, s.fuelPct - dt * (0.004 + s.throttlePedal * 0.025));

    const brakeActiveNow = s.brakePedal > 0.25 && speedAbs > 0.8;
    if (this.prevBrakeActive && !brakeActiveNow) this.onAirBrakeRelease?.(0.65);
    this.prevBrakeActive = brakeActiveNow;
    s.braking = s.brakePedal > 0.08 || s.handbrake || s.hillHold || (s.retarderLevel > 0 && speedAbs > 2.5);

    const aeroDrag = 0.5 * 1.225 * 0.68 * 8.2 * s.speed * speedAbs;
    const rollingRes = mass * GRAVITY * 0.013 * Math.sign(s.speed);
    const slopeForce = -mass * GRAVITY * Math.sin(Math.atan(s.roadSlope));
    const totalResist = brakeForce + handbrakeForce + interlockBrakeForce + retarderForce;

    const prevAccel = s.acceleration;
    let netForce = driveForce + slopeForce - aeroDrag - rollingRes;

    if (speedAbs > 0.04) {
      netForce -= Math.sign(s.speed) * totalResist;
      const a = netForce / mass;
      let nextSpeed = s.speed + a * dt;
      if (Math.sign(nextSpeed) !== Math.sign(s.speed) && Math.abs(driveForce) < totalResist + Math.abs(slopeForce)) {
        nextSpeed = 0;
      }
      s.acceleration = (nextSpeed - s.speed) / dt;
      s.speed = nextSpeed;
    } else if (Math.abs(driveForce + slopeForce) > totalResist + mass * 0.25 && !s.handbrake && !doorInterlock) {
      const a = (driveForce + slopeForce) / mass;
      s.speed += a * dt;
      s.acceleration = a;
    } else {
      s.speed = 0;
      s.acceleration = 0;
    }

    s.jerk = THREE.MathUtils.lerp(s.jerk, (s.acceleration - prevAccel) / Math.max(dt, 1e-4), dt * 6);
    s.speedKmh = s.speed * 3.6;

    // 7) Bicycle-model heading & position integration
    const yawRate = (s.speed / wheelbase) * Math.tan(s.steeringAngle);
    s.yaw += yawRate * dt;
    s.lateralAccel = s.speed * yawRate;
    yawForward(s.yaw, this.tmpFwd);
    s.position.x += this.tmpFwd.x * s.speed * dt;
    s.position.z += this.tmpFwd.z * s.speed * dt;
    s.wheelRotation += (s.speed / WHEEL_RADIUS) * dt;

    // 8) Articulated trailer non-holonomic hitch dynamics (clamped ±48°)
    if (isArtic) {
      const lHitch = 3.15;
      const lTrailer = 4.65;
      const pivotX = s.position.x - this.tmpFwd.x * lHitch;
      const pivotZ = s.position.z - this.tmpFwd.z * lHitch;
      s.trailerYaw += (s.speed / lTrailer) * Math.sin(s.yaw - s.trailerYaw) * dt;
      let hitch = Math.atan2(Math.sin(s.yaw - s.trailerYaw), Math.cos(s.yaw - s.trailerYaw));
      if (Math.abs(hitch) > MAX_HITCH_ANGLE) {
        hitch = Math.sign(hitch) * MAX_HITCH_ANGLE;
        s.trailerYaw = s.yaw - hitch;
      }
      s.hitchAngle = hitch;
      s.trailerPos.set(pivotX - Math.sin(s.trailerYaw) * lTrailer, s.position.y, pivotZ - Math.cos(s.trailerYaw) * lTrailer);
    } else {
      s.hitchAngle = 0;
      s.trailerYaw = s.yaw;
      s.trailerPos.copy(s.position);
    }

    // 9) Independent front/rear axle road projection (smooth pitch across bridge crests & ramps!)
    const proj = this.network.projectPoint(s.position, s.currentSegmentId);
    const seg = this.network.getSegment(proj.segmentId);
    s.currentSegmentId = proj.segmentId;
    s.currentS = proj.s;
    s.lateralOffset = proj.lateralOffset;
    s.speedLimitKmh = seg.def.speedLimitKmh;
    const dotDir = this.tmpFwd.x * proj.frame.tangent.x + this.tmpFwd.z * proj.frame.tangent.z;
    s.travelSign = dotDir >= 0 ? 1 : -1;

    // Guardrail / kerb containment
    const maxLat = seg.halfWidth - 1.28;
    if (Math.abs(proj.lateralOffset) > maxLat) {
      const sign = Math.sign(proj.lateralOffset);
      const excess = Math.abs(proj.lateralOffset) - maxLat;
      s.position.x -= proj.frame.right.x * sign * excess;
      s.position.z -= proj.frame.right.z * sign * excess;
      s.lateralOffset = sign * maxLat;
      if (Math.abs(s.speed) > 1.8) s.curbScrape = true;
      s.speed *= 0.96;
    }

    this.tmpFrontPos.copy(s.position).addScaledVector(this.tmpFwd, 3.0);
    this.tmpRearPos.copy(s.position).addScaledVector(this.tmpFwd, -3.0);
    const pFront = this.network.projectPoint(this.tmpFrontPos, proj.segmentId);
    const pRear = this.network.projectPoint(this.tmpRearPos, proj.segmentId);
    const axleY = (pFront.frame.position.y + pRear.frame.position.y) * 0.5;
    s.roadSlope = (pFront.frame.position.y - pRear.frame.position.y) / 6.0;
    s.position.y = THREE.MathUtils.lerp(s.position.y, axleY, Math.min(1, dt * 16));

    if (isArtic) {
      const pTr = this.network.projectPoint(s.trailerPos, proj.segmentId);
      s.trailerPos.y = THREE.MathUtils.lerp(s.trailerPos.y, pTr.frame.position.y, Math.min(1, dt * 16));
      s.trailerPitch = THREE.MathUtils.lerp(
        s.trailerPitch,
        -Math.atan2(s.position.y - s.trailerPos.y, 7.8),
        Math.min(1, dt * 12),
      );
    } else {
      s.trailerPos.y = s.position.y;
      s.trailerPitch = s.pitch;
    }

    // 10) Spring-damper suspension (pitch, roll, heave)
    const targetPitch = THREE.MathUtils.clamp(-s.acceleration * 0.011, -0.052, 0.042);
    const targetRoll = THREE.MathUtils.clamp(s.lateralAccel * 0.016, -0.065, 0.065) - s.kneelProgress * 0.036;
    const roadBump = Math.sin(s.wheelRotation * 0.42) * Math.min(0.011, speedAbs * 0.0007) - s.kneelProgress * 0.09;

    s.cabinSwayX = THREE.MathUtils.lerp(s.cabinSwayX, THREE.MathUtils.clamp(s.lateralAccel * 0.05, -0.22, 0.22), Math.min(1, dt * 7));
    s.cabinSwayZ = THREE.MathUtils.lerp(s.cabinSwayZ, THREE.MathUtils.clamp(-s.acceleration * 0.045, -0.24, 0.24), Math.min(1, dt * 7));

    s.suspPitchVel += ((targetPitch - s.suspPitchOffset) * 34 - s.suspPitchVel * 7.6) * dt;
    s.suspPitchOffset += s.suspPitchVel * dt;

    s.suspRollVel += ((targetRoll - s.suspRollOffset) * 28 - s.suspRollVel * 6.4) * dt;
    s.suspRollOffset += s.suspRollVel * dt;

    s.suspHeaveVel += ((roadBump - s.heave) * 45 - s.suspHeaveVel * 8.5) * dt;
    s.heave += s.suspHeaveVel * dt;

    const slopePitch = -Math.atan(s.roadSlope);
    s.pitch = THREE.MathUtils.lerp(s.pitch, slopePitch + s.suspPitchOffset, Math.min(1, dt * 12));
    s.roll = s.suspRollOffset;
  }

  cycleGearMode(): GearMode {
    const s = this.state;
    if (Math.abs(s.speed) > 2.2) return s.gearMode;
    s.gearMode = s.gearMode === 'D' ? 'N' : s.gearMode === 'N' ? 'R' : 'D';
    s.gear = s.gearMode === 'D' ? 1 : s.gearMode === 'R' ? -1 : 0;
    return s.gearMode;
  }

  cycleRetarder(): number {
    this.state.retarderLevel = (this.state.retarderLevel + 1) % 4;
    return this.state.retarderLevel;
  }
}

export { yawRight };
