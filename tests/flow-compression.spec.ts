import { describe, expect, it } from 'vitest';

import { tuning } from '../src/game/data';

describe('Flow compression tuning', () => {
  it('uses faster decision-cycle timings than base authored step durations', () => {
    expect(tuning.flow.objectiveTimeScale).toBeGreaterThan(0);
    expect(tuning.flow.objectiveTimeScale).toBeLessThan(1);
  });

  it('keeps anticipation lead short and readable', () => {
    expect(tuning.flow.anticipationLeadSec).toBeGreaterThanOrEqual(0.6);
    expect(tuning.flow.anticipationLeadSec).toBeLessThanOrEqual(2.2);
    expect(tuning.flow.laneBiasMinSec).toBeGreaterThan(1);
    expect(tuning.flow.laneBiasMaxSec).toBeGreaterThan(tuning.flow.laneBiasMinSec);
    expect(tuning.flow.lanePressureThreshold).toBeGreaterThan(0.5);
    expect(tuning.flow.lanePressureThreshold).toBeLessThan(5);
    expect(tuning.flow.laneShiftCooldownSec).toBeGreaterThan(0.5);
    expect(tuning.flow.retreatDebtCap).toBeGreaterThan(1.5);
    expect(tuning.flow.retreatSpikeThreshold).toBeGreaterThan(0.8);
    expect(tuning.flow.retreatSpikeThreshold).toBeLessThan(tuning.flow.retreatDebtCap);
    expect(tuning.flow.retreatSpikeCooldownSec).toBeGreaterThan(2);
    expect(tuning.flow.retreatSignalSec).toBeGreaterThan(0.2);
    expect(tuning.flow.retreatLaneLockSec).toBeGreaterThanOrEqual(tuning.flow.retreatSignalSec);
    expect(tuning.flow.funnelPressureThreshold).toBeGreaterThan(1);
    expect(tuning.flow.funnelPressureThreshold).toBeLessThan(5);
    expect(tuning.flow.funnelMinSec).toBeGreaterThan(0.8);
    expect(tuning.flow.funnelMaxSec).toBeGreaterThan(tuning.flow.funnelMinSec);
    expect(tuning.flow.funnelCooldownSec).toBeGreaterThan(3);
    expect(tuning.flow.funnelSignalSec).toBeGreaterThan(0.2);
    expect(tuning.flow.funnelLaneLockSec).toBeGreaterThanOrEqual(tuning.flow.funnelSignalSec);
    expect(tuning.flow.surgePressureThreshold).toBeGreaterThan(1);
    expect(tuning.flow.surgePressureThreshold).toBeLessThan(5);
    expect(tuning.flow.surgeMinSec).toBeGreaterThan(0.8);
    expect(tuning.flow.surgeMaxSec).toBeGreaterThan(tuning.flow.surgeMinSec);
    expect(tuning.flow.surgeCooldownSec).toBeGreaterThan(2);
    expect(tuning.flow.surgeSignalSec).toBeGreaterThan(0.2);
    expect(tuning.flow.surgeLaneLockSec).toBeGreaterThanOrEqual(tuning.flow.surgeSignalSec);
    expect(tuning.flow.noiseDebtCap).toBeGreaterThan(1);
    expect(tuning.flow.noiseSpikeThreshold).toBeGreaterThan(0.6);
    expect(tuning.flow.noiseSpikeThreshold).toBeLessThan(tuning.flow.noiseDebtCap);
    expect(tuning.flow.noiseSpikeCooldownSec).toBeGreaterThan(2);
    expect(tuning.flow.noiseSignalSec).toBeGreaterThan(0.2);
    expect(tuning.flow.noiseLaneLockSec).toBeGreaterThanOrEqual(tuning.flow.noiseSignalSec);
  });

  it('keeps FPS-style presentation values in practical bounds', () => {
    expect(tuning.presentation.pixelScale).toBeGreaterThan(0.4);
    expect(tuning.presentation.pixelScale).toBeLessThanOrEqual(1);
    expect(tuning.presentation.fovBase).toBeLessThan(tuning.presentation.fovTensionMax);
  });

  it('defines usable pulse and bomb ability windows', () => {
    expect(tuning.abilities.pulseCooldownSec).toBeGreaterThan(0.5);
    expect(tuning.abilities.pulseRange).toBeGreaterThan(2);
    expect(tuning.abilities.bombCooldownSec).toBeGreaterThan(tuning.abilities.pulseCooldownSec);
    expect(tuning.abilities.bombRange).toBeGreaterThan(2);
    expect(tuning.abilities.threatSpawnIntervalSec).toBeGreaterThan(1);
    expect(tuning.abilities.threatMaxActive).toBeGreaterThanOrEqual(1);
    expect(tuning.abilities.threatSpeedMax).toBeGreaterThan(tuning.abilities.threatSpeedMin);
  });

  it('keeps overdrive tuning in practical combat bounds', () => {
    expect(tuning.overdrive.maxSec).toBeGreaterThan(1);
    expect(tuning.overdrive.triggerCharge).toBeGreaterThan(10);
    expect(tuning.overdrive.activationSec).toBeGreaterThan(0.5);
    expect(tuning.overdrive.cooldownFactor).toBeGreaterThan(0.3);
    expect(tuning.overdrive.cooldownFactor).toBeLessThanOrEqual(1);
    expect(tuning.overdrive.movementBonus).toBeGreaterThan(0);
    expect(tuning.overdrive.bombRangeBonus).toBeGreaterThanOrEqual(0);
    expect(tuning.overdrive.pulseRangeBonus).toBeGreaterThanOrEqual(0);
    expect(tuning.overdrive.decayPerSec).toBeGreaterThan(0);
  });

  it('keeps progression milestones and lesson map populated', () => {
    expect(tuning.progression.upgradeMilestones.length).toBeGreaterThan(0);
    expect(tuning.progression.upgradeOrder.length).toBe(tuning.progression.upgradeMilestones.length);
    expect(tuning.progression.lessonSceneMap.length).toBeGreaterThan(0);
  });
});
