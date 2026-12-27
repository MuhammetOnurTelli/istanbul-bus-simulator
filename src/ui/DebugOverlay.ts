import type { DebugStats } from '../types';

export class DebugOverlay {
  private readonly el: HTMLElement;
  visible = false;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'debug-overlay';
    this.el.id = 'debug-overlay';
    container.appendChild(this.el);
  }

  toggle(): boolean {
    this.visible = !this.visible;
    this.el.classList.toggle('visible', this.visible);
    return this.visible;
  }

  update(s: DebugStats): void {
    if (!this.visible) return;
    this.el.innerHTML = `
      <div class="debug-title">Telemetry • WebGL2</div>
      <div class="debug-row"><span>FPS / Frame</span><span>${s.fps.toFixed(0)} fps (${s.frameMs.toFixed(1)} ms)</span></div>
      <div class="debug-row"><span>Peak Frame</span><span>${s.frameMsMax.toFixed(1)} ms</span></div>
      <div class="debug-row"><span>Physics Step</span><span>${s.physicsMs.toFixed(2)} ms</span></div>
      <div class="debug-row"><span>Draw Calls</span><span>${s.drawCalls}</span></div>
      <div class="debug-row"><span>Triangles</span><span>${s.triangles.toLocaleString()}</span></div>
      <div class="debug-row"><span>Geoms / Tex</span><span>${s.geometries} / ${s.textures}</span></div>
      <div class="debug-row"><span>Active AI</span><span>${s.activeAi}</span></div>
      <div class="debug-row"><span>Stuck AI</span><span style="color:${s.stuckAi > 0 ? '#f87171' : '#4ade80'}">${s.stuckAi}</span></div>
      <div class="debug-row"><span>Pedestrians</span><span>${s.pedestrians}</span></div>
      <div class="debug-row"><span>Segment</span><span>${s.segmentId}</span></div>
      <div class="debug-row"><span>s / lat / slope</span><span>${s.segmentS.toFixed(0)}m / ${s.lateralOffset.toFixed(1)}m / ${s.slopePct.toFixed(1)}%</span></div>
      <div class="debug-row"><span>Speed / Gear</span><span>${s.speedKmh.toFixed(1)} km/h • ${s.gear}</span></div>
      <div class="debug-row"><span>Hitch Angle</span><span>${s.hitchAngleDeg.toFixed(1)}°</span></div>
      <div class="debug-row"><span>Camera</span><span>${s.cameraMode}</span></div>
    `;
  }
}
