import { describe, expect, it } from 'vitest';

import {
  canStartAmbientThreatSpawn,
  canQueueThreatSpawn,
  canStartPressureBreach,
  formatDirectedTelegraphCue,
  resolveAmbientThreatLeadSec,
  resolveAmbientThreatSpawnChance,
  resolveDecoySpawnChance,
  resolvePressureBreachChance,
  resolvePressureBreachLeadSec
} from '../src/game/threatSpawnPolicy';

describe('Threat spawn policy', () => {
  it('gates queued threat capacity', () => {
    expect(
      canQueueThreatSpawn({
        hasQueuedThreat: false,
        activeThreatCount: 1,
        maxActiveThreats: 3
      })
    ).toBe(true);

    expect(
      canQueueThreatSpawn({
        hasQueuedThreat: true,
        activeThreatCount: 1,
        maxActiveThreats: 3
      })
    ).toBe(false);

    expect(
      canQueueThreatSpawn({
        hasQueuedThreat: false,
        activeThreatCount: 3,
        maxActiveThreats: 3
      })
    ).toBe(false);
  });

  it('gates pressure breach by phase/pressure/cadence/capacity', () => {
    expect(
      canStartPressureBreach({
        phase: 'CONNECTOR',
        corridorPressureSec: 3.2,
        hasQueuedThreat: false,
        activeThreatCount: 1,
        maxActiveThreats: 3,
        nowSec: 40,
        lastThreatSpawnAtSec: 35,
        cadenceFloorSec: 2
      })
    ).toBe(true);

    expect(
      canStartPressureBreach({
        phase: 'SCENE',
        corridorPressureSec: 3.2,
        hasQueuedThreat: false,
        activeThreatCount: 1,
        maxActiveThreats: 3,
        nowSec: 40,
        lastThreatSpawnAtSec: 35,
        cadenceFloorSec: 2
      })
    ).toBe(false);

    expect(
      canStartPressureBreach({
        phase: 'CONNECTOR',
        corridorPressureSec: 2.9,
        hasQueuedThreat: false,
        activeThreatCount: 1,
        maxActiveThreats: 3,
        nowSec: 40,
        lastThreatSpawnAtSec: 35,
        cadenceFloorSec: 2
      })
    ).toBe(false);

    expect(
      canStartPressureBreach({
        phase: 'CONNECTOR',
        corridorPressureSec: 3.2,
        hasQueuedThreat: false,
        activeThreatCount: 1,
        maxActiveThreats: 3,
        nowSec: 36,
        lastThreatSpawnAtSec: 35,
        cadenceFloorSec: 2
      })
    ).toBe(false);
  });

  it('computes bounded pressure breach chance from pressure/dread/intensity', () => {
    const low = resolvePressureBreachChance({
      corridorPressureSec: 3.05,
      dreadWindowSec: 0,
      intensity: 0
    });
    expect(low).toBeCloseTo(0.18);

    const high = resolvePressureBreachChance({
      corridorPressureSec: 9,
      dreadWindowSec: 10,
      intensity: 1
    });
    expect(high).toBe(0.9);
  });

  it('computes pressure breach lead with dread compression and lesson bonus', () => {
    expect(resolvePressureBreachLeadSec(false, 0)).toBeCloseTo(0.2);
    expect(resolvePressureBreachLeadSec(true, 0)).toBeCloseTo(0.28);
    expect(resolvePressureBreachLeadSec(false, 20)).toBeGreaterThanOrEqual(0.14);
    expect(resolvePressureBreachLeadSec(true, 20)).toBeGreaterThanOrEqual(0.14);
  });

  it('formats directed telegraph cue only with voice prediction enabled', () => {
    expect(formatDirectedTelegraphCue('LEFT', false)).toBe('');
    expect(formatDirectedTelegraphCue('LEFT', true)).toBe(' LEFT.');
    expect(formatDirectedTelegraphCue('REAR', true)).toBe(' BEHIND.');
    expect(formatDirectedTelegraphCue(null, true)).toBe('');
  });

  it('gates ambient threat spawn windows', () => {
    expect(
      canStartAmbientThreatSpawn({
        spawnWindowOpen: true,
        hasQueuedThreat: false,
        gauntletShotsRemaining: 0,
        activeThreatCount: 1,
        maxActiveThreats: 4,
        nowSec: 20,
        lastThreatSpawnAtSec: 10,
        spawnCadenceSec: 2
      })
    ).toBe(true);

    expect(
      canStartAmbientThreatSpawn({
        spawnWindowOpen: false,
        hasQueuedThreat: false,
        gauntletShotsRemaining: 0,
        activeThreatCount: 1,
        maxActiveThreats: 4,
        nowSec: 20,
        lastThreatSpawnAtSec: 10,
        spawnCadenceSec: 2
      })
    ).toBe(false);

    expect(
      canStartAmbientThreatSpawn({
        spawnWindowOpen: true,
        hasQueuedThreat: false,
        gauntletShotsRemaining: 1,
        activeThreatCount: 1,
        maxActiveThreats: 4,
        nowSec: 20,
        lastThreatSpawnAtSec: 10,
        spawnCadenceSec: 2
      })
    ).toBe(false);
  });

  it('resolves ambient spawn chance and lead by phase, dread, and tempo', () => {
    expect(resolveAmbientThreatSpawnChance('CONNECTOR', true)).toBe(0.95);
    expect(resolveAmbientThreatSpawnChance('CONNECTOR', false)).toBe(0.8);
    expect(resolveAmbientThreatSpawnChance('SCENE', false)).toBe(0.45);

    const calmLead = resolveAmbientThreatLeadSec({
      hasVoicePrediction: false,
      telegraphMs: 520,
      leadJitterRoll: 0.5,
      phase: 'SCENE',
      executionTempoNormalized: 0.8,
      dreadActive: false
    });
    const pressuredLead = resolveAmbientThreatLeadSec({
      hasVoicePrediction: true,
      telegraphMs: 520,
      leadJitterRoll: 0.5,
      phase: 'CONNECTOR',
      executionTempoNormalized: 0.8,
      dreadActive: true
    });
    expect(calmLead).toBeGreaterThanOrEqual(0.22);
    expect(pressuredLead).toBeGreaterThanOrEqual(0.16);
    expect(pressuredLead).toBeLessThan(calmLead + 0.2);
  });

  it('resolves decoy chance by profile and pressure', () => {
    const drifterCalm = resolveDecoySpawnChance('DRIFTER', 0, 'SCENE');
    const phaseHot = resolveDecoySpawnChance('PHASE', 4.5, 'CONNECTOR');
    expect(drifterCalm).toBe(0.2);
    expect(phaseHot).toBeGreaterThan(drifterCalm);
    expect(phaseHot).toBeLessThanOrEqual(0.78);
  });
});
