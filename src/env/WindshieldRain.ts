/**
 * Interactive Cockpit Windshield Rain & Wiper Arc Clearing System (Canvas2D).
 * Renders translucent droplets with specular highlights, cool perimeter condensation,
 * and clears droplets physically along the swept arcs synchronized to `wiperPhase`.
 */
interface Drop {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  r: number; // px radius
  vy: number; // normalized fall speed
  alpha: number;
  streak: number;
}

export class WindshieldRain {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly drops: Drop[] = [];
  private readonly maxDrops = 210;
  private width = 1280;
  private height = 720;
  private visible = false;
  private prevSweep = 0;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'windshield-rain-canvas';
    this.canvas.style.position = 'fixed';
    this.canvas.style.inset = '0';
    this.canvas.style.width = '100vw';
    this.canvas.style.height = '100vh';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.zIndex = '5';
    this.canvas.style.opacity = '0';
    this.canvas.style.transition = 'opacity 0.25s ease';
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', () => this.resize());

    for (let i = 0; i < this.maxDrops; i++) {
      this.drops.push(this.spawnDrop(Math.random()));
    }
  }

  private resize(): void {
    // Half-res canvas keeps droplets silky-smooth while staying featherlight on CPU/GPU
    this.width = Math.max(320, Math.floor(window.innerWidth * 0.65));
    this.height = Math.max(200, Math.floor(window.innerHeight * 0.65));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
  }

  private spawnDrop(y = 0): Drop {
    const big = Math.random() < 0.22;
    return {
      x: Math.random(),
      y,
      r: big ? 2.6 + Math.random() * 2.2 : 1.0 + Math.random() * 1.4,
      vy: big ? 0.045 + Math.random() * 0.06 : 0.008 + Math.random() * 0.015,
      alpha: big ? 0.55 + Math.random() * 0.28 : 0.28 + Math.random() * 0.28,
      streak: big ? 6 + Math.random() * 10 : 0,
    };
  }

  private isClearedByWiper(nx: number, ny: number, fromAngle: number, toAngle: number, bladeLenNorm: number): boolean {
    // Twin pivots located at bottom of windshield matching BusModel.ts wipers
    for (const px of [0.28, 0.72]) {
      const py = 0.94;
      const dx = nx - px;
      const dy = (ny - py) * (this.height / this.width);
      const dist = Math.hypot(dx, dy);
      if (dist > 0.04 && dist < bladeLenNorm) {
        const dropAng = Math.atan2(dx, -dy);
        // Test the whole arc travelled this frame, so fast sweeps leave no gaps
        if (dropAng > Math.min(fromAngle, toAngle) - 0.05 && dropAng < Math.max(fromAngle, toAngle) + 0.05) return true;
      }
    }
    return false;
  }

  update(dt: number, active: boolean, wiperPhase: number, wipersOn: boolean, speedKmh: number): void {
    if (!active) {
      if (this.visible) {
        this.visible = false;
        this.canvas.style.opacity = '0';
      }
      return;
    }
    if (!this.visible) {
      this.visible = true;
      this.canvas.style.opacity = '1';
    }

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.clearRect(0, 0, W, H);

    // Subtle cool edge condensation/fogging around windshield frame
    const fogGrad = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.34, W * 0.5, H * 0.5, Math.max(W, H) * 0.62);
    fogGrad.addColorStop(0, 'rgba(180,210,235,0)');
    fogGrad.addColorStop(1, 'rgba(145,178,208,0.22)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 0, W, H);

    // Current twin wiper sweep angle synchronized to BusPhysics.wiperPhase
    const sweep = Math.sin(wiperPhase) * 0.88;
    const bladeLenNorm = 0.36;
    const windFactor = 1 + Math.min(1.6, Math.abs(speedKmh) * 0.025);

    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.y += d.vy * dt * windFactor;
      if (d.y > 1.02) {
        this.drops[i] = this.spawnDrop(-0.02);
        continue;
      }

      if (wipersOn && this.isClearedByWiper(d.x, d.y, this.prevSweep, sweep, bladeLenNorm)) {
        // Blade removes the drop; a fresh full-strength one lands somewhere on the glass
        this.drops[i] = this.spawnDrop(Math.random());
        continue;
      }

      const x = d.x * W;
      const y = d.y * H;

      if (d.streak > 0) {
        ctx.strokeStyle = `rgba(195,222,245,${d.alpha * 0.38})`;
        ctx.lineWidth = Math.max(1, d.r * 0.6);
        ctx.beginPath();
        ctx.moveTo(x, y - d.streak);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      ctx.fillStyle = `rgba(180,214,242,${d.alpha * 0.55})`;
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fill();

      // Tiny specular highlight dot inside droplet
      if (d.r > 1.8) {
        ctx.fillStyle = `rgba(255,255,255,${d.alpha * 0.85})`;
        ctx.beginPath();
        ctx.arc(x - d.r * 0.3, y - d.r * 0.3, d.r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    this.prevSweep = sweep;

    // Subtle dry swept-arc trace tint while wipers run
    if (wipersOn) {
      ctx.strokeStyle = 'rgba(220,238,255,0.06)';
      ctx.lineWidth = 3;
      for (const px of [0.28, 0.72]) {
        const bx = px * W;
        const by = 0.94 * H;
        const len = bladeLenNorm * W;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.sin(sweep) * len, by - Math.cos(sweep) * len);
        ctx.stroke();
      }
    }
  }
}
