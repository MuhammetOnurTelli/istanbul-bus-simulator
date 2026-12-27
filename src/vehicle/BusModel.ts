import * as THREE from 'three';
import type { BusLivery, BusState, BusVariant } from '../types';
import {
  createFleetDecalTexture,
  createGlowSpriteTexture,
  createLedMatrixTexture,
  createLicensePlateTexture,
  createRearRouteTexture,
  createSeatFabricTextureDirect,
} from '../world/ProceduralTextures';

export interface MirrorSurfaces {
  leftMesh: THREE.Mesh;
  rightMesh: THREE.Mesh;
  interiorMesh: THREE.Mesh;
}

interface BiFoldDoorLeaf {
  pivot: THREE.Group;
  swingDir: 1 | -1;
}

interface CabinPassenger {
  mesh: THREE.Group;
  standing: boolean;
  baseRotX: number;
  baseRotZ: number;
}

/**
 * High-detail Turkish Left-Hand-Drive İETT Municipal Bus supporting:
 *  - Modern Red İETT (`red_iett`, default) & Classic Yellow (`yellow_iett`) liveries
 *  - 12m Solo & 18m Körüklü Articulated (with 9-rib deforming bellows)
 *  - Hinged pneumatic bi-fold inward-swinging kerbside doors (-X)
 *  - Driver glass partition, patterned seats, hanging grab straps & ceiling LED strips
 *  - Dynamic seated & standing in-cabin passengers reacting to braking & cornering
 *  - Properly disposed GPU geometries/materials on variant/livery swap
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
  private readonly doorLeaves: BiFoldDoorLeaf[] = [];
  private readonly cabinPassengers: CabinPassenger[] = [];
  private readonly steeringWheelPivot = new THREE.Group();
  private readonly gasPedal = new THREE.Mesh();
  private readonly brakePedal = new THREE.Mesh();
  private readonly wiperLeft = new THREE.Group();
  private readonly wiperRight = new THREE.Group();
  private readonly interiorLedMats: THREE.MeshBasicMaterial[] = [];

  private readonly headlightMats: THREE.MeshBasicMaterial[] = [];
  private readonly drlMat = new THREE.MeshBasicMaterial({ color: 0xeef7ff });
  private readonly brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x450d0d });
  private readonly rearBarMat = new THREE.MeshBasicMaterial({ color: 0x6b1218 });
  private readonly reverseLightMat = new THREE.MeshBasicMaterial({ color: 0x3b3d40 });
  private readonly leftBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x47300a });
  private readonly rightBlinkerMat = new THREE.MeshBasicMaterial({ color: 0x47300a });
  private readonly spotLeft: THREE.SpotLight;
  private readonly spotRight: THREE.SpotLight;
  private readonly spotLeftTarget = new THREE.Object3D();
  private readonly spotRightTarget = new THREE.Object3D();
  private readonly cabinLight: THREE.PointLight;
  private readonly cabinLightRear: THREE.PointLight;
  private readonly ledFrontMat: THREE.MeshBasicMaterial;
  private readonly ledSideMat: THREE.MeshBasicMaterial;
  private readonly ledRearMat: THREE.MeshBasicMaterial;
  private readonly plateTex: THREE.CanvasTexture;
  private readonly seatFabricTex: THREE.CanvasTexture;
  private readonly glowWarmTex: THREE.CanvasTexture;
  private readonly glowRedTex: THREE.CanvasTexture;
  private readonly volumetricMat: THREE.MeshBasicMaterial;
  private readonly lightHalos: THREE.Sprite[] = [];
  private readonly rearHalos: THREE.Sprite[] = [];
  private readonly volumetricCones: THREE.Mesh[] = [];
  private fleetDecalTex: THREE.CanvasTexture;

  private readonly dashCanvas: HTMLCanvasElement;
  private readonly dashCtx: CanvasRenderingContext2D;
  private readonly dashTex: THREE.CanvasTexture;
  private dashFrameSkip = 0;

  private currentVariant: BusVariant = 'solo';
  private currentLivery: BusLivery = 'red_iett';
  private passengerCount = 16;
  private scheduleDeltaSec = 0;
  private nextStopLabel = '';
  private stopRequested = false;

  constructor(
    variant: BusVariant = 'solo',
    routeCode = '50H',
    routeDest = 'ALİBEYKÖY METRO',
    livery: BusLivery = 'red_iett',
  ) {
    this.ledFrontMat = new THREE.MeshBasicMaterial({ map: createLedMatrixTexture(routeCode, routeDest) });
    this.ledSideMat = new THREE.MeshBasicMaterial({ map: this.ledFrontMat.map });
    this.ledRearMat = new THREE.MeshBasicMaterial({ map: createRearRouteTexture(routeCode) });
    this.plateTex = createLicensePlateTexture('34 HO 5050', 'C-1504');
    this.seatFabricTex = createSeatFabricTextureDirect();
    this.glowWarmTex = createGlowSpriteTexture('rgba(255,248,220,0.95)', 'rgba(255,230,150,0.26)');
    this.glowRedTex = createGlowSpriteTexture('rgba(255,90,90,0.9)', 'rgba(255,30,40,0.24)');
    this.volumetricMat = new THREE.MeshBasicMaterial({
      color: 0xfff2cf,
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.fleetDecalTex = createFleetDecalTexture('C-1504', livery === 'red_iett');

    this.dashCanvas = document.createElement('canvas');
    this.dashCanvas.width = 512;
    this.dashCanvas.height = 224;
    this.dashCtx = this.dashCanvas.getContext('2d')!;
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTex.colorSpace = THREE.SRGBColorSpace;

    this.spotLeft = new THREE.SpotLight(0xfff4d8, 0, 110, Math.PI * 0.25, 0.45, 1.28);
    this.spotRight = new THREE.SpotLight(0xfff4d8, 0, 110, Math.PI * 0.25, 0.45, 1.28);
    this.spotLeft.position.set(0.92, 0.92, 5.4);
    this.spotRight.position.set(-0.92, 0.92, 5.4);
    this.spotLeftTarget.position.set(1.1, 0.05, 32);
    this.spotRightTarget.position.set(-1.1, 0.05, 32);
    this.spotLeft.target = this.spotLeftTarget;
    this.spotRight.target = this.spotRightTarget;

    this.cabinLight = new THREE.PointLight(0xfff0d4, 1.5, 16);
    this.cabinLight.position.set(0, 2.75, 1.4);
    this.cabinLightRear = new THREE.PointLight(0xfff0d4, 1.5, 14);
    this.cabinLightRear.position.set(0, 2.75, -1.8);

    this.mirrors = {
      leftMesh: new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), new THREE.MeshBasicMaterial({ color: 0x3b4d60 })),
      rightMesh: new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), new THREE.MeshBasicMaterial({ color: 0x3b4d60 })),
      interiorMesh: new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshBasicMaterial({ color: 0x3b4d60 })),
    };

    this.root.add(this.chassis, this.bellowsGroup, this.trailerGroup);
    this.buildBus(variant, livery);
    this.drawDashboard(0, 650, 'D', 1, 8.3, 86, false, false, false, false, false, false, 'off', 0, false);
  }

  setRouteDisplay(code: string, destination: string): void {
    this.ledFrontMat.map?.dispose();
    const frontTex = createLedMatrixTexture(code, destination);
    this.ledFrontMat.map = frontTex;
    this.ledFrontMat.needsUpdate = true;
    this.ledSideMat.map = frontTex;
    this.ledSideMat.needsUpdate = true;

    this.ledRearMat.map?.dispose();
    this.ledRearMat.map = createRearRouteTexture(code);
    this.ledRearMat.needsUpdate = true;
  }

  setCockpitStatus(nextStopName: string, stopRequested: boolean, passengerCount?: number, scheduleDeltaSec?: number): void {
    this.nextStopLabel = nextStopName;
    this.stopRequested = stopRequested;
    if (passengerCount !== undefined) this.passengerCount = passengerCount;
    if (scheduleDeltaSec !== undefined) this.scheduleDeltaSec = scheduleDeltaSec;
  }

  setVariant(variant: BusVariant): void {
    if (this.currentVariant === variant) return;
    this.buildBus(variant, this.currentLivery);
  }

  setLivery(livery: BusLivery): void {
    if (this.currentLivery === livery) return;
    this.buildBus(this.currentVariant, livery);
  }

  private disposeGroup(g: THREE.Group): void {
    const keep = new Set<THREE.Object3D>([
      this.mirrors.leftMesh,
      this.mirrors.rightMesh,
      this.mirrors.interiorMesh,
      this.spotLeft,
      this.spotRight,
      this.spotLeftTarget,
      this.spotRightTarget,
      this.cabinLight,
      this.cabinLightRear,
      this.cockpitEyeAnchor,
    ]);
    g.traverse((obj) => {
      if (keep.has(obj)) return;
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const m = obj.material;
        if (m instanceof THREE.Material && m !== this.ledFrontMat && m !== this.ledSideMat && m !== this.ledRearMat && m !== this.drlMat && m !== this.brakeLightMat && m !== this.rearBarMat && m !== this.reverseLightMat && m !== this.leftBlinkerMat && m !== this.rightBlinkerMat) {
          m.dispose();
        }
      }
    });
    while (g.children.length > 0) g.remove(g.children[0]);
  }

  private buildBus(variant: BusVariant, livery: BusLivery): void {
    this.currentVariant = variant;
    this.currentLivery = livery;
    const isArtic = variant === 'articulated';
    const isRed = livery === 'red_iett';

    this.disposeGroup(this.chassis);
    this.disposeGroup(this.trailerGroup);
    this.disposeGroup(this.bellowsGroup);
    this.spinningWheels.length = 0;
    this.doorLeaves.length = 0;
    this.cabinPassengers.length = 0;
    this.headlightMats.length = 0;
    this.interiorLedMats.length = 0;
    this.lightHalos.length = 0;
    this.rearHalos.length = 0;
    this.volumetricCones.length = 0;
    this.fleetDecalTex.dispose();
    this.fleetDecalTex = createFleetDecalTexture(isRed ? 'C-1504' : 'O-3218', isRed);

    // Photorealistic clearcoat municipal livery (MeshPhysicalMaterial) + reflective tinted glass
    const bodyHex = isRed ? 0xb91c28 : 0xf4be17;
    const accentHex = isRed ? 0xf2f4f7 : 0x22262c;
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: bodyHex,
      roughness: isRed ? 0.24 : 0.3,
      metalness: isRed ? 0.22 : 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.9,
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      roughness: 0.34,
      metalness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.16,
    });
    const darkBandMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.26, metalness: 0.38 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.92 });
    const whiteRoofMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.45, metalness: 0.1 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x182530,
      roughness: 0.05,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
      transparent: true,
      opacity: isRed ? 0.44 : 0.35,
    });
    const clearPartMat = new THREE.MeshPhysicalMaterial({
      color: 0xc2e2f5,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.26,
    });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x3b4047, roughness: 0.85 });
    const seatMat = new THREE.MeshStandardMaterial({ map: this.seatFabricTex, roughness: 0.72 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf4be17, roughness: 0.35, metalness: 0.55 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.92 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8cfd7, roughness: 0.32, metalness: 0.82 });
    const plateMat = new THREE.MeshBasicMaterial({ map: this.plateTex });

    const frontZ = 5.4;
    const backZ = isArtic ? -3.15 : -5.85;
    const bodyLen = frontZ - backZ;
    const bodyCenterZ = (frontZ + backZ) * 0.5;
    const width = 2.55;

    // Floor & underbody rubber skirt
    const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.26, bodyLen), floorMat);
    floor.position.set(0, 0.56, bodyCenterZ);
    floor.receiveShadow = true;
    this.chassis.add(floor);

    // LEFT (+X) driver wall + white modern beltline stripe
    const leftLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, bodyLen), bodyMat);
    leftLower.position.set(width * 0.5 - 0.07, 1.06, bodyCenterZ);
    leftLower.castShadow = true;
    const leftStripe = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.11, bodyLen - 0.4), accentMat);
    leftStripe.position.set(width * 0.5 - 0.07, 1.54, bodyCenterZ);
    this.chassis.add(leftLower, leftStripe);

    // RIGHT (-X) kerbside wall segmented around front (3.35..4.85) & mid (-0.6..0.9) bi-fold doors
    const addRightLower = (zStart: number, zEnd: number) => {
      const len = zEnd - zStart;
      if (len <= 0.1) return;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, len), bodyMat);
      p.position.set(-width * 0.5 + 0.07, 1.06, (zStart + zEnd) * 0.5);
      p.castShadow = true;
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.11, len), accentMat);
      st.position.set(-width * 0.5 + 0.07, 1.54, (zStart + zEnd) * 0.5);
      this.chassis.add(p, st);
    };
    addRightLower(backZ, -0.6);
    addRightLower(0.9, 3.35);
    addRightLower(4.85, frontZ);

    // Front fascia, bumper, rubber corner guards & black windshield surround
    const frontLower = new THREE.Mesh(new THREE.BoxGeometry(width, 1.05, 0.24), bodyMat);
    frontLower.position.set(0, 1.06, frontZ - 0.12);
    frontLower.castShadow = true;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.34, 0.3), darkBandMat);
    bumper.position.set(0, 0.52, frontZ - 0.03);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.12, 0.32), rubberMat);
    guard.position.set(0, 0.42, frontZ - 0.01);
    const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(width, 0.42, 0.26), darkBandMat);
    frontHeader.position.set(0, 2.86, frontZ - 0.12);
    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), plateMat);
    frontPlate.position.set(0, 0.52, frontZ + 0.13);
    this.chassis.add(frontLower, bumper, guard, frontHeader, frontPlate);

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

    // Roof with modern white/gray contrast band & dual-grille HVAC pod
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, bodyLen), bodyMat);
    roof.position.set(0, 3.04, bodyCenterZ);
    roof.castShadow = true;
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.08, bodyLen), accentMat);
    roofTrim.position.set(0, 2.94, bodyCenterZ);
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 2.9), whiteRoofMat);
    acPod.position.set(0, 3.28, bodyCenterZ + 0.8);
    const acGrille = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 1.8), darkBandMat);
    acGrille.position.set(0, 3.45, bodyCenterZ + 0.8);
    this.chassis.add(roof, roofTrim, acPod, acGrille);

    // Interior ceiling LED strips (bright at dusk/night, illuminating cabin passengers in interior mirror!)
    const ceilingLedMat = new THREE.MeshBasicMaterial({ color: 0xeef5ff });
    this.interiorLedMats.push(ceilingLedMat);
    for (const sx of [-0.55, 0.55]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, bodyLen - 1.4), ceilingLedMat);
      strip.position.set(sx, 2.9, bodyCenterZ);
      this.chassis.add(strip);
    }

    // LED Route Destination Matrix (front + right side)
    const ledFront = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.31), this.ledFrontMat);
    ledFront.position.set(0, 2.86, frontZ + 0.02);
    const ledSide = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.25), this.ledSideMat);
    ledSide.position.set(-width * 0.5 - 0.02, 2.72, 2.1);
    ledSide.rotation.y = -Math.PI * 0.5;
    this.chassis.add(ledFront, ledSide);

    // Projector Headlights, LED DRL strips, Blinkers, Volumetric Light Cones & Bloom Halos
    const decalMat = new THREE.MeshBasicMaterial({ map: this.fleetDecalTex, transparent: true });
    const decalFront = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.34), decalMat);
    decalFront.position.set(0, 1.15, frontZ + 0.02);
    const decalLeft = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.38), decalMat);
    decalLeft.position.set(width * 0.5 + 0.015, 1.12, 2.3);
    decalLeft.rotation.y = Math.PI * 0.5;
    const decalRight = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.38), decalMat);
    decalRight.position.set(-width * 0.5 - 0.015, 1.12, 2.1);
    decalRight.rotation.y = -Math.PI * 0.5;
    this.chassis.add(decalFront, decalLeft, decalRight);

    const coneGeo = new THREE.ConeGeometry(2.4, 15.5, 14, 1, true);
    coneGeo.rotateX(Math.PI * 0.5);
    const warmHaloMat = new THREE.SpriteMaterial({
      map: this.glowWarmTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.72,
    });

    for (const sx of [-1, 1] as const) {
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xe6e6e0 });
      this.headlightMats.push(hlMat);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), hlMat);
      hl.position.set(sx * 0.9, 0.84, frontZ + 0.01);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.06), this.drlMat);
      drl.position.set(sx * 0.9, 0.72, frontZ + 0.01);
      const blink = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.12, 0.06),
        sx === 1 ? this.leftBlinkerMat : this.rightBlinkerMat,
      );
      blink.position.set(sx * 1.12, 1.04, frontZ + 0.01);

      const halo = new THREE.Sprite(warmHaloMat);
      halo.position.set(sx * 0.9, 0.84, frontZ + 0.14);
      halo.scale.set(1.5, 1.1, 1);
      this.lightHalos.push(halo);

      const cone = new THREE.Mesh(coneGeo, this.volumetricMat);
      cone.position.set(sx * 0.9, 0.78, frontZ + 7.8);
      cone.visible = false;
      this.volumetricCones.push(cone);

      this.chassis.add(hl, drl, blink, halo, cone);
    }

    // Hinged Pneumatic Bi-Fold Inward-Swinging Doors on RIGHT (-X) kerb side
    const makeBiFoldDoor = (zFrontEdge: number, zBackEdge: number) => {
      const midZ = (zFrontEdge + zBackEdge) * 0.5;
      const leafLen = Math.abs(zFrontEdge - zBackEdge) * 0.48;
      const buildLeaf = (hingeZ: number, dir: 1 | -1) => {
        const pivot = new THREE.Group();
        pivot.position.set(-width * 0.5 + 0.06, 1.62, hingeZ);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.08, leafLen), darkBandMat);
        frame.position.set(0, 0, dir * leafLen * 0.5);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.48, leafLen * 0.78), glassMat);
        pane.position.set(0, 0.16, dir * leafLen * 0.5);
        pivot.add(frame, pane);
        this.chassis.add(pivot);
        this.doorLeaves.push({ pivot, swingDir: dir });
      };
      buildLeaf(zBackEdge, 1);
      buildLeaf(zFrontEdge, -1);
      void midZ;
    };
    makeBiFoldDoor(4.8, 3.4);
    makeBiFoldDoor(0.85, -0.55);

    // Interior Seats (red/blue/gray municipal fabric), Poles, Hanging Grab Straps & Driver Partition
    const addPassengerFigure = (x: number, y: number, z: number, standing: boolean) => {
      const g = new THREE.Group();
      const colors = [0x2b5075, 0x7c3438, 0x3b6e5c, 0x4b5563, 0xc27834, 0x2c3e50];
      const coatMat = new THREE.MeshStandardMaterial({ color: colors[this.cabinPassengers.length % colors.length], roughness: 0.85 });
      const headMat = new THREE.MeshStandardMaterial({ color: 0xdfb79a, roughness: 0.78 });
      const bodyH = standing ? 0.85 : 0.55;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, bodyH, 6), coatMat);
      body.position.y = bodyH * 0.5;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), headMat);
      head.position.y = bodyH + 0.15;
      g.add(body, head);
      g.position.set(x, y, z);
      this.chassis.add(g);
      this.cabinPassengers.push({ mesh: g, standing, baseRotX: 0, baseRotZ: 0 });
    };

    for (let z = backZ + 1.0; z < 2.8; z += 1.05) {
      const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.48), seatMat);
      seatL.position.set(0.82, 1.04, z);
      this.chassis.add(seatL);
      if (this.cabinPassengers.length < 10) addPassengerFigure(0.82, 1.25, z, false);

      if (z < -0.9 || z > 1.2) {
        const seatR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.48), seatMat);
        seatR.position.set(-0.82, 1.04, z);
        this.chassis.add(seatR);
        if (this.cabinPassengers.length < 18) addPassengerFigure(-0.82, 1.25, z, false);
      }
    }

    // Yellow vertical handrails, overhead grab rails & hanging straps
    for (const sx of [-0.36, 0.36]) {
      const overheadRail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, bodyLen - 2.6, 6), poleMat);
      overheadRail.rotation.x = Math.PI * 0.5;
      overheadRail.position.set(sx, 2.58, bodyCenterZ - 0.2);
      this.chassis.add(overheadRail);
      for (let z = backZ + 1.6; z < 2.8; z += 1.5) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.08), strapMat);
        strap.position.set(sx, 2.43, z);
        this.chassis.add(strap);
      }
    }
    for (const z of [-1.2, 1.4, 3.0]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.35, 6), poleMat);
      p.position.set(0.35, 1.82, z);
      this.chassis.add(p);
    }

    // Standing cabin passengers holding yellow poles
    for (const [px, pz] of [[0.18, 2.4], [-0.18, 1.2], [0.22, -0.3], [-0.22, -1.6], [0.15, -2.5]]) {
      addPassengerFigure(px, 0.72, pz, true);
    }

    // Driver transparent safety partition behind driver seat (+X = LEFT)
    const partition = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.4, 0.04), clearPartMat);
    partition.position.set(0.76, 1.78, 3.05);
    this.chassis.add(partition);

    // Istanbulkart validator at front right (-X) door
    const validator = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e6fb8, roughness: 0.35, emissive: 0x1e6fb8, emissiveIntensity: 0.35 }),
    );
    validator.position.set(-0.72, 1.48, 3.4);
    this.chassis.add(validator);

    // Driver Cockpit (+X = LEFT)
    const dashBase = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.3, 0.48, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x191d23, roughness: 0.75 }),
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

    this.steeringWheelPivot.children.length = 0;
    this.steeringWheelPivot.position.set(0.58, 1.48, frontZ - 0.96);
    this.steeringWheelPivot.rotation.set(-0.78, 0, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.026, 8, 22), darkBandMat);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.036, 0.03), darkBandMat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), bodyMat);
    hub.rotation.x = Math.PI * 0.5;
    this.steeringWheelPivot.add(rim, spoke, hub);
    this.chassis.add(this.steeringWheelPivot);

    const pedalMat = new THREE.MeshStandardMaterial({ color: 0x3b424b, roughness: 0.6, metalness: 0.5 });
    this.gasPedal.geometry = new THREE.BoxGeometry(0.08, 0.16, 0.03);
    this.gasPedal.material = pedalMat;
    this.gasPedal.position.set(0.44, 0.85, frontZ - 0.62);
    this.brakePedal.geometry = new THREE.BoxGeometry(0.11, 0.14, 0.03);
    this.brakePedal.material = pedalMat;
    this.brakePedal.position.set(0.62, 0.86, frontZ - 0.62);
    this.chassis.add(this.gasPedal, this.brakePedal);

    this.cockpitEyeAnchor.position.set(0.54, 2.02, frontZ - 1.92);
    this.chassis.add(this.cockpitEyeAnchor);

    // Wipers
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

    // Mirrors angled cleanly inward for Cockpit view
    const lHousing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.1), darkBandMat);
    lHousing.position.set(width * 0.5 - 0.24, 2.04, frontZ - 0.18);
    lHousing.rotation.y = -0.45;
    this.mirrors.leftMesh.position.set(width * 0.5 - 0.26, 2.04, frontZ - 0.24);
    this.mirrors.leftMesh.rotation.y = Math.PI - 0.45;
    this.chassis.add(lHousing, this.mirrors.leftMesh);

    const rHousing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.1), darkBandMat);
    rHousing.position.set(-width * 0.5 + 0.28, 2.04, frontZ - 0.18);
    rHousing.rotation.y = 0.52;
    this.mirrors.rightMesh.position.set(-width * 0.5 + 0.31, 2.04, frontZ - 0.24);
    this.mirrors.rightMesh.rotation.y = Math.PI + 0.52;
    this.chassis.add(rHousing, this.mirrors.rightMesh);

    const iHousing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.06), darkBandMat);
    iHousing.position.set(0.24, 2.52, frontZ - 0.38);
    this.mirrors.interiorMesh.position.set(0.24, 2.52, frontZ - 0.42);
    this.mirrors.interiorMesh.rotation.y = Math.PI;
    this.chassis.add(iHousing, this.mirrors.interiorMesh);

    this.chassis.add(this.spotLeft, this.spotRight, this.spotLeftTarget, this.spotRightTarget, this.cabinLight, this.cabinLightRear);

    // Wheels + dark wheel-arch flares
    const makeWheel = (parent: THREE.Group, wx: number, wz: number): THREE.Group => {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.06, 6, 16, Math.PI), darkBandMat);
      arch.position.set(wx, 0.52, wz);
      arch.rotation.y = Math.PI * 0.5;
      parent.add(arch);

      const wg = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.32, 18), tireMat);
      tire.rotation.z = Math.PI * 0.5;
      tire.castShadow = true;
      const rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.34, 14), rimMat);
      rimMesh.rotation.z = Math.PI * 0.5;
      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.37, 10), darkBandMat);
      hubCap.rotation.z = Math.PI * 0.5;
      const lugRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 5, 12), rimMat);
      lugRing.rotation.y = Math.PI * 0.5;
      lugRing.position.x = wx > 0 ? 0.175 : -0.175;
      wg.add(tire, rimMesh, hubCap, lugRing);
      this.spinningWheels.push(wg);
      return wg;
    };

    this.frontLeftPivot.children.length = 0;
    this.frontRightPivot.children.length = 0;
    this.frontLeftPivot.position.set(width * 0.5 - 0.08, 0.51, 3.05);
    this.frontRightPivot.position.set(-width * 0.5 + 0.08, 0.51, 3.05);
    this.frontLeftPivot.add(makeWheel(this.chassis, width * 0.5 - 0.04, 3.05));
    this.frontRightPivot.add(makeWheel(this.chassis, -width * 0.5 + 0.04, 3.05));
    this.chassis.add(this.frontLeftPivot, this.frontRightPivot);

    const driveZ = isArtic ? -1.85 : -3.15;
    for (const sx of [-1, 1] as const) {
      const w = makeWheel(this.chassis, sx * (width * 0.5 - 0.04), driveZ);
      w.position.set(sx * (width * 0.5 - 0.08), 0.51, driveZ);
      this.chassis.add(w);
    }

    // Modern rear wall with full-width LED light bar, rear route badge & TR license plate
    const addRearWall = (parent: THREE.Group, zRear: number) => {
      const rearWall = new THREE.Mesh(new THREE.BoxGeometry(width, 2.52, 0.24), bodyMat);
      rearWall.position.set(0, 1.82, zRear + 0.12);
      rearWall.castShadow = true;
      const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.94, 0.08), darkBandMat);
      rearGlass.position.set(0, 2.28, zRear - 0.01);
      const rearBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.34), this.ledRearMat);
      rearBadge.position.set(0, 2.86, zRear - 0.02);
      rearBadge.rotation.y = Math.PI;
      const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), plateMat);
      rearPlate.position.set(0, 0.56, zRear - 0.02);
      rearPlate.rotation.y = Math.PI;
      const rearBar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.35, 0.07, 0.05), this.rearBarMat);
      rearBar.position.set(0, 1.38, zRear - 0.02);
      parent.add(rearWall, rearGlass, rearBadge, rearPlate, rearBar);

      const redHaloMat = new THREE.SpriteMaterial({
        map: this.glowRedTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.65,
      });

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
        const rHalo = new THREE.Sprite(redHaloMat);
        rHalo.position.set(sx * 0.96, 1.06, zRear - 0.14);
        rHalo.scale.set(1.4, 0.85, 1);
        rHalo.visible = false;
        this.rearHalos.push(rHalo);
        parent.add(brake, rev, blk, rHalo);
      }
    };

    if (!isArtic) {
      addRearWall(this.chassis, backZ);
      this.bellowsGroup.visible = false;
      this.trailerGroup.visible = false;
    } else {
      this.bellowsGroup.visible = true;
      this.trailerGroup.visible = true;
      const tLen = 6.2;
      const tFloor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.26, tLen), floorMat);
      tFloor.position.set(0, 0.56, 0);
      const tLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, tLen), bodyMat);
      tLeft.position.set(width * 0.5 - 0.07, 1.06, 0);
      tLeft.castShadow = true;
      const tRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, tLen), bodyMat);
      tRight.position.set(-width * 0.5 + 0.07, 1.06, 0);
      tRight.castShadow = true;
      const tGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, tLen - 0.3), glassMat);
      tGlassL.position.set(width * 0.5 - 0.06, 2.15, 0);
      const tGlassR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, tLen - 0.3), glassMat);
      tGlassR.position.set(-width * 0.5 + 0.06, 2.15, 0);
      const tRoof = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, tLen), bodyMat);
      tRoof.position.set(0, 3.04, 0);
      tRoof.castShadow = true;
      const rearAc = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 2.2), whiteRoofMat);
      rearAc.position.set(0, 3.26, 0.2);
      const tStripeL = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.11, tLen), accentMat);
      tStripeL.position.set(width * 0.5 - 0.07, 1.54, 0);
      const tStripeR = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.11, tLen), accentMat);
      tStripeR.position.set(-width * 0.5 + 0.07, 1.54, 0);
      this.trailerGroup.add(tFloor, tLeft, tRight, tGlassL, tGlassR, tRoof, rearAc, tStripeL, tStripeR);

      for (const sx of [-1, 1] as const) {
        const w = makeWheel(this.trailerGroup, sx * (width * 0.5 - 0.04), -0.5);
        w.position.set(sx * (width * 0.5 - 0.08), 0.51, -0.5);
        this.trailerGroup.add(w);
      }
      addRearWall(this.trailerGroup, -tLen * 0.5);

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

    // Keep wheel pivots grounded on asphalt when chassis kneels (-kneelProgress * 0.09)
    const wheelLift = state.kneelProgress * 0.09;
    this.frontLeftPivot.position.y = 0.51 + wheelLift;
    this.frontRightPivot.position.y = 0.51 + wheelLift;
    this.frontLeftPivot.rotation.y = state.steeringAngle;
    this.frontRightPivot.rotation.y = state.steeringAngle;
    for (const w of this.spinningWheels) {
      w.rotation.x = state.wheelRotation;
      if (w.parent === this.chassis || w.parent === this.trailerGroup) {
        w.position.y = 0.51 + wheelLift;
      }
    }

    this.steeringWheelPivot.rotation.z = -state.steeringWheelAngle;
    this.gasPedal.rotation.x = state.throttlePedal * 0.42;
    this.brakePedal.rotation.x = state.brakePedal * 0.45;

    // Smooth pneumatic bi-fold inward swing animation on kerbside doors
    const dp = state.doorProgress;
    for (const leaf of this.doorLeaves) {
      leaf.pivot.rotation.y = -leaf.swingDir * dp * 1.32;
    }

    // In-cabin passenger visibility & inertial lean reaction to harsh braking/cornering
    const targetVisible = Math.min(this.cabinPassengers.length, Math.max(0, Math.round(this.passengerCount / 2)));
    for (let i = 0; i < this.cabinPassengers.length; i++) {
      const p = this.cabinPassengers[i];
      p.mesh.visible = i < targetVisible;
      const mul = p.standing ? 1.0 : 0.35;
      p.mesh.rotation.z = -state.cabinSwayX * mul + Math.sin(elapsed * 2.1 + i) * (p.standing ? 0.02 : 0.006);
      p.mesh.rotation.x = state.cabinSwayZ * mul;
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
    this.rearBarMat.color.setHex(state.headlights || state.braking ? 0xff2833 : 0x5c1016);
    this.reverseLightMat.color.setHex(state.gearMode === 'R' ? 0xffffff : 0x3b3d40);

    const hlIntensity = state.headlights ? (nightFactor > 0.35 ? 124 : 36) : 0;
    this.spotLeft.intensity = hlIntensity;
    this.spotRight.intensity = hlIntensity;
    const showGlows = state.headlights && nightFactor > 0.22;
    for (const cone of this.volumetricCones) cone.visible = showGlows;
    for (const halo of this.lightHalos) halo.visible = showGlows;
    const showRearGlow = (state.braking || state.headlights) && nightFactor > 0.22;
    for (const rHalo of this.rearHalos) {
      rHalo.visible = showRearGlow;
      rHalo.scale.set(state.braking ? 1.85 : 1.25, state.braking ? 1.05 : 0.72, 1);
    }
    for (const m of this.headlightMats) m.color.setHex(state.headlights ? 0xfff5d6 : 0xbfc5cc);
    this.cabinLight.intensity = 1.6 + nightFactor * 2.4 + (state.doorsOpen ? 0.75 : 0);
    this.cabinLightRear.intensity = 1.6 + nightFactor * 2.4;
    for (const m of this.interiorLedMats) m.color.setHex(nightFactor > 0.25 ? 0xfff6e5 : 0xe2e8f0);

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
        state.fuelPct,
        state.doorsOpen,
        state.handbrake,
        state.hillHold,
        state.kneeling || state.kneelProgress > 0.35,
        state.wipersOn,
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
    fuelPct: number,
    doorsOpen: boolean,
    handbrake: boolean,
    hillHold: boolean,
    kneeling: boolean,
    wipersOn: boolean,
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

    this.drawDial(ctx, 110, 108, 70, speedKmh / 100, '#e63946', `${Math.round(speedKmh)}`, 'km/h');
    this.drawDial(ctx, 402, 108, 70, rpm / 2800, '#38bdf8', `${(rpm / 1000).toFixed(1)}`, 'x1000');

    ctx.fillStyle = '#18212d';
    ctx.fillRect(216, 46, 80, 56);
    ctx.fillStyle = '#f4be17';
    ctx.font = 'bold 34px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearMode === 'D' ? `D${Math.max(1, gear)}` : gearMode, 256, 86);

    ctx.fillStyle = '#9aa8b8';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillText(`AIR ${airBar.toFixed(1)}  •  FUEL ${Math.round(fuelPct)}%`, 256, 122);
    // Air bar
    ctx.fillStyle = '#273240';
    ctx.fillRect(198, 130, 56, 9);
    ctx.fillStyle = airBar < 6.4 ? '#ef4444' : '#38bdf8';
    ctx.fillRect(198, 130, 56 * THREE.MathUtils.clamp((airBar - 5.5) / 3.2, 0, 1), 9);
    // Fuel bar
    ctx.fillStyle = '#273240';
    ctx.fillRect(262, 130, 56, 9);
    ctx.fillStyle = fuelPct < 18 ? '#ef4444' : '#4ade80';
    ctx.fillRect(262, 130, 56 * THREE.MathUtils.clamp(fuelPct / 100, 0, 1), 9);

    const drawLamp = (x: number, txt: string, active: boolean, color: string) => {
      ctx.fillStyle = active ? color : '#1c242e';
      ctx.fillRect(x, 12, 29, 20);
      ctx.fillStyle = active ? '#0b0e12' : '#4a5568';
      ctx.font = 'bold 9.5px "IBM Plex Mono", monospace';
      ctx.fillText(txt, x + 14.5, 26);
    };
    drawLamp(144, '◀', (signal === 'left' || signal === 'hazard') && blinkOn, '#4ade80');
    drawLamp(176, 'DR', doorsOpen, '#ef4444');
    drawLamp(208, 'P', handbrake, '#ef4444');
    drawLamp(240, 'HH', hillHold, '#38bdf8');
    drawLamp(272, 'KN', kneeling, '#fbbf24');
    drawLamp(304, 'WP', wipersOn, '#f59e0b');
    drawLamp(336, '▶', (signal === 'right' || signal === 'hazard') && blinkOn, '#4ade80');

    // Timetable delta badge directly on cockpit cluster
    const ds = Math.round(this.scheduleDeltaSec);
    const absDs = Math.abs(ds);
    const dSign = ds > 0 ? '+' : ds < 0 ? '-' : '';
    const dStr = `${dSign}${Math.floor(absDs / 60)}:${String(absDs % 60).padStart(2, '0')}`;
    ctx.fillStyle = ds > 35 ? '#f87171' : ds > 12 ? '#fbbf24' : '#4ade80';
    ctx.font = 'bold 13px "IBM Plex Mono", monospace';
    ctx.fillText(`TIM ${dStr}`, 256, 168);

    ctx.fillStyle = this.stopRequested ? '#b91c28' : '#141c26';
    ctx.fillRect(16, 184, 480, 28);
    ctx.fillStyle = this.stopRequested ? '#ffffff' : retarder > 0 ? '#fbbf24' : '#b2c2d2';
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
