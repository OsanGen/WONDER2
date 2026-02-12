import { describe, expect, it } from 'vitest';

import {
  canFireMesoEvent,
  canFireMicroEvent,
  collectBlockedMesoEventIds,
  resolveConnectorMesoWarmupSec,
  resolveConnectorMicroChance,
  resolveMesoAnticipationLeadSec,
  resolveScareRuleWindows,
  shouldDispatchAuthoredScareEvent
} from '../src/game/scareDirector';
import type { ScareDirectorTuning, ScareEventDef } from '../src/game/types';

const tuning: ScareDirectorTuning = {
  microMinIntervalSec: 4,
  mesoMinIntervalSec: 10,
  postPeakLowSec: 15,
  silenceDropCooldownSec: 20,
  recentHistory: 8,
  noRepeatWithin: 6,
  noSignatureRepeatWithin: 4
};

function makeEvent(overrides: Partial<ScareEventDef> = {}): ScareEventDef {
  return {
    eventId: 'E_BASE',
    type: 'MESO',
    minIntensity: 0.3,
    cooldownSec: 10,
    signature: 'SIG_BASE',
    selectionWeight: 1,
    params: {},
    ...overrides
  };
}

describe('Scare director policy helpers', () => {
  it('resolves connector overrides with sane fallbacks', () => {
    const fromTuning = resolveScareRuleWindows({ tuning });
    expect(fromTuning.mesoCooldownSec).toBe(10);
    expect(fromTuning.postPeakLowSec).toBe(15);
    expect(fromTuning.guideLockoutSec).toBe(10);
    expect(fromTuning.silenceSpacingSec).toBe(20);

    const overridden = resolveScareRuleWindows({
      tuning,
      connectorRules: {
        mesoCooldownSec: 12,
        postPeakLowSec: 18,
        lostGuideSec: 45,
        guideLockoutSec: 14,
        silenceDropSpacingSec: 25
      }
    });
    expect(overridden.mesoCooldownSec).toBe(12);
    expect(overridden.postPeakLowSec).toBe(18);
    expect(overridden.guideLockoutSec).toBe(14);
    expect(overridden.silenceSpacingSec).toBe(25);
  });

  it('applies micro cadence and budget gating', () => {
    expect(
      canFireMicroEvent({
        nowSec: 10,
        lastMicroAtSec: 5,
        connectorMicroCount: 1,
        microEventsMax: 4,
        microMinIntervalSec: 4
      })
    ).toBe(true);

    expect(
      canFireMicroEvent({
        nowSec: 8,
        lastMicroAtSec: 5,
        connectorMicroCount: 1,
        microEventsMax: 4,
        microMinIntervalSec: 4
      })
    ).toBe(false);

    expect(
      canFireMicroEvent({
        nowSec: 10,
        lastMicroAtSec: 5,
        connectorMicroCount: 4,
        microEventsMax: 4,
        microMinIntervalSec: 4
      })
    ).toBe(false);
  });

  it('applies meso gating for intensity/cooldown/lockouts/warmup', () => {
    expect(
      canFireMesoEvent({
        nowSec: 30,
        intensity: 0.6,
        lastMesoAtSec: 10,
        mesoCooldownSec: 10,
        inPostPeakLow: false,
        lastGuideCueAtSec: 0,
        guideLockoutSec: 10,
        connectorMesoCount: 1,
        effectiveMesoMax: 3,
        connectorStartedAtSec: 20
      })
    ).toBe(true);

    expect(
      canFireMesoEvent({
        nowSec: 30,
        intensity: 0.2,
        lastMesoAtSec: 10,
        mesoCooldownSec: 10,
        inPostPeakLow: false,
        lastGuideCueAtSec: 0,
        guideLockoutSec: 10,
        connectorMesoCount: 1,
        effectiveMesoMax: 3,
        connectorStartedAtSec: 20
      })
    ).toBe(false);

    expect(
      canFireMesoEvent({
        nowSec: 21,
        intensity: 0.6,
        lastMesoAtSec: 10,
        mesoCooldownSec: 10,
        inPostPeakLow: false,
        lastGuideCueAtSec: 0,
        guideLockoutSec: 10,
        connectorMesoCount: 1,
        effectiveMesoMax: 3,
        connectorStartedAtSec: 20
      })
    ).toBe(false);

    expect(
      canFireMesoEvent({
        nowSec: 21,
        intensity: 0.6,
        lastMesoAtSec: 10,
        mesoCooldownSec: 10,
        inPostPeakLow: false,
        lastGuideCueAtSec: 0,
        guideLockoutSec: 10,
        connectorMesoCount: 1,
        effectiveMesoMax: 3,
        connectorStartedAtSec: 10,
        loadSettleUntilSec: 22
      })
    ).toBe(false);

    expect(
      canFireMesoEvent({
        nowSec: 30,
        intensity: 0.6,
        lastMesoAtSec: 10,
        mesoCooldownSec: 10,
        inPostPeakLow: false,
        lastGuideCueAtSec: 20,
        guideLockoutSec: 10,
        connectorMesoCount: 1,
        effectiveMesoMax: 3,
        connectorStartedAtSec: 20
      })
    ).toBe(false);
  });

  it('collects blocked meso event ids only during assist', () => {
    const events: ScareEventDef[] = [
      makeEvent({ eventId: 'HALLWAY_LOOP_REWIRE' }),
      makeEvent({ eventId: 'RABBIT_LOOM_WITHOUT_STEPS' }),
      makeEvent({ eventId: 'REFLECTION_LAG_SPIKE', type: 'MICRO' })
    ];

    expect(collectBlockedMesoEventIds(events, false, () => true)).toBeUndefined();

    const blocked = collectBlockedMesoEventIds(
      events,
      true,
      (eventId) => eventId !== 'HALLWAY_LOOP_REWIRE'
    );
    expect(blocked?.has('HALLWAY_LOOP_REWIRE')).toBe(true);
    expect(blocked?.has('RABBIT_LOOM_WITHOUT_STEPS')).toBe(false);
    expect(blocked?.has('REFLECTION_LAG_SPIKE')).toBe(false);
  });

  it('gates authored scare dispatch through assist filtering for meso events', () => {
    const blockedMeso = makeEvent({ eventId: 'HALLWAY_LOOP_REWIRE', type: 'MESO' });
    const allowedMeso = makeEvent({ eventId: 'RABBIT_LOOM_WITHOUT_STEPS', type: 'MESO' });
    const micro = makeEvent({ eventId: 'REFLECTION_LAG_SPIKE', type: 'MICRO' });

    expect(shouldDispatchAuthoredScareEvent(undefined, false, () => true)).toBe(false);
    expect(
      shouldDispatchAuthoredScareEvent(
        blockedMeso,
        true,
        (eventId, assistActive) => !assistActive || eventId !== 'HALLWAY_LOOP_REWIRE'
      )
    ).toBe(false);
    expect(
      shouldDispatchAuthoredScareEvent(
        allowedMeso,
        true,
        (eventId, assistActive) => !assistActive || eventId !== 'HALLWAY_LOOP_REWIRE'
      )
    ).toBe(true);
    expect(
      shouldDispatchAuthoredScareEvent(
        blockedMeso,
        false,
        (eventId, assistActive) => !assistActive || eventId !== 'HALLWAY_LOOP_REWIRE'
      )
    ).toBe(true);
    expect(
      shouldDispatchAuthoredScareEvent(
        micro,
        true,
        (eventId, assistActive) => !assistActive || eventId !== 'HALLWAY_LOOP_REWIRE'
      )
    ).toBe(true);
  });

  it('resolves connector micro chance with warmup, budget, and valley damping', () => {
    const warmupChance = resolveConnectorMicroChance({
      intensity: 0.6,
      connectorElapsedSec: 1,
      connectorMicroCount: 0,
      microEventsMax: 6,
      inPostPeakLow: false,
      comfortModeEnabled: false,
      assistActive: false
    });
    const midConnectorChance = resolveConnectorMicroChance({
      intensity: 0.6,
      connectorElapsedSec: 9,
      connectorMicroCount: 1,
      microEventsMax: 6,
      inPostPeakLow: false,
      comfortModeEnabled: false,
      assistActive: false
    });
    const valleyChance = resolveConnectorMicroChance({
      intensity: 0.6,
      connectorElapsedSec: 9,
      connectorMicroCount: 1,
      microEventsMax: 6,
      inPostPeakLow: true,
      comfortModeEnabled: false,
      assistActive: false
    });
    const lateBudgetChance = resolveConnectorMicroChance({
      intensity: 0.6,
      connectorElapsedSec: 9,
      connectorMicroCount: 6,
      microEventsMax: 6,
      inPostPeakLow: false,
      comfortModeEnabled: false,
      assistActive: false
    });

    expect(midConnectorChance).toBeGreaterThan(warmupChance);
    expect(valleyChance).toBeLessThan(midConnectorChance);
    expect(lateBudgetChance).toBeLessThan(midConnectorChance);
  });

  it('resolves meso anticipation lead with pressure compress and pacing padding', () => {
    const calmEarly = resolveMesoAnticipationLeadSec({
      baseLeadSec: 1.2,
      corridorPressureSec: 0.6,
      corridorFlowSec: 1.2,
      hasVoicePredictionLesson: false,
      connectorElapsedSec: 1,
      connectorMesoCount: 0,
      effectiveMesoMax: 3
    });
    const pressuredLate = resolveMesoAnticipationLeadSec({
      baseLeadSec: 1.2,
      corridorPressureSec: 4.2,
      corridorFlowSec: 0.2,
      hasVoicePredictionLesson: false,
      connectorElapsedSec: 10,
      connectorMesoCount: 0,
      effectiveMesoMax: 3
    });
    const lateMesoPadding = resolveMesoAnticipationLeadSec({
      baseLeadSec: 1.2,
      corridorPressureSec: 2.2,
      corridorFlowSec: 0.8,
      hasVoicePredictionLesson: false,
      connectorElapsedSec: 8,
      connectorMesoCount: 2,
      effectiveMesoMax: 3
    });
    const lessonLead = resolveMesoAnticipationLeadSec({
      baseLeadSec: 1.2,
      corridorPressureSec: 2.2,
      corridorFlowSec: 0.8,
      hasVoicePredictionLesson: true,
      connectorElapsedSec: 8,
      connectorMesoCount: 2,
      effectiveMesoMax: 3
    });

    expect(calmEarly).toBeGreaterThan(pressuredLate);
    expect(lateMesoPadding).toBeGreaterThan(pressuredLate);
    expect(lessonLead).toBeGreaterThan(lateMesoPadding);
  });

  it('resolves connector meso warmup by chapter progress, assist, and meso usage', () => {
    const earlyWarmup = resolveConnectorMesoWarmupSec({
      fromSceneIndex: 1,
      assistActive: false,
      connectorMesoCount: 0,
      effectiveMesoMax: 3
    });
    const lateWarmup = resolveConnectorMesoWarmupSec({
      fromSceneIndex: 10,
      assistActive: false,
      connectorMesoCount: 0,
      effectiveMesoMax: 3
    });
    const assistedLateWarmup = resolveConnectorMesoWarmupSec({
      fromSceneIndex: 10,
      assistActive: true,
      connectorMesoCount: 0,
      effectiveMesoMax: 3
    });
    const saturatedLateWarmup = resolveConnectorMesoWarmupSec({
      fromSceneIndex: 10,
      assistActive: false,
      connectorMesoCount: 3,
      effectiveMesoMax: 3
    });

    expect(earlyWarmup).toBeGreaterThan(lateWarmup);
    expect(assistedLateWarmup).toBeGreaterThan(lateWarmup);
    expect(saturatedLateWarmup).toBeGreaterThan(lateWarmup);
  });
});
