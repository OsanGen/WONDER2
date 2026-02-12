import { describe, expect, it } from 'vitest';

import {
  effectiveCatchAssistDurationSec,
  effectiveLostGuideSec,
  effectiveMesoBudget,
  isCatchAssistActive,
  shouldAllowMesoEventDuringAssist,
  shouldTriggerAssistGuideCue,
  shouldArmCatchAssist,
  shouldTriggerGuideCue
} from '../src/game/fairness';

describe('Fairness policy', () => {
  it('arms assist after repeated catches in same scene', () => {
    expect(shouldArmCatchAssist(1)).toBe(false);
    expect(shouldArmCatchAssist(2)).toBe(true);
    expect(shouldArmCatchAssist(4)).toBe(true);
  });

  it('computes assist activity using assist window time', () => {
    expect(isCatchAssistActive(10, 12)).toBe(true);
    expect(isCatchAssistActive(10, 9.9)).toBe(false);
  });

  it('extends catch-assist duration in later scenes and higher assist tiers', () => {
    expect(effectiveCatchAssistDurationSec(35, 2, 1)).toBeCloseTo(35);
    expect(effectiveCatchAssistDurationSec(35, 2, 8)).toBeCloseTo(42);
    expect(effectiveCatchAssistDurationSec(35, 4, 11)).toBeCloseTo(65.975);
  });

  it('compresses guide threshold and meso budget during assist', () => {
    expect(effectiveLostGuideSec(45, false)).toBe(45);
    expect(effectiveLostGuideSec(45, true)).toBe(27);
    expect(effectiveLostGuideSec(45, true, 4)).toBeCloseTo(20.25);
    expect(effectiveMesoBudget(3, false)).toBe(3);
    expect(effectiveMesoBudget(3, true)).toBe(2);
    expect(effectiveMesoBudget(3, true, 4)).toBe(1);
    expect(effectiveMesoBudget(1, true)).toBe(1);
  });

  it('blocks loop-rewire meso during assist', () => {
    expect(shouldAllowMesoEventDuringAssist('HALLWAY_LOOP_REWIRE', true)).toBe(false);
    expect(shouldAllowMesoEventDuringAssist('RABBIT_LOOM_WITHOUT_STEPS', true)).toBe(true);
    expect(shouldAllowMesoEventDuringAssist('HALLWAY_LOOP_REWIRE', false)).toBe(true);
  });

  it('triggers guide cue only when all gating conditions pass', () => {
    expect(shouldTriggerAssistGuideCue(100, 94, 10)).toBe(false);
    expect(shouldTriggerAssistGuideCue(100, 80, 10)).toBe(true);
    expect(shouldTriggerGuideCue(100, 30, 45, 80, 10, 0)).toBe(false);
    expect(shouldTriggerGuideCue(100, 60, 45, 95, 10, 0)).toBe(false);
    expect(shouldTriggerGuideCue(100, 60, 45, 80, 10, 2)).toBe(false);
    expect(shouldTriggerGuideCue(100, 60, 45, 80, 10, 0)).toBe(true);
  });
});
