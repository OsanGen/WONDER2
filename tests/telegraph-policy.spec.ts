import { describe, expect, it } from 'vitest';

import {
  resolveTelegraphBackpedalAdjustments,
  resolveTelegraphCommitApplyAdjustments,
  decayTelegraphIdlePanicSec,
  resolveTelegraphForwardCommitProgress,
  resolveTelegraphFinalePenaltyAdjustments,
  resolveTelegraphFinaleRewardAdjustments,
  resolveTelegraphFinaleTransition,
  resolveTelegraphFinaleWindowUntil,
  resolveTelegraphReactionRewardAdjustments,
  resolveTelegraphSpawnFinaleAdjustments,
  resolveTelegraphSpawnScalars,
  resolveTelegraphUnguidedDecayAdjustments,
  resolveTelegraphPanicCrushAdjustments,
  resolveTelegraphPanicCrushValues,
  resolveTelegraphReactionWindowSec,
  resolveTelegraphReadThreshold,
  resolveTelegraphSpawnPredictionThreshold,
  resolveTelegraphTickPlan,
  telegraphFinaleScalar
} from '../src/game/telegraphPolicy';

describe('Telegraph policy', () => {
  it('resolves read and spawn thresholds from lesson/finale context', () => {
    expect(resolveTelegraphReadThreshold(false)).toBe(0.72);
    expect(resolveTelegraphReadThreshold(true)).toBe(0.62);
    expect(resolveTelegraphSpawnPredictionThreshold(false, false)).toBe(0.3);
    expect(resolveTelegraphSpawnPredictionThreshold(false, true)).toBeCloseTo(0.228);
    expect(resolveTelegraphSpawnPredictionThreshold(true, false)).toBe(0.24);
    expect(resolveTelegraphSpawnPredictionThreshold(true, true)).toBeCloseTo(0.1824);
  });

  it('computes finale scalar/window only for connector near-impact windows', () => {
    expect(telegraphFinaleScalar(0.36)).toBeCloseTo(0);
    expect(telegraphFinaleScalar(0.18)).toBeCloseTo(0.5);
    expect(telegraphFinaleScalar(0.4)).toBe(0);
    expect(telegraphFinaleScalar(-1)).toBe(0);

    expect(resolveTelegraphFinaleWindowUntil('SCENE', 10, 0.2, 9)).toBe(9);
    expect(resolveTelegraphFinaleWindowUntil('CONNECTOR', 10, 0.2, 9)).toBeGreaterThan(10);
  });

  it('returns intent-specific reaction windows', () => {
    expect(resolveTelegraphReactionWindowSec('REAR')).toBe(0.62);
    expect(resolveTelegraphReactionWindowSec('LEFT')).toBe(0.46);
    expect(resolveTelegraphReactionWindowSec(null)).toBe(0.46);
  });

  it('decays idle panic toward zero', () => {
    expect(decayTelegraphIdlePanicSec(1, 0.5)).toBeCloseTo(0);
    expect(decayTelegraphIdlePanicSec(2, 0.2)).toBeCloseTo(1.48);
    expect(decayTelegraphIdlePanicSec(0.1, 1)).toBe(0);
  });

  it('produces tick plans with cadence and gating', () => {
    const noTick = resolveTelegraphTickPlan({
      phase: 'CONNECTOR',
      panicSec: 0.01,
      commitSec: 0,
      readSec: 0.5,
      queuedThreatAtSec: null,
      nowSec: 10,
      lastTickAtSec: 9.8
    });
    expect(noTick.shouldTick).toBe(false);

    const tick = resolveTelegraphTickPlan({
      phase: 'CONNECTOR',
      panicSec: 1.2,
      commitSec: 0,
      readSec: 0.05,
      queuedThreatAtSec: 10.2,
      nowSec: 10,
      lastTickAtSec: 8
    });
    expect(tick.shouldTick).toBe(true);
    expect(tick.tickIntensity).toBeGreaterThan(0.14);
    expect(tick.nextTickUntilSec).toBeCloseTo(10.14);

    const wrongPhase = resolveTelegraphTickPlan({
      phase: 'SCENE',
      panicSec: 1.2,
      commitSec: 0,
      readSec: 0.05,
      queuedThreatAtSec: 10.2,
      nowSec: 10,
      lastTickAtSec: 8
    });
    expect(wrongPhase.shouldTick).toBe(false);
  });

  it('computes panic crush parameters from panic and lesson state', () => {
    const noLesson = resolveTelegraphPanicCrushValues(0.6, false);
    expect(noLesson.minLeadSec).toBe(0.09);
    expect(noLesson.compressSec).toBeGreaterThan(0.06);
    expect(noLesson.masteryDrain).toBeGreaterThan(0.24);

    const withLesson = resolveTelegraphPanicCrushValues(0.6, true);
    expect(withLesson.minLeadSec).toBe(0.12);
    expect(withLesson.compressSec).toBeCloseTo(noLesson.compressSec);
  });

  it('resolves unguided decay and panic-crush payloads', () => {
    const decay = resolveTelegraphUnguidedDecayAdjustments(0.2, 2.35);
    expect(decay.readDeltaSec).toBeCloseTo(-0.12);
    expect(decay.commitDeltaSec).toBeCloseTo(-0.24);
    expect(decay.pressureScalar).toBeCloseTo(0.5);
    expect(decay.panicDelta).toBeCloseTo(0.295);

    const crush = resolveTelegraphPanicCrushAdjustments(0.5);
    expect(crush.pressureDelta).toBeCloseTo(0.18);
    expect(crush.tensionDelta).toBeCloseTo(0.011);
    expect(crush.pulseCooldownDelta).toBeCloseTo(0.09);
    expect(crush.bombCooldownDelta).toBeCloseTo(0.15);
    expect(crush.cueBoostIntensity).toBeCloseTo(0.28);
  });

  it('resolves finale reward/penalty transitions and adjustment payloads', () => {
    const rewardTransition = resolveTelegraphFinaleTransition({
      phase: 'CONNECTOR',
      timeToImpactSec: 0.2,
      readingTelegraph: true,
      moveForwardIntent: 1,
      finaleRewarded: false,
      finalePenalized: false
    });
    expect(rewardTransition.shouldReward).toBe(true);
    expect(rewardTransition.shouldPenalize).toBe(false);

    const penaltyTransition = resolveTelegraphFinaleTransition({
      phase: 'CONNECTOR',
      timeToImpactSec: 0.2,
      readingTelegraph: false,
      moveForwardIntent: 0,
      finaleRewarded: false,
      finalePenalized: false
    });
    expect(penaltyTransition.shouldReward).toBe(false);
    expect(penaltyTransition.shouldPenalize).toBe(true);

    const noneTransition = resolveTelegraphFinaleTransition({
      phase: 'CONNECTOR',
      timeToImpactSec: 0.29,
      readingTelegraph: true,
      moveForwardIntent: 1,
      finaleRewarded: false,
      finalePenalized: false
    });
    expect(noneTransition.shouldReward).toBe(false);
    expect(noneTransition.shouldPenalize).toBe(false);

    const rewardAdjustments = resolveTelegraphFinaleRewardAdjustments(0.5);
    expect(rewardAdjustments.flowDelta).toBeCloseTo(0.23);
    expect(rewardAdjustments.pressureDelta).toBeCloseTo(-0.16);
    expect(rewardAdjustments.readPulseSec).toBe(0.18);

    const penaltyAdjustments = resolveTelegraphFinalePenaltyAdjustments(0.5, true);
    expect(penaltyAdjustments.panicDelta).toBeCloseTo(0.25);
    expect(penaltyAdjustments.leadCompressSec).toBeCloseTo(0.075);
    expect(penaltyAdjustments.minLeadSec).toBe(0.11);
  });

  it('resolves spawn scalars and connector finale adjustments', () => {
    const scalars = resolveTelegraphSpawnScalars({
      panicSec: 0.8,
      commitSec: 0.2,
      finalePenalizedAtSpawn: true
    });
    expect(scalars.panicScalarAtSpawn).toBeGreaterThan(0);
    expect(scalars.commitScalarAtSpawn).toBeGreaterThanOrEqual(0);

    const rewarded = resolveTelegraphSpawnFinaleAdjustments('CONNECTOR', true, false);
    expect(rewarded.flowDelta).toBeCloseTo(0.12);
    expect(rewarded.pressureDelta).toBeCloseTo(-0.1);
    expect(rewarded.pulseCooldownDelta).toBeCloseTo(-0.14);
    expect(rewarded.tensionDelta).toBe(0);

    const penalized = resolveTelegraphSpawnFinaleAdjustments('CONNECTOR', false, true);
    expect(penalized.flowDelta).toBeCloseTo(-0.08);
    expect(penalized.pressureDelta).toBeCloseTo(0.1);
    expect(penalized.tensionDelta).toBeCloseTo(0.012);

    const scene = resolveTelegraphSpawnFinaleAdjustments('SCENE', true, true);
    expect(scene.flowDelta).toBe(0);
    expect(scene.pressureDelta).toBe(0);
    expect(scene.pulseCooldownDelta).toBe(0);
    expect(scene.tensionDelta).toBe(0);
  });

  it('resolves commit progress/apply, backpedal, and reaction reward payloads', () => {
    const commitProgress = resolveTelegraphForwardCommitProgress(0.2, 0.5);
    expect(commitProgress.commitDeltaSec).toBeCloseTo(0.245);
    expect(commitProgress.panicDelta).toBeCloseTo(-0.1);

    const commitApply = resolveTelegraphCommitApplyAdjustments(0.5, true);
    expect(commitApply.extendLeadSec).toBeCloseTo(0.11);
    expect(commitApply.maxLeadSec).toBe(1.14);
    expect(commitApply.flowDelta).toBeCloseTo(0.26);
    expect(commitApply.pressureDelta).toBeCloseTo(-0.18);

    const backpedal = resolveTelegraphBackpedalAdjustments(0.25, -1);
    expect(backpedal.panicDelta).toBeCloseTo(0.25);
    expect(backpedal.leadCompressSec).toBeCloseTo(0.02);
    expect(backpedal.minLeadSec).toBe(0.09);

    const reward = resolveTelegraphReactionRewardAdjustments(0.1, 0.5, true);
    expect(reward.eligible).toBe(true);
    expect(reward.flowDelta).toBeGreaterThan(0.12);
    expect(reward.pulseCooldownDelta).toBeLessThan(0);
    expect(reward.bombCooldownDelta).toBeLessThan(0);

    const noReward = resolveTelegraphReactionRewardAdjustments(0.7, 0.5, false);
    expect(noReward.eligible).toBe(false);
    expect(noReward.flowDelta).toBe(0);
  });
});
