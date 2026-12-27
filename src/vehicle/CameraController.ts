import * as THREE from 'three';
import type { BusState, CameraMode } from '../types';
import { type RoadNetwork, yawForward, yawRight } from '../world/RoadNetwork';
import type { BusModel } from './BusModel';

/**
 * 4 camera modes (Cockpit, Chase, Orbit, Roof) + Dispatch cinematic sweep,
 * plus alternating-frame live WebGLRenderTarget mirrors oriented accurately to LHD.
 */
export class CameraController {
  mode: CameraMode = 'chase';
  private orbitYaw = 0.55;
  private orbitPitch = 0.28;
  private orbitDist = 17.5;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  private readonly smoothPos = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3();
  private initialized = false;
  private cockpitFov = 78;
  private headBobX = 0;
  private headBobZ = 0;

  private readonly leftRT: THREE.WebGLRenderTarget;
  private readonly rightRT: THREE.WebGLRenderTarget;
  private readonly interiorRT: THREE.WebGLRenderTarget;
  private readonly leftCam = new THREE.PerspectiveCamera(48, 0.54, 0.4, 240);
  private readonly rightCam = new THREE.PerspectiveCamera(48, 0.54, 0.4, 240);
  private readonly interiorCam = new THREE.PerspectiveCamera(58, 2.5, 0.4, 180);
  private mirrorFrame = 0;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly busModel: BusModel,
    domElement: HTMLElement,
    private readonly getGroundHeight?: (x: number, z: number) => number,
    private readonly network?: RoadNetwork,
  ) {
    this.leftRT = new THREE.WebGLRenderTarget(192, 256, { depthBuffer: true });
    this.rightRT = new THREE.WebGLRenderTarget(192, 256, { depthBuffer: true });
    this.interiorRT = new THREE.WebGLRenderTarget(256, 96, { depthBuffer: true });

    // Flip horizontal UV so mirrors behave like real reflective glass
    for (const rt of [this.leftRT, this.rightRT, this.interiorRT]) {
      rt.texture.wrapS = THREE.RepeatWrapping;
      rt.texture.repeat.x = -1;
      rt.texture.offset.x = 1;
    }

    (busModel.mirrors.leftMesh.material as THREE.MeshBasicMaterial).map = this.leftRT.texture;
    (busModel.mirrors.rightMesh.material as THREE.MeshBasicMaterial).map = this.rightRT.texture;
    (busModel.mirrors.interiorMesh.material as THREE.MeshBasicMaterial).map = this.interiorRT.texture;

    domElement.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'orbit') return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging || this.mode !== 'orbit') return;
      this.orbitYaw -= (e.clientX - this.lastX) * 0.006;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + (e.clientY - this.lastY) * 0.005, 0.08, 1.1);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'orbit') return;
        this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.015, 8.5, 42);
      },
      { passive: true },
    );
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.camera.fov = mode === 'cockpit' ? this.cockpitFov : mode === 'roof' ? 58 : 54;
    this.camera.updateProjectionMatrix();
  }

  setCockpitFov(fovDeg: number): void {
    this.cockpitFov = THREE.MathUtils.clamp(fovDeg, 64, 92);
    if (this.mode === 'cockpit') {
      this.camera.fov = this.cockpitFov;
      this.camera.updateProjectionMatrix();
    }
  }

  cycleMode(): CameraMode {
    const order: CameraMode[] = ['cockpit', 'chase', 'orbit', 'roof'];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    this.setMode(next);
    return next;
  }

  snap(): void {
    this.initialized = false;
  }

  update(dt: number, state: BusState, elapsed: number, isDispatchScreen: boolean): void {
    const forward = yawForward(state.yaw);
    const right = yawRight(state.yaw);

    if (isDispatchScreen) {
      const ang = state.yaw - 0.55 + Math.sin(elapsed * 0.14) * 0.3;
      const dist = state.variant === 'articulated' ? 19.5 : 15.5;
      const targetPos = state.position.clone().add(new THREE.Vector3(Math.sin(ang) * dist, 4.4, Math.cos(ang) * dist));
      this.camera.position.lerp(targetPos, Math.min(1, dt * 4));
      this.camera.lookAt(state.position.clone().add(new THREE.Vector3(0, 2.0, 0)));
      return;
    }

    if (this.mode === 'cockpit') {
      const eyeWorld = new THREE.Vector3();
      this.busModel.cockpitEyeAnchor.getWorldPosition(eyeWorld);
      // Subtle driver inertial head-bob on braking/acceleration & cornering
      this.headBobX = THREE.MathUtils.lerp(this.headBobX, THREE.MathUtils.clamp(-state.lateralAccel * 0.015, -0.06, 0.06), Math.min(1, dt * 8));
      this.headBobZ = THREE.MathUtils.lerp(this.headBobZ, THREE.MathUtils.clamp(-state.acceleration * 0.012, -0.055, 0.055), Math.min(1, dt * 8));
      eyeWorld.addScaledVector(right, this.headBobX).addScaledVector(forward, this.headBobZ);
      this.camera.position.copy(eyeWorld);
      const lookTarget = eyeWorld
        .clone()
        .addScaledVector(forward, 28)
        .add(new THREE.Vector3(0, -3.1 + state.pitch * 18, 0))
        .addScaledVector(right, -state.steeringAngle * 6.5);
      this.camera.lookAt(lookTarget);
      this.initialized = false;
      return;
    }

    const backDist = state.variant === 'articulated' ? 16.0 : 12.4;
    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (this.mode === 'chase') {
      desiredPos = state.position.clone().addScaledVector(forward, -backDist).add(new THREE.Vector3(0, 4.8, 0));
      desiredLook = state.position.clone().addScaledVector(forward, 10).add(new THREE.Vector3(0, 1.9, 0));
    } else if (this.mode === 'roof') {
      desiredPos = state.position.clone().addScaledVector(forward, -2.5).add(new THREE.Vector3(0, 7.6, 0));
      desiredLook = state.position.clone().addScaledVector(forward, 32).add(new THREE.Vector3(0, 1.2, 0));
    } else {
      const yaw = state.yaw + this.orbitYaw;
      desiredPos = state.position.clone().add(
        new THREE.Vector3(
          Math.sin(yaw) * Math.cos(this.orbitPitch) * this.orbitDist,
          2.2 + Math.sin(this.orbitPitch) * this.orbitDist,
          Math.cos(yaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        ),
      );
      desiredLook = state.position.clone().add(new THREE.Vector3(0, 1.8, 0));
    }

    // Clamp Orbit camera within road+sidewalk clearance so it doesn't clip inside kerbside buildings
    if (this.mode === 'orbit' && this.network && desiredPos.y < state.position.y + 18) {
      const clr = this.network.getClearanceFromRoads(desiredPos.x, desiredPos.z, 45);
      if (clr.distToEdge > 2.4) {
        const pull = Math.max(0.38, 1 - (clr.distToEdge - 2.4) / 11);
        desiredPos.lerp(desiredLook, 1 - pull);
      }
    }

    // Only apply gentle terrain floor clamping in Orbit mode (Chase/Roof already track road elevation!)
    if (this.mode === 'orbit' && this.getGroundHeight) {
      const minY = Math.min(state.position.y + 6.0, Math.max(state.position.y + 0.8, this.getGroundHeight(desiredPos.x, desiredPos.z) + 1.4));
      if (desiredPos.y < minY) desiredPos.y = minY;
    }

    if (!this.initialized) {
      this.smoothPos.copy(desiredPos);
      this.smoothLook.copy(desiredLook);
      this.initialized = true;
    } else {
      const k = 1 - Math.exp(-dt * 8.5);
      this.smoothPos.lerp(desiredPos, k);
      this.smoothLook.lerp(desiredLook, k);
    }

    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothLook);
  }

  /** Renders 1 mirror per frame (rotating) only in Cockpit mode with shadows paused for steady FPS. */
  renderMirrors(renderer: THREE.WebGLRenderer, scene: THREE.Scene, state: BusState, enabled: boolean): void {
    if (!enabled || this.mode !== 'cockpit') return;

    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevTarget = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;

    const forward = yawForward(state.yaw);
    const right = yawRight(state.yaw);
    const slot = this.mirrorFrame++ % 3;

    if (slot === 0) {
      // LEFT exterior mirror (-yawRight = driver flank)
      this.leftCam.position.copy(state.position).addScaledVector(right, -1.52).addScaledVector(forward, 5.2).add(new THREE.Vector3(0, 2.08, 0));
      this.leftCam.lookAt(this.leftCam.position.clone().addScaledVector(forward, -25).addScaledVector(right, -1.4));
      renderer.setRenderTarget(this.leftRT);
      renderer.render(scene, this.leftCam);
    } else if (slot === 1) {
      // RIGHT exterior mirror (+yawRight = kerb flank)
      this.rightCam.position.copy(state.position).addScaledVector(right, 1.52).addScaledVector(forward, 5.2).add(new THREE.Vector3(0, 2.08, 0));
      this.rightCam.lookAt(this.rightCam.position.clone().addScaledVector(forward, -25).addScaledVector(right, 1.4));
      renderer.setRenderTarget(this.rightRT);
      renderer.render(scene, this.rightCam);
    } else {
      // Interior cabin rearview mirror aimed cleanly down the illuminated aisle past the driver partition
      this.interiorCam.position.copy(state.position).addScaledVector(forward, 4.4).add(new THREE.Vector3(0, 2.38, 0));
      this.interiorCam.lookAt(this.interiorCam.position.clone().addScaledVector(forward, -12).add(new THREE.Vector3(0, -0.9, 0)));
      renderer.setRenderTarget(this.interiorRT);
      renderer.render(scene, this.interiorCam);
    }

    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
  }

  dispose(): void {
    this.leftRT.dispose();
    this.rightRT.dispose();
    this.interiorRT.dispose();
  }
}
