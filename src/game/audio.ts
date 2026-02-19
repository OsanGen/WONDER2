export type VoiceDelivery = 'WHISPER' | 'PHONE_VOICE' | 'ROOM_VOICE';
type ThreatCueDirection = 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export interface AudioTargetInput {
  profileHz: number;
  profileGain: number;
  tension: number;
  isChase: boolean;
  corridorPressure?: number;
  rush?: number;
  routeChain?: number;
  overdrive?: number;
  telegraphPanic?: number;
  telegraphCommit?: number;
}

export interface AudioTargets {
  targetFreq: number;
  targetGain: number;
  pulse: number;
}

export function resolveAudioTargets(input: AudioTargetInput): AudioTargets {
  const pressure = Math.max(0, input.corridorPressure ?? 0);
  const rushBoost = Math.max(0, input.rush ?? 0);
  const chainRelief = Math.max(0, input.routeChain ?? 0);
  const overdriveBoost = Math.max(0, input.overdrive ?? 0);
  const panicBoost = Math.max(0, input.telegraphPanic ?? 0);
  const commitRelief = Math.max(0, input.telegraphCommit ?? 0);
  const targetFreq =
    input.profileHz +
    input.tension * 18 +
    pressure * 6 +
    rushBoost * 4 +
    overdriveBoost * 8 +
    panicBoost * 5 -
    commitRelief * 3 -
    chainRelief * 4;
  const targetGain =
    input.profileGain *
    (0.8 +
      input.tension * 1.5 +
      pressure * 0.45 +
      rushBoost * 0.25 +
      overdriveBoost * 0.4 +
      panicBoost * 0.35 -
      commitRelief * 0.18 -
      chainRelief * 0.2);
  const pulseBase = input.isChase ? 0.05 + input.tension * 0.08 : Math.max(0, input.tension - 0.72) * 0.04;
  const pulse = Math.max(
    0,
    pulseBase +
      pressure * 0.03 +
      rushBoost * 0.015 +
      overdriveBoost * 0.025 +
      panicBoost * 0.02 -
      commitRelief * 0.01 -
      chainRelief * 0.012
  );

  return {
    targetFreq,
    targetGain,
    pulse
  };
}

export class AudioDirector {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private globalGain: GainNode | null = null;
  private drone: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private pulseGain: GainNode | null = null;
  private profileHz = 52;
  private profileGain = 0.016;
  private readonly backgroundTrackUrl: string;
  private readonly backgroundTrackVolume: number;
  private isMuted = false;
  private backgroundTrack: HTMLAudioElement | null = null;
  private didStartBackgroundTrack = false;

  constructor(backgroundTrackUrl = '', backgroundTrackVolume = 0.24) {
    this.backgroundTrackUrl = backgroundTrackUrl;
    this.backgroundTrackVolume = clamp01(backgroundTrackVolume);
  }

  private panForDirection(direction: ThreatCueDirection): number {
    if (direction === 'LEFT') {
      return -0.84;
    }
    if (direction === 'RIGHT') {
      return 0.84;
    }
    if (direction === 'REAR') {
      return -0.12;
    }
    return 0;
  }

  arm(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.startBackgroundTrack();
      return;
    }

    const ctx = new AudioContext();
    const globalGain = ctx.createGain();
    globalGain.gain.value = this.isMuted ? 0 : 1;
    globalGain.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(globalGain);

    const drone = ctx.createOscillator();
    drone.type = 'triangle';
    drone.frequency.value = this.profileHz;

    const droneGain = ctx.createGain();
    droneGain.gain.value = this.profileGain;

    const pulseGain = ctx.createGain();
    pulseGain.gain.value = 0;

    const pulseOsc = ctx.createOscillator();
    pulseOsc.type = 'sine';
    pulseOsc.frequency.value = 90;

    drone.connect(droneGain).connect(master);
    pulseOsc.connect(pulseGain).connect(master);

    drone.start();
    pulseOsc.start();

    this.ctx = ctx;
    this.master = master;
    this.globalGain = globalGain;
    this.drone = drone;
    this.droneGain = droneGain;
    this.pulseGain = pulseGain;

    this.startBackgroundTrack();
  }

  private startBackgroundTrack(): void {
    if (this.didStartBackgroundTrack || !this.backgroundTrackUrl) {
      return;
    }

    this.didStartBackgroundTrack = true;

    const background = new Audio(this.backgroundTrackUrl);
    background.loop = true;
    background.preload = 'auto';
    background.volume = this.isMuted ? 0 : this.backgroundTrackVolume;
    background.muted = this.isMuted;

    this.backgroundTrack = background;

    void background.play().catch(() => {
      // Autoplay restrictions may block playback until a gesture is fully established.
      // The soundtrack is cosmetic; keep running if/when playback later becomes permitted.
    });
  }

  setMuted(muted: boolean): void {
    const next = !!muted;
    if (this.isMuted === next) {
      return;
    }

    this.isMuted = next;

    if (this.globalGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.globalGain.gain.cancelScheduledValues(now);
      this.globalGain.gain.setValueAtTime(next ? 0 : 1, now);
    }

    if (!this.backgroundTrack) {
      return;
    }
    this.backgroundTrack.volume = next ? 0 : this.backgroundTrackVolume;
    this.backgroundTrack.muted = next;
  }

  isMutedEnabled(): boolean {
    return this.isMuted;
  }

  public restartBackgroundTrack(): void {
    if (!this.backgroundTrackUrl) {
      return;
    }

    if (!this.backgroundTrack) {
      this.didStartBackgroundTrack = false;
      this.startBackgroundTrack();
      return;
    }

    if (!this.backgroundTrack.paused) {
      return;
    }

    void this.backgroundTrack.play().catch(() => {
      // Ignore autoplay/permission errors.
    });
  }

  setProfile(profile: { droneHz: number; gain: number }): void {
    this.profileHz = profile.droneHz;
    this.profileGain = profile.gain;
    if (!this.ctx || !this.drone || !this.droneGain) {
      return;
    }
    this.drone.frequency.setTargetAtTime(this.profileHz, this.ctx.currentTime, 0.3);
    this.droneGain.gain.setTargetAtTime(this.profileGain, this.ctx.currentTime, 0.3);
  }

  update(
    tension: number,
    isChase: boolean,
    corridorPressure = 0,
    rush = 0,
    routeChain = 0,
    overdrive = 0,
    telegraphPanic = 0,
    telegraphCommit = 0
  ): void {
    if (!this.ctx || !this.drone || !this.droneGain || !this.pulseGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const targets = resolveAudioTargets({
      profileHz: this.profileHz,
      profileGain: this.profileGain,
      tension,
      isChase,
      corridorPressure,
      rush,
      routeChain,
      overdrive,
      telegraphPanic,
      telegraphCommit
    });

    this.drone.frequency.setTargetAtTime(targets.targetFreq, now, 0.2);
    this.droneGain.gain.setTargetAtTime(targets.targetGain, now, 0.2);
    this.pulseGain.gain.setTargetAtTime(targets.pulse, now, 0.1);
  }

  silenceDrop(ms: number): void {
    if (!this.ctx || !this.master) {
      return;
    }
    const now = this.ctx.currentTime;
    const end = now + ms / 1000;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0.001, now + 0.08);
    this.master.gain.linearRampToValueAtTime(0.6, end + 0.08);
  }

  playDialogue(delivery: VoiceDelivery): void {
    if (!this.ctx || !this.master) {
      return;
    }

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    if (delivery === 'WHISPER') {
      osc.type = 'sawtooth';
      osc.frequency.value = 180;
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      gain.gain.value = 0.01;
    } else if (delivery === 'PHONE_VOICE') {
      osc.type = 'square';
      osc.frequency.value = 240;
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      gain.gain.value = 0.015;
    } else {
      osc.type = 'triangle';
      osc.frequency.value = 130;
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      gain.gain.value = 0.02;
    }

    osc.connect(filter).connect(gain).connect(this.master);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  pulseShock(): void {
    if (!this.ctx || !this.master) {
      return;
    }
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(0.8, now);
    this.master.gain.exponentialRampToValueAtTime(0.2, now + 0.2);
    this.master.gain.linearRampToValueAtTime(0.6, now + 0.6);
  }

  playThreatCue(direction: ThreatCueDirection, intensity = 0.56): void {
    if (!this.ctx || !this.master) {
      return;
    }

    const now = this.ctx.currentTime;
    const strength = clamp01(intensity);
    const tone = this.ctx.createOscillator();
    tone.type = direction === 'REAR' ? 'square' : 'triangle';
    tone.frequency.value = direction === 'REAR' ? 116 : direction === 'FRONT' ? 172 : 196;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = direction === 'REAR' ? 760 : 1280;
    filter.Q.value = 4;

    const gain = this.ctx.createGain();
    const peak = 0.004 + strength * 0.024;
    const duration = 0.18 + strength * 0.08;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const panNode = this.ctx.createStereoPanner();
    const pan = this.panForDirection(direction);
    panNode.pan.setValueAtTime(pan, now);

    tone.connect(filter).connect(gain).connect(panNode).connect(this.master);
    tone.start(now);
    tone.stop(now + duration + 0.02);

    if (direction === 'REAR') {
      const rearSnap = this.ctx.createOscillator();
      const rearFilter = this.ctx.createBiquadFilter();
      const rearGain = this.ctx.createGain();
      const rearPan = this.ctx.createStereoPanner();
      rearSnap.type = 'triangle';
      rearSnap.frequency.value = 146;
      rearFilter.type = 'highpass';
      rearFilter.frequency.value = 520;
      rearGain.gain.setValueAtTime(0.0001, now + 0.05);
      rearGain.gain.exponentialRampToValueAtTime(0.002 + strength * 0.012, now + 0.085);
      rearGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      rearPan.pan.setValueAtTime(0.16, now + 0.05);
      rearSnap.connect(rearFilter).connect(rearGain).connect(rearPan).connect(this.master);
      rearSnap.start(now + 0.05);
      rearSnap.stop(now + 0.19);
    }
  }

  playPanicTick(intensity = 0.5, direction: ThreatCueDirection = 'FRONT'): void {
    if (!this.ctx || !this.master) {
      return;
    }

    const now = this.ctx.currentTime;
    const strength = clamp01(intensity);

    const osc = this.ctx.createOscillator();
    osc.type = strength > 0.66 ? 'square' : 'triangle';
    osc.frequency.value = 148 + strength * 104;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 880 + strength * 520;
    filter.Q.value = 5.2;

    const gain = this.ctx.createGain();
    const peak = 0.001 + strength * 0.008;
    const duration = 0.06 + strength * 0.05;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const panNode = this.ctx.createStereoPanner();
    panNode.pan.setValueAtTime(this.panForDirection(direction), now);

    osc.connect(filter).connect(gain).connect(panNode).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  dispose(): void {
    if (!this.ctx) {
      this.stopBackgroundTrack();
      return;
    }
    try {
      this.drone?.stop();
    } catch {
      // Ignore if already stopped.
    }
    this.drone = null;
    this.droneGain = null;
    this.pulseGain = null;
    this.master = null;
    this.globalGain = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.stopBackgroundTrack();
    void ctx.close();
  }

  private stopBackgroundTrack(): void {
    if (!this.backgroundTrack) {
      return;
    }
    this.backgroundTrack.pause();
    this.backgroundTrack.currentTime = 0;
    this.backgroundTrack.src = '';
    this.backgroundTrack.load();
    this.backgroundTrack = null;
    this.didStartBackgroundTrack = false;
  }
}
