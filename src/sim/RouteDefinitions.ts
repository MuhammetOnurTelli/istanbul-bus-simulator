import type { BusStopDef, Direction, DoubleParkedSpot, RouteDef, RouteId, TrafficLightDef } from '../types';
import type { RoadNetwork } from '../world/RoadNetwork';

export const BUS_STOPS: BusStopDef[] = [
  // === 50H (İBB Cebeci Peronlar – Alibeyköy Metro) Stops ===
  { id: 'cebeci_peronlar', name: 'İBB Cebeci Peronlar', segmentId: 'cebeci_peronlar_loop', s: 145, direction: 1, districtLabel: 'Sultangazi', routes: ['50H', '50H-R'], initialQueue: 12 },
  { id: 'cebeci_mahallesi', name: 'Cebeci Mahallesi', segmentId: 'sultangazi_cebeci_cad', s: 105, direction: 1, districtLabel: 'Sultangazi', routes: ['50H'], initialQueue: 7 },
  { id: 'sultangazi_belediye', name: 'Sultangazi Belediyesi', segmentId: 'sultangazi_cebeci_cad', s: 255, direction: 1, districtLabel: 'Sultangazi', routes: ['50H'], initialQueue: 9 },
  { id: 'sultangazi_merkez', name: 'Sultangazi Merkez', segmentId: 'habibler_yokus_baglanti', s: 75, direction: 1, districtLabel: 'Sultangazi', routes: ['50H'], initialQueue: 8 },
  { id: 'habibler_yokus', name: 'Gazi / Habibler Yokuşu', segmentId: 'habibler_yokus_baglanti', s: 225, direction: 1, districtLabel: 'Sultangazi', routes: ['50H'], initialQueue: 6 },
  { id: 'yesilpinar', name: 'Yeşilpınar', segmentId: 'habibler_yokus_baglanti', s: 375, direction: 1, districtLabel: 'Eyüpsultan', routes: ['50H'], initialQueue: 8 },
  { id: 'vardar_bulvari', name: 'Vardar Bulvarı', segmentId: 'alibeykoy_arterial', s: 135, direction: 1, districtLabel: 'Eyüpsultan', routes: ['50H'], initialQueue: 7 },
  { id: 'alibeykoy_merkez', name: 'Alibeyköy Merkez', segmentId: 'alibeykoy_arterial', s: 295, direction: 1, districtLabel: 'Eyüpsultan', routes: ['50H'], initialQueue: 9 },
  { id: 'alibeykoy_metro', name: 'Alibeyköy Metro (M7)', segmentId: 'alibeykoy_metro_loop', s: 120, direction: 1, districtLabel: 'Eyüpsultan', routes: ['50H', '50H-R'], initialQueue: 12 },

  // Return-leg (50H-R) curb stops
  { id: 'alibeykoy_merkez_r', name: 'Alibeyköy Merkez', segmentId: 'alibeykoy_arterial', s: 280, direction: -1, districtLabel: 'Eyüpsultan', routes: ['50H-R'], initialQueue: 8 },
  { id: 'vardar_bulvari_r', name: 'Vardar Bulvarı', segmentId: 'alibeykoy_arterial', s: 125, direction: -1, districtLabel: 'Eyüpsultan', routes: ['50H-R'], initialQueue: 6 },
  { id: 'yesilpinar_r', name: 'Yeşilpınar', segmentId: 'habibler_yokus_baglanti', s: 365, direction: -1, districtLabel: 'Eyüpsultan', routes: ['50H-R'], initialQueue: 8 },
  { id: 'habibler_yokus_r', name: 'Gazi / Habibler Yokuşu', segmentId: 'habibler_yokus_baglanti', s: 210, direction: -1, districtLabel: 'Sultangazi', routes: ['50H-R'], initialQueue: 6 },
  { id: 'sultangazi_belediye_r', name: 'Sultangazi Belediyesi', segmentId: 'sultangazi_cebeci_cad', s: 245, direction: -1, districtLabel: 'Sultangazi', routes: ['50H-R'], initialQueue: 9 },
  { id: 'cebeci_mahallesi_r', name: 'Cebeci Mahallesi', segmentId: 'sultangazi_cebeci_cad', s: 95, direction: -1, districtLabel: 'Sultangazi', routes: ['50H-R'], initialQueue: 7 },

  // === Existing European & Bosphorus Stops ===
  { id: 'eminonu_iskele', name: 'Eminönü İskele', segmentId: 'eminonu_sahil', s: 155, direction: 1, districtLabel: 'Fatih', routes: ['28T', '30M'], initialQueue: 9 },
  { id: 'karakoy_meydan', name: 'Karaköy', segmentId: 'karakoy_kabatas', s: 105, direction: 1, districtLabel: 'Beyoğlu', routes: ['28T', '40T', '30M'], initialQueue: 7 },
  { id: 'kabatas_iskele', name: 'Kabataş İskele', segmentId: 'karakoy_kabatas', s: 315, direction: 1, districtLabel: 'Beyoğlu', routes: ['28T', '40T', '30M'], initialQueue: 8 },
  { id: 'dolmabahce_saray', name: 'Dolmabahçe Sarayı', segmentId: 'dolmabahce_besiktas', s: 145, direction: 1, districtLabel: 'Beşiktaş', routes: ['28T', '40T', '30M'], initialQueue: 6 },
  { id: 'besiktas_meydan', name: 'Beşiktaş Meydan', segmentId: 'dolmabahce_besiktas', s: 335, direction: 1, districtLabel: 'Beşiktaş', routes: ['28T', '40T', '30M'], initialQueue: 10 },
  { id: 'yildiz_teknik', name: 'Yıldız / Barbaros', segmentId: 'barbaros_climb', s: 210, direction: 1, districtLabel: 'Beşiktaş', routes: ['28T', '30M'], initialQueue: 6 },
  { id: 'mecidiyekoy_metrobus', name: 'Mecidiyeköy Metrobüs', segmentId: 'barbaros_climb', s: 425, direction: 1, districtLabel: 'Şişli', routes: ['28T', '30M'], initialQueue: 11 },
  { id: 'sisli_camii', name: 'Şişli Camii', segmentId: 'mecidiyekoy_sisli', s: 205, direction: 1, districtLabel: 'Şişli', routes: ['28T', '30M'], initialQueue: 7 },
  { id: 'taksim_meydan', name: 'Taksim Meydanı', segmentId: 'mecidiyekoy_sisli', s: 425, direction: 1, districtLabel: 'Beyoğlu', routes: ['28T', '30M'], initialQueue: 12 },
  { id: 'gumussuyu_park', name: 'Gümüşsuyu / AKM', segmentId: 'gumussuyu_descent', s: 145, direction: 1, districtLabel: 'Beyoğlu', routes: ['30M'], initialQueue: 6 },
  { id: 'ortakoy_kopru', name: 'Ortaköy / Köprü', segmentId: 'besiktas_bridge_approach', s: 145, direction: 1, districtLabel: 'Beşiktaş', routes: ['40T'], initialQueue: 8 },
  { id: 'beylerbeyi_iskele', name: 'Beylerbeyi (Asya)', segmentId: 'beylerbeyi_loop', s: 270, direction: 1, districtLabel: 'Üsküdar', routes: ['40T'], initialQueue: 9 },
];

export const ROUTES: Record<RouteId, RouteDef> = {
  '50H': {
    id: '50H',
    code: '50H',
    name: 'İBB Cebeci Peronlar — Alibeyköy Metro',
    destination: 'ALİBEYKÖY METRO',
    corridor: 'Cebeci Peronlar → Sultangazi → Habibler → Yeşilpınar → Alibeyköy M7',
    color: '#d62839',
    segments: [
      'cebeci_peronlar_loop',
      'sultangazi_cebeci_cad',
      'habibler_yokus_baglanti',
      'alibeykoy_arterial',
      'alibeykoy_metro_loop',
    ],
    directions: [1, 1, 1, 1, 1],
    startS: 125,
    stops: [
      'cebeci_peronlar',
      'cebeci_mahallesi',
      'sultangazi_belediye',
      'sultangazi_merkez',
      'habibler_yokus',
      'yesilpinar',
      'vardar_bulvari',
      'alibeykoy_merkez',
      'alibeykoy_metro',
    ],
    layoverSec: 6,
    returnRouteId: '50H-R',
  },
  '50H-R': {
    id: '50H-R',
    code: '50H',
    name: 'Alibeyköy Metro — İBB Cebeci Peronlar',
    destination: 'CEBECİ PERONLAR',
    corridor: 'Alibeyköy M7 → Vardar Blv → Yeşilpınar → Sultangazi → Cebeci Peronlar',
    color: '#e63946',
    segments: [
      'alibeykoy_metro_loop',
      'alibeykoy_arterial',
      'habibler_yokus_baglanti',
      'sultangazi_cebeci_cad',
      'cebeci_peronlar_loop',
    ],
    directions: [1, -1, -1, -1, 1],
    startS: 100,
    stops: [
      'alibeykoy_metro',
      'alibeykoy_merkez_r',
      'vardar_bulvari_r',
      'yesilpinar_r',
      'habibler_yokus_r',
      'sultangazi_belediye_r',
      'cebeci_mahallesi_r',
      'cebeci_peronlar',
    ],
    layoverSec: 6,
    returnRouteId: '50H',
  },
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
  // 50H intersections
  { id: 'tl_sultangazi', segmentId: 'sultangazi_cebeci_cad', s: 185, label: 'Sultangazi Kavşağı', phaseOffset: 2, greenDuration: 18, yellowDuration: 3, redDuration: 11 },
  { id: 'tl_yesilpinar', segmentId: 'habibler_yokus_baglanti', s: 310, label: 'Yeşilpınar Dörtyol', phaseOffset: 9, greenDuration: 17, yellowDuration: 3, redDuration: 12 },
  { id: 'tl_alibeykoy', segmentId: 'alibeykoy_arterial', s: 230, label: 'Alibeyköy Meydan', phaseOffset: 14, greenDuration: 18, yellowDuration: 3, redDuration: 11 },
  // Existing intersections
  { id: 'tl_eminonu', segmentId: 'eminonu_sahil', s: 282, label: 'Eminönü Kavşağı', phaseOffset: 0, greenDuration: 18, yellowDuration: 3, redDuration: 11 },
  { id: 'tl_karakoy', segmentId: 'karakoy_kabatas', s: 185, label: 'Karaköy Meydan', phaseOffset: 8, greenDuration: 17, yellowDuration: 3, redDuration: 12 },
  { id: 'tl_kabatas', segmentId: 'dolmabahce_besiktas', s: 52, label: 'Kabataş Kavşağı', phaseOffset: 14, greenDuration: 19, yellowDuration: 3, redDuration: 11 },
  { id: 'tl_besiktas', segmentId: 'dolmabahce_besiktas', s: 382, label: 'Beşiktaş Çarşı', phaseOffset: 5, greenDuration: 18, yellowDuration: 3, redDuration: 13 },
  { id: 'tl_barbaros', segmentId: 'barbaros_climb', s: 335, label: 'Balmumcu Kavşağı', phaseOffset: 12, greenDuration: 20, yellowDuration: 3, redDuration: 10 },
  { id: 'tl_sisli', segmentId: 'mecidiyekoy_sisli', s: 298, label: 'Şişli Halaskargazi', phaseOffset: 3, greenDuration: 18, yellowDuration: 3, redDuration: 12 },
];

export const DOUBLE_PARKED_SPOTS: DoubleParkedSpot[] = [
  { id: 'dp_cebeci', segmentId: 'sultangazi_cebeci_cad', s: 155, direction: 1, vehicleType: 'van' },
  { id: 'dp_alibeykoy', segmentId: 'alibeykoy_arterial', s: 185, direction: 1, vehicleType: 'taxi' },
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

export function getRouteDirection(route: RouteDef, segIndex: number): Direction {
  return route.directions?.[segIndex] ?? 1;
}

/** Computes cumulative route distance from start of route to `(segmentId, s)` matching route direction. */
export function getRouteDistanceAt(route: RouteDef, network: RoadNetwork, segmentId: string, s: number): number | null {
  let acc = 0;
  for (let i = 0; i < route.segments.length; i++) {
    const segId = route.segments[i];
    const dir = getRouteDirection(route, i);
    const seg = network.getSegment(segId);
    const segStartS = i === 0 ? route.startS : dir === 1 ? 0 : seg.length;
    const segLenAvail = dir === 1 ? seg.length - segStartS : segStartS;
    if (segId === segmentId) {
      return acc + (dir === 1 ? s - segStartS : segStartS - s);
    }
    acc += segLenAvail;
  }
  return null;
}

/** Generates realistic timetable offsets (in seconds) from spline distances and layover. */
export function computeRouteSchedule(routeId: RouteId, network: RoadNetwork): number[] {
  const route = ROUTES[routeId];
  const schedule: number[] = [];
  let prevDist = 0;
  let elapsed = route.layoverSec ?? 0;
  const avgSpeedMs = routeId === '40T' ? 9.6 : routeId === '50H' || routeId === '50H-R' ? 7.4 : 7.8;

  for (let i = 0; i < route.stops.length; i++) {
    const stop = getBusStopById(route.stops[i]);
    const dist = getRouteDistanceAt(route, network, stop.segmentId, stop.s) ?? prevDist + 240;
    const leg = Math.max(30, dist - prevDist);
    elapsed += leg / avgSpeedMs + (i === 0 ? 6 : 14);
    schedule.push(Math.round(elapsed));
    prevDist = dist;
  }
  return schedule;
}
