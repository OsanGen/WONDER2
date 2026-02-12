import { describe, expect, it } from 'vitest';

import {
  collectSideOrRearSpawnIndexes,
  collectSideOrRearSpawns,
  pickSpawnIndexWithAntiRepeat,
  resolveSideRearBiasChance,
  shouldForceFrontalRetreat,
  shouldPreferSideRearSpawns
} from '../src/game/rabbit/presence';

describe('Rabbit presence helpers', () => {
  it('collects side/rear spawn indexes relative to camera forward', () => {
    const spawns = [
      { x: 0, y: 0, z: 4 },
      { x: -3, y: 0, z: 0 },
      { x: 3, y: 0, z: 0 },
      { x: 0, y: 0, z: -4 }
    ];
    const indexes = collectSideOrRearSpawnIndexes(
      spawns,
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 }
    );
    expect(indexes).toEqual([1, 2, 3]);

    const points = collectSideOrRearSpawns(spawns, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    expect(points).toEqual([spawns[1], spawns[2], spawns[3]]);
  });

  it('avoids immediate spawn-index repeats when alternatives exist', () => {
    const pickedLow = pickSpawnIndexWithAntiRepeat([0, 1, 2], 1, () => 0);
    const pickedHigh = pickSpawnIndexWithAntiRepeat([0, 1, 2], 1, () => 0.99);
    expect(pickedLow).toBe(0);
    expect(pickedHigh).toBe(2);
  });

  it('falls back safely for empty or single-candidate pools', () => {
    expect(pickSpawnIndexWithAntiRepeat([], -1, () => 0.4)).toBe(-1);
    expect(pickSpawnIndexWithAntiRepeat([4], 4, () => 0.7)).toBe(4);
  });

  it('resolves side/rear bias chance from phase-scene pacing profiles', () => {
    const profile = {
      sceneIndex: 9,
      chaseTensionThresholdDoorsUnlocked: 0.78,
      chaseTensionThresholdLocked: 0.86,
      postBrainChaseThresholdDoorsUnlocked: 0.54,
      postBrainChaseThresholdLocked: 0.62,
      assistMinTension: 0.97,
      connectorPressureIntensity: 0.62,
      sceneRelocationCadenceScale: 0.97,
      connectorRelocationCadenceScale: 0.91,
      sceneRelocationVisibilityScale: 1.05,
      connectorRelocationVisibilityScale: 1.03,
      sceneSideRearBiasChance: 0.71,
      connectorSideRearBiasChance: 0.66,
      sceneFrontalRetreatDot: 0.82,
      fullFlashFrontalRetreatDot: 0.95
    } as const;

    expect(resolveSideRearBiasChance('SCENE', profile)).toBeCloseTo(0.71);
    expect(resolveSideRearBiasChance('CONNECTOR', profile)).toBeCloseTo(0.66);
    expect(resolveSideRearBiasChance('SCENE')).toBe(1);
  });

  it('applies side/rear bias chance deterministically', () => {
    const profile = {
      sceneIndex: 4,
      chaseTensionThresholdDoorsUnlocked: 0.9,
      chaseTensionThresholdLocked: 0.96,
      postBrainChaseThresholdDoorsUnlocked: 0.66,
      postBrainChaseThresholdLocked: 0.74,
      assistMinTension: 0.98,
      connectorPressureIntensity: 0.67,
      sceneRelocationCadenceScale: 1.15,
      connectorRelocationCadenceScale: 1.08,
      sceneRelocationVisibilityScale: 0.82,
      connectorRelocationVisibilityScale: 0.72,
      sceneSideRearBiasChance: 0.8,
      connectorSideRearBiasChance: 0.7,
      sceneFrontalRetreatDot: 0.78,
      fullFlashFrontalRetreatDot: 0.92
    } as const;

    expect(shouldPreferSideRearSpawns('SCENE', profile, () => 0.79)).toBe(true);
    expect(shouldPreferSideRearSpawns('SCENE', profile, () => 0.81)).toBe(false);
    expect(shouldPreferSideRearSpawns('CONNECTOR', profile, () => 0.69)).toBe(true);
    expect(shouldPreferSideRearSpawns('CONNECTOR', profile, () => 0.71)).toBe(false);
  });

  it('uses scene-profile frontal retreat thresholds by presence mode', () => {
    const profile = {
      sceneIndex: 6,
      chaseTensionThresholdDoorsUnlocked: 0.86,
      chaseTensionThresholdLocked: 0.92,
      postBrainChaseThresholdDoorsUnlocked: 0.62,
      postBrainChaseThresholdLocked: 0.7,
      assistMinTension: 0.98,
      connectorPressureIntensity: 0.65,
      sceneRelocationCadenceScale: 1.08,
      connectorRelocationCadenceScale: 1.01,
      sceneRelocationVisibilityScale: 0.91,
      connectorRelocationVisibilityScale: 0.82,
      sceneSideRearBiasChance: 0.74,
      connectorSideRearBiasChance: 0.71,
      sceneFrontalRetreatDot: 0.79,
      fullFlashFrontalRetreatDot: 0.93
    } as const;

    expect(shouldForceFrontalRetreat(0.8, 'CORNER_PEEK', profile)).toBe(true);
    expect(shouldForceFrontalRetreat(0.78, 'CORNER_PEEK', profile)).toBe(false);
    expect(shouldForceFrontalRetreat(0.94, 'FULL_FLASH', profile)).toBe(true);
    expect(shouldForceFrontalRetreat(0.92, 'FULL_FLASH', profile)).toBe(false);
  });
});
