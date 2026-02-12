import type { ConnectorDef, ScareDirectorTuning, ScareEventDef } from './types';

export interface ScareRuleWindows {
  mesoCooldownSec: number;
  postPeakLowSec: number;
  guideLockoutSec: number;
  silenceSpacingSec: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export interface ResolveScareRuleWindowsInput {
  connectorRules?: ConnectorDef['rules'];
  tuning: ScareDirectorTuning;
}

export function resolveScareRuleWindows(input: ResolveScareRuleWindowsInput): ScareRuleWindows {
  return {
    mesoCooldownSec: input.connectorRules?.mesoCooldownSec ?? input.tuning.mesoMinIntervalSec,
    postPeakLowSec: input.connectorRules?.postPeakLowSec ?? input.tuning.postPeakLowSec,
    guideLockoutSec: input.connectorRules?.guideLockoutSec ?? 10,
    silenceSpacingSec: input.connectorRules?.silenceDropSpacingSec ?? input.tuning.silenceDropCooldownSec
  };
}

export interface ConnectorMicroChanceInput {
  intensity: number;
  connectorElapsedSec: number;
  connectorMicroCount: number;
  microEventsMax: number;
  inPostPeakLow: boolean;
  comfortModeEnabled: boolean;
  assistActive: boolean;
}

export function resolveConnectorMicroChance(input: ConnectorMicroChanceInput): number {
  const intensityScalar = clamp01(input.intensity);
  const warmupRamp = clamp01(input.connectorElapsedSec / 7);
  const microBudgetRatio =
    input.microEventsMax <= 0 ? 1 : clamp01(input.connectorMicroCount / input.microEventsMax);
  const budgetDecay = clamp01(1 - microBudgetRatio);

  let chance = 0.14 + intensityScalar * 0.2;
  chance += warmupRamp * 0.14;
  chance += budgetDecay * 0.08;

  if (input.inPostPeakLow) {
    chance *= 0.48;
  }
  if (input.comfortModeEnabled) {
    chance *= 0.8;
  }
  if (input.assistActive) {
    chance *= 0.86;
  }

  return Math.max(0.06, Math.min(0.62, chance));
}

export interface MesoAnticipationInput {
  baseLeadSec: number;
  corridorPressureSec: number;
  corridorFlowSec: number;
  hasVoicePredictionLesson: boolean;
  connectorElapsedSec: number;
  connectorMesoCount: number;
  effectiveMesoMax: number;
}

export function resolveMesoAnticipationLeadSec(input: MesoAnticipationInput): number {
  const pressureCompress = 1 - clamp01(input.corridorPressureSec / 4.5) * 0.2;
  const flowPadding = clamp01(input.corridorFlowSec / 4.2) * 0.12;
  const earlyConnectorPadding = (1 - clamp01(input.connectorElapsedSec / 6)) * 0.22;
  const mesoBudgetRatio =
    input.effectiveMesoMax <= 0 ? 1 : clamp01(input.connectorMesoCount / input.effectiveMesoMax);
  const lateMesoPadding = mesoBudgetRatio * 0.12;
  const lessonPadding = input.hasVoicePredictionLesson ? 0.1 : 0;

  const lead =
    Math.max(0.7, input.baseLeadSec * pressureCompress) +
    flowPadding +
    earlyConnectorPadding +
    lateMesoPadding +
    lessonPadding;
  return Math.max(0.75, Math.min(1.9, lead));
}

export interface ConnectorMesoWarmupInput {
  fromSceneIndex: number;
  assistActive: boolean;
  connectorMesoCount: number;
  effectiveMesoMax: number;
}

export function resolveConnectorMesoWarmupSec(input: ConnectorMesoWarmupInput): number {
  const chapterProgress = clamp01((input.fromSceneIndex - 1) / 9);
  const baseWarmup = 3.1 - chapterProgress * 1.2;
  const mesoBudgetRatio =
    input.effectiveMesoMax <= 0 ? 1 : clamp01(input.connectorMesoCount / input.effectiveMesoMax);
  const mesoValleyPadding = mesoBudgetRatio * 0.35;
  const assistPadding = input.assistActive ? 0.35 : 0;
  return Math.max(1.6, Math.min(3.8, baseWarmup + mesoValleyPadding + assistPadding));
}

export interface MicroGateInput {
  nowSec: number;
  lastMicroAtSec: number;
  connectorMicroCount: number;
  microEventsMax: number;
  microMinIntervalSec: number;
}

export function canFireMicroEvent(input: MicroGateInput): boolean {
  if (input.connectorMicroCount >= input.microEventsMax) {
    return false;
  }
  return input.nowSec - input.lastMicroAtSec > input.microMinIntervalSec;
}

export interface MesoGateInput {
  nowSec: number;
  intensity: number;
  lastMesoAtSec: number;
  mesoCooldownSec: number;
  inPostPeakLow: boolean;
  lastGuideCueAtSec: number;
  guideLockoutSec: number;
  connectorMesoCount: number;
  effectiveMesoMax: number;
  connectorStartedAtSec: number;
  loadSettleUntilSec?: number;
  intensityThreshold?: number;
  connectorWarmupSec?: number;
}

export function canFireMesoEvent(input: MesoGateInput): boolean {
  const intensityThreshold = input.intensityThreshold ?? 0.35;
  const connectorWarmupSec = input.connectorWarmupSec ?? 2.5;
  const loadSettleUntilSec = input.loadSettleUntilSec ?? -100;

  if (input.nowSec < loadSettleUntilSec) {
    return false;
  }
  if (input.intensity < intensityThreshold) {
    return false;
  }
  if (input.nowSec - input.lastMesoAtSec < input.mesoCooldownSec) {
    return false;
  }
  if (input.inPostPeakLow) {
    return false;
  }
  if (input.nowSec - input.lastGuideCueAtSec <= input.guideLockoutSec) {
    return false;
  }
  if (input.connectorMesoCount >= input.effectiveMesoMax) {
    return false;
  }
  return input.nowSec - input.connectorStartedAtSec >= connectorWarmupSec;
}

export interface GuideCadenceInput {
  nowSec: number;
  lastGuideCueAtSec: number;
  guideLockoutSec: number;
  guideCueHistorySec: number[];
  guideCueMaxPerMinute?: number;
}

export function pruneGuideCueHistory(guideCueHistorySec: number[], nowSec: number): number[] {
  return guideCueHistorySec.filter((at) => Number.isFinite(at) && at <= nowSec && nowSec - at <= 60);
}

export function canTriggerGuideCue(input: GuideCadenceInput): boolean {
  if (input.nowSec - input.lastGuideCueAtSec <= Math.max(0, input.guideLockoutSec)) {
    return false;
  }
  const maxPerMinute = input.guideCueMaxPerMinute;
  if (maxPerMinute === undefined || !Number.isFinite(maxPerMinute)) {
    return true;
  }
  const effectiveCap = Math.max(1, Math.floor(maxPerMinute));
  const recentCount = pruneGuideCueHistory(input.guideCueHistorySec, input.nowSec).length;
  return recentCount < effectiveCap;
}

export function collectBlockedMesoEventIds(
  events: ScareEventDef[],
  assistActive: boolean,
  allowDuringAssist: (eventId: string, assistActive: boolean) => boolean
): Set<string> | undefined {
  if (!assistActive) {
    return undefined;
  }

  return new Set(
    events
      .filter((event) => event.type === 'MESO' && !allowDuringAssist(event.eventId, assistActive))
      .map((event) => event.eventId)
  );
}

export function shouldDispatchAuthoredScareEvent(
  event: ScareEventDef | undefined,
  assistActive: boolean,
  allowDuringAssist: (eventId: string, assistActive: boolean) => boolean
): event is ScareEventDef {
  if (!event) {
    return false;
  }
  if (event.type !== 'MESO') {
    return true;
  }
  return allowDuringAssist(event.eventId, assistActive);
}
