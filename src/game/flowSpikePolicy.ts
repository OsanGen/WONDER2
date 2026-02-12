import type { GamePhase } from './types';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export interface RetreatSpikeGateInput {
  phase: GamePhase;
  nowSec: number;
  noiseSignalUntilSec: number;
  panicFunnelSec: number;
  surgeSec: number;
  retreatDebtSec: number;
  retreatSpikeThreshold: number;
  lastRetreatSpikeAtSec: number;
  retreatSpikeCooldownSec: number;
}

export type FlowLane = 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR';

export interface PressureLaneSelectionInput {
  pressureScalar: number;
  dreadActive: boolean;
  previousLane: FlowLane | null;
  randomRoll: number;
}

export function selectPressureLane(input: PressureLaneSelectionInput): FlowLane {
  const candidates: Array<{ lane: FlowLane; weight: number }> = [
    { lane: 'LEFT', weight: 1 + input.pressureScalar * 0.9 },
    { lane: 'RIGHT', weight: 1 + input.pressureScalar * 0.9 },
    { lane: 'FRONT', weight: 0.8 + input.pressureScalar * 0.5 },
    { lane: 'REAR', weight: input.dreadActive ? 0.46 : 0.18 }
  ];

  if (input.previousLane) {
    for (const candidate of candidates) {
      if (candidate.lane === input.previousLane) {
        candidate.weight *= 0.72;
      }
    }
  }

  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0);
  const roll = clamp01(input.randomRoll) * total;
  let cursor = roll;
  for (const candidate of candidates) {
    cursor -= candidate.weight;
    if (cursor <= 0) {
      return candidate.lane;
    }
  }

  return candidates[candidates.length - 1]?.lane ?? 'LEFT';
}

export interface SurgeLaneSelectionInput {
  previousLane: FlowLane | null;
  chooseSideRoll: number;
  sideLaneRoll: number;
}

export function selectSurgeLane(input: SurgeLaneSelectionInput): FlowLane {
  if (input.previousLane === 'LEFT' || input.previousLane === 'RIGHT' || input.previousLane === 'FRONT') {
    return input.previousLane;
  }
  if (clamp01(input.chooseSideRoll) < 0.5) {
    return clamp01(input.sideLaneRoll) < 0.5 ? 'LEFT' : 'RIGHT';
  }
  return 'FRONT';
}

export interface NoiseLaneSelectionInput {
  previousLane: FlowLane | null;
  frontDeflectRoll: number;
  sideLaneRoll: number;
}

export function selectNoiseLane(input: NoiseLaneSelectionInput): FlowLane {
  if (input.previousLane === 'LEFT' || input.previousLane === 'RIGHT') {
    return input.previousLane;
  }
  if (input.previousLane === 'FRONT' && clamp01(input.frontDeflectRoll) < 0.55) {
    return clamp01(input.sideLaneRoll) < 0.5 ? 'LEFT' : 'RIGHT';
  }
  return 'REAR';
}

export function canTriggerRetreatSpike(input: RetreatSpikeGateInput): boolean {
  if (input.phase !== 'CONNECTOR') {
    return false;
  }
  if (input.nowSec < input.noiseSignalUntilSec) {
    return false;
  }
  if (input.panicFunnelSec > 0.05 || input.surgeSec > 0.05) {
    return false;
  }
  if (input.retreatDebtSec < input.retreatSpikeThreshold) {
    return false;
  }
  return input.nowSec - input.lastRetreatSpikeAtSec >= input.retreatSpikeCooldownSec;
}

export interface PanicFunnelGateInput {
  phase: GamePhase;
  nowSec: number;
  lastPanicFunnelAtSec: number;
  funnelCooldownSec: number;
  surgeSec: number;
  retreatSignalUntilSec: number;
  huntSignalUntilSec: number;
  noiseSignalUntilSec: number;
  hasQueuedThreat: boolean;
  gauntletShotsRemaining: number;
  corridorPressureSec: number;
  funnelPressureThreshold: number;
  noProgressSec: number;
}

export interface PressureGateResult {
  ready: boolean;
  pressureScalar: number;
}

export function resolvePanicFunnelGate(input: PanicFunnelGateInput): PressureGateResult {
  if (input.phase !== 'CONNECTOR') {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.nowSec - input.lastPanicFunnelAtSec < input.funnelCooldownSec) {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.surgeSec > 0.05) {
    return { ready: false, pressureScalar: 0 };
  }
  if (
    input.nowSec < input.retreatSignalUntilSec ||
    input.nowSec < input.huntSignalUntilSec ||
    input.nowSec < input.noiseSignalUntilSec
  ) {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.hasQueuedThreat || input.gauntletShotsRemaining > 0) {
    return { ready: false, pressureScalar: 0 };
  }

  const pressureScalar = clamp01(
    (input.corridorPressureSec - input.funnelPressureThreshold) / Math.max(0.5, 5 - input.funnelPressureThreshold)
  );
  if (pressureScalar <= 0) {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.noProgressSec < 2.8) {
    return { ready: false, pressureScalar: 0 };
  }
  return { ready: true, pressureScalar };
}

export interface SurgeGateInput {
  phase: GamePhase;
  nowSec: number;
  lastSurgeAtSec: number;
  surgeCooldownSec: number;
  panicFunnelSec: number;
  huntSignalUntilSec: number;
  retreatSignalUntilSec: number;
  panicFunnelSignalUntilSec: number;
  noiseSignalUntilSec: number;
  hasQueuedThreat: boolean;
  gauntletShotsRemaining: number;
  corridorPressureSec: number;
  surgePressureThreshold: number;
  noProgressSec: number;
}

export function resolveSurgeGate(input: SurgeGateInput): PressureGateResult {
  if (input.phase !== 'CONNECTOR') {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.nowSec - input.lastSurgeAtSec < input.surgeCooldownSec) {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.panicFunnelSec > 0.05) {
    return { ready: false, pressureScalar: 0 };
  }
  if (
    input.nowSec < input.huntSignalUntilSec ||
    input.nowSec < input.retreatSignalUntilSec ||
    input.nowSec < input.panicFunnelSignalUntilSec ||
    input.nowSec < input.noiseSignalUntilSec
  ) {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.hasQueuedThreat || input.gauntletShotsRemaining > 0) {
    return { ready: false, pressureScalar: 0 };
  }

  const pressureScalar = clamp01(
    (input.corridorPressureSec - input.surgePressureThreshold) / Math.max(0.5, 5 - input.surgePressureThreshold)
  );
  if (pressureScalar <= 0) {
    return { ready: false, pressureScalar: 0 };
  }
  if (input.noProgressSec < 2.2) {
    return { ready: false, pressureScalar: 0 };
  }
  return { ready: true, pressureScalar };
}

export interface NoiseSpikeGateInput {
  phase: GamePhase;
  nowSec: number;
  noiseDebtSec: number;
  noiseSpikeThreshold: number;
  lastNoiseSpikeAtSec: number;
  noiseSpikeCooldownSec: number;
  huntSignalUntilSec: number;
  retreatSignalUntilSec: number;
  panicFunnelSignalUntilSec: number;
  surgeSignalUntilSec: number;
  hasQueuedThreat: boolean;
  gauntletShotsRemaining: number;
  panicFunnelSec: number;
  surgeSec: number;
}

export function canTriggerNoiseSpike(input: NoiseSpikeGateInput): boolean {
  if (input.phase !== 'CONNECTOR') {
    return false;
  }
  if (input.noiseDebtSec < input.noiseSpikeThreshold) {
    return false;
  }
  if (input.nowSec - input.lastNoiseSpikeAtSec < input.noiseSpikeCooldownSec) {
    return false;
  }
  if (
    input.nowSec < input.huntSignalUntilSec ||
    input.nowSec < input.retreatSignalUntilSec ||
    input.nowSec < input.panicFunnelSignalUntilSec ||
    input.nowSec < input.surgeSignalUntilSec
  ) {
    return false;
  }
  if (input.hasQueuedThreat || input.gauntletShotsRemaining > 0) {
    return false;
  }
  if (input.panicFunnelSec > 0.05 || input.surgeSec > 0.05) {
    return false;
  }
  return true;
}
