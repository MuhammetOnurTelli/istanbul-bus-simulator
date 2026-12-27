import type { BusStopDef, DoubleParkedSpot, RouteDef, RouteId, TrafficLightDef } from '../types';
import type { RoadNetwork } from '../world/RoadNetwork';

export const BUS_STOPS: BusStopDef[] = [
  {
    id: 'eminonu_iskele',
    name: 'Eminönü İskele',
    segmentId: 'eminonu_sahil',
    s: 155,
    direction: 1,
    districtLabel: 'Fatih',
    routes: ['28T', '30M'],
    initialQueue: 9,
  },
  {
    id: 'karakoy_meydan',
    name: 'Karaköy',
    segmentId: 'karakoy_kabatas',
    s: 105,
    direction: 1,
    districtLabel: 'Beyoğlu',
    routes: ['28T', '40T', '30M'],
    initialQueue: 7,
  },
  {
    id: 'kabatas_iskele',
    name: 'Kabataş İskele',
    segmentId: 'karakoy_kabatas',
    s: 315,
    direction: 1,
    districtLabel: 'Beyoğlu',
    routes: ['28T', '40T', '30M'],
    initialQueue: 8,
  },
  {
    id: 'dolmabahce_saray',
    name: 'Dolmabahçe Sarayı',
    segmentId: 'dolmabahce_besiktas',
    s: 145,
    direction: 1,
    districtLabel: 'Beşiktaş',
    routes: ['28T', '40T', '30M'],
    initialQueue: 6,
  },
  {
    id: 'besiktas_meydan',
    name: 'Beşiktaş Meydan',
    segmentId: 'dolmabahce_besiktas',
    s: 335,
    direction: 1,
    districtLabel: 'Beşiktaş',
    routes: ['28T', '40T', '30M'],
    initialQueue: 10,
  },
  {
    id: 'yildiz_teknik',
    name: 'Yıldız / Barbaros',
    segmentId: 'barbaros_climb',
    s: 210,
    direction: 1,
    districtLabel: 'Beşiktaş',
    routes: ['28T', '30M'],
    initialQueue: 6,
  },
  {
    id: 'mecidiyekoy_metrobus',
    name: 'Mecidiyeköy Metrobüs',
    segmentId: 'barbaros_climb',
    s: 425,
    direction: 1,
    districtLabel: 'Şişli',
    routes: ['28T', '30M'],
    initialQueue: 11,
  },
  {
    id: 'sisli_camii',
    name: 'Şişli Camii',
    segmentId: 'mecidiyekoy_sisli',
    s: 205,
    direction: 1,
    districtLabel: 'Şişli',
    routes: ['28T', '30M'],
    initialQueue: 7,
  },
  {
    id: 'taksim_meydan',
    name: 'Taksim Meydanı',
    segmentId: 'mecidiyekoy_sisli',
    s: 425,
    direction: 1,
    districtLabel: 'Beyoğlu',
    routes: ['28T', '30M'],
    initialQueue: 12,
  },
  {
    id: 'gumussuyu_park',
    name: 'Gümüşsuyu / AKM',
    segmentId: 'gumussuyu_descent',
    s: 145,
    direction: 1,
    districtLabel: 'Beyoğlu',
    routes: ['30M'],
    initialQueue: 6,
  },
  {
    id: 'ortakoy_kopru',
    name: 'Ortaköy / Köprü',
    segmentId: 'besiktas_bridge_approach',
    s: 145,
    direction: 1,
    districtLabel: 'Beşiktaş',
    routes: ['40T'],
    initialQueue: 8,
  },
  {
    id: 'beylerbeyi_iskele',
    name: 'Beylerbeyi (Asya)',
    segmentId: 'beylerbeyi_loop',
    s: 270,
    direction: 1,
    districtLabel: 'Üsküdar',
    routes: ['40T'],
    initialQueue: 9,
  },
];

export const ROUTES: Record<RouteId, RouteDef> = {
  '28T': {
    id: '28T',
    code: '28T',
    name: 'Eminönü — Taksim Express',
    destination: 'TAKSİM / MECİDİYEKÖY',
    corridor: 'Eminönü → Galata → Karaköy → Beşiktaş → Mecidiyeköy → Taksim',
    color: '#f4be17',
    segments: [
      'eminonu_sahil',
      'galata_bridge',
      'karakoy_kabatas',
      'dolmabahce_besiktas',
      'barbaros_climb',
      'mecidiyekoy_sisli',
    ],
    startS: 48,
    stops: [
      'eminonu_iskele',
      'karakoy_meydan',
      'kabatas_iskele',
      'dolmabahce_saray',
      'besiktas_meydan',
      'yildiz_teknik',
      'mecidiyekoy_metrobus',
      'sisli_camii',
      'taksim_meydan',
    ],
  },
  '40T': {
    id: '40T',
    code: '40T',
    name: 'Boğaziçi Köprüsü Geçişi',
    destination: 'BEYLERBEYİ / ASYA',
    corridor: 'Karaköy → Beşiktaş → Ortaköy → 15 Temmuz Bridge → Beylerbeyi',
    color: '#38bdf8',
    segments: [
      'karakoy_kabatas',
      'dolmabahce_besiktas',
      'besiktas_bridge_approach',
      'bosphorus_bridge',
      'beylerbeyi_loop',
    ],
    startS: 28,
    stops: [
      'karakoy_meydan',
      'kabatas_iskele',
      'dolmabahce_saray',
      'besiktas_meydan',
      'ortakoy_kopru',
      'beylerbeyi_iskele',
    ],
  },
  '30M': {
    id: '30M',
    code: '30M',
    name: 'Taksim — Beşiktaş — Şişli',
    destination: 'BEŞİKTAŞ / ŞİŞLİ',
    corridor: 'Taksim → Gümüşsuyu → Dolmabahçe → Beşiktaş → Mecidiyeköy → Taksim',
    color: '#4ade80',
    segments: [
      'gumussuyu_descent',
      'dolmabahce_besiktas',
      'barbaros_climb',
      'mecidiyekoy_sisli',
    ],
    startS: 26,
    stops: [
      'gumussuyu_park',
      'dolmabahce_saray',
      'besiktas_meydan',
      'yildiz_teknik',
      'mecidiyekoy_metrobus',
      'sisli_camii',
      'taksim_meydan',
    ],
  },
};

export const TRAFFIC_LIGHTS: TrafficLightDef[] = [
  {
    id: 'tl_eminonu',
    segmentId: 'eminonu_sahil',
    s: 282,
    label: 'Eminönü Kavşağı',
    phaseOffset: 0,
    greenDuration: 18,
    yellowDuration: 3,
    redDuration: 11,
  },
  {
    id: 'tl_karakoy',
    segmentId: 'karakoy_kabatas',
    s: 185,
    label: 'Karaköy Meydan',
    phaseOffset: 8,
    greenDuration: 17,
    yellowDuration: 3,
    redDuration: 12,
  },
  {
    id: 'tl_kabatas',
    segmentId: 'dolmabahce_besiktas',
    s: 52,
    label: 'Kabataş Kavşağı',
    phaseOffset: 14,
    greenDuration: 19,
    yellowDuration: 3,
    redDuration: 11,
  },
  {
    id: 'tl_besiktas',
    segmentId: 'dolmabahce_besiktas',
    s: 382,
    label: 'Beşiktaş Çarşı',
    phaseOffset: 5,
    greenDuration: 18,
    yellowDuration: 3,
    redDuration: 13,
  },
  {
    id: 'tl_barbaros',
    segmentId: 'barbaros_climb',
    s: 335,
    label: 'Balmumcu Kavşağı',
    phaseOffset: 12,
    greenDuration: 20,
    yellowDuration: 3,
    redDuration: 10,
  },
  {
    id: 'tl_sisli',
    segmentId: 'mecidiyekoy_sisli',
    s: 298,
    label: 'Şişli Halaskargazi',
    phaseOffset: 3,
    greenDuration: 18,
    yellowDuration: 3,
    redDuration: 12,
  },
];

/** Authentic Istanbul kerb-lane friction: double-parked delivery vans & taxis with hazard lights. */
export const DOUBLE_PARKED_SPOTS: DoubleParkedSpot[] = [
  { id: 'dp_eminonu', segmentId: 'eminonu_sahil', s: 230, direction: 1, vehicleType: 'van' },
  { id: 'dp_karakoy', segmentId: 'karakoy_kabatas', s: 242, direction: 1, vehicleType: 'taxi' },
  { id: 'dp_besiktas', segmentId: 'dolmabahce_besiktas', s: 246, direction: 1, vehicleType: 'van' },
  { id: 'dp_sisli', segmentId: 'mecidiyekoy_sisli', s: 125, direction: 1, vehicleType: 'van' },
];

export function getBusStopById(id: string): BusStopDef {
  const stop = BUS_STOPS.find((b) => b.id === id);
  if (!stop) throw new Error(`Unknown stop: ${id}`);
  return stop;
}

/** Computes cumulative route distance from the start of a route to any `(segmentId, s)` on that route. */
export function getRouteDistanceAt(route: RouteDef, network: RoadNetwork, segmentId: string, s: number): number | null {
  let acc = 0;
  for (let i = 0; i < route.segments.length; i++) {
    const segId = route.segments[i];
    const seg = network.getSegment(segId);
    if (segId === segmentId) {
      return acc + s - (i === 0 ? route.startS : 0);
    }
    acc += seg.length - (i === 0 ? route.startS : 0);
  }
  return null;
}

/**
 * Generates realistic timetable offsets (in seconds from shift start) from actual
 * spline distances, accounting for average urban speed (~8.2 m/s), dwell time, and signals.
 */
export function computeRouteSchedule(routeId: RouteId, network: RoadNetwork): number[] {
  const route = ROUTES[routeId];
  const schedule: number[] = [];
  let prevDist = 0;
  let elapsed = 0;
  const avgSpeedMs = routeId === '40T' ? 9.6 : 7.8;

  for (let i = 0; i < route.stops.length; i++) {
    const stop = getBusStopById(route.stops[i]);
    const dist = getRouteDistanceAt(route, network, stop.segmentId, stop.s) ?? prevDist + 240;
    const leg = Math.max(40, dist - prevDist);
    // Allow generous signal/traffic cushion + 8s stop dwell after the first stop
    elapsed += leg / avgSpeedMs + (i === 0 ? 10 : 14);
    schedule.push(Math.round(elapsed));
    prevDist = dist;
  }
  return schedule;
}
