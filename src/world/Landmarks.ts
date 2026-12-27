import * as THREE from 'three';
import type { ProceduralTextures } from './ProceduralTextures';
import { sampleNaturalLandHeight } from './TerrainWater';
import type { RoadNetwork } from './RoadNetwork';

interface FerryUnit {
  group: THREE.Group;
  cabinMat: THREE.MeshStandardMaterial;
  startZ: number;
  endZ: number;
  laneX: number;
  speed: number;
  phase: number;
}

export class Landmarks {
  readonly group = new THREE.Group();
  private readonly ferries: FerryUnit[] = [];

  constructor(network: RoadNetwork, textures: ProceduralTextures) {
    // Iconic Ottoman mosques
    this.addMosque(-560, 290, 22, 4, 0xe3d8c5); // Yeni Cami (Eminönü)
    this.addMosque(-705, 315, 28, 4, 0xddd3c1); // Süleymaniye silhouette
    this.addMosque(-15, -355, 13, 2, 0xe8e0d2); // Dolmabahçe Mosque
    this.addMosque(298, -688, 13, 2, 0xeae2d6); // Ortaköy waterside mosque

    // Galata Tower, Taksim Monument + AKM, Dolmabahçe Clock Tower
    this.addGalataTower(-455, -145);
    this.addTaksimLandmarks(-385, -425);
    this.addClockTower(-40, -305);

    // 50H Terminals: İBB Cebeci Peronlar & Alibeyköy M7 Metro Station/Viaduct
    this.addCebeciTerminal(network, textures);
    this.addAlibeykoyMetroStation(network, textures);

    // Overhead Turkish Karayolları gantry signs
    this.addOverheadGantry(network, textures, 'sultangazi_cebeci_cad', 140, 'SULTANGAZİ • CEBECİ', '50H ALİBEYKÖY METRO ▲', '#154d8a');
    this.addOverheadGantry(network, textures, 'alibeykoy_arterial', 175, 'ALİBEYKÖY METRO', 'M7 MAHMUTBEY — YILDIZ ▲', '#155c3c');
    this.addOverheadGantry(network, textures, 'eminonu_sahil', 190, 'GALATA KÖPRÜSÜ', 'KARAKÖY  •  TAKSİM  ▲', '#155c3c');
    this.addOverheadGantry(network, textures, 'karakoy_kabatas', 210, 'KABATAŞ  •  BEŞİKTAŞ', 'DOLMABAHÇE SAHİL  ▲', '#154d8a');
    this.addOverheadGantry(network, textures, 'dolmabahce_besiktas', 300, 'BOĞAZİÇİ KÖPRÜSÜ', 'ASYA / BEYLERBEYİ  ↗', '#155c3c');
    this.addOverheadGantry(network, textures, 'barbaros_climb', 165, 'MECİDİYEKÖY  •  ŞİŞLİ', 'BARBAROS BULVARI  ▲', '#154d8a');
    this.addOverheadGantry(network, textures, 'besiktas_bridge_approach', 190, '15 TEMMUZ KÖPRÜSÜ', 'ANADOLU YAKASI  ▲', '#155c3c');

    // Animated Şehir Hatları Bosphorus Ferries (Vapur)
    this.createFerries();
  }

  private addMosque(x: number, z: number, scale: number, minaretCount: number, stoneColor: number): void {
    const baseY = Math.max(2.5, sampleNaturalLandHeight(x, z));
    const m = new THREE.Group();
    m.position.set(x, baseY, z);

    const stoneMat = new THREE.MeshStandardMaterial({ color: stoneColor, roughness: 0.85 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0x6c7a86, roughness: 0.5, metalness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4be17, roughness: 0.28, metalness: 0.85 });

    // Deep foundation plinth extending cleanly below sea level so mosques never float on hills
    const plinthH = baseY + 12;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(scale * 1.65, plinthH, scale * 1.65), stoneMat);
    plinth.position.y = -plinthH * 0.5;
    m.add(plinth);

    const body = new THREE.Mesh(new THREE.BoxGeometry(scale * 1.45, scale * 0.72, scale * 1.45), stoneMat);
    body.position.y = scale * 0.36;
    body.castShadow = true;
    m.add(body);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(scale * 0.56, scale * 0.58, scale * 0.24, 16), stoneMat);
    drum.position.y = scale * 0.82;
    m.add(drum);

    const mainDome = new THREE.Mesh(new THREE.SphereGeometry(scale * 0.56, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
    mainDome.position.y = scale * 0.9;
    mainDome.castShadow = true;
    m.add(mainDome);

    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, scale * 0.25, 6), goldMat);
    finial.position.y = scale * 1.5;
    m.add(finial);

    for (const [ox, oz] of [
      [scale * 0.52, 0],
      [-scale * 0.52, 0],
      [0, scale * 0.52],
      [0, -scale * 0.52],
    ]) {
      const semi = new THREE.Mesh(new THREE.SphereGeometry(scale * 0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), domeMat);
      semi.position.set(ox, scale * 0.72, oz);
      m.add(semi);
    }

    const offsets =
      minaretCount === 4
        ? [
            [-scale * 0.82, -scale * 0.82],
            [scale * 0.82, -scale * 0.82],
            [-scale * 0.82, scale * 0.82],
            [scale * 0.82, scale * 0.82],
          ]
        : [
            [-scale * 0.82, scale * 0.65],
            [scale * 0.82, scale * 0.65],
          ];

    for (const [mx, mz] of offsets) {
      const h = scale * 2.15;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(scale * 0.065, scale * 0.09, h, 10), stoneMat);
      shaft.position.set(mx, h * 0.5, mz);
      shaft.castShadow = true;
      const balc = new THREE.Mesh(new THREE.CylinderGeometry(scale * 0.125, scale * 0.105, scale * 0.09, 10), stoneMat);
      balc.position.set(mx, h * 0.76, mz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(scale * 0.072, scale * 0.45, 10), domeMat);
      spire.position.set(mx, h + scale * 0.22, mz);
      m.add(shaft, balc, spire);
    }

    this.group.add(m);
  }

  private addGalataTower(x: number, z: number): void {
    const baseY = Math.max(12, sampleNaturalLandHeight(x, z));
    const t = new THREE.Group();
    t.position.set(x, baseY, z);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb5a68e, roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x525d66, roughness: 0.56, metalness: 0.25 });
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.6, 66, 18), stoneMat);
    shaft.position.y = 21;
    shaft.castShadow = true;
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.1, 5, 18), stoneMat);
    gallery.position.y = 55;
    const lightBand = new THREE.Mesh(new THREE.CylinderGeometry(9.7, 9.7, 1.5, 18), winMat);
    lightBand.position.y = 54.5;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(9.8, 22, 18), roofMat);
    cone.position.y = 68.5;
    cone.castShadow = true;

    t.add(shaft, gallery, lightBand, cone);
    this.group.add(t);
  }

  private addTaksimLandmarks(x: number, z: number): void {
    const baseY = 53.5;
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(42, 44, 1.2, 24),
      new THREE.MeshStandardMaterial({ color: 0xb5afa6, roughness: 0.92 }),
    );
    plaza.position.set(x, baseY, z);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    const mon = new THREE.Mesh(
      new THREE.BoxGeometry(8, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8d0c4, roughness: 0.7 }),
    );
    mon.position.set(x, baseY + 6.6, z);
    mon.castShadow = true;
    this.group.add(mon);

    const akm = new THREE.Mesh(
      new THREE.BoxGeometry(48, 20, 22),
      new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.3, metalness: 0.65 }),
    );
    akm.position.set(x + 42, baseY + 10, z + 38);
    akm.rotation.y = -0.35;
    const akmSphere = new THREE.Mesh(
      new THREE.SphereGeometry(7.2, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xb2322d, roughness: 0.48, metalness: 0.15 }),
    );
    akmSphere.position.set(x + 42, baseY + 10, z + 34);
    this.group.add(akm, akmSphere);
  }

  private addClockTower(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 3.8, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe6ddd0, roughness: 0.78 });
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 11, 7.2), mat);
    t1.position.y = 5.5;
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 10, 5.2), mat);
    t2.position.y = 16;
    const t3 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 8, 3.6), mat);
    t3.position.y = 25;
    g.add(t1, t2, t3);
    this.group.add(g);
  }

  /** İBB Cebeci Peronlar bus terminal canopy, dispatcher booth & platform pylons. */
  private addCebeciTerminal(network: RoadNetwork, textures: ProceduralTextures): void {
    const f = network.sampleFrame('cebeci_peronlar_loop', 148, 13.5);
    const g = new THREE.Group();
    g.position.set(f.position.x, f.position.y + 0.2, f.position.z);
    g.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.48, metalness: 0.65 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c28, roughness: 0.38 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xebedf0, roughness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x9ecbe6, roughness: 0.14, transparent: true, opacity: 0.42 });

    // Wide terminal canopy roof over platforms
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(10, 0.55, 34), steelMat);
    canopy.position.set(-2.5, 4.9, 0);
    canopy.castShadow = true;
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.9, 34.2), redMat);
    fascia.position.set(-2.5, 5.45, 0);
    g.add(canopy, fascia);

    for (const pz of [-13, -4, 5, 13]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 5.0, 8), steelMat);
      col.position.set(-4.5, 2.5, pz);
      g.add(col);
    }

    // Dispatcher booth
    const booth = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.0, 5.5), whiteMat);
    booth.position.set(-5.2, 1.5, -10);
    const boothGlass = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.2, 4.2), glassMat);
    boothGlass.position.set(-5.2, 2.0, -10);
    g.add(booth, boothGlass);

    // Terminal illuminated sign
    const signTex = textures.getGantrySignTexture('İBB CEBECİ PERONLAR', 'PERON 1  •  50H', '#154d8a');
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 1.9, 9.2),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.35 }),
    );
    board.position.set(2.65, 5.6, 0);
    g.add(board);

    this.group.add(g);
  }

  /** Alibeyköy M7 Metro Station hall, pink M7 pylon grounded on concrete plinth & viaduct. */
  private addAlibeykoyMetroStation(network: RoadNetwork, textures: ProceduralTextures): void {
    const f = network.sampleFrame('alibeykoy_metro_loop', 120, 12.2);
    const g = new THREE.Group();
    g.position.set(f.position.x, f.position.y, f.position.z);
    g.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x8cc3e8, roughness: 0.14, transparent: true, opacity: 0.55 });
    const m7Mat = new THREE.MeshStandardMaterial({ color: 0xd9387a, roughness: 0.35, emissive: 0xd9387a, emissiveIntensity: 0.3 });

    // Concrete platform plinth extending below ground so station & M7 pylon sit flush
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(16, 4.4, 48), concreteMat);
    plinth.position.set(-7.5, -1.9, 0);
    g.add(plinth);

    const viaduct = new THREE.Mesh(new THREE.BoxGeometry(11, 1.8, 120), concreteMat);
    viaduct.position.set(-9, 11.5, 0);
    viaduct.castShadow = true;
    g.add(viaduct);
    for (const pz of [-42, -14, 14, 42]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 22, 8), concreteMat);
      pier.position.set(-9, 1.0, pz);
      g.add(pier);
    }

    const hall = new THREE.Mesh(new THREE.BoxGeometry(13, 5.4, 38), glassMat);
    hall.position.set(-9, 14.8, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.7, 40), concreteMat);
    roof.position.set(-9, 17.8, 0);
    g.add(hall, roof);

    const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 12.5, 2.6), m7Mat);
    pylon.position.set(-1.2, 4.5, 8);
    const signTex = textures.getGantrySignTexture('ALİBEYKÖY METRO', 'M7  •  50H PERON', '#155c3c');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 2.1, 10.5),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.38 }),
    );
    signBoard.position.set(-2.2, 13.8, 0);
    g.add(pylon, signBoard);

    this.group.add(g);
  }

  private addOverheadGantry(
    network: RoadNetwork,
    textures: ProceduralTextures,
    segmentId: string,
    s: number,
    title: string,
    subtitle: string,
    bg: '#155c3c' | '#154d8a',
  ): void {
    const seg = network.getSegment(segmentId);
    const f = network.sampleFrame(segmentId, s, 0);
    const span = seg.totalWidth + 3.0;
    const g = new THREE.Group();
    g.position.copy(f.position);
    g.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x7a8591, roughness: 0.5, metalness: 0.7 });
    for (const side of [-1, 1] as const) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 8.2, 8), steelMat);
      pole.position.set(side * (span * 0.5), 4.1, 0);
      g.add(pole);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 0.55, 0.55), steelMat);
    beam.position.set(0, 7.6, 0);
    g.add(beam);

    const signTex = textures.getGantrySignTexture(title, subtitle, bg);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.45,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.24,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.7, 0.22), signMat);
    board.position.set(-seg.def.laneWidth * 0.7, 7.6, 0.38);
    g.add(board);

    this.group.add(g);
  }

  private createFerries(): void {
    const configs = [
      { x: 430, startZ: -1150, endZ: -150, speed: 12, phase: 0.1 },
      { x: 560, startZ: -180, endZ: -1200, speed: 14, phase: 0.35 },
      { x: 655, startZ: -1100, endZ: -120, speed: 11, phase: 0.65 },
      { x: 500, startZ: -260, endZ: -1150, speed: 13, phase: 0.8 },
      { x: -240, startZ: 60, endZ: 135, speed: 5, phase: 0.2 },
    ];

    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.55 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x16212c, roughness: 0.6 });
    const funnelMat = new THREE.MeshStandardMaterial({ color: 0xf4be17, roughness: 0.48 });
    const wakeMat = new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.36, depthWrite: false });

    for (const cfg of configs) {
      const f = new THREE.Group();
      const cabinMat = new THREE.MeshStandardMaterial({
        color: 0x2c4252,
        emissive: 0xffd27a,
        emissiveIntensity: 0.35,
        roughness: 0.3,
      });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.8, 34), hullMat);
      hull.position.y = 1.4;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.9, 34.2), trimMat);
      stripe.position.y = 0.7;
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.6, 22), hullMat);
      deck1.position.y = 4.0;
      const windows = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.3, 19), cabinMat);
      windows.position.y = 4.2;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 8), hullMat);
      bridge.position.set(0, 6.2, 5);
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 4.2, 10), funnelMat);
      funnel.position.set(0, 7.6, -2.5);
      const wakeGeo = new THREE.PlaneGeometry(11, 46);
      wakeGeo.rotateX(-Math.PI / 2);
      const wake = new THREE.Mesh(wakeGeo, wakeMat);
      wake.position.set(0, 0.14, -38);
      f.add(hull, stripe, deck1, windows, bridge, funnel, wake);

      this.group.add(f);
      this.ferries.push({ group: f, cabinMat, startZ: cfg.startZ, endZ: cfg.endZ, laneX: cfg.x, speed: cfg.speed, phase: cfg.phase });
    }
  }

  update(elapsed: number, nightFactor: number): void {
    for (const f of this.ferries) {
      const span = Math.abs(f.endZ - f.startZ);
      const cycle = (elapsed * f.speed + f.phase * span) % (span * 2);
      const goingForward = cycle < span;
      const t = goingForward ? cycle / span : 2 - cycle / span;
      const z = THREE.MathUtils.lerp(f.startZ, f.endZ, t);
      f.group.position.set(f.laneX, Math.sin(elapsed * 1.3 + f.phase * 10) * 0.18, z);
      f.group.rotation.y = goingForward ? (f.endZ > f.startZ ? 0 : Math.PI) : f.endZ > f.startZ ? Math.PI : 0;
      f.cabinMat.emissiveIntensity = 0.25 + nightFactor * 1.15;
    }
  }
}
