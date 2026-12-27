# İstanbul Bus Simulator (`İETT 3D`)

**Live Demo:** https://muhammetonurtelli.github.io/istanbul-bus-simulator/

A browser-based 3D Istanbul municipal bus driving simulator built with **Three.js (WebGL2)**, **TypeScript**, **Vite**, HDR **UnrealBloomPass** post-processing, and procedural **Web Audio API** sound synthesis.

Focused on physical realism, authentic Istanbul transit corridors, and clean modular architecture.

---

## Features

### Continuous Istanbul Corridors & Landmarks
- Seamless, global Y-up spline road network with matched junctions, real elevation changes, and coastal silhouettes:
  - **European Side:** Eminönü / Sirkeci, Galata Bridge, Karaköy, Kabataş, Dolmabahçe, Beşiktaş, Barbaros Boulevard climb, Mecidiyeköy / Şişli, Taksim Square, and Gümüşsuyu descent.
  - **Bosphorus Crossing:** 15 Temmuz Şehitler (Bosphorus) Suspension Bridge (twin braced steel H-towers, catenary main cables, vertical suspenders, night LED lighting) connecting Beşiktaş / Ortaköy to the Beylerbeyi Asian turnaround loop.
- **Landmarks & Details:** Ottoman mosques with domes and minarets (Yeni Cami, Süleymaniye, Dolmabahçe, Ortaköy), Galata Tower, Taksim Republic Monument & AKM facade, Dolmabahçe Clock Tower, overhead green/blue Turkish highway gantries, embedded **T1 tram rails**, animated **Şehir Hatları** ferries with wakes, and **İETT bus stops (*duraklar*)** with glass shelters, route boards, waiting passengers, and hatched yellow bus bays.

### Selectable Routes (*Hatlar*)
| Route | Name | Corridor |
| :--- | :--- | :--- |
| **`50H`** | İBB Cebeci Peronlar — Alibeyköy Metro | Cebeci Peronlar → Sultangazi → Habibler → Yeşilpınar → Alibeyköy M7 |
| **`50H↩`** | Alibeyköy Metro — İBB Cebeci Peronlar | Alibeyköy M7 → Vardar Blv → Yeşilpınar → Sultangazi → Cebeci Peronlar |
| **`28T`** | Eminönü — Taksim Express | Eminönü → Galata → Karaköy → Beşiktaş → Mecidiyeköy → Taksim |
| **`40T`** | Boğaziçi Köprüsü Geçişi | Karaköy → Beşiktaş → Ortaköy → 15 Temmuz Bridge → Beylerbeyi |
| **`30M`** | Taksim — Beşiktaş — Şişli | Taksim → Gümüşsuyu → Dolmabahçe → Beşiktaş → Mecidiyeköy → Taksim |

### Vehicle Physics & Turkish Left-Hand-Drive Cockpit
- Hot-swappable **New Red İETT** (default) & **Classic Yellow İETT** liveries using clearcoat **`MeshPhysicalMaterial`** paint and reflective flush tinted windows, in both **12m Solo Municipal** and **18m *Körüklü* (Articulated)** variants with deforming 9-rib accordion bellows and non-holonomic hitch dynamics (clamped ±48°).
- Detailed exterior: deep metallic İETT red body with white/dark-gray trim, rubber bumper guards, wheel-arch flares, sculpted wheel lug rings & hub dishes, projector headlights + LED DRLs, full-width rear LED light bar + bloom halos, rear route matrix, Turkish license plate (`34 HO 5050`), fleet decals (`İETT C-1504`), and roof HVAC pods.
- Fixed-timestep (`1/60s`) physics: diesel torque curve, 6-speed ZF automatic transmission with shift dip, 3-stage retarder, air brakes with reservoir pressure, diesel fuel gauge, hill-hold assist, **air-suspension kerbside kneeling (`K` / auto with doors)**, emergency brake, door movement interlock, curb-scrape detection, independent front/rear axle elevation sampling, and spring-damper pitch/roll/heave suspension.
- **Animations & Cockpit:** Hinged pneumatic bi-fold inward-swinging doors, animated steering wheel & pedals, **driver head-bob inertia & adjustable Cockpit FOV (`64°–92°`)**, sweeping wipers, functional brake/reverse/turn lights, **dynamic seated & standing cabin passengers**, driver partition glass, patterned municipal seats, warm dual cabin LED lighting, live `512×224` dashboard (`speed`, `RPM`, `gear`, `AIR`, `FUEL`, `TIM`, `DR`, `P`, `HH`, `KN`, `WP`, `DURACAK`), and 3 rotating `WebGLRenderTarget` live mirrors.
- **4 Camera Views:** Cockpit (`1`), Exterior Chase (`2`), Exterior Orbit (`3` — drag & wheel zoom), and Roof (`4`).

### AI Traffic, Istanbul Friction & Transit Gameplay
- Lane-aware AI traffic (yellow *taksi*, *dolmuş* minibuses, delivery vans, other İETT buses, sedans) using `RoadNetwork.getExits()` graph routing, gap-checked lane changes, red-light stopping, tractor+trailer avoidance, courtesy pull-out yielding, and an anti-stuck watchdog.
- Authentic **Istanbul friction:** timed intersections with live digital countdown displays and double-parked vans/taxis with flashing hazards.
- **Transit Rules:** computed route timetable delta, `DURACAK` stop-request bell, off-route indicator, stop alignment scoring, step-by-step passenger alighting/boarding with **İstanbulkart** fare validation (`20.00 TL TAM` / `9.76 TL ÖĞRENCİ`), harsh-braking & sharp-cornering comfort penalties, red-light/speeding discipline, and end-of-shift summary modal.

### Procedural Web Audio API & Dynamic Atmosphere
- **Audio:** diesel engine idle/revving, turbo spool, air-brake hiss, pneumatic door hiss & **3-beep closing warning**, kneeling suspension hiss, `DURACAK` bell, **İstanbulkart valid beep & insufficient-balance/retry alert tone**, turn-signal click, dual-tone air horn, collision thud, wiper swoosh, rain/wet-tire ambience, and distant Bosphorus ferry horn — routed through a master `DynamicsCompressorNode`.
- **Turkish Stop Announcements:** geofenced next-stop (`Sıradaki durak`) and arriving-stop (`Yaklaşılan durak` / `Son durak`) cues using transit chimes + Web Speech API (`tr-TR`, with a dedicated **Stop Announcements: ON/OFF** toggle in `MENU`).
- **Weather & Time-of-Day Presets:** **Morning Rush**, **Golden Hour**, **Night Rain** (wet puddle asphalt reflections, **volumetric additive headlight cones**, soft amber **streetlamp glow pools**, falling 3D rain streaks, **interactive cockpit windshield rain droplets with edge condensation & synchronized twin wiper clearing arcs**), and **Overcast Bosphorus Fog**.

### Tactical HUD, Shift Mode & Graphics Scaling
- Minimal dark landing overlay (`Drive` CTA) with route, bus variant, fleet livery, time/weather, **`Shift / Career` vs `Free Drive`** mode (tracking punctuality, comfort, curb-hit/red-light/collision penalties & **`S–D` end-of-shift grade**), and **`Low / Medium / High` graphics presets** (dynamically scaling shadow resolution, PMREM environment intensity, rain particles, glow halos, and active AI traffic density `16 / 28 / 44`).
- Clean **`Esc` Pause Overlay** (`Resume`, `Restart Shift`, `Back to Dispatch`), procedural **PMREM environment reflections**, **AI turn signals + taxi street-hail stops + AI bus pull-outs**, drainage grates (`mazgal`), kerbside parked cars, `DURACAK` / `OFF ROUTE` / live upcoming-signal chips, auto-framed `Canvas` minimap, and toggleable `F3` telemetry overlay.

---

## Controls

| Key | Action |
| :--- | :--- |
| `W` / `S` or `↑` / `↓` | Throttle / Air Brake |
| `Shift` | Emergency Brake |
| `A` / `D` or `←` / `→` | Steer |
| `F` | Open / Close Bi-Fold Passenger Doors (at stops) |
| `K` | Kneel Air Suspension (auto-kneels with doors at stop) |
| `Q` / `E` | Left / Right Turn Signal |
| `Space` | Parking Handbrake |
| `G` | Cycle Gear Mode (`D` / `N` / `R`) |
| `R` | Cycle Retarder (`0`–`3`) |
| `L` / `X` | Toggle Headlights / Windshield Wipers |
| `H` | Municipal Air Horn |
| `1`–`4` or `C` | Switch Camera (`Cockpit`, `Chase`, `Orbit`, `Roof`) |
| `T` | Cycle Time & Weather Preset |
| `F3` | Toggle Debug Telemetry Overlay |

---

## Running Locally

```bash
npm install
npm run dev      # http://localhost:5173
```

Type-check and build for production:

```bash
npm run build
npm run preview
```

---

## Project Structure

```text
src/
├── main.ts                  # Fixed-timestep (60 Hz) loop, input wiring & lifecycle
├── types.ts                 # Shared TypeScript interfaces
├── style.css                # HUD, dispatch card, settings drawer & telemetry styles
├── world/
│   ├── ProceduralTextures.ts # Canvas2D PBR asphalt, sidewalks, facades & signs
│   ├── RoadNetwork.ts        # Continuous Y-up spline graph & spatial hash
│   ├── RoadGeometry.ts       # Batched road ribbons, markings, T1 rails & bridges
│   ├── TerrainWater.ts       # Animated Bosphorus water & depressed shore terrain
│   ├── Landmarks.ts          # Mosques, Galata Tower, Taksim, gantries & ferries
│   └── CityProps.ts          # Grounded instanced buildings, trees, lamps, stops & signals
├── sim/
│   ├── RouteDefinitions.ts   # 50H, 50H-R, 28T, 40T, 30M routes & schedules
│   ├── BusPhysics.ts         # Solo & 18m articulated dynamics, gearbox & SAT collisions
│   └── TransitRules.ts       # Timetable, DURACAK, boarding, fares & scoring
├── vehicle/
│   ├── BusModel.ts           # Turkish LHD 3D bus, bellows, doors, pedals & dash canvas
│   └── CameraController.ts   # Cockpit, Chase, Orbit, Roof & live mirror render passes
├── ai/
│   ├── IstanbulFriction.ts   # Timed traffic lights & double-parked hazard vehicles
│   ├── TrafficManager.ts     # Graph-navigating AI fleet & anti-stuck watchdog
│   └── PedestrianManager.ts  # Stop queues, boarding flow & sidewalk strollers
├── audio/
│   └── AudioEngine.ts        # Web Audio procedural synthesizer + compressor
├── env/
│   ├── AtmosphereManager.ts # Dynamic lighting, 4K shadows, PMREM, fog & rain particles
│   ├── PostFX.ts            # EffectComposer HDR UnrealBloomPass + MSAA post-processing
│   └── WindshieldRain.ts    # Cockpit droplets, edge condensation & wiper clearing
└── ui/
    ├── HudController.ts      # Dispatch, minimap, boarding banner, drawer & summary
    └── DebugOverlay.ts       # F3 WebGL2 & simulation telemetry panel
```

## License

MIT
