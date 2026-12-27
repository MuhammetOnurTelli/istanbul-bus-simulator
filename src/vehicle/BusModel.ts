import * as THREE from 'three';
import type { BusState, BusVariant } from '../types';
import { createLedMatrixTexture } from '../world/ProceduralTextures';

export interface MirrorSurfaces {
  leftMesh: THREE.Mesh;
  rightMesh: THREE.Mesh;
  interiorMesh: THREE.Mesh;
}

/**
 * Procedural 3D Istanbul İETT Municipal Bus (12m Solo & 18m Körüklü Articulated).
 *
 * Coordinate convention (+Z forward, +Y up):
 *   +X = LEFT  (Turkish driver cockpit, steering wheel, gauges, pedals, left mirror, left blinkers)
 *   -X = RIGHT (Turkish kerb side, passenger sliding doors, Istanbulkart validator, right mirror, right blinkers)
 */
export class BusModel {
  readonly root = new THREE.Group();
  readonly chassis = new THREE.Group();
  readonly trailerGroup = new THREE.Group();
  readonly bellowsGroup = new THREE.Group();
  readonly cockpitEyeAnchor = new THREE.Object3D();
  readonly mirrors: MirrorSurfaces;

  private readonly frontLeftPivot = new THREE.Group();
  private readonly frontRightPivot = new THREE.Group();
  private readonly spinningWheels: THREE.Object3D[] = [];
  private readonly doorPanels: Array<{ mesh: THREE.Object3D; closedZ: number; slideZ: number; slideX: number; isTrailer?: boolean }> = [];
  private readonly steeringWheelPivot = new THREE.Group();
  private readonly gasPedal = new THREE.Mesh();
  private readonly brakePedal = new THREE.Mesh();
  private readonly wiperLeft = new THREE.Group();
  private readonly wiperRight = new THREE.Group();

  private readonly headlightMats: THREE.MeshBasicMaterial[] = [];
  private readonly brakeLightMat: THREE.MeshBasicMaterial;
  private readonly reverseLightMat: THREE.MeshBasicMaterial;
  private readonly leftBlinkerMat: THREE.MeshBasicMaterial;
  private readonly rightBlinkerMat: THREE.MeshBasicMaterial;
  private readonly spotLeft: THREE.SpotLight;
  private readonly spotRight: THREE.SpotLight;
  private readonly spotLeftTarget = new THREE.Object3D();
  private readonly spotRightTarget = new THREE.Object3D();
  private readonly cabinLight: THREE.PointLight;
  private ledFrontMat: THREE.MeshBasicMaterial;
  private ledSideMat: THREE.MeshBasicMaterial;

  private readonly dashCanvas: HTMLCanvasElement;
  private readonly dashCtx: CanvasRenderingContext2D;
  private readonly dashTex: THREE.CanvasTexture;
  private dashFrameSkip = 0;
  private currentVariant: BusVariant = 'solo';
  private nextStopLabel = '';
  private stopRequested = false;

  constructor(variant: BusVariant = 'solo', routeCode = '28T', routeDest = 'TAKSİM / MECİDİYEKÖY') {
    this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x450d0d });
    this.reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x3b3d40 });
    this.leftBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x47300a });
    this.rightBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x47300a });

    const ledTex = createLedMatrixTexture(routeCode, routeDest);
    this.ledFrontMat = new THREE.MeshBasicMaterial({ map: ledTex });
    this.ledSideMat = new THREE.MeshBasicMaterial({ map: ledTex });

    this.dashCanvas = document.createElement('canvas');
    this.dashCanvas.width = 512;
    this.dashCanvas.height = 224;
    this.dashCtx = this.dashCanvas.getContext('2d')!;
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTex.colorSpace = THREE.SRGBColorSpace;

    this.spotLeft = new THREE.SpotLight(0xfff1d0, 0, 105, Math.PI * 0.24, 0.45, 1.3);
    this.spotRight = new THREE.SpotLight(0xfff1d0, 0, 105, Math.PI * 0.24, 0.45, 1.3);
    this.spotLeft.position.set(0.92, 0.92, 5.4);
    this.spotRight.position.set(-0.92, 0.92, 5.4);
    this.spotLeftTarget.position.set(1.1, 0.05, 30);
    this.spotRightTarget.position.set(-1.1, 0.05, 30);
    this.spotLeft.target = this.spotLeftTarget;
    this.spotRight.target = this.spotRightTarget;

    this.cabinLight = new THREE.PointLight(0xffe6bd, 0.6, 13);
    this.cabinLight.position.set(0, 2.55, 1.4);

    // Properly flipped mirror planes (repeat.x = -1 handled in CameraController)
    const mirrorMatL = new THREE.MeshBasicMaterial({ color: 0x3b4d60 });
    const mirrorMatR = new THREE.MeshBasicMaterial({ color: 0x3b4d60 });
    const mirrorMatI = new THREE.MeshBasicMaterial({ color: 0x3b4d60 });
    this.mirrors = {
      leftMesh: new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), mirrorMatL),
      rightMesh: new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), mirrorMatR),
      interiorMesh: new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.14), mirrorMatI),
    };

    this.root.add(this.chassis, this.bellowsGroup, this.trailerGroup);
    this.buildBus(variant);
    this.drawDashboard(0, 650, 'D', 1, 8.3, false, false, false, false, 'off', 0, false);
  }

  setRouteDisplay(code: string, destination: string): void {
    this.ledFrontMat.map?.dispose();
    const tex = createLedMatrixTexture(code, destination);
    this.ledFrontMat.map = tex;
    this.ledFrontMat.needsUpdate = true;
    this.ledSideMat.map = tex;
    this.ledSideMat.needsUpdate = true;
  }

  setCockpitStatus(nextStopName: string, stopRequested: boolean): void {
    this.nextStopLabel = nextStopName;
    this.stopRequested = stopRequested;
  }

  setVariant(variant: BusVariant): void {
    if (this.currentVariant === variant) return;
    this.buildBus(variant);
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) g.remove(g.children[0]);
  }

  private buildBus(variant: BusVariant): void {
    this.currentVariant = variant;
    const isArtic = variant === 'articulated';
    this.clearGroup(this.chassis);
    this.clearGroup(this.trailerGroup);
    this.clearGroup(this.bellowsGroup);
    this.spinningWheels.length = 0;
    this.doorPanels.length = 0;
    this.headlightMats.length = 0;

    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf4be17, roughness: 0.34, metalness: 0.18 });
    const darkBandMat = new THREE.MeshStandardMaterial({ color: 0x171b21, roughness: 0.28, metalness: 0.4 });
    const whiteRoofMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.48, metalness: 0.1 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1f3140, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.36 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x3b4047, roughness: 0.85 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1f5c99, roughness: 0.72 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf4be17, roughness: 0.35, metalness: 0.55 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2c9d1, roughness: 0.35, metalness: 0.78 });

    const frontZ = 5.4;
    const backZ = isArtic ? -3.15 : -5.85;
    const bodyLen = frontZ - backZ;
    const bodyCenterZ = (frontZ + backZ) * 0.5;
    const width = 2.55;

    // Floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.26, bodyLen), floorMat);
    floor.position.set(0, 0.56, bodyCenterZ);
    floor.receiveShadow = true;
    this.chassis.add(floor);

    // LEFT (+X) driver-side solid wall
    const leftLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, bodyLen), yellowMat);
    leftLower.position.set(width * 0.5 - 0.07, 1.06, bodyCenterZ);
    leftLower.castShadow = true;
    this.chassis.add(leftLower);

    // RIGHT (-X) kerb-side segmented wall with openings for Front (z=3.35..4.85) & Mid (z=-0.6..0.9) doors
    const addRightLower = (zStart: number, zEnd: number) => {
      const len = zEnd - zStart;
      if (len <= 0.1) return;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, len), yellowMat);
      p.position.set(-width * 0.5 + 0.07, 1.06, (zStart + zEnd) * 0.5);
      p.castShadow = true;
      this.chassis.add(p);
    };
    addRightLower(backZ, -0.6);
    addRightLower(0.9, 3.35);
    addRightLower(4.85, frontZ);

    // Front fascia, bumper, header, A-pillars & windshield
    const frontLower = new THREE.Mesh(new THREE.BoxGeometry(width, 1.05, 0.24), yellowMat);
    frontLower.position.set(0, 1.06, frontZ - 0.12);
    frontLower.castShadow = true;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.32, 0.28), darkBandMat);
    bumper.position.set(0, 0.52, frontZ - 0.04);
    const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(width, 0.42, 0.26), darkBandMat);
    frontHeader.position.set(0, 2.86, frontZ - 0.12);
    this.chassis.add(frontLower, bumper, frontHeader);

    for (const sx of [-1, 1] as const) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.4, 0.18), darkBandMat);
      pillar.position.set(sx * (width * 0.5 - 0.07), 2.15, frontZ - 0.1);
      this.chassis.add(pillar);
    }

    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.26, 1.32), glassMat);
    windshield.position.set(0, 2.14, frontZ - 0.06);
    windshield.rotation.y = Math.PI;
    const leftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, bodyLen - 0.3), glassMat);
    leftGlass.position.set(width * 0.5 - 0.06, 2.15, bodyCenterZ);
    const rightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, bodyLen - 0.3), glassMat);
    rightGlass.position.set(-width * 0.5 + 0.06, 2.15, bodyCenterZ);
    this.chassis.add(windshield, leftGlass, rightGlass);

    // Roof & HVAC pod
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, bodyLen), yellowMat);
    roof.position.set(0, 3.04, bodyCenterZ);
    roof.castShadow = true;
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.32, 2.8), whiteRoofMat);
    acPod.position.set(0, 3.28, bodyCenterZ + 0.8);
    this.chassis.add(roof, acPod);

    // Front & kerb-side (-X) amber LED destination displays
    const ledFront = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.3), this.ledFrontMat);
    ledFront.position.set(0, 2.86, frontZ + 0.02);
    const ledSide = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.24), this.ledSideMat);
    ledSide.position.set(-width * 0.5 - 0.02, 2.74, 2.1);
    ledSide.rotation.y = -Math.PI * 0.5;
    this.chassis.add(ledFront, ledSide);

    // Headlights & front turn signals (+X = LEFT, -X = RIGHT)
    for (const sx of [-1, 1] as const) {
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xe6e6e0 });
      this.headlightMats.push(hlMat);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.06), hlMat);
      hl.position.set(sx * 0.92, 0.84, frontZ + 0.01);
      const blink = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.12, 0.06),
        sx === 1 ? this.leftBlinkerMat : this.rightBlinkerMat,
      );
      blink.position.set(sx * 1.12, 1.04, frontZ + 0.01);
      this.chassis.add(hl, blink);
    }

    // Animated sliding passenger doors on the RIGHT (-X) kerb side
    const makeDoorLeaf = (zCenter: number, slideZ: number) => {
      const panel = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.08, 0.68), darkBandMat);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.52), glassMat);
      pane.position.y = 0.18;
      panel.add(frame, pane);
      panel.position.set(-width * 0.5 + 0.04, 1.62, zCenter);
      this.chassis.add(panel);
      this.doorPanels.push({ mesh: panel, closedZ: zCenter, slideZ, slideX: -0.14 });
    };
    makeDoorLeaf(3.73, -0.58);
    makeDoorLeaf(4.46, 0.58);
    makeDoorLeaf(-0.22, -0.58);
    makeDoorLeaf(0.51, 0.58);

    // Interior seats, yellow grab poles & Istanbulkart validator at front right door (-X)
    for (let z = backZ + 1.0; z < 2.8; z += 1.05) {
      const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.48), seatMat);
      seatL.position.set(0.82, 1.04, z);
      this.chassis.add(seatL);
      if (z < -0.9 || z > 1.2) {
        const seatR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.48), seatMat);
        seatR.position.set(-0.82, 1.04, z);
        this.chassis.add(seatR);
      }
    }
    for (const z of [-1.2, 1.4, 3.0]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.35, 6), poleMat);
      p.position.set(0.35, 1.82, z);
      this.chassis.add(p);
    }
    const validator = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e6fb8, roughness: 0.35, emissive: 0x1e6fb8, emissiveIntensity: 0.3 }),
    );
    validator.position.set(-0.72, 1.48, 3.4);
    this.chassis.add(validator);

    // TURKISH LEFT-HAND-DRIVE COCKPIT (+X = LEFT!)
    const dashBase = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.3, 0.48, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.75 }),
    );
    dashBase.position.set(0, 1.28, frontZ - 0.48);
    this.chassis.add(dashBase);

    const gaugeScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.29),
      new THREE.MeshBasicMaterial({ map: this.dashTex }),
    );
    gaugeScreen.position.set(0.58, 1.62, frontZ - 0.68);
    gaugeScreen.rotation.y = Math.PI;
    gaugeScreen.rotation.x = -0.22;
    this.chassis.add(gaugeScreen);

    // Steering wheel (+X = LEFT)
    this.steeringWheelPivot.children.length = 0;
    this.steeringWheelPivot.position.set(0.58, 1.48, frontZ - 0.96);
    this.steeringWheelPivot.rotation.set(-0.78, 0, 0);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.026, 8, 22),
      new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.52 }),
    );
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.036, 0.03), darkBandMat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), yellowMat);
    hub.rotation.x = Math.PI * 0.5;
    this.steeringWheelPivot.add(rim, spoke, hub);
    this.chassis.add(this.steeringWheelPivot);

    // Animated Gas & Brake Pedals
    const pedalMat = new THREE.MeshStandardMaterial({ color: 0x3b424b, roughness: 0.6, metalness: 0.5 });
    this.gasPedal.geometry = new THREE.BoxGeometry(0.08, 0.16, 0.03);
    this.gasPedal.material = pedalMat;
    this.gasPedal.position.set(0.44, 0.85, frontZ - 0.62);
    this.brakePedal.geometry = new THREE.BoxGeometry(0.11, 0.14, 0.03);
    this.brakePedal.material = pedalMat;
    this.brakePedal.position.set(0.62, 0.86, frontZ - 0.62);
    this.chassis.add(this.gasPedal, this.brakePedal);

    // Cockpit eye anchor framing full windshield, gauges, wheel, and ALL THREE mirrors!
    this.cockpitEyeAnchor.position.set(0.54, 2.02, frontZ - 1.92);
    this.chassis.add(this.cockpitEyeAnchor);

    // Windshield Wipers
    const buildWiper = (pivot: THREE.Group, x: number) => {
      pivot.position.set(x, 1.52, frontZ + 0.03);
      pivot.children.length = 0;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.86, 0.03), darkBandMat);
      arm.position.y = 0.43;
      pivot.add(arm);
      this.chassis.add(pivot);
    };
    buildWiper(this.wiperLeft, 0.52);
    buildWiper(this.wiperRight, -0.52);

    // 3D Live Mirrors — Left (+X), Right (-X), Interior Rearview (angled inward for Cockpit visibility)
    const mirrorHousingMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.45 });
    const lHousing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.1), mirrorHousingMat);
    lHousing.position.set(width * 0.5 - 0.24, 2.04, frontZ - 0.18);
    lHousing.rotation.y = -0.45;
    this.mirrors.leftMesh.position.set(width * 0.5 - 0.26, 2.04, frontZ - 0.24);
    this.mirrors.leftMesh.rotation.y = Math.PI - 0.45;
    this.chassis.add(lHousing, this.mirrors.leftMesh);

    const rHousing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.1), mirrorHousingMat);
    rHousing.position.set(-width * 0.5 + 0.28, 2.04, frontZ - 0.18);
    rHousing.rotation.y = 0.52;
    this.mirrors.rightMesh.position.set(-width * 0.5 + 0.31, 2.04, frontZ - 0.24);
    this.mirrors.rightMesh.rotation.y = Math.PI + 0.52;
    this.chassis.add(rHousing, this.mirrors.rightMesh);

    const iHousing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.17, 0.06), mirrorHousingMat);
    iHousing.position.set(0.24, 2.52, frontZ - 0.38);
    this.mirrors.interiorMesh.position.set(0.24, 2.52, frontZ - 0.42);
    this.mirrors.interiorMesh.rotation.y = Math.PI;
    this.chassis.add(iHousing, this.mirrors.interiorMesh);

    this.chassis.add(this.spotLeft, this.spotRight, this.spotLeftTarget, this.spotRightTarget, this.cabinLight);

    // Wheels
    const makeWheel = (): THREE.Group => {
      const wg = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.32, 18), tireMat);
      tire.rotation.z = Math.PI * 0.5;
      tire.castShadow = true;
      const rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.34, 12), rimMat);
      rimMesh.rotation.z = Math.PI * 0.5;
      wg.add(tire, rimMesh);
      this.spinningWheels.push(wg);
      return wg;
    };

    this.frontLeftPivot.children.length = 0;
    this.frontRightPivot.children.length = 0;
    this.frontLeftPivot.position.set(width * 0.5 - 0.08, 0.51, 3.05);
    this.frontRightPivot.position.set(-width * 0.5 + 0.08, 0.51, 3.05);
    this.frontLeftPivot.add(makeWheel());
    this.frontRightPivot.add(makeWheel());
    this.chassis.add(this.frontLeftPivot, this.frontRightPivot);

    const driveZ = isArtic ? -1.85 : -3.15;
    for (const sx of [-1, 1] as const) {
      const w = makeWheel();
      w.position.set(sx * (width * 0.5 - 0.08), 0.51, driveZ);
      this.chassis.add(w);
    }

    const addRearLights = (parent: THREE.Group, zRear: number) => {
      const rearWall = new THREE.Mesh(new THREE.BoxGeometry(width, 2.52, 0.24), yellowMat);
      rearWall.position.set(0, 1.82, zRear + 0.12);
      rearWall.castShadow = true;
      const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.92, 0.08), darkBandMat);
      rearGlass.position.set(0, 2.28, zRear - 0.01);
      parent.add(rearWall, rearGlass);

      for (const sx of [-1, 1] as const) {
        const brake = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.05), this.brakeLightMat);
        brake.position.set(sx * 0.96, 1.0, zRear - 0.02);
        const rev = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.05), this.reverseLightMat);
        rev.position.set(sx * 0.68, 1.0, zRear - 0.02);
        const blk = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.14, 0.05),
          sx === 1 ? this.leftBlinkerMat : this.rightBlinkerMat,
        );
        blk.position.set(sx * 0.96, 1.22, zRear - 0.02);
        parent.add(brake, rev, blk);
      }
    };

    if (!isArtic) {
      addRearLights(this.chassis, backZ);
      this.bellowsGroup.visible = false;
      this.trailerGroup.visible = false;
    } else {
      this.bellowsGroup.visible = true;
      this.trailerGroup.visible = true;
      const tLen = 6.2;
      const tFloor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.26, tLen), floorMat);
      tFloor.position.set(0, 0.56, 0);
      const tLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, tLen), yellowMat);
      tLeft.position.set(width * 0.5 - 0.07, 1.06, 0);
      tLeft.castShadow = true;
      const tRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, tLen), yellowMat);
      tRight.position.set(-width * 0.5 + 0.07, 1.06, 0);
      tRight.castShadow = true;
      const tGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, tLen - 0.3), glassMat);
      tGlassL.position.set(width * 0.5 - 0.06, 2.15, 0);
      const tGlassR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, tLen - 0.3), glassMat);
      tGlassR.position.set(-width * 0.5 + 0.06, 2.15, 0);
      const tRoof = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, tLen), yellowMat);
      tRoof.position.set(0, 3.04, 0);
      tRoof.castShadow = true;
      const rearAc = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 2.2), whiteRoofMat);
      rearAc.position.set(0, 3.26, 0.2);
      this.trailerGroup.add(tFloor, tLeft, tRight, tGlassL, tGlassR, tRoof, rearAc);

      for (const sx of [-1, 1] as const) {
        const w = makeWheel();
        w.position.set(sx * (width * 0.5 - 0.08), 0.51, -0.5);
        this.trailerGroup.add(w);
      }
      addRearLights(this.trailerGroup, -tLen * 0.5);

      const ribMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.88 });
      const ribGeo = new THREE.BoxGeometry(width - 0.08, 2.58, 0.22);
      for (let i = 0; i < 9; i++) {
        const rib = new THREE.Mesh(ribGeo, ribMat);
        rib.castShadow = true;
        this.bellowsGroup.add(rib);
      }
    }
  }

  updateFromState(state: BusState, elapsed: number, nightFactor: number): void {
    this.root.position.set(state.position.x, state.position.y, state.position.z);
    this.root.rotation.set(0, state.yaw, 0);

    this.chassis.position.set(0, state.heave, 0);
    this.chassis.rotation.set(state.pitch, 0, state.roll);

    this.frontLeftPivot.rotation.y = state.steeringAngle;
    this.frontRightPivot.rotation.y = state.steeringAngle;
    for (const w of this.spinningWheels) w.rotation.x = state.wheelRotation;

    this.steeringWheelPivot.rotation.z = -state.steeringWheelAngle;
    this.gasPedal.rotation.x = state.throttlePedal * 0.42;
    this.brakePedal.rotation.x = state.brakePedal * 0.45;

    const dp = state.doorProgress;
    for (const d of this.doorPanels) {
      d.mesh.position.z = d.closedZ + d.slideZ * dp;
      d.mesh.position.x = -2.55 * 0.5 + 0.04 + Math.sin(dp * Math.PI * 0.5) * d.slideX;
    }

    const sweep = Math.sin(state.wiperPhase) * 0.95;
    this.wiperLeft.rotation.z = -0.35 + sweep;
    this.wiperRight.rotation.z = -0.35 + sweep;

    const blinkOn = Math.floor(elapsed * 3.1) % 2 === 0;
    const leftOn = (state.signal === 'left' || state.signal === 'hazard') && blinkOn;
    const rightOn = (state.signal === 'right' || state.signal === 'hazard') && blinkOn;
    this.leftBlinkerMat.color.setHex(leftOn ? 0xffae19 : 0x47300a);
    this.rightBlinkerMat.color.setHex(rightOn ? 0xffae19 : 0x47300a);

    this.brakeLightMat.color.setHex(state.braking ? 0xff2222 : 0x450d0d);
    this.reverseLightMat.color.setHex(state.gearMode === 'R' ? 0xffffff : 0x3b3d40);

    const hlIntensity = state.headlights ? (nightFactor > 0.35 ? 118 : 34) : 0;
    this.spotLeft.intensity = hlIntensity;
    this.spotRight.intensity = hlIntensity;
    const hlColor = state.headlights ? 0xfff3cc : 0xbfc5cc;
    for (const m of this.headlightMats) m.color.setHex(hlColor);
    this.cabinLight.intensity = 0.25 + nightFactor * 1.15 + (state.doorsOpen ? 0.5 : 0);

    if (state.variant === 'articulated') {
      const localDelta = state.trailerPos
        .clone()
        .sub(state.position)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), -state.yaw);
      this.trailerGroup.position.set(localDelta.x, state.heave * 0.65, localDelta.z);
      this.trailerGroup.rotation.set(state.trailerPitch, state.trailerYaw - state.yaw, state.roll * 0.5);

      const startPos = new THREE.Vector3(0, 1.82 + state.heave, -3.15);
      const endPos = new THREE.Vector3(
        localDelta.x + Math.sin(state.trailerYaw - state.yaw) * 3.1,
        1.82 + state.heave * 0.65,
        localDelta.z + Math.cos(state.trailerYaw - state.yaw) * 3.1,
      );
      const ribs = this.bellowsGroup.children;
      for (let i = 0; i < ribs.length; i++) {
        const t = (i + 0.5) / ribs.length;
        ribs[i].position.lerpVectors(startPos, endPos, t);
        ribs[i].rotation.y = THREE.MathUtils.lerp(0, state.trailerYaw - state.yaw, t);
      }
    }

    if (this.dashFrameSkip++ % 3 === 0) {
      this.drawDashboard(
        Math.abs(state.speedKmh),
        state.rpm,
        state.gearMode,
        state.gear,
        state.airPressureBar,
        state.doorsOpen,
        state.handbrake,
        state.hillHold,
        state.headlights,
        state.signal,
        state.retarderLevel,
        blinkOn,
      );
    }
  }

  private drawDashboard(
    speedKmh: number,
    rpm: number,
    gearMode: string,
    gear: number,
    airBar: number,
    doorsOpen: boolean,
    handbrake: boolean,
    hillHold: boolean,
    headlights: boolean,
    signal: string,
    retarder: number,
    blinkOn: boolean,
  ): void {
    const ctx = this.dashCtx;
    ctx.fillStyle = '#0c1016';
    ctx.fillRect(0, 0, 512, 224);
    ctx.strokeStyle = '#263242';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 216);

    this.drawDial(ctx, 112, 108, 72, speedKmh / 100, '#f4be17', `${Math.round(speedKmh)}`, 'km/h');
    this.drawDial(ctx, 400, 108, 72, rpm / 2800, '#38bdf8', `${(rpm / 1000).toFixed(1)}`, 'x1000');

    ctx.fillStyle = '#18212d';
    ctx.fillRect(216, 46, 80, 56);
    ctx.fillStyle = '#f4be17';
    ctx.font = 'bold 34px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearMode === 'D' ? `D${Math.max(1, gear)}` : gearMode, 256, 86);

    ctx.fillStyle = '#9aa8b8';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText(`AIR ${airBar.toFixed(1)}`, 256, 126);
    ctx.fillStyle = '#273240';
    ctx.fillRect(212, 134, 88, 10);
    ctx.fillStyle = airBar < 6.4 ? '#ef4444' : '#38bdf8';
    ctx.fillRect(212, 134, 88 * THREE.MathUtils.clamp((airBar - 5.5) / 3.2, 0, 1), 10);

    const drawLamp = (x: number, txt: string, active: boolean, color: string) => {
      ctx.fillStyle = active ? color : '#1c242e';
      ctx.fillRect(x, 12, 34, 20);
      ctx.fillStyle = active ? '#0b0e12' : '#4a5568';
      ctx.font = 'bold 11px "IBM Plex Mono", monospace';
      ctx.fillText(txt, x + 17, 26);
    };
    drawLamp(164, '◀', (signal === 'left' || signal === 'hazard') && blinkOn, '#4ade80');
    drawLamp(202, 'DR', doorsOpen, '#ef4444');
    drawLamp(240, 'P', handbrake, '#ef4444');
    drawLamp(278, 'HH', hillHold, '#38bdf8');
    drawLamp(316, '▶', (signal === 'right' || signal === 'hazard') && blinkOn, '#4ade80');

    // Bottom status bar with stop request / next stop
    ctx.fillStyle = this.stopRequested ? '#d62839' : '#141c26';
    ctx.fillRect(16, 184, 480, 28);
    ctx.fillStyle = this.stopRequested ? '#ffffff' : retarder > 0 ? '#fbbf24' : '#a8b8c8';
    ctx.font = 'bold 14px "IBM Plex Mono", monospace';
    const bottomText = this.stopRequested
      ? `DURACAK • ${this.nextStopLabel.toUpperCase()}`
      : retarder > 0
        ? `RETARDER ${retarder}  •  ${this.nextStopLabel.toUpperCase()}`
        : `${headlights ? 'BEAMS  •  ' : ''}${this.nextStopLabel || 'İETT İSTANBUL'}`.toUpperCase();
    ctx.fillText(bottomText.slice(0, 34), 256, 203);

    this.dashTex.needsUpdate = true;
  }

  private drawDial(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    frac: number,
    color: string,
    valStr: string,
    unit: string,
  ): void {
    const start = Math.PI * 0.75;
    const end = Math.PI * 2.25;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.strokeStyle = '#253040';
    ctx.lineWidth = 10;
    ctx.stroke();

    const clamped = THREE.MathUtils.clamp(frac, 0, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + (end - start) * clamped);
    ctx.strokeStyle = color;
    ctx.lineWidth = 10;
    ctx.stroke();

    const ang = start + (end - start) * clamped;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 14), cy + Math.sin(ang) * (r - 14));
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#f3f5f8';
    ctx.font = 'bold 26px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(valStr, cx, cy + 32);
    ctx.fillStyle = '#8a99ad';
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.fillText(unit, cx, cy + 48);
  }
}
