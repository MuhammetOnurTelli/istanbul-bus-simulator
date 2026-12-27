import type * as THREE from 'three';

export type BusVariant = 'solo' | 'articulated';
export type BusLivery = 'red_iett' | 'yellow_iett';
export type ShiftMode = 'career' | 'free';
export type WeatherPreset = 'morning' | 'golden' | 'night_rain' | 'fog';
export type CameraMode = 'cockpit' | 'chase' | 'orbit' | 'roof';
export type GraphicsQuality = 'high' | 'medium' | 'low';
export type RouteId = '50H' | '50H-R' | '28T' | '40T' | '30M';
export type GearMode = 'D' | 'N' | 'R';
export type SignalState = 'off' | 'left' | 'right' | 'hazard';
export type DistrictType = 'historic' | 'waterfront' | 'urban' | 'modern' | 'bridge' | 'asian';
export type Direction = 1 | -1;
export type GpsTurnHint = 'straight' | 'left' | 'right' | 'arrive';

export interface RoadNodePoint {
  x: number;
  y: number;
  z: number;
}

export interface RoadSegmentDef {
  id: string;
  name: string;
  points: RoadNodePoint[];
  /** Travel lanes in the +tangent direction (right-hand traffic). */
  forwardLanes: number;
  /** Travel lanes in the -tangent direction. */
  backwardLanes: number;
  laneWidth: number;
  sidewalkWidth: number;
  hasMedian: boolean;
  hasTram: boolean;
  hasGuardrail: boolean;
  /** Suspension / named bridge with its own superstructure (no generic piers). */
  bridgeType?: 'galata' | 'bosphorus';
  speedLimitKmh: number;
  district: DistrictType;
  shoreOffset?: number;
}

export interface RoadFrame {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  slope: number;
  s: number;
  segmentId: string;
}

export interface RoadProjection {
  segmentId: string;
  s: number;
  lateralOffset: number;
  frame: RoadFrame;
  distanceSq: number;
}

export interface SegmentExit {
  segmentId: string;
  direction: Direction;
  s: number;
}

export interface BusStopDef {
  id: string;
  name: string;
  segmentId: string;
  s: number;
  direction: Direction;
  districtLabel: string;
  routes: RouteId[];
  initialQueue: number;
}

export interface RouteDef {
  id: RouteId;
  code: string;
  name: string;
  destination: string;
  corridor: string;
  color: string;
  /** Ordered segment chain. */
  segments: string[];
  /** Per-segment traversal direction (defaults to 1 if omitted). */
  directions?: Direction[];
  startS: number;
  stops: string[];
  /** Optional terminal departure layover countdown in seconds. */
  layoverSec?: number;
  /** Optional return trip route ID offered at completion. */
  returnRouteId?: RouteId;
}

export interface TrafficLightDef {
  id: string;
  segmentId: string;
  s: number;
  label: string;
  phaseOffset: number;
  greenDuration: number;
  yellowDuration: number;
  redDuration: number;
}

export type TrafficLightColor = 'green' | 'yellow' | 'red';

export interface TrafficLightState {
  def: TrafficLightDef;
  color: TrafficLightColor;
  remainingSec: number;
  worldPos: THREE.Vector3;
}

export interface DoubleParkedSpot {
  id: string;
  segmentId: string;
  s: number;
  direction: Direction;
  vehicleType: 'van' | 'taxi' | 'car';
}

/** 2D oriented bounding box on the XZ plane. hx = half width, hz = half length. */
export interface OBB2 {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  yaw: number;
}

export interface BusState {
  variant: BusVariant;
  livery: BusLivery;
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  heave: number;
  speed: number;
  speedKmh: number;
  acceleration: number;
  lateralAccel: number;
  jerk: number;
  steeringAngle: number;
  steeringWheelAngle: number;
  wheelRotation: number;
  rpm: number;
  gearMode: GearMode;
  gear: number;
  shiftTimer: number;
  airPressureBar: number;
  fuelPct: number;
  retarderLevel: number;
  handbrake: boolean;
  hillHold: boolean;
  kneeling: boolean;
  kneelProgress: number; // 0 raised .. 1 lowered toward right curb
  doorsOpen: boolean;
  doorProgress: number;
  signal: SignalState;
  headlights: boolean;
  wipersOn: boolean;
  wiperPhase: number;
  braking: boolean;
  hornActive: boolean;
  throttlePedal: number;
  brakePedal: number;
  /** Filtered cabin inertial sway for seated/standing passengers */
  cabinSwayX: number;
  cabinSwayZ: number;
  trailerYaw: number;
  trailerPitch: number;
  hitchAngle: number;
  trailerPos: THREE.Vector3;
  currentSegmentId: string;
  currentS: number;
  travelSign: Direction;
  lateralOffset: number;
  roadSlope: number;
  speedLimitKmh: number;
  suspPitchVel: number;
  suspRollVel: number;
  suspHeaveVel: number;
  suspPitchOffset: number;
  suspRollOffset: number;
  lastImpact: number;
  curbScrape: boolean;
}

export interface InputState {
  throttle: number;
  brake: number;
  emergencyBrake: boolean;
  steerLeft: number;
  steerRight: number;
  horn: boolean;
}

export interface TransitEventToast {
  id: number;
  text: string;
  delta?: string;
  tone: 'good' | 'warn' | 'bad' | 'info';
  expiresAt: number;
}

export interface ShiftSummary {
  routeId: RouteId;
  routeCode: string;
  mode: ShiftMode;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  returnRouteId?: RouteId;
  score: number;
  stopsServed: number;
  stopsMissed: number;
  totalStops: number;
  onTimeStops: number;
  passengersCarried: number;
  revenue: number;
  comfort: number;
  discipline: number;
  durationSec: number;
}

export interface BoardingInfo {
  alightRemaining: number;
  boardRemaining: number;
  lastFare: string | null;
  lastFareOk: boolean;
  complete: boolean;
}

export interface HudTelemetry {
  routeId: RouteId;
  routeCode: string;
  nextStopName: string;
  nextStopDistanceM: number;
  stopIndex: number;
  totalStops: number;
  routeCompleted: boolean;
  scheduleDeltaSec: number;
  passengers: number;
  capacity: number;
  comfortScore: number;
  disciplineScore: number;
  totalScore: number;
  revenue: number;
  speedKmh: number;
  speedLimitKmh: number;
  gearMode: GearMode;
  gear: number;
  rpm: number;
  airPressureBar: number;
  fuelPct: number;
  retarderLevel: number;
  handbrake: boolean;
  hillHold: boolean;
  kneeling: boolean;
  doorsOpen: boolean;
  signal: SignalState;
  headlights: boolean;
  wipersOn: boolean;
  livery: BusLivery;
  shiftMode: ShiftMode;
  stopRequested: boolean;
  offRoute: boolean;
  layoverRemainingSec: number;
  announcementText: string | null;
  gpsTurnHint: GpsTurnHint;
  weather: WeatherPreset;
  cameraMode: CameraMode;
  stopBanner: string | null;
  boarding: BoardingInfo | null;
  upcomingLight: { color: TrafficLightColor; remaining: number; distance: number } | null;
  toasts: TransitEventToast[];
  summary: ShiftSummary | null;
}

export interface DebugStats {
  fps: number;
  frameMs: number;
  frameMsMax: number;
  physicsMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeAi: number;
  stuckAi: number;
  pedestrians: number;
  segmentId: string;
  segmentS: number;
  lateralOffset: number;
  slopePct: number;
  hitchAngleDeg: number;
  speedKmh: number;
  gear: string;
  cameraMode: string;
}
