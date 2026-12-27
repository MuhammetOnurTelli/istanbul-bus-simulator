import type { BusState, WeatherPreset } from '../types';

/**
 * Pure Web Audio API procedural sound synthesizer for an Istanbul municipal bus:
 * diesel idle/revving, turbo spool, air-brake release hiss, pneumatic door chime,
 * Istanbulkart beep, DURACAK stop bell, turn-signal relay click, dual-tone air horn,
 * collision thud, wiper swoosh, rain/wet-tire ambience, and distant Bosphorus ferry horn.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private shotBus: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private readonly levels = { engine: 1, sfx: 1, voice: 1 };
  private noiseBuffer: AudioBuffer | null = null;

  private initialized = false;
  private volume = 0.65;
  private muted = false;
  private announcementsEnabled = true;
  private lastBlinkStep = -1;
  private lastWiperHalf = -1;
  private ferryHornTimer = 20;

  init(): void {
    if (this.initialized) {
      this.resume();
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master limiter/compressor prevents distortion when horn + engine + chimes overlap
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -12;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 8;
    // Soft ceiling after the compressor: linear up to 0.8, never reaches full scale
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 1024 - 1;
      const a = Math.abs(x);
      return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19));
    });
    this.compressor.connect(ceiling);
    ceiling.connect(ctx.destination);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.compressor);
    const bus = (level: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = level;
      g.connect(to);
      return g;
    };
    this.engineBus = bus(this.levels.engine, this.masterGain);
    this.sfxBus = bus(this.levels.sfx, this.masterGain);
    this.voiceBus = bus(this.levels.voice, this.masterGain);
    this.shotBus = bus(1, this.sfxBus);

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.engineBus!);

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 38;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 76;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineOsc1.start();
    this.engineOsc2.start();

    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 620;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineBus!);
    this.turboOsc.start();

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.6;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.sfxBus!);
    rainSrc.start();

    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    this.hornGain.connect(this.sfxBus!);
    this.hornOsc1 = ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc1.frequency.value = 185;
    this.hornOsc2 = ctx.createOscillator();
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc2.frequency.value = 233;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 780;
    this.hornOsc1.connect(hornFilter);
    this.hornOsc2.connect(hornFilter);
    hornFilter.connect(this.hornGain);
    // Tyre roar: looped noise whose level follows road speed
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = this.noiseBuffer;
    tireSrc.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'lowpass';
    tireFilter.frequency.value = 420;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    tireSrc.connect(tireFilter).connect(this.tireGain).connect(this.sfxBus);
    tireSrc.start();

    this.hornOsc1.start();
    this.hornOsc2.start();

    this.initialized = true;
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  resetTransient(): void {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.hornGain?.gain.setTargetAtTime(0, now, 0.02);
    this.lastBlinkStep = -1;
    this.lastWiperHalf = -1;
    // Drop every scheduled chime and hiss from the previous shift
    this.shotBus?.disconnect();
    this.shotBus = this.ctx.createGain();
    this.shotBus.connect(this.sfxBus!);
    for (const g of [this.engineGain, this.turboGain, this.rainGain, this.tireGain]) {
      g?.gain.cancelScheduledValues(now);
      g?.gain.setValueAtTime(0, now);
    }
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && !this.muted) this.masterGain.gain.value = this.volume;
  }

  setChannelVolume(channel: 'engine' | 'sfx' | 'voice', v: number): void {
    this.levels[channel] = Math.max(0, Math.min(1, v));
    const node = { engine: this.engineBus, sfx: this.sfxBus, voice: this.voiceBus }[channel];
    if (node && this.ctx) node.gain.setTargetAtTime(this.levels[channel], this.ctx.currentTime, 0.02);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain) this.masterGain.gain.value = m ? 0 : this.volume;
    if (m && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  setAnnouncementsEnabled(enabled: boolean): void {
    this.announcementsEnabled = enabled;
    if (!enabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  update(dt: number, elapsed: number, bus: BusState, weather: WeatherPreset, active: boolean): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.1);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.1);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.1);
      this.hornGain?.gain.setTargetAtTime(0, now, 0.05);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    this.tireGain?.gain.setTargetAtTime(Math.min(0.07, Math.abs(bus.speed) * 0.0045), now, 0.15);

    const rpmRatio = (bus.rpm - 650) / 1700;
    const baseFreq = 36 + rpmRatio * 68;
    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(160 + rpmRatio * 420 + bus.throttlePedal * 220, now, 0.08);
    this.engineGain?.gain.setTargetAtTime(0.06 + bus.throttlePedal * 0.08 + rpmRatio * 0.04, now, 0.08);

    this.turboOsc?.frequency.setTargetAtTime(640 + rpmRatio * 1450, now, 0.12);
    this.turboGain?.gain.setTargetAtTime(bus.throttlePedal * rpmRatio * 0.014, now, 0.12);

    this.hornGain?.gain.setTargetAtTime(bus.hornActive ? 0.16 : 0, now, 0.03);

    const speedNoise = Math.min(0.04, Math.abs(bus.speedKmh) * 0.0005);
    const rainLevel = weather === 'night_rain' ? 0.072 : weather === 'fog' ? 0.022 : 0.009;
    this.rainGain?.gain.setTargetAtTime(rainLevel + speedNoise, now, 0.25);

    if (bus.signal !== 'off') {
      const step = Math.floor(elapsed * 3.1);
      if (step !== this.lastBlinkStep) {
        this.lastBlinkStep = step;
        this.playClick(step % 2 === 0 ? 1150 : 920);
      }
    }

    if (bus.wipersOn) {
      const half = Math.floor(bus.wiperPhase / Math.PI);
      if (half !== this.lastWiperHalf) {
        this.lastWiperHalf = half;
        this.playNoiseBurst(0.14, 520, 0.032);
      }
    }

    this.ferryHornTimer -= dt;
    if (this.ferryHornTimer <= 0) {
      this.ferryHornTimer = 28 + Math.random() * 22;
      this.playFerryHorn();
    }
  }

  playAirBrakeHiss(intensity = 0.7): void {
    this.playNoiseBurst(0.4, 2400, 0.1 * intensity);
  }

  playKneelHiss(): void {
    this.playNoiseBurst(0.55, 1600, 0.065);
  }

  playDoorClosingWarning(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.17;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 940;
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(this.shotBus!);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  playInsufficientBalanceTone(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq] of [[0, 420], [0.18, 310]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1100;
      g.gain.setValueAtTime(0.055, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(f);
      f.connect(g);
      g.connect(this.shotBus!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    }
  }

  announceStop(text: string, arriving: boolean): void {
    if (this.muted) return;
    if (!this.announcementsEnabled || this.muted) return;
    this.playAnnouncementChime();
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'tr-TR';
      utter.rate = arriving ? 0.96 : 1.0;
      utter.volume = Math.min(1, this.volume * this.levels.voice);
      const voices = window.speechSynthesis.getVoices();
      const trVoice = voices.find((v) => v.lang.toLowerCase().startsWith('tr'));
      if (trVoice) utter.voice = trVoice;
      window.speechSynthesis.speak(utter);
    } catch {
      // Gracefully fall back to synthesized chime only
    }
  }

  playAnnouncementChime(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq] of [[0, 659], [0.16, 880]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.05, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.35);
      osc.connect(g);
      g.connect(this.voiceBus!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.36);
    }
  }

  playCollisionThud(speedMs: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.22, 0.06 + speedMs * 0.015), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.shotBus!);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playDoorSound(opening: boolean): void {
    this.playNoiseBurst(0.55, opening ? 1900 : 1450, 0.085);
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opening ? 660 : 520, now);
    osc.frequency.setValueAtTime(opening ? 880 : 410, now + 0.12);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.shotBus!);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playStopRequestBell(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.18;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 0 ? 1180 : 880;
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.shotBus!);
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  playIstanbulkartBeep(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1880;
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.shotBus!);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playClick(freq: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.032, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    osc.connect(g);
    g.connect(this.shotBus!);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  private playFerryHorn(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 110;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.026, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
    osc.connect(f);
    f.connect(g);
    g.connect(this.shotBus!);
    osc.start(now);
    osc.stop(now + 1.9);
  }

  private playNoiseBurst(duration: number, freq: number, gainPeak: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.shotBus!);
    src.start(now);
    src.stop(now + duration + 0.02);
  }
}
