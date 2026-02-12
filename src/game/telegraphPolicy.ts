import type { GamePhase } from './types';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export type TelegraphIntentDirection = 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR' | null;

export function resolveTelegraphReadThreshold(hasVoicePrediction: boolean): number {
  return hasVoicePrediction ? 0.62 : 0.72;
}

export function resolveTelegraphSpawnPredictionThreshold(
  hasVoicePrediction: boolean,
  finaleRewardedAtSpawn: boolean
): number {
  const base = hasVoicePrediction ? 0.24 : 0.3;
  return finaleRewardedAtSpawn ? base * 0.76 : base;
}

export function telegraphFinaleScalar(timeToImpactSec: number): number {
  if (timeToImpactSec <= 0 || timeToImpactSec > 0.36) {
    return 0;
  }
  return clamp01(1 - timeToImpactSec / 0.36);
}

export function resolveTelegraphFinaleWindowUntil(
  phase: GamePhase,
  nowSec: number,
  timeToImpactSec: number,
  currentFinaleUntilSec: number
): number {
  if (phase !== 'CONNECTOR') {
    return currentFinaleUntilSec;
  }
  const finaleScalar = telegraphFinaleScalar(timeToImpactSec);
  if (finaleScalar <= 0) {
    return currentFinaleUntilSec;
  }
  return Math.max(currentFinaleUntilSec, nowSec + 0.1 + finaleScalar * 0.1);
}

export function resolveTelegraphReactionWindowSec(intent: TelegraphIntentDirection): number {
  return intent === 'REAR' ? 0.62 : 0.46;
}

export interface TelegraphFinaleTransitionInput {
  phase: GamePhase;
  timeToImpactSec: number;
  readingTelegraph: boolean;
  moveForwardIntent: number;
  finaleRewarded: boolean;
  finalePenalized: boolean;
}

export interface TelegraphFinaleTransitionResult {
  finaleScalar: number;
  shouldReward: boolean;
  shouldPenalize: boolean;
}

export function resolveTelegraphFinaleTransition(
  input: TelegraphFinaleTransitionInput
): TelegraphFinaleTransitionResult {
  const finaleScalar = telegraphFinaleScalar(input.timeToImpactSec);
  if (input.phase !== 'CONNECTOR' || finaleScalar <= 0 || input.timeToImpactSec > 0.24) {
    return {
      finaleScalar,
      shouldReward: false,
      shouldPenalize: false
    };
  }

  if (
    input.readingTelegraph &&
    input.moveForwardIntent > 0 &&
    !input.finaleRewarded
  ) {
    return {
      finaleScalar,
      shouldReward: true,
      shouldPenalize: false
    };
  }

  if (!input.readingTelegraph && !input.finalePenalized) {
    return {
      finaleScalar,
      shouldReward: false,
      shouldPenalize: true
    };
  }

  return {
    finaleScalar,
    shouldReward: false,
    shouldPenalize: false
  };
}

export interface TelegraphFinaleRewardAdjustments {
  flowDelta: number;
  pressureDelta: number;
  overdriveChargeDelta: number;
  panicDelta: number;
  masteryDelta: number;
  readPulseSec: number;
}

export function resolveTelegraphFinaleRewardAdjustments(finaleScalar: number): TelegraphFinaleRewardAdjustments {
  const clamped = clamp01(finaleScalar);
  return {
    flowDelta: 0.14 + clamped * 0.18,
    pressureDelta: -(0.1 + clamped * 0.12),
    overdriveChargeDelta: 4 + clamped * 7,
    panicDelta: -(0.12 + clamped * 0.18),
    masteryDelta: 0.2 + clamped * 0.24,
    readPulseSec: 0.18
  };
}

export interface TelegraphFinalePenaltyAdjustments {
  panicDelta: number;
  masteryDrain: number;
  leadCompressSec: number;
  pressureDelta: number;
  minLeadSec: number;
}

export function resolveTelegraphFinalePenaltyAdjustments(
  finaleScalar: number,
  hasVoicePrediction: boolean
): TelegraphFinalePenaltyAdjustments {
  const clamped = clamp01(finaleScalar);
  return {
    panicDelta: 0.14 + clamped * 0.22,
    masteryDrain: 0.14 + clamped * 0.18,
    leadCompressSec: 0.04 + clamped * 0.07,
    pressureDelta: 0.08 + clamped * 0.1,
    minLeadSec: hasVoicePrediction ? 0.11 : 0.08
  };
}

export function decayTelegraphIdlePanicSec(currentPanicSec: number, dt: number): number {
  return Math.max(0, currentPanicSec - dt * 2.6);
}

export interface TelegraphSpawnScalarsInput {
  panicSec: number;
  commitSec: number;
  finalePenalizedAtSpawn: boolean;
}

export interface TelegraphSpawnScalars {
  panicScalarAtSpawn: number;
  commitScalarAtSpawn: number;
}

export function resolveTelegraphSpawnScalars(input: TelegraphSpawnScalarsInput): TelegraphSpawnScalars {
  return {
    panicScalarAtSpawn: clamp01(input.panicSec / 1.25 + (input.finalePenalizedAtSpawn ? 0.08 : 0)),
    commitScalarAtSpawn: clamp01(input.commitSec / 0.45 - (input.finalePenalizedAtSpawn ? 0.06 : 0))
  };
}

export interface TelegraphSpawnFinaleAdjustments {
  flowDelta: number;
  pressureDelta: number;
  pulseCooldownDelta: number;
  tensionDelta: number;
}

export function resolveTelegraphSpawnFinaleAdjustments(
  phase: GamePhase,
  finaleRewardedAtSpawn: boolean,
  finalePenalizedAtSpawn: boolean
): TelegraphSpawnFinaleAdjustments {
  if (phase !== 'CONNECTOR') {
    return {
      flowDelta: 0,
      pressureDelta: 0,
      pulseCooldownDelta: 0,
      tensionDelta: 0
    };
  }

  let flowDelta = 0;
  let pressureDelta = 0;
  let pulseCooldownDelta = 0;
  let tensionDelta = 0;

  if (finaleRewardedAtSpawn) {
    flowDelta += 0.12;
    pressureDelta -= 0.1;
    pulseCooldownDelta -= 0.14;
  }
  if (finalePenalizedAtSpawn) {
    tensionDelta += 0.012;
    pressureDelta += 0.1;
    flowDelta -= 0.08;
  }

  return {
    flowDelta,
    pressureDelta,
    pulseCooldownDelta,
    tensionDelta
  };
}

export interface TelegraphTickPlanInput {
  phase: GamePhase;
  panicSec: number;
  commitSec: number;
  readSec: number;
  queuedThreatAtSec: number | null;
  nowSec: number;
  lastTickAtSec: number;
}

export interface TelegraphTickPlan {
  shouldTick: boolean;
  tickIntensity: number;
  cadenceSec: number;
  nextLastTickAtSec: number;
  nextTickUntilSec: number;
}

export function resolveTelegraphTickPlan(input: TelegraphTickPlanInput): TelegraphTickPlan {
  if (input.phase !== 'CONNECTOR') {
    return {
      shouldTick: false,
      tickIntensity: 0,
      cadenceSec: 0,
      nextLastTickAtSec: input.lastTickAtSec,
      nextTickUntilSec: -100
    };
  }

  const panicScalar = clamp01(input.panicSec / 1.25);
  const commitScalar = clamp01(input.commitSec / 0.45);
  const readScalar = clamp01(input.readSec / 0.55);
  const timeToImpact =
    input.queuedThreatAtSec === null ? Number.POSITIVE_INFINITY : Math.max(0, input.queuedThreatAtSec - input.nowSec);
  const finaleScalar =
    input.queuedThreatAtSec === null ? 0 : clamp01(1 - timeToImpact / 0.36);
  const cadence = lerp(0.66, 0.2, clamp01(panicScalar * 0.72 + finaleScalar * 0.46));
  const tickIntensity = clamp01(
    panicScalar * 0.7 + finaleScalar * 0.38 + (1 - readScalar) * 0.2 - commitScalar * 0.18
  );

  const shouldTick =
    tickIntensity > 0.14 &&
    (panicScalar > 0.14 || finaleScalar > 0.4) &&
    input.nowSec - input.lastTickAtSec >= cadence;

  return {
    shouldTick,
    tickIntensity,
    cadenceSec: cadence,
    nextLastTickAtSec: shouldTick ? input.nowSec : input.lastTickAtSec,
    nextTickUntilSec: shouldTick ? input.nowSec + 0.14 : -100
  };
}

export interface TelegraphPanicCrushValues {
  minLeadSec: number;
  compressSec: number;
  masteryDrain: number;
}

export function resolveTelegraphPanicCrushValues(
  panicSec: number,
  hasVoicePrediction: boolean
): TelegraphPanicCrushValues {
  const panicScalar = clamp01(panicSec / 1.25);
  return {
    minLeadSec: hasVoicePrediction ? 0.12 : 0.09,
    compressSec: lerp(0.06, 0.19, panicScalar),
    masteryDrain: 0.24 + panicScalar * 0.36
  };
}

export interface TelegraphUnguidedDecayAdjustments {
  readDeltaSec: number;
  commitDeltaSec: number;
  panicDelta: number;
  pressureScalar: number;
}

export function resolveTelegraphUnguidedDecayAdjustments(
  dt: number,
  corridorPressureSec: number
): TelegraphUnguidedDecayAdjustments {
  const pressureScalar = clamp01(corridorPressureSec / 4.7);
  return {
    readDeltaSec: -(dt * 0.6),
    commitDeltaSec: -(dt * 1.2),
    panicDelta: dt * (1 + pressureScalar * 0.95),
    pressureScalar
  };
}

export interface TelegraphPanicCrushAdjustments {
  pressureDelta: number;
  tensionDelta: number;
  pulseCooldownDelta: number;
  bombCooldownDelta: number;
  cueBoostIntensity: number;
}

export function resolveTelegraphPanicCrushAdjustments(pressureScalar: number): TelegraphPanicCrushAdjustments {
  const clamped = clamp01(pressureScalar);
  return {
    pressureDelta: 0.14 + clamped * 0.08,
    tensionDelta: 0.008 + clamped * 0.006,
    pulseCooldownDelta: 0.05 + clamped * 0.08,
    bombCooldownDelta: 0.09 + clamped * 0.12,
    cueBoostIntensity: 0.28
  };
}

export interface TelegraphForwardCommitProgress {
  commitDeltaSec: number;
  panicDelta: number;
}

export function resolveTelegraphForwardCommitProgress(dt: number, flowScalar: number): TelegraphForwardCommitProgress {
  return {
    commitDeltaSec: dt * (1 + clamp01(flowScalar) * 0.45),
    panicDelta: -(dt * (0.3 + clamp01(flowScalar) * 0.4))
  };
}

export interface TelegraphCommitApplyAdjustments {
  extendLeadSec: number;
  maxLeadSec: number;
  flowDelta: number;
  pressureDelta: number;
  tensionDelta: number;
  overdriveChargeDelta: number;
  readPulseSec: number;
  masteryDelta: number;
}

export function resolveTelegraphCommitApplyAdjustments(
  flowScalar: number,
  hasVoicePrediction: boolean
): TelegraphCommitApplyAdjustments {
  const clamped = clamp01(flowScalar);
  return {
    extendLeadSec: lerp(0.05, 0.17, clamped),
    maxLeadSec: hasVoicePrediction ? 1.14 : 0.98,
    flowDelta: 0.16 + clamped * 0.2,
    pressureDelta: -(0.12 + clamped * 0.12),
    tensionDelta: -(0.008 + clamped * 0.008),
    overdriveChargeDelta: 6 + clamped * 7,
    readPulseSec: 0.22,
    masteryDelta: 0.36 + clamped * 0.24
  };
}

export interface TelegraphBackpedalAdjustments {
  panicDelta: number;
  leadCompressSec: number;
  minLeadSec: number;
}

export function resolveTelegraphBackpedalAdjustments(dt: number, moveForwardIntent: number): TelegraphBackpedalAdjustments {
  const backpedalScalar = clamp01(-moveForwardIntent);
  return {
    panicDelta: dt * (0.46 + backpedalScalar * 0.54),
    leadCompressSec: dt * 0.08,
    minLeadSec: 0.09
  };
}

export interface TelegraphReactionRewardAdjustments {
  eligible: boolean;
  rewardScalar: number;
  tensionDelta: number;
  flowDelta: number;
  pressureDelta: number;
  overdriveChargeDelta: number;
  panicDelta: number;
  readPulseSec: number;
  masteryDelta: number;
  pulseCooldownDelta: number;
  bombCooldownDelta: number;
}

export function resolveTelegraphReactionRewardAdjustments(
  reactionSec: number,
  reactionWindowSec: number,
  hasFastHands: boolean
): TelegraphReactionRewardAdjustments {
  if (reactionSec < 0 || reactionSec > reactionWindowSec || reactionWindowSec <= 0) {
    return {
      eligible: false,
      rewardScalar: 0,
      tensionDelta: 0,
      flowDelta: 0,
      pressureDelta: 0,
      overdriveChargeDelta: 0,
      panicDelta: 0,
      readPulseSec: 0,
      masteryDelta: 0,
      pulseCooldownDelta: 0,
      bombCooldownDelta: 0
    };
  }

  const rewardScalar = 1 - reactionSec / reactionWindowSec;
  const highReward = rewardScalar >= 0.68;
  return {
    eligible: true,
    rewardScalar,
    tensionDelta: -(0.008 + rewardScalar * 0.01),
    flowDelta: 0.12 + rewardScalar * 0.22,
    pressureDelta: -(0.1 + rewardScalar * 0.18),
    overdriveChargeDelta: 5 + rewardScalar * 8,
    panicDelta: -(0.2 + rewardScalar * 0.32),
    readPulseSec: 0.26,
    masteryDelta: 0.42 + rewardScalar * 0.38,
    pulseCooldownDelta: highReward ? -(0.1 + rewardScalar * 0.22) : 0,
    bombCooldownDelta: highReward && hasFastHands ? -(0.04 + rewardScalar * 0.06) : 0
  };
}
