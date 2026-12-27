import { PostFX } from './env/PostFX';
import * as THREE from 'three';
import './style.css';
import { IstanbulFriction } from './ai/IstanbulFriction';
import { PedestrianManager } from './ai/PedestrianManager';
import { TrafficManager } from './ai/TrafficManager';
import { AudioEngine } from './audio/AudioEngine';
import { AtmosphereManager } from './env/AtmosphereManager';
import { WindshieldRain } from './env/WindshieldRain';
import { BusPhysics } from './sim/BusPhysics';
import { getRouteDirection, ROUTES } from './sim/RouteDefinitions';
import { TransitRules } from './sim/TransitRules';
import type { BusLivery, BusVariant, GraphicsQuality, HudTelemetry, InputState, RouteId, ShiftMode, WeatherPreset } from './types';
import { DebugOverlay } from './ui/DebugOverlay';
import { HudController } from './ui/HudController';
import { BusModel } from './vehicle/BusModel';
import { CameraController } from './vehicle/CameraController';
import { CityProps } from './world/CityProps';
import { Landmarks } from './world/Landmarks';
import { ProceduralTextures } from './world/ProceduralTextures';
import { RoadGeometry } from './world/RoadGeometry';
import { RoadNetwork } from './world/RoadNetwork';
import { TerrainWater } from './world/TerrainWater';

const FIXED_DT = 1 / 60;

class IstanbulBusApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly network: RoadNetwork;
  private readonly textures: ProceduralTextures;
  private readonly roadGeometry: RoadGeometry;
  private readonly terrainWater: TerrainWater;
  private readonly landmarks: Landmarks;
  private readonly cityProps: CityProps;
  private readonly atmosphere: AtmosphereManager;
  private readonly windshieldRain: WindshieldRain;
  private readonly physics: BusPhysics;
  private readonly busModel: BusModel;
  private readonly cameraCtrl: CameraController;
  private readonly friction: IstanbulFriction;
  private readonly traffic: TrafficManager;
  private readonly pedestrians: PedestrianManager;
  private readonly rules: TransitRules;
  private readonly audio: AudioEngine;
  private readonly hud: HudController;
  private readonly debugOverlay: DebugOverlay;

  private readonly keys = new Set<string>();
  private shiftStarted = false;
  private paused = false;
  private activeRouteId: RouteId = '50H';
  private activeShiftMode: ShiftMode = 'career';
  private quality: GraphicsQuality = 'high';
  private postfx!: PostFX;
  private accumulator = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private fpsSmooth = 60;
  private frameMsSmooth = 16.6;
  private frameMsPeak = 16.6;
  private physicsMsSmooth = 0.1;
  private lastLightUiUpdate = 0;
  private lastDebugUpdate = 0;

  constructor() {
    const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.25, 2800);

    this.textures = new ProceduralTextures();
    this.network = new RoadNetwork();
    this.terrainWater = new TerrainWater(this.network, this.textures);
    this.roadGeometry = new RoadGeometry(this.network, this.textures);
    this.landmarks = new Landmarks(this.network, this.textures);
    this.cityProps = new CityProps(this.network, this.textures);

    this.scene.add(this.terrainWater.group, this.roadGeometry.group, this.landmarks.group, this.cityProps.group);

    this.atmosphere = new AtmosphereManager(this.scene, this.renderer);
    this.renderer.info.autoReset = false;
    this.windshieldRain = new WindshieldRain(document.body);
    this.audio = new AudioEngine();

    this.physics = new BusPhysics(this.network, 'solo');
    this.physics.setAirBrakeCallback((intensity) => this.audio.playAirBrakeHiss(intensity));
    this.physics.setCollisionCallback((speed) => this.audio.playCollisionThud(speed));

    this.busModel = new BusModel('solo', '50H', ROUTES['50H'].destination, 'red_iett');
    this.scene.add(this.busModel.root);

    this.cameraCtrl = new CameraController(
      this.camera,
      this.busModel,
      canvas,
      (x, z) => this.terrainWater.getHeightAt(x, z),
      this.network,
    );

    this.friction = new IstanbulFriction(this.network);
    this.traffic = new TrafficManager(this.network, this.friction);
    this.pedestrians = new PedestrianManager(this.network);
    this.scene.add(this.friction.group, this.traffic.group, this.pedestrians.group);

    this.rules = new TransitRules(this.network, {
      onFareBeep: () => this.audio.playIstanbulkartBeep(),
      onInsufficientBalance: () => this.audio.playInsufficientBalanceTone(),
      onStopRequestBell: () => this.audio.playStopRequestBell(),
      onAnnouncement: (text, arriving) => this.audio.announceStop(text, arriving),
    });

    this.applyWeather('golden');
    this.placeBusAtRoute('50H');

    const hudRoot = document.getElementById('hud-root')!;
    this.postfx = new PostFX(this.renderer, this.scene, this.camera);
    this.hud = new HudController(hudRoot, this.network, {
      onStartShift: (routeId, variant, livery, weather, quality, shiftMode) => {
        this.audio.init();
        this.shiftStarted = true;
        this.paused = false;
        this.hud.setPaused(false);
        this.activeRouteId = routeId;
        this.activeShiftMode = shiftMode;
        this.setVariant(variant);
        this.setLivery(livery);
        this.setQuality(quality);
        this.applyWeather(weather);
        this.restartShift();
        this.cameraCtrl.setMode('chase');
        this.hud.syncCameraSelect('chase');
      },
      onRestartShift: () => {
        this.paused = false;
        this.hud.setPaused(false);
        this.audio.resume();
        this.restartShift();
      },
      onPauseToggle: () => this.togglePause(),
      onBackToDispatch: () => {
        this.paused = false;
        this.shiftStarted = false;
        this.keys.clear();
        this.hud.setPaused(false);
        this.audio.resetTransient();
      },
      onRouteChange: (routeId) => {
        this.activeRouteId = routeId;
        this.restartShift();
      },
      onVariantChange: (variant) => this.setVariant(variant),
      onLiveryChange: (livery) => this.setLivery(livery),
      onWeatherChange: (weather) => this.applyWeather(weather),
      onCameraChange: (mode) => this.cameraCtrl.setMode(mode),
      onCockpitFovChange: (fov) => this.cameraCtrl.setCockpitFov(fov),
      onQualityChange: (q) => this.setQuality(q),
      onVolumeChange: (v) => this.audio.setVolume(v),
      onChannelVolume: (c, v) => this.audio.setChannelVolume(c, v),
      onMuteToggle: (m) => this.audio.setMuted(m),
      onAnnouncementsToggle: (en) => this.audio.setAnnouncementsEnabled(en),
      onDebugToggle: () => this.debugOverlay.toggle(),
    });
    this.debugOverlay = new DebugOverlay(hudRoot);

    this.bindInputs();
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.audio.suspend();
      } else {
        this.lastTime = performance.now();
        this.accumulator = 0;
        if (this.shiftStarted) this.audio.resume();
      }
    });

    requestAnimationFrame((now) => this.loop(now));
  }

  private restartShift(): void {
    this.audio.resetTransient();
    this.placeBusAtRoute(this.activeRouteId);
    this.traffic.resetAroundPlayer(this.physics.state);
    this.cameraCtrl.snap();
    if (this.shiftStarted) {
      this.rules.startRoute(this.activeRouteId, this.physics.state.variant, this.activeShiftMode);
    }
  }

  private placeBusAtRoute(routeId: RouteId): void {
    const r = ROUTES[routeId];
    this.pedestrians?.reset();
    this.physics.placeOnRoad(r.segments[0], r.startS, getRouteDirection(r, 0));
    this.busModel.setRouteDisplay(r.code, r.destination);
  }

  private setVariant(variant: BusVariant): void {
    this.physics.setVariant(variant);
    this.busModel.setVariant(variant);
  }

  private setLivery(livery: BusLivery): void {
    this.physics.state.livery = livery;
    this.busModel.setLivery(livery);
  }

  private applyWeather(preset: WeatherPreset): void {
    const cfg = this.atmosphere.apply(
      preset,
      this.roadGeometry.asphaltMaterial,
      this.terrainWater.waterMaterial,
      this.roadGeometry.bridgeLightMat,
    );
    this.cityProps.setNightFactor(cfg.nightFactor);
    this.physics.state.headlights = cfg.autoHeadlights;
    this.physics.state.wipersOn = cfg.autoWipers;
    this.hud?.syncWeatherSelect(preset);
  }

  private togglePause(): void {
    if (!this.shiftStarted) return;
    this.paused = !this.paused;
    this.hud.setPaused(this.paused);
    if (this.paused) {
      this.keys.clear();
      this.audio.suspend();
    } else {
      this.lastTime = performance.now();
      this.accumulator = 0;
      this.audio.resume();
    }
  }

  private setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.hud?.setQualitySelect(q);
    this.atmosphere.setGraphicsQuality(q);
    this.traffic.setDensity(q);
    this.cityProps.setQuality(q);
    if (q === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
    } else if (q === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.35));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
    }
    this.postfx?.setQuality(q);
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat && ['KeyF', 'KeyQ', 'KeyE', 'KeyC', 'KeyT', 'KeyG', 'KeyR', 'KeyL', 'KeyX', 'Space', 'F3'].includes(e.code)) {
        return;
      }
      this.keys.add(e.code);
      if (this.shiftStarted) this.audio.init();

      const s = this.physics.state;
      switch (e.code) {
        case 'Escape':
          this.togglePause();
          break;
        case 'KeyF':
          s.doorsOpen = !s.doorsOpen;
          if (!s.doorsOpen) this.audio.playDoorClosingWarning();
          this.audio.playDoorSound(s.doorsOpen);
          if (s.doorsOpen && Math.abs(s.speed) < 0.8) this.audio.playKneelHiss();
          break;
        case 'KeyK':
          if (Math.abs(s.speed) < 1.5) {
            s.kneeling = !s.kneeling;
            this.audio.playKneelHiss();
          }
          break;
        case 'KeyQ':
          s.signal = s.signal === 'left' ? 'off' : 'left';
          break;
        case 'KeyE':
          s.signal = s.signal === 'right' ? 'off' : 'right';
          break;
        case 'Space':
          e.preventDefault();
          s.handbrake = !s.handbrake;
          this.audio.playAirBrakeHiss(0.45);
          break;
        case 'KeyG':
          this.physics.cycleGearMode();
          break;
        case 'KeyR':
          this.physics.cycleRetarder();
          break;
        case 'KeyL':
          s.headlights = !s.headlights;
          break;
        case 'KeyX':
          s.wipersOn = !s.wipersOn;
          break;
        case 'KeyC': {
          const next = this.cameraCtrl.cycleMode();
          this.hud.syncCameraSelect(next);
          break;
        }
        case 'Digit1':
          this.cameraCtrl.setMode('cockpit');
          this.hud.syncCameraSelect('cockpit');
          break;
        case 'Digit2':
          this.cameraCtrl.setMode('chase');
          this.hud.syncCameraSelect('chase');
          break;
        case 'Digit3':
          this.cameraCtrl.setMode('orbit');
          this.hud.syncCameraSelect('orbit');
          break;
        case 'Digit4':
          this.cameraCtrl.setMode('roof');
          this.hud.syncCameraSelect('roof');
          break;
        case 'KeyT': {
          const order: WeatherPreset[] = ['morning', 'golden', 'night_rain', 'fog'];
          const next = order[(order.indexOf(this.atmosphere.preset) + 1) % order.length];
          this.applyWeather(next);
          break;
        }
        case 'F3':
          e.preventDefault();
          this.debugOverlay.toggle();
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  private sampleInput(): InputState {
    if (!this.shiftStarted || this.paused || this.rules.routeCompleted) {
      return { throttle: 0, brake: 0, emergencyBrake: false, steerLeft: 0, steerRight: 0, horn: false };
    }
    return {
      throttle: this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0,
      brake: this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0,
      emergencyBrake: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      steerLeft: this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0,
      steerRight: this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0,
      horn: this.keys.has('KeyH'),
    };
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.postfx.resize();
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));

    const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += frameDt;
    const frameMs = frameDt * 1000;
    this.frameMsSmooth = THREE.MathUtils.lerp(this.frameMsSmooth, frameMs, 0.08);
    this.frameMsPeak = frameMs > this.frameMsPeak ? frameMs : THREE.MathUtils.lerp(this.frameMsPeak, frameMs, 0.02);
    this.fpsSmooth = THREE.MathUtils.lerp(this.fpsSmooth, frameDt > 0 ? 1 / frameDt : 60, 0.08);

    this.accumulator += this.paused ? 0 : frameDt;
    const input = this.sampleInput();
    const nightFactor = this.atmosphere.config.nightFactor;
    const physStart = performance.now();
    let stopInfo = { nextStopName: this.rules.getCurrentStopInfo().name, nextStopDistM: 0 };

    while (!this.paused && this.accumulator >= FIXED_DT) {
      this.friction.update(this.elapsed);
      if (this.shiftStarted) {
        this.physics.step(FIXED_DT, input);
        const obstacles = [...this.friction.getObstacleOBBs(), ...this.traffic.getVehicleOBBs()];
        this.physics.resolveObstacleCollisions(obstacles);
        stopInfo = this.rules.update(FIXED_DT, this.physics.state, this.friction.lightStates);
      }
      this.traffic.update(FIXED_DT, this.physics.state, nightFactor);
      this.pedestrians.update(FIXED_DT, this.elapsed, this.physics.state);
      this.accumulator -= FIXED_DT;
    }
    this.physicsMsSmooth = THREE.MathUtils.lerp(this.physicsMsSmooth, performance.now() - physStart, 0.12);

    this.terrainWater.update(this.elapsed);
    this.landmarks.update(this.elapsed, nightFactor);
    this.atmosphere.update(frameDt, this.physics.state.position);
    this.busModel.setCockpitStatus(stopInfo.nextStopName, this.rules.stopRequested, this.rules.passengers, this.rules.getScheduleDeltaSec());
    this.busModel.updateFromState(this.physics.state, this.elapsed, nightFactor);
    this.cameraCtrl.update(frameDt, this.physics.state, this.elapsed, !this.shiftStarted);
    this.windshieldRain.update(
      frameDt,
      this.shiftStarted && this.cameraCtrl.mode === 'cockpit' && this.atmosphere.preset === 'night_rain',
      this.physics.state.wiperPhase,
      this.physics.state.wipersOn,
      this.physics.state.speedKmh,
    );
    this.audio.update(frameDt, this.elapsed, this.physics.state, this.atmosphere.preset, this.shiftStarted);

    if (this.elapsed - this.lastLightUiUpdate > 0.2) {
      this.lastLightUiUpdate = this.elapsed;
      this.cityProps.updateTrafficLights(this.friction.lightStates);
    }

    this.cameraCtrl.renderMirrors(this.renderer, this.scene, this.physics.state, this.shiftStarted && this.quality !== 'low');
    this.postfx.render(this.atmosphere.preset);

    const s = this.physics.state;
    const telemetry: HudTelemetry = {
      routeId: this.rules.route.id,
      routeCode: this.rules.route.code,
      nextStopName: stopInfo.nextStopName,
      nextStopDistanceM: stopInfo.nextStopDistM,
      stopIndex: this.rules.stopIndex,
      totalStops: this.rules.route.stops.length,
      routeCompleted: this.rules.routeCompleted,
      scheduleDeltaSec: this.rules.getScheduleDeltaSec(),
      passengers: this.rules.passengers,
      capacity: this.rules.getCapacity(s.variant),
      comfortScore: this.rules.comfortScore,
      disciplineScore: this.rules.disciplineScore,
      totalScore: this.rules.totalScore,
      revenue: this.rules.revenue,
      speedKmh: s.speedKmh,
      speedLimitKmh: s.speedLimitKmh,
      gearMode: s.gearMode,
      gear: s.gear,
      rpm: s.rpm,
      airPressureBar: s.airPressureBar,
      fuelPct: s.fuelPct,
      retarderLevel: s.retarderLevel,
      handbrake: s.handbrake,
      hillHold: s.hillHold,
      kneeling: s.kneeling || s.kneelProgress > 0.35,
      doorsOpen: s.doorsOpen,
      signal: s.signal,
      headlights: s.headlights,
      wipersOn: s.wipersOn,
      livery: s.livery,
      shiftMode: this.activeShiftMode,
      stopRequested: this.rules.stopRequested,
      offRoute: this.rules.offRoute,
      layoverRemainingSec: this.rules.layoverRemainingSec,
      announcementText: this.rules.announcementText,
      gpsTurnHint: this.rules.gpsTurnHint,
      weather: this.atmosphere.preset,
      cameraMode: this.cameraCtrl.mode,
      stopBanner: this.rules.stopBanner,
      boarding: this.rules.boarding,
      upcomingLight: this.rules.upcomingLight,
      toasts: this.rules.toasts,
      summary: this.rules.summary,
    };
    this.hud.update(telemetry, s, this.friction.lightStates);

    if (this.debugOverlay.visible && this.elapsed - this.lastDebugUpdate > 0.15) {
      this.lastDebugUpdate = this.elapsed;
      this.debugOverlay.update({
        fps: this.fpsSmooth,
        frameMs: this.frameMsSmooth,
        frameMsMax: this.frameMsPeak,
        physicsMs: this.physicsMsSmooth,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        activeAi: this.traffic.activeCount,
        stuckAi: this.traffic.currentStuckCount,
        pedestrians: this.pedestrians.count,
        segmentId: s.currentSegmentId,
        segmentS: s.currentS,
        lateralOffset: s.lateralOffset,
        slopePct: s.roadSlope * 100,
        hitchAngleDeg: THREE.MathUtils.radToDeg(s.hitchAngle),
        speedKmh: s.speedKmh,
        gear: s.gearMode === 'D' ? `D${Math.max(1, s.gear)}` : s.gearMode,
        cameraMode: this.cameraCtrl.mode,
      });
    }
  }
}

new IstanbulBusApp();
