import type {
  BoardingInfo,
  BusState,
  GpsTurnHint,
  RouteDef,
  RouteId,
  ShiftMode,
  ShiftSummary,
  TrafficLightColor,
  TrafficLightState,
  TransitEventToast,
} from '../types';
import { computeRouteSchedule, getBusStopById, getRouteDirection, getRouteDistanceAt, ROUTES } from './RouteDefinitions';
import type { RoadNetwork } from '../world/RoadNetwork';

export interface TransitCallbacks {
  onFareBeep?: () => void;
  onInsufficientBalance?: () => void;
  onStopRequestBell?: () => void;
  onAnnouncement?: (spokenText: string, arriving: boolean) => void;
}

const FARE_FULL = 20.0;
const FARE_STUDENT = 9.76;

export class TransitRules {
  route: RouteDef = ROUTES['50H'];
  shiftMode: ShiftMode = 'career';
  schedule: number[] = [];
  stopIndex = 0;
  routeCompleted = false;
  shiftTimeSec = 0;
  passengers = 14;
  passengersCarried = 0;
  revenue = 0;
  stopsServed = 0;
  stopsMissed = 0;
  onTimeStops = 0;
  comfortScore = 96;
  disciplineScore = 100;
  totalScore = 0;
  stopBanner: string | null = null;
  boarding: BoardingInfo | null = null;
  stopRequested = false;
  offRoute = false;
  layoverRemainingSec = 0;
  announcementText: string | null = null;
  gpsTurnHint: GpsTurnHint = 'straight';
  upcomingLight: { color: TrafficLightColor; remaining: number; distance: number } | null = null;
  toasts: TransitEventToast[] = [];
  summary: ShiftSummary | null = null;

  private toastId = 1;
  private boardingStepTimer = 0;
  private boardingActive = false;
  private boardingStopAwarded = false;
  private alightRemaining = 0;
  private boardRemaining = 0;
  private lastFare: string | null = null;
  private lastFareOk = true;
  private harshBrakeCooldown = 0;
  private swerveCooldown = 0;
  private speedPenaltyCooldown = 0;
  private collisionCooldown = 0;
  private curbCooldown = 0;
  private passedRedIds = new Set<string>();
  private stopLeftSignalUsed = false;
  private requestedForStopIdx = -1;
  private announcedForStopIdx = -1;
  private arrivingForStopIdx = -1;
  private announcementTimer = 0;

  constructor(private readonly network: RoadNetwork, private readonly callbacks: TransitCallbacks = {}) {
    this.schedule = computeRouteSchedule('50H', network);
  }

  startRoute(routeId: RouteId, variant: 'solo' | 'articulated', shiftMode: ShiftMode = this.shiftMode): void {
    this.route = ROUTES[routeId];
    this.shiftMode = shiftMode;
    this.schedule = computeRouteSchedule(routeId, this.network);
    this.stopIndex = 0;
    this.routeCompleted = false;
    this.shiftTimeSec = 0;
    this.passengers = variant === 'articulated' ? 24 : 16;
    this.passengersCarried = this.passengers;
    this.revenue = 0;
    this.stopsServed = 0;
    this.stopsMissed = 0;
    this.onTimeStops = 0;
    this.comfortScore = 96;
    this.disciplineScore = 100;
    this.totalScore = 0;
    this.stopBanner = null;
    this.boarding = null;
    this.boardingActive = false;
    this.boardingStopAwarded = false;
    this.boardingStepTimer = 0;
    this.alightRemaining = 0;
    this.boardRemaining = 0;
    this.lastFare = null;
    this.stopRequested = false;
    this.requestedForStopIdx = -1;
    this.announcedForStopIdx = -1;
    this.arrivingForStopIdx = -1;
    this.announcementText = null;
    this.announcementTimer = 0;
    this.layoverRemainingSec = this.route.layoverSec ?? 0;
    this.gpsTurnHint = 'straight';
    this.offRoute = false;
    this.summary = null;
    this.passedRedIds.clear();
    this.toasts = [];
    this.pushToast(`Line ${this.route.code} shift started`, this.route.destination, 'info');
  }

  getCapacity(variant: 'solo' | 'articulated'): number {
    return variant === 'articulated' ? 110 : 68;
  }

  getCurrentStopInfo(): { name: string; stopId: string } {
    if (this.routeCompleted || this.stopIndex >= this.route.stops.length) {
      return { name: 'Route Complete', stopId: '' };
    }
    const stop = getBusStopById(this.route.stops[this.stopIndex]);
    return { name: stop.name, stopId: stop.id };
  }

  getScheduleDeltaSec(): number {
    if (this.routeCompleted || this.stopIndex >= this.route.stops.length) return 0;
    return this.shiftTimeSec - (this.schedule[this.stopIndex] ?? 0);
  }

  pushToast(text: string, delta: string | undefined, tone: TransitEventToast['tone']): void {
    this.toasts.unshift({ id: this.toastId++, text, delta, tone, expiresAt: this.shiftTimeSec + 4.2 });
    if (this.toasts.length > 4) this.toasts.length = 4;
  }

  private computeGpsHint(bus: BusState, nextStopDistM: number): GpsTurnHint {
    if (this.routeCompleted || nextStopDistM < 28) return 'arrive';
    const segIdx = this.route.segments.indexOf(bus.currentSegmentId);
    if (segIdx < 0 || segIdx >= this.route.segments.length - 1) return 'straight';
    const seg = this.network.getSegment(bus.currentSegmentId);
    const dir = getRouteDirection(this.route, segIdx);
    const distToEnd = dir === 1 ? seg.length - bus.currentS : bus.currentS;
    if (distToEnd > 85) return 'straight';

    const nextId = this.route.segments[segIdx + 1];
    const nextDir = getRouteDirection(this.route, segIdx + 1);
    const nextSeg = this.network.getSegment(nextId);
    const curFrame = this.network.sampleFrame(bus.currentSegmentId, dir === 1 ? seg.length : 0, 0);
    const nxtFrame = this.network.sampleFrame(nextId, nextDir === 1 ? 0 : nextSeg.length, 0);
    const t1 = dir === 1 ? curFrame.tangent : curFrame.tangent.clone().negate();
    const t2 = nextDir === 1 ? nxtFrame.tangent : nxtFrame.tangent.clone().negate();
    const crossY = t1.x * t2.z - t1.z * t2.x;
    if (crossY > 0.25) return 'right';
    if (crossY < -0.25) return 'left';
    return 'straight';
  }

  private computeGrade(): 'S' | 'A' | 'B' | 'C' | 'D' {
    const pct = this.route.stops.length > 0 ? this.stopsServed / this.route.stops.length : 1;
    const composite = pct * 40 + (this.comfortScore / 100) * 30 + (this.disciplineScore / 100) * 30;
    if (composite >= 92 && this.stopsMissed === 0) return 'S';
    if (composite >= 82) return 'A';
    if (composite >= 68) return 'B';
    if (composite >= 52) return 'C';
    return 'D';
  }

  private finalizeShift(): void {
    this.routeCompleted = true;
    this.stopRequested = false;
    this.boarding = null;
    this.announcementText = null;
    this.summary = {
      routeId: this.route.id,
      routeCode: this.route.code,
      mode: this.shiftMode,
      grade: this.computeGrade(),
      returnRouteId: this.route.returnRouteId,
      score: Math.round(this.totalScore),
      stopsServed: this.stopsServed,
      stopsMissed: this.stopsMissed,
      totalStops: this.route.stops.length,
      onTimeStops: this.onTimeStops,
      passengersCarried: this.passengersCarried,
      revenue: Number(this.revenue.toFixed(2)),
      comfort: Math.round(this.comfortScore),
      discipline: Math.round(this.disciplineScore),
      durationSec: Math.round(this.shiftTimeSec),
    };
    this.pushToast(`Route ${this.route.code} complete!`, `${this.totalScore} pts`, 'good');
  }

  update(dt: number, bus: BusState, lights: TrafficLightState[]): { nextStopName: string; nextStopDistM: number } {
    this.shiftTimeSec += dt;
    this.harshBrakeCooldown = Math.max(0, this.harshBrakeCooldown - dt);
    this.swerveCooldown = Math.max(0, this.swerveCooldown - dt);
    this.speedPenaltyCooldown = Math.max(0, this.speedPenaltyCooldown - dt);
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    this.curbCooldown = Math.max(0, this.curbCooldown - dt);
    if (this.layoverRemainingSec > 0) this.layoverRemainingSec = Math.max(0, this.layoverRemainingSec - dt);
    if (this.announcementTimer > 0) {
      this.announcementTimer -= dt;
      if (this.announcementTimer <= 0) this.announcementText = null;
    }
    this.toasts = this.toasts.filter((t) => t.expiresAt > this.shiftTimeSec);

    const isCareer = this.shiftMode === 'career';

    if (isCareer && bus.acceleration < -4.4 && bus.speedKmh > 6 && this.harshBrakeCooldown <= 0) {
      this.comfortScore = Math.max(10, this.comfortScore - 6);
      this.totalScore -= 25;
      this.pushToast('Harsh braking — passengers unsettled', '-6% comfort', 'warn');
      this.harshBrakeCooldown = 3.2;
    } else if (isCareer && Math.abs(bus.lateralAccel) > 4.2 && bus.speedKmh > 18 && this.swerveCooldown <= 0) {
      this.comfortScore = Math.max(10, this.comfortScore - 4);
      this.totalScore -= 15;
      this.pushToast('Sharp cornering', '-4% comfort', 'warn');
      this.swerveCooldown = 3.5;
    } else if (Math.abs(bus.speedKmh) > 10 && Math.abs(bus.acceleration) < 2.2) {
      this.comfortScore = Math.min(100, this.comfortScore + dt * 0.4);
    }

    if (isCareer && bus.curbScrape && this.curbCooldown <= 0) {
      this.disciplineScore = Math.max(5, this.disciplineScore - 4);
      this.totalScore -= 15;
      this.pushToast('Curb scrape', '-15 pts', 'warn');
      this.curbCooldown = 2.8;
    }

    if (isCareer && bus.lastImpact > 1.2 && this.collisionCooldown <= 0) {
      this.comfortScore = Math.max(5, this.comfortScore - 10);
      this.disciplineScore = Math.max(5, this.disciplineScore - 10);
      this.totalScore -= 60;
      this.pushToast('Vehicle contact', '-60 pts', 'bad');
      this.collisionCooldown = 2.0;
    }

    if (isCareer && Math.abs(bus.speedKmh) > bus.speedLimitKmh + 8 && this.speedPenaltyCooldown <= 0) {
      this.disciplineScore = Math.max(10, this.disciplineScore - 5);
      this.totalScore -= 20;
      this.pushToast(`Speeding (${Math.round(Math.abs(bus.speedKmh))}/${bus.speedLimitKmh} km/h)`, '-5%', 'bad');
      this.speedPenaltyCooldown = 5.0;
    }

    this.upcomingLight = null;
    for (const tl of lights) {
      if (tl.def.segmentId !== bus.currentSegmentId || bus.travelSign !== 1) continue;
      const d = tl.def.s - 3.5 - bus.currentS;
      if (d > -1 && d < 65) {
        if (!this.upcomingLight || d < this.upcomingLight.distance) {
          this.upcomingLight = { color: tl.color, remaining: Math.ceil(tl.remainingSec), distance: Math.max(0, Math.round(d)) };
        }
      }
      if (isCareer && d < -0.5 && d > -5 && tl.color === 'red' && bus.speed > 2.2 && !this.passedRedIds.has(tl.def.id)) {
        this.passedRedIds.add(tl.def.id);
        this.disciplineScore = Math.max(0, this.disciplineScore - 15);
        this.totalScore -= 100;
        this.pushToast(`Red light violation (${tl.def.label})`, '-100 pts', 'bad');
      }
    }

    this.offRoute = !this.route.segments.includes(bus.currentSegmentId);

    let nextStopName = 'Terminus Complete';
    let nextStopDistM = 0;
    this.stopBanner = null;
    this.boarding = null;

    if (!this.routeCompleted && this.stopIndex < this.route.stops.length) {
      const stop = getBusStopById(this.route.stops[this.stopIndex]);
      nextStopName = stop.name;

      const busRouteDist = getRouteDistanceAt(this.route, this.network, bus.currentSegmentId, bus.currentS);
      const stopRouteDist = getRouteDistanceAt(this.route, this.network, stop.segmentId, stop.s);
      if (busRouteDist !== null && stopRouteDist !== null) {
        nextStopDistM = Math.max(0, stopRouteDist - busRouteDist);
      } else {
        const stopFrame = this.network.sampleFrame(stop.segmentId, stop.s, stop.direction * (this.network.getSegment(stop.segmentId).halfWidth - 1.9));
        nextStopDistM = Math.hypot(bus.position.x - stopFrame.position.x, bus.position.z - stopFrame.position.z);
      }

      // Geofenced next-stop & arriving-stop Turkish announcements
      if (nextStopDistM > 50 && nextStopDistM < 130 && this.announcedForStopIdx !== this.stopIndex) {
        this.announcedForStopIdx = this.stopIndex;
        const msg = `Sıradaki Durak: ${stop.name}`;
        this.announcementText = msg;
        this.announcementTimer = 4.6;
        this.callbacks.onAnnouncement?.(`Sıradaki durak, ${stop.name}`, false);
      } else if (nextStopDistM > 8 && nextStopDistM < 42 && this.arrivingForStopIdx !== this.stopIndex) {
        this.arrivingForStopIdx = this.stopIndex;
        const isLast = this.stopIndex === this.route.stops.length - 1;
        const msg = isLast ? `Son Durak: ${stop.name}` : `Yaklaşılan Durak: ${stop.name}`;
        this.announcementText = msg;
        this.announcementTimer = 4.2;
        this.callbacks.onAnnouncement?.(isLast ? `Son durak, ${stop.name}` : stop.name, true);
      }

      if (nextStopDistM > 12 && nextStopDistM < 82 && this.requestedForStopIdx !== this.stopIndex && this.passengers > 0) {
        this.requestedForStopIdx = this.stopIndex;
        this.stopRequested = true;
        this.callbacks.onStopRequestBell?.();
      }

      if (busRouteDist !== null && stopRouteDist !== null && busRouteDist - stopRouteDist > 42 && !this.boardingActive) {
        this.stopsMissed++;
        this.disciplineScore = Math.max(0, this.disciplineScore - 8);
        this.totalScore -= 40;
        this.pushToast(`Missed stop: ${stop.name}`, '-40 pts', 'bad');
        this.stopIndex++;
        this.stopRequested = false;
        if (this.stopIndex >= this.route.stops.length) this.finalizeShift();
        return { nextStopName, nextStopDistM: 0 };
      }

      if (bus.signal === 'left' && !this.stopLeftSignalUsed && nextStopDistM < 22 && bus.speed > 1.5) {
        this.stopLeftSignalUsed = true;
        this.totalScore += 20;
        this.pushToast('Left signal pull-out', '+20 pts', 'good');
      }

      const deltaS = Math.abs(bus.currentS - stop.s);
      const inZone = bus.currentSegmentId === stop.segmentId && deltaS < 16;
      const curbTarget = stop.direction * (this.network.getSegment(stop.segmentId).halfWidth - 1.9);
      const curbAlign = Math.abs(bus.lateralOffset - curbTarget);

      if (inZone) {
        if (Math.abs(bus.speed) > 0.65) {
          this.stopBanner = `${stop.name}  •  STOP (${deltaS.toFixed(0)} m)`;
        } else if (!bus.doorsOpen) {
          this.stopBanner = `Press [F] to open doors — ${stop.name}`;
        } else {
          if (!this.boardingActive) {
            this.boardingActive = true;
            this.boardingStopAwarded = false;
            this.boardingStepTimer = 0;
            const cap = this.getCapacity(bus.variant);
            this.alightRemaining = Math.min(this.passengers, Math.floor(2 + Math.random() * 5));
            this.boardRemaining = Math.min(cap - (this.passengers - this.alightRemaining), Math.floor(3 + Math.random() * stop.initialQueue));
            this.lastFare = null;
            this.stopRequested = false;
          }

          this.boardingStepTimer += dt;
          if (this.boardingStepTimer >= 0.4) {
            this.boardingStepTimer = 0;
            if (this.alightRemaining > 0) {
              this.alightRemaining--;
              this.passengers = Math.max(0, this.passengers - 1);
            } else if (this.boardRemaining > 0) {
              // Authentic occasional insufficient-balance card tap before retry succeeds
              if (this.lastFareOk && Math.random() < 0.11) {
                this.lastFare = 'YETERSİZ BAKİYE — TEKRAR OKUTULUYOR';
                this.lastFareOk = false;
                this.callbacks.onInsufficientBalance?.();
              } else {
                this.boardRemaining--;
                this.passengers++;
                this.passengersCarried++;
                const isStudent = Math.random() < 0.28;
                const fare = isStudent ? FARE_STUDENT : FARE_FULL;
                this.revenue += fare;
                this.lastFare = isStudent ? `${fare.toFixed(2)} TL • ÖĞRENCİ` : `${fare.toFixed(2)} TL • TAM`;
                this.lastFareOk = true;
                this.callbacks.onFareBeep?.();
              }
            }
          }

          const complete = this.alightRemaining === 0 && this.boardRemaining === 0;
          if (complete && !this.boardingStopAwarded) {
            this.boardingStopAwarded = true;
            this.stopsServed++;
            const deltaSec = Math.abs(this.getScheduleDeltaSec());
            if (deltaSec <= 35) this.onTimeStops++;
            const accuracy = deltaS < 5.5 && curbAlign < 1.5 ? 100 : deltaS < 10 ? 75 : 50;
            this.totalScore += accuracy + (deltaSec <= 35 ? 25 : 0);
            this.pushToast(`${stop.name} served`, `+${accuracy + (deltaSec <= 35 ? 25 : 0)} pts`, 'good');
          }

          this.boarding = {
            alightRemaining: this.alightRemaining,
            boardRemaining: this.boardRemaining,
            lastFare: this.lastFare,
            lastFareOk: this.lastFareOk,
            complete,
          };
          this.stopBanner = complete
            ? `Boarding complete — close doors [F]`
            : `${stop.name} • Off: ${this.alightRemaining}  On: ${this.boardRemaining}`;
        }
      } else if (this.boardingActive && this.boardingStopAwarded) {
        this.boardingActive = false;
        this.stopIndex++;
        this.stopLeftSignalUsed = false;
        if (this.stopIndex >= this.route.stops.length) this.finalizeShift();
      }
    }

    this.gpsTurnHint = this.computeGpsHint(bus, nextStopDistM);
    return { nextStopName, nextStopDistM };
  }
}
