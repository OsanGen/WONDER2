import type { GamePhase, ThreatProfileId } from './types';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

export type ThreatIntentLane = 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR';

export interface ThreatQueueGateInput {
  hasQueuedThreat: boolean;
  activeThreatCount: number;
  maxActiveThreats: number;
}

export function canQueueThreatSpawn(input: ThreatQueueGateInput): boolean {
  return !input.hasQueuedThreat && input.activeThreatCount < input.maxActiveThreats;
}

export interface PressureBreachGateInput extends ThreatQueueGateInput {
  phase: GamePhase;
  corridorPressureSec: number;
  nowSec: number;
  lastThreatSpawnAtSec: number;
  cadenceFloorSec: number;
}

export function canStartPressureBreach(input: PressureBreachGateInput): boolean {
  if (input.phase !== 'CONNECTOR') {
    return false;
  }
  if (input.corridorPressureSec < 3.05) {
    return false;
  }
  if (!canQueueThreatSpawn(input)) {
    return false;
  }
  return input.nowSec - input.lastThreatSpawnAtSec >= input.cadenceFloorSec;
}

export interface PressureBreachChanceInput {
  corridorPressureSec: number;
  dreadWindowSec: number;
  intensity: number;
}

export function resolvePressureBreachChance(input: PressureBreachChanceInput): number {
  const pressureScalar = clamp01((input.corridorPressureSec - 3.05) / 2.1);
  const dreadScalar = clamp01(input.dreadWindowSec / 3.8);
  return Math.min(0.9, 0.18 + pressureScalar * 0.42 + clamp01(input.intensity) * 0.22 + dreadScalar * 0.2);
}

export function resolvePressureBreachLeadSec(hasVoicePrediction: boolean, dreadWindowSec: number): number {
  const dreadScalar = clamp01(dreadWindowSec / 3.8);
  const leadBase = hasVoicePrediction ? 0.28 : 0.2;
  return Math.max(0.14, leadBase - dreadScalar * 0.08);
}

export function formatDirectedTelegraphCue(
  intent: ThreatIntentLane | null,
  voicePredictionEnabled: boolean
): string {
  if (!voicePredictionEnabled || !intent) {
    return '';
  }
  const cue = intent === 'REAR' ? 'BEHIND' : intent;
  return ` ${cue}.`;
}

export interface AmbientThreatSpawnGateInput extends ThreatQueueGateInput {
  spawnWindowOpen: boolean;
  gauntletShotsRemaining: number;
  nowSec: number;
  lastThreatSpawnAtSec: number;
  spawnCadenceSec: number;
}

export function canStartAmbientThreatSpawn(input: AmbientThreatSpawnGateInput): boolean {
  if (!input.spawnWindowOpen) {
    return false;
  }
  if (input.gauntletShotsRemaining > 0) {
    return false;
  }
  if (!canQueueThreatSpawn(input)) {
    return false;
  }
  return input.nowSec - input.lastThreatSpawnAtSec > input.spawnCadenceSec;
}

export function resolveAmbientThreatSpawnChance(phase: GamePhase, dreadActive: boolean): number {
  if (dreadActive) {
    return 0.95;
  }
  return phase === 'CONNECTOR' ? 0.8 : 0.45;
}

export interface AmbientThreatLeadInput {
  hasVoicePrediction: boolean;
  telegraphMs: number;
  leadJitterRoll: number;
  phase: GamePhase;
  executionTempoNormalized: number;
  dreadActive: boolean;
}

export function resolveAmbientThreatLeadSec(input: AmbientThreatLeadInput): number {
  const lessonLeadBonus = input.hasVoicePrediction ? 0.14 : 0;
  const mutatorLeadSec = input.telegraphMs / 1000 + lessonLeadBonus;
  const leadJitter = lerp(-0.08, 0.09, input.leadJitterRoll);
  const leadBase = Math.max(0.25, mutatorLeadSec + leadJitter);
  const tempoScalar = input.phase === 'CONNECTOR' ? clamp01(input.executionTempoNormalized) : 0;
  const leadScale = input.phase === 'CONNECTOR' ? 1 - tempoScalar * 0.14 : 1;
  if (input.dreadActive) {
    return Math.max(0.16, leadBase * 0.62 * leadScale);
  }
  return Math.max(0.22, leadBase * leadScale);
}

export function resolveDecoySpawnChance(
  profileId: ThreatProfileId,
  corridorPressureSec: number,
  phase: GamePhase
): number {
  const pressureScalar = clamp01(corridorPressureSec / 4.5);
  const decoyBase = profileId === 'PHASE' ? 0.42 : 0.2;
  return Math.min(0.78, decoyBase + pressureScalar * 0.28 + (phase === 'CONNECTOR' ? 0.08 : 0));
}
