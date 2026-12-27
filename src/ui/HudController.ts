import { BUS_STOPS, ROUTES } from '../sim/RouteDefinitions';
import type {
  BusLivery,
  BusState,
  BusVariant,
  CameraMode,
  GraphicsQuality,
  HudTelemetry,
  RouteId,
  ShiftMode,
  TrafficLightState,
  WeatherPreset,
} from '../types';
import type { RoadNetwork } from '../world/RoadNetwork';

export interface HudCallbacks {
  onStartShift: (
    routeId: RouteId,
    variant: BusVariant,
    livery: BusLivery,
    weather: WeatherPreset,
    quality: GraphicsQuality,
    shiftMode: ShiftMode,
  ) => void;
  onRestartShift: () => void;
  onPauseToggle: () => void;
  onBackToDispatch: () => void;
  onRouteChange: (routeId: RouteId) => void;
  onVariantChange: (variant: BusVariant) => void;
  onLiveryChange: (livery: BusLivery) => void;
  onWeatherChange: (weather: WeatherPreset) => void;
  onCameraChange: (mode: CameraMode) => void;
  onCockpitFovChange: (fov: number) => void;
  onQualityChange: (q: GraphicsQuality) => void;
  onVolumeChange: (v: number) => void;
  onChannelVolume: (channel: 'engine' | 'sfx' | 'voice', v: number) => void;
  onMuteToggle: (m: boolean) => void;
  onAnnouncementsToggle: (enabled: boolean) => void;
  onDebugToggle: () => void;
}

const GPS_GLYPHS: Record<HudTelemetry['gpsTurnHint'], string> = {
  straight: '↑',
  left: '↰',
  right: '↱',
  arrive: '◎',
};

export class HudController {
  private readonly root: HTMLElement;
  private selectedRoute: RouteId = '50H';
  private selectedVariant: BusVariant = 'solo';
  private selectedLivery: BusLivery = 'red_iett';
  private selectedWeather: WeatherPreset = 'golden';
  private selectedQuality: GraphicsQuality = 'high';
  private selectedShiftMode: ShiftMode = 'career';
  private muted = false;
  private announcementsEnabled = true;
  private drawerOpen = false;
  private lastToastSig = '';
  private lastSummaryShown = false;
  private pendingReturnRouteId: RouteId | undefined;

  private dispatchOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private summaryOverlay!: HTMLElement;
  private summaryStats!: HTMLElement;
  private summaryReturnBtn!: HTMLButtonElement;
  private rainVignette!: HTMLElement;
  private announceBar!: HTMLElement;
  private pillBadge!: HTMLElement;
  private gpsArrow!: HTMLElement;
  private pillStopName!: HTMLElement;
  private pillStopDist!: HTMLElement;
  private pillStopCount!: HTMLElement;
  private pillProgressFill!: HTMLElement;
  private deltaVal!: HTMLElement;
  private paxVal!: HTMLElement;
  private comfortVal!: HTMLElement;
  private scoreVal!: HTMLElement;
  private duracakChip!: HTMLElement;
  private offRouteChip!: HTMLElement;
  private layoverChip!: HTMLElement;
  private signalChip!: HTMLElement;
  private toastStack!: HTMLElement;
  private stopBanner!: HTMLElement;
  private stopBannerText!: HTMLElement;
  private fareLine!: HTMLElement;
  private bottomRight!: HTMLElement;
  private speedNum!: HTMLElement;
  private gearBox!: HTMLElement;
  private airFill!: HTMLElement;
  private airText!: HTMLElement;
  private lampL!: HTMLElement;
  private lampR!: HTMLElement;
  private lampD!: HTMLElement;
  private lampP!: HTMLElement;
  private lampK!: HTMLElement;
  private lampH!: HTMLElement;
  private lampW!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private settingsDrawer!: HTMLElement;

  constructor(
    container: HTMLElement,
    private readonly network: RoadNetwork,
    private readonly callbacks: HudCallbacks,
  ) {
    this.root = container;
    this.buildDom();
  }

  private buildDom(): void {
    const routeCards = (Object.keys(ROUTES) as RouteId[])
      .map((id) => {
        const r = ROUTES[id];
        return `
          <button class="route-option ${id === this.selectedRoute ? 'active' : ''}" data-route="${id}">
            <div class="route-badge" style="background:${r.color};color:${id.startsWith('50H') ? '#fff' : '#101418'}">${id === '50H-R' ? '50H↩' : r.code}</div>
            <div class="route-info">
              <div class="route-name">${r.name}</div>
              <div class="route-corridor">${r.corridor}</div>
            </div>
          </button>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="rain-vignette" id="rain-vignette"></div>
      <div class="announce-bar" id="announce-bar"></div>

      <div class="dispatch-overlay hud-interactive" id="dispatch-overlay">
        <div class="dispatch-card">
          <div class="dispatch-eyebrow"><span class="dispatch-dot"></span> İETT • İstanbul Transit Dispatch</div>
          <h1 class="dispatch-title">İstanbul Bus Simulator</h1>
          <p class="dispatch-subtitle">
            Featuring <strong>50H Cebeci Peronlar – Alibeyköy Metro</strong>, the new <strong>Red İETT</strong> livery, European corridors &amp; the 15 Temmuz Bridge.
          </p>
          <div class="dispatch-section">
            <div class="dispatch-label">Select Route (Hat)</div>
            <div class="route-list">${routeCards}</div>
          </div>
          <div class="dispatch-section">
            <div class="dispatch-label">Bus Variant</div>
            <div class="segmented-row">
              <button class="seg-btn active" data-variant="solo">12m Solo Municipal</button>
              <button class="seg-btn" data-variant="articulated">18m Körüklü (Articulated)</button>
            </div>
          </div>
          <div class="dispatch-section">
            <div class="dispatch-label">Fleet Livery</div>
            <div class="segmented-row">
              <button class="seg-btn active" data-livery="red_iett">New Red İETT</button>
              <button class="seg-btn" data-livery="yellow_iett">Classic Yellow İETT</button>
            </div>
          </div>
          <div class="dispatch-section">
            <div class="dispatch-label">Time &amp; Weather</div>
            <div class="segmented-row">
              <button class="seg-btn" data-weather="morning">Morning Rush</button>
              <button class="seg-btn active" data-weather="golden">Golden Hour</button>
              <button class="seg-btn" data-weather="night_rain">Night Rain</button>
              <button class="seg-btn" data-weather="fog">Bosphorus Fog</button>
            </div>
          </div>
          <div class="dispatch-section">
            <div class="dispatch-label">Graphics Preset &amp; Mode</div>
            <div class="segmented-row three" style="margin-bottom:5px;">
              <button class="seg-btn" data-quality="low">Low</button>
              <button class="seg-btn" data-quality="medium">Medium</button>
              <button class="seg-btn active" data-quality="high">High</button>
            </div>
            <div class="segmented-row">
              <button class="seg-btn active" data-mode="career">Shift / Career</button>
              <button class="seg-btn" data-mode="free">Free Drive</button>
            </div>
          </div>
          <button class="start-btn" id="start-shift-btn">Drive</button>
          <div class="dispatch-keys">
            <span><kbd>W</kbd>/<kbd>S</kbd> Drive</span>
            <span><kbd>A</kbd>/<kbd>D</kbd> Steer</span>
            <span><kbd>F</kbd> Doors</span>
            <span><kbd>K</kbd> Kneel</span>
            <span><kbd>C</kbd> Cam</span>
            <span><kbd>Esc</kbd> Pause</span>
            <span><kbd>F3</kbd> Stats</span>
          </div>
        </div>
      </div>

      <div class="pause-overlay hidden hud-interactive" id="pause-overlay">
        <div class="pause-card">
          <div class="dispatch-eyebrow"><span class="dispatch-dot"></span> Paused</div>
          <h2 class="dispatch-title" style="font-size:22px;margin-bottom:4px;">Shift Paused</h2>
          <button class="start-btn" id="btn-pause-resume" style="margin-top:4px;">Resume</button>
          <button class="secondary-btn" id="btn-pause-restart">Restart Shift</button>
          <button class="secondary-btn" id="btn-pause-dispatch">Back to Dispatch</button>
        </div>
      </div>

      <div class="summary-overlay hidden hud-interactive" id="summary-overlay">
        <div class="summary-card">
          <div class="dispatch-eyebrow"><span class="dispatch-dot"></span> Shift Completed</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <h2 class="dispatch-title" id="summary-title" style="margin:0;">Route Summary</h2>
            <div class="grade-badge" id="summary-grade">A</div>
          </div>
          <div class="summary-grid" id="summary-stats"></div>
          <button class="start-btn" id="btn-summary-return" style="display:none;margin-bottom:8px;">Drive Return Leg</button>
          <button class="secondary-btn" id="btn-summary-restart">Restart Shift</button>
        </div>
      </div>

      <div class="hud-top-left">
        <div class="route-pill">
          <div class="pill-badge" id="pill-badge">50H</div>
          <div class="gps-arrow" id="gps-arrow">↑</div>
          <div class="pill-main">
            <div class="pill-next-label">
              <span id="pill-stop-count">STOP 1/9</span>
              <span id="pill-stop-dist">80 m</span>
            </div>
            <div class="pill-stop-name" id="pill-stop-name">İBB Cebeci Peronlar</div>
            <div class="pill-progress"><div class="pill-progress-fill" id="pill-progress-fill"></div></div>
          </div>
        </div>
        <div class="status-strip">
          <div class="metric-chip"><span class="k">TIM</span><span class="v good" id="delta-val">00:00</span></div>
          <div class="metric-chip"><span class="k">PAX</span><span class="v" id="pax-val">16/68</span></div>
          <div class="metric-chip"><span class="k">CMF</span><span class="v good" id="comfort-val">96%</span></div>
          <div class="metric-chip"><span class="k">PTS</span><span class="v" id="score-val">0</span></div>
        </div>
        <div class="status-strip">
          <span class="alert-chip layover" id="chip-layover"></span>
          <span class="alert-chip duracak" id="chip-duracak">DURACAK</span>
          <span class="alert-chip offroute" id="chip-offroute">OFF ROUTE</span>
          <span class="alert-chip" id="chip-signal"></span>
        </div>
      </div>

      <div class="toast-stack" id="toast-stack"></div>

      <div class="hud-top-right">
        <div class="minimap-wrap">
          <canvas id="minimap-canvas" width="210" height="168"></canvas>
          <div class="minimap-tag">İSTANBUL • GPS</div>
        </div>
        <div class="toolbar-row hud-interactive">
          <button class="tool-btn" id="btn-pause" title="Pause (Esc)">II</button>
          <button class="tool-btn" id="btn-cam" title="Cycle Camera (C)">CAM</button>
          <button class="tool-btn" id="btn-weather" title="Cycle Weather (T)">SKY</button>
          <button class="tool-btn" id="btn-debug" title="Telemetry Overlay (F3)">F3</button>
          <button class="tool-btn" id="btn-settings" title="Settings & Controls">MENU</button>
        </div>
      </div>

      <div class="stop-banner" id="stop-banner">
        <div class="stop-banner-row"><span class="dot"></span><span id="stop-banner-text"></span></div>
        <div class="fare-line" id="fare-line"></div>
      </div>

      <div class="hud-bottom-right" id="bottom-right">
        <div class="cluster-card">
          <div class="speed-readout">
            <span class="speed-num" id="speed-num">0</span>
            <span class="speed-unit">KM/H</span>
          </div>
          <div class="gear-box" id="gear-box">D1</div>
          <div class="lamps-col cluster-extra">
            <div class="lamp-row">
              <span class="lamp" id="lamp-l">◀</span>
              <span class="lamp" id="lamp-r">▶</span>
              <span class="lamp" id="lamp-d">DR</span>
              <span class="lamp" id="lamp-p">P</span>
              <span class="lamp" id="lamp-k">KN</span>
              <span class="lamp" id="lamp-h">HL</span>
              <span class="lamp" id="lamp-w">WP</span>
            </div>
            <div class="air-bar-wrap">
              <div class="air-bar-label"><span>AIR</span><span id="air-text">8.3 bar</span></div>
              <div class="air-bar-track"><div class="air-bar-fill" id="air-fill"></div></div>
            </div>
          </div>
        </div>
      </div>

      <aside class="settings-drawer hud-interactive" id="settings-drawer">
        <div class="drawer-header">
          <span class="drawer-title">Shift Settings &amp; Controls</span>
          <button class="drawer-close" id="drawer-close">✕</button>
        </div>
        <div class="drawer-group">
          <label>Route (Hat)</label>
          <select class="drawer-select" id="sel-route">
            <option value="50H" selected>50H — Cebeci Peronlar → Alibeyköy Metro</option>
            <option value="50H-R">50H — Alibeyköy Metro → Cebeci Peronlar</option>
            <option value="28T">28T — Eminönü → Taksim Express</option>
            <option value="40T">40T — Boğaziçi Bridge Crossing</option>
            <option value="30M">30M — Taksim → Beşiktaş → Şişli</option>
          </select>
        </div>
        <div class="drawer-group">
          <label>Bus Variant</label>
          <select class="drawer-select" id="sel-variant">
            <option value="solo">12m Solo Municipal Bus</option>
            <option value="articulated">18m Körüklü (Articulated)</option>
          </select>
        </div>
        <div class="drawer-group">
          <label>Fleet Livery</label>
          <select class="drawer-select" id="sel-livery">
            <option value="red_iett" selected>New Red İETT</option>
            <option value="yellow_iett">Classic Yellow İETT</option>
          </select>
        </div>
        <div class="drawer-group">
          <label>Time &amp; Weather</label>
          <select class="drawer-select" id="sel-weather">
            <option value="morning">Morning Rush</option>
            <option value="golden" selected>Golden Hour</option>
            <option value="night_rain">Night Rain</option>
            <option value="fog">Overcast Bosphorus Fog</option>
          </select>
        </div>
        <div class="drawer-group">
          <label>Camera View</label>
          <select class="drawer-select" id="sel-camera">
            <option value="cockpit">1 — Cockpit (Driver Eye + Mirrors)</option>
            <option value="chase" selected>2 — Exterior Chase</option>
            <option value="orbit">3 — Exterior Orbit (Drag + Zoom)</option>
            <option value="roof">4 — Roof / Panoramic</option>
          </select>
        </div>
        <div class="drawer-group">
          <label>Cockpit FOV (<span id="fov-val">78°</span>)</label>
          <input class="drawer-range" id="rng-fov" type="range" min="64" max="92" step="1" value="78" />
        </div>
        <div class="drawer-group">
          <label>Graphics Quality</label>
          <select class="drawer-select" id="sel-quality">
            <option value="high" selected>High (Shadows + Live Mirrors)</option>
            <option value="medium">Medium</option>
            <option value="low">Low (Max FPS)</option>
          </select>
        </div>
        <div class="drawer-group">
          <label>Master Volume</label>
          <input class="drawer-range" id="rng-vol" type="range" min="0" max="1" step="0.05" value="0.65" />
          <label>Engine Volume</label>
          <input class="drawer-range" data-channel="engine" type="range" min="0" max="1" step="0.05" value="1" />
          <label>Effects Volume</label>
          <input class="drawer-range" data-channel="sfx" type="range" min="0" max="1" step="0.05" value="1" />
          <label>Announcement Volume</label>
          <input class="drawer-range" data-channel="voice" type="range" min="0" max="1" step="0.05" value="1" />
          <button class="tool-btn" id="btn-mute">Mute Audio: OFF</button>
          <button class="tool-btn" id="btn-announce">Stop Announcements: ON</button>
        </div>
        <div class="drawer-group">
          <button class="secondary-btn" id="btn-restart">Restart Current Shift</button>
        </div>
        <div class="drawer-group">
          <label>Controls</label>
          <div class="key-grid">
            <kbd>W / S</kbd><span>Throttle / Air Brake</span>
            <kbd>Shift</kbd><span>Emergency Brake</span>
            <kbd>A / D</kbd><span>Steering</span>
            <kbd>F</kbd><span>Open / Close Bi-Fold Doors</span>
            <kbd>K</kbd><span>Kneel Air Suspension</span>
            <kbd>Q / E</kbd><span>Left / Right Turn Signal</span>
            <kbd>Space</kbd><span>Parking Handbrake</span>
            <kbd>G</kbd><span>Gear Mode (D / N / R)</span>
            <kbd>R</kbd><span>Cycle Retarder (0–3)</span>
            <kbd>L / X</kbd><span>Headlights / Wipers</span>
            <kbd>H</kbd><span>Municipal Air Horn</span>
            <kbd>1–4 / C</kbd><span>Switch Camera View</span>
            <kbd>T</kbd><span>Cycle Time &amp; Weather</span>
            <kbd>F3</kbd><span>Debug Telemetry Overlay</span>
          </div>
        </div>
      </aside>
    `;

    this.dispatchOverlay = this.root.querySelector('#dispatch-overlay')!;
    this.pauseOverlay = this.root.querySelector('#pause-overlay')!;
    this.summaryOverlay = this.root.querySelector('#summary-overlay')!;
    this.summaryStats = this.root.querySelector('#summary-stats')!;
    this.summaryReturnBtn = this.root.querySelector('#btn-summary-return')!;
    this.rainVignette = this.root.querySelector('#rain-vignette')!;
    this.announceBar = this.root.querySelector('#announce-bar')!;
    this.pillBadge = this.root.querySelector('#pill-badge')!;
    this.gpsArrow = this.root.querySelector('#gps-arrow')!;
    this.pillStopName = this.root.querySelector('#pill-stop-name')!;
    this.pillStopDist = this.root.querySelector('#pill-stop-dist')!;
    this.pillStopCount = this.root.querySelector('#pill-stop-count')!;
    this.pillProgressFill = this.root.querySelector('#pill-progress-fill')!;
    this.deltaVal = this.root.querySelector('#delta-val')!;
    this.paxVal = this.root.querySelector('#pax-val')!;
    this.comfortVal = this.root.querySelector('#comfort-val')!;
    this.scoreVal = this.root.querySelector('#score-val')!;
    this.duracakChip = this.root.querySelector('#chip-duracak')!;
    this.offRouteChip = this.root.querySelector('#chip-offroute')!;
    this.layoverChip = this.root.querySelector('#chip-layover')!;
    this.signalChip = this.root.querySelector('#chip-signal')!;
    this.toastStack = this.root.querySelector('#toast-stack')!;
    this.stopBanner = this.root.querySelector('#stop-banner')!;
    this.stopBannerText = this.root.querySelector('#stop-banner-text')!;
    this.fareLine = this.root.querySelector('#fare-line')!;
    this.bottomRight = this.root.querySelector('#bottom-right')!;
    this.speedNum = this.root.querySelector('#speed-num')!;
    this.gearBox = this.root.querySelector('#gear-box')!;
    this.airFill = this.root.querySelector('#air-fill')!;
    this.airText = this.root.querySelector('#air-text')!;
    this.lampL = this.root.querySelector('#lamp-l')!;
    this.lampR = this.root.querySelector('#lamp-r')!;
    this.lampD = this.root.querySelector('#lamp-d')!;
    this.lampP = this.root.querySelector('#lamp-p')!;
    this.lampK = this.root.querySelector('#lamp-k')!;
    this.lampH = this.root.querySelector('#lamp-h')!;
    this.lampW = this.root.querySelector('#lamp-w')!;
    this.minimapCanvas = this.root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.settingsDrawer = this.root.querySelector('#settings-drawer')!;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelectorAll('.route-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedRoute = (btn as HTMLElement).dataset.route as RouteId;
        this.root.querySelectorAll('.route-option').forEach((b) => b.classList.toggle('active', b === btn));
        (this.root.querySelector('#sel-route') as HTMLSelectElement).value = this.selectedRoute;
        this.callbacks.onRouteChange(this.selectedRoute);
      });
    });

    this.root.querySelectorAll('[data-variant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedVariant = (btn as HTMLElement).dataset.variant as BusVariant;
        this.root.querySelectorAll('[data-variant]').forEach((b) => b.classList.toggle('active', b === btn));
        (this.root.querySelector('#sel-variant') as HTMLSelectElement).value = this.selectedVariant;
        this.callbacks.onVariantChange(this.selectedVariant);
      });
    });

    this.root.querySelectorAll('[data-livery]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedLivery = (btn as HTMLElement).dataset.livery as BusLivery;
        this.root.querySelectorAll('[data-livery]').forEach((b) => b.classList.toggle('active', b === btn));
        (this.root.querySelector('#sel-livery') as HTMLSelectElement).value = this.selectedLivery;
        this.callbacks.onLiveryChange(this.selectedLivery);
      });
    });

    this.root.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedWeather = (btn as HTMLElement).dataset.weather as WeatherPreset;
        this.root.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('active', b === btn));
        (this.root.querySelector('#sel-weather') as HTMLSelectElement).value = this.selectedWeather;
        this.callbacks.onWeatherChange(this.selectedWeather);
      });
    });

    this.root.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedQuality = (btn as HTMLElement).dataset.quality as GraphicsQuality;
        this.root.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('active', b === btn));
        (this.root.querySelector('#sel-quality') as HTMLSelectElement).value = this.selectedQuality;
        this.callbacks.onQualityChange(this.selectedQuality);
      });
    });

    this.root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedShiftMode = (btn as HTMLElement).dataset.mode as ShiftMode;
        this.root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    this.root.querySelector('#start-shift-btn')!.addEventListener('click', () => {
      this.dispatchOverlay.classList.add('hidden');
      this.pauseOverlay.classList.add('hidden');
      this.summaryOverlay.classList.add('hidden');
      this.lastSummaryShown = false;
      this.callbacks.onStartShift(
        this.selectedRoute,
        this.selectedVariant,
        this.selectedLivery,
        this.selectedWeather,
        this.selectedQuality,
        this.selectedShiftMode,
      );
    });

    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.callbacks.onPauseToggle());
    this.root.querySelector('#btn-pause-resume')!.addEventListener('click', () => this.callbacks.onPauseToggle());
    this.root.querySelector('#btn-pause-restart')!.addEventListener('click', () => {
      this.pauseOverlay.classList.add('hidden');
      this.callbacks.onRestartShift();
    });
    this.root.querySelector('#btn-pause-dispatch')!.addEventListener('click', () => {
      this.pauseOverlay.classList.add('hidden');
      this.dispatchOverlay.classList.remove('hidden');
      this.callbacks.onBackToDispatch();
    });

    this.summaryReturnBtn.addEventListener('click', () => {
      if (!this.pendingReturnRouteId) return;
      this.selectedRoute = this.pendingReturnRouteId;
      (this.root.querySelector('#sel-route') as HTMLSelectElement).value = this.selectedRoute;
      this.summaryOverlay.classList.add('hidden');
      this.lastSummaryShown = false;
      this.callbacks.onRouteChange(this.selectedRoute);
    });

    this.root.querySelector('#btn-summary-restart')!.addEventListener('click', () => {
      this.summaryOverlay.classList.add('hidden');
      this.lastSummaryShown = false;
      this.callbacks.onRestartShift();
    });

    this.root.querySelector('#btn-restart')!.addEventListener('click', () => {
      this.summaryOverlay.classList.add('hidden');
      this.lastSummaryShown = false;
      this.drawerOpen = false;
      this.settingsDrawer.classList.remove('open');
      this.callbacks.onRestartShift();
    });

    this.root.querySelector('#btn-cam')!.addEventListener('click', () => {
      const sel = this.root.querySelector('#sel-camera') as HTMLSelectElement;
      const order: CameraMode[] = ['cockpit', 'chase', 'orbit', 'roof'];
      const next = order[(order.indexOf(sel.value as CameraMode) + 1) % order.length];
      sel.value = next;
      this.callbacks.onCameraChange(next);
    });
    this.root.querySelector('#btn-weather')!.addEventListener('click', () => {
      const sel = this.root.querySelector('#sel-weather') as HTMLSelectElement;
      const order: WeatherPreset[] = ['morning', 'golden', 'night_rain', 'fog'];
      const next = order[(order.indexOf(sel.value as WeatherPreset) + 1) % order.length];
      sel.value = next;
      this.callbacks.onWeatherChange(next);
    });
    this.root.querySelector('#btn-debug')!.addEventListener('click', () => this.callbacks.onDebugToggle());
    this.root.querySelector('#btn-settings')!.addEventListener('click', () => {
      this.drawerOpen = !this.drawerOpen;
      this.settingsDrawer.classList.toggle('open', this.drawerOpen);
    });
    this.root.querySelector('#drawer-close')!.addEventListener('click', () => {
      this.drawerOpen = false;
      this.settingsDrawer.classList.remove('open');
    });

    this.root.querySelector('#sel-route')!.addEventListener('change', (e) => {
      this.selectedRoute = (e.target as HTMLSelectElement).value as RouteId;
      this.summaryOverlay.classList.add('hidden');
      this.lastSummaryShown = false;
      this.callbacks.onRouteChange(this.selectedRoute);
    });
    this.root.querySelector('#sel-variant')!.addEventListener('change', (e) => {
      this.selectedVariant = (e.target as HTMLSelectElement).value as BusVariant;
      this.callbacks.onVariantChange(this.selectedVariant);
    });
    this.root.querySelector('#sel-livery')!.addEventListener('change', (e) => {
      this.selectedLivery = (e.target as HTMLSelectElement).value as BusLivery;
      this.callbacks.onLiveryChange(this.selectedLivery);
    });
    this.root.querySelector('#sel-weather')!.addEventListener('change', (e) => {
      this.selectedWeather = (e.target as HTMLSelectElement).value as WeatherPreset;
      this.callbacks.onWeatherChange(this.selectedWeather);
    });
    this.root.querySelector('#sel-camera')!.addEventListener('change', (e) => {
      this.callbacks.onCameraChange((e.target as HTMLSelectElement).value as CameraMode);
    });
    this.root.querySelector('#sel-quality')!.addEventListener('change', (e) => {
      this.callbacks.onQualityChange((e.target as HTMLSelectElement).value as GraphicsQuality);
    });
    this.root.querySelector('#rng-fov')!.addEventListener('input', (e) => {
      const fov = parseInt((e.target as HTMLInputElement).value, 10);
      (this.root.querySelector('#fov-val') as HTMLElement).textContent = `${fov}°`;
      this.callbacks.onCockpitFovChange(fov);
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-channel]').forEach((el) => {
      el.addEventListener('input', () => {
        this.callbacks.onChannelVolume(el.dataset.channel as 'engine' | 'sfx' | 'voice', parseFloat(el.value));
      });
    });
    this.root.querySelector('#rng-vol')!.addEventListener('input', (e) => {
      this.callbacks.onVolumeChange(parseFloat((e.target as HTMLInputElement).value));
    });
    this.root.querySelector('#btn-mute')!.addEventListener('click', (e) => {
      this.muted = !this.muted;
      (e.target as HTMLButtonElement).textContent = `Mute Audio: ${this.muted ? 'ON' : 'OFF'}`;
      this.callbacks.onMuteToggle(this.muted);
    });
    this.root.querySelector('#btn-announce')!.addEventListener('click', (e) => {
      this.announcementsEnabled = !this.announcementsEnabled;
      (e.target as HTMLButtonElement).textContent = `Stop Announcements: ${this.announcementsEnabled ? 'ON' : 'OFF'}`;
      this.callbacks.onAnnouncementsToggle(this.announcementsEnabled);
    });
  }

  syncCameraSelect(mode: CameraMode): void {
    (this.root.querySelector('#sel-camera') as HTMLSelectElement).value = mode;
  }

  syncWeatherSelect(w: WeatherPreset): void {
    (this.root.querySelector('#sel-weather') as HTMLSelectElement).value = w;
  }

  setPaused(paused: boolean): void {
    this.pauseOverlay.classList.toggle('hidden', !paused);
  }

  setQualitySelect(q: GraphicsQuality): void {
    this.selectedQuality = q;
    (this.root.querySelector('#sel-quality') as HTMLSelectElement).value = q;
    this.root.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.quality === q));
  }

  update(t: HudTelemetry, bus: BusState, lights: TrafficLightState[]): void {
    this.pillBadge.textContent = t.routeCode;
    this.pillBadge.style.background = ROUTES[t.routeId].color;
    this.pillBadge.style.color = t.routeId.startsWith('50H') ? '#ffffff' : '#101418';
    this.gpsArrow.textContent = GPS_GLYPHS[t.gpsTurnHint];
    this.pillStopName.textContent = t.nextStopName;
    this.pillStopDist.textContent = t.routeCompleted ? 'DONE' : `${Math.round(t.nextStopDistanceM)} m`;
    this.pillStopCount.textContent = t.routeCompleted ? 'SHIFT COMPLETE' : `STOP ${t.stopIndex + 1}/${t.totalStops}`;
    this.pillProgressFill.style.width = `${t.totalStops > 0 ? Math.min(100, (t.stopIndex / t.totalStops) * 100) : 0}%`;

    const dSec = Math.round(t.scheduleDeltaSec);
    const sign = dSec > 0 ? '+' : dSec < 0 ? '-' : '';
    const abs = Math.abs(dSec);
    this.deltaVal.textContent = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
    this.deltaVal.className = 'v ' + (dSec > 35 ? 'bad' : dSec > 12 ? 'warn' : 'good');

    this.paxVal.textContent = `${t.passengers}/${t.capacity}`;
    this.comfortVal.textContent = `${Math.round(t.comfortScore)}%`;
    this.comfortVal.className = 'v ' + (t.comfortScore < 65 ? 'bad' : t.comfortScore < 82 ? 'warn' : 'good');
    this.scoreVal.textContent = String(t.totalScore);

    if (t.layoverRemainingSec > 0.2) {
      this.layoverChip.className = 'alert-chip layover visible';
      this.layoverChip.textContent = `DEPART ${Math.ceil(t.layoverRemainingSec)}s`;
    } else {
      this.layoverChip.className = 'alert-chip layover';
    }
    this.duracakChip.classList.toggle('visible', t.stopRequested);
    this.offRouteChip.classList.toggle('visible', t.offRoute);
    if (t.upcomingLight) {
      this.signalChip.className = `alert-chip visible signal-${t.upcomingLight.color}`;
      this.signalChip.textContent = `${t.upcomingLight.color.toUpperCase()} ${t.upcomingLight.remaining}s • ${t.upcomingLight.distance}m`;
    } else {
      this.signalChip.className = 'alert-chip';
    }

    if (t.announcementText) {
      this.announceBar.textContent = t.announcementText;
      this.announceBar.classList.add('visible');
    } else {
      this.announceBar.classList.remove('visible');
    }

    this.rainVignette.classList.toggle('active', t.weather === 'night_rain' && t.cameraMode === 'cockpit');
    this.bottomRight.classList.toggle('cockpit-compact', t.cameraMode === 'cockpit');
    this.speedNum.textContent = String(Math.round(Math.abs(t.speedKmh)));
    this.gearBox.textContent = t.gearMode === 'D' ? `D${Math.max(1, t.gear)}` : t.gearMode;
    this.airText.textContent = `${t.airPressureBar.toFixed(1)} bar`;
    this.airFill.style.width = `${Math.min(100, Math.max(0, ((t.airPressureBar - 5.5) / 3.2) * 100))}%`;

    this.lampL.className = 'lamp' + (t.signal === 'left' || t.signal === 'hazard' ? ' on-green' : '');
    this.lampR.className = 'lamp' + (t.signal === 'right' || t.signal === 'hazard' ? ' on-green' : '');
    this.lampD.className = 'lamp' + (t.doorsOpen ? ' on-red' : '');
    this.lampP.className = 'lamp' + (t.handbrake ? ' on-red' : '');
    this.lampK.className = 'lamp' + (t.kneeling ? ' on-amber' : '');
    this.lampH.className = 'lamp' + (t.headlights ? ' on-blue' : '');
    this.lampW.className = 'lamp' + (t.wipersOn ? ' on-amber' : '');

    if (t.stopBanner) {
      this.stopBanner.classList.add('visible');
      this.stopBannerText.textContent = t.stopBanner;
      this.fareLine.textContent = t.boarding?.lastFare ? `İSTANBULKART: ${t.boarding.lastFare}` : '';
      this.fareLine.className = 'fare-line' + (t.boarding && !t.boarding.lastFareOk ? ' warn' : '');
    } else {
      this.stopBanner.classList.remove('visible');
    }

    const sig = t.toasts.map((x) => x.id).join(',');
    if (sig !== this.lastToastSig) {
      this.lastToastSig = sig;
      this.toastStack.innerHTML = t.toasts
        .map((x) => `<div class="toast ${x.tone}"><span>${x.text}</span>${x.delta ? `<span class="delta">${x.delta}</span>` : ''}</div>`)
        .join('');
    }

    if (t.summary && !this.lastSummaryShown) {
      this.lastSummaryShown = true;
      this.pendingReturnRouteId = t.summary.returnRouteId;
      (this.root.querySelector('#summary-title') as HTMLElement).textContent = `Line ${t.summary.routeCode} Finished`;
      (this.root.querySelector('#summary-grade') as HTMLElement).textContent = t.summary.grade;
      this.summaryReturnBtn.style.display = this.pendingReturnRouteId ? 'block' : 'none';
      if (this.pendingReturnRouteId) {
        this.summaryReturnBtn.textContent = `Drive Return: ${ROUTES[this.pendingReturnRouteId].destination}`;
      }
      this.summaryStats.innerHTML = `
        <div class="summary-stat"><div class="k">Total Score</div><div class="v">${t.summary.score}</div></div>
        <div class="summary-stat"><div class="k">Stops Served</div><div class="v">${t.summary.stopsServed}/${t.summary.totalStops}</div></div>
        <div class="summary-stat"><div class="k">On Time</div><div class="v">${t.summary.onTimeStops}</div></div>
        <div class="summary-stat"><div class="k">Revenue</div><div class="v">${t.summary.revenue.toFixed(2)} TL</div></div>
        <div class="summary-stat"><div class="k">Comfort</div><div class="v">${t.summary.comfort}%</div></div>
        <div class="summary-stat"><div class="k">Discipline</div><div class="v">${t.summary.discipline}%</div></div>
      `;
      this.summaryOverlay.classList.remove('hidden');
    }

    this.drawMinimap(t, bus, lights);
  }

  /** Dynamic route-aware minimap auto-framing cleanly for both 50H and Bosphorus routes. */
  private drawMinimap(t: HudTelemetry, bus: BusState, lights: TrafficLightState[]): void {
    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;

    const routeSet = new Set(ROUTES[t.routeId].segments);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const segId of routeSet) {
      for (const f of this.network.getSegment(segId).samples) {
        if (f.position.x < minX) minX = f.position.x;
        if (f.position.x > maxX) maxX = f.position.x;
        if (f.position.z < minZ) minZ = f.position.z;
        if (f.position.z > maxZ) maxZ = f.position.z;
      }
    }
    const pad = 160;
    minX -= pad;
    maxX += pad;
    minZ -= pad;
    maxZ += pad;

    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const scale = Math.min(W / spanX, H / spanZ);
    const ox = (W - spanX * scale) * 0.5;
    const oz = (H - spanZ * scale) * 0.5;
    const toX = (wx: number) => ox + (wx - minX) * scale;
    const toY = (wz: number) => oz + (wz - minZ) * scale;

    ctx.fillStyle = '#182028';
    ctx.fillRect(0, 0, W, H);

    // Bosphorus Strait & Golden Horn backdrop
    ctx.fillStyle = '#0e3652';
    ctx.beginPath();
    ctx.moveTo(toX(270), toY(-1200));
    ctx.lineTo(toX(860), toY(-1200));
    ctx.lineTo(toX(880), toY(360));
    ctx.lineTo(toX(140), toY(360));
    ctx.lineTo(toX(100), toY(-100));
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(toX(-880), toY(15));
    ctx.lineTo(toX(150), toY(10));
    ctx.lineTo(toX(150), toY(195));
    ctx.lineTo(toX(-880), toY(195));
    ctx.closePath();
    ctx.fill();

    for (const seg of this.network.getAllSegments()) {
      const active = routeSet.has(seg.def.id);
      ctx.beginPath();
      seg.samples.forEach((f, idx) => {
        if (idx === 0) ctx.moveTo(toX(f.position.x), toY(f.position.z));
        else ctx.lineTo(toX(f.position.x), toY(f.position.z));
      });
      ctx.strokeStyle = active ? ROUTES[t.routeId].color : 'rgba(180,195,210,0.3)';
      ctx.lineWidth = active ? 3.4 : 1.4;
      ctx.stroke();
    }

    const nextStopId = ROUTES[t.routeId].stops[t.stopIndex];
    for (const stop of BUS_STOPS) {
      if (!stop.routes.includes(t.routeId)) continue;
      const f = this.network.sampleFrame(stop.segmentId, stop.s, 0);
      const isNext = stop.id === nextStopId;
      ctx.beginPath();
      ctx.arc(toX(f.position.x), toY(f.position.z), isNext ? 4.4 : 2.3, 0, Math.PI * 2);
      ctx.fillStyle = isNext ? '#ff4d4f' : '#ffffff';
      ctx.fill();
    }

    for (const tl of lights) {
      ctx.fillStyle = tl.color === 'red' ? '#ef4444' : tl.color === 'yellow' ? '#facc15' : '#22c55e';
      ctx.fillRect(toX(tl.worldPos.x) - 1.5, toY(tl.worldPos.z) - 1.5, 3, 3);
    }

    ctx.save();
    ctx.translate(toX(bus.position.x), toY(bus.position.z));
    ctx.rotate(-bus.yaw + Math.PI);
    ctx.fillStyle = bus.livery === 'red_iett' ? '#e63946' : '#f4be17';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
