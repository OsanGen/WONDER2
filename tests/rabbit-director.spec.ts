import { describe, expect, it } from 'vitest';

import {
  rabbitRelocationVisibilityChance,
  resolveRabbitRelocationCadenceSec,
  resolveRabbitState,
  shouldAttemptRabbitRelocation,
  shouldExitRabbitCooldown,
  shouldHideRabbitAfterFullFlashPeek,
  shouldHideRabbitForAudioOnlySceneModes,
  shouldTriggerRabbitCapture
} from '../src/game/rabbit/director';

describe('Rabbit director policy', () => {
  it('resolves connector pressure/chase transitions deterministically', () => {
    const pressure = resolveRabbitState({
      phase: 'CONNECTOR',
      rabbitMode: 'CORNER_PEEK',
      rabbitState: 'STALK',
      rabbitCooldownSec: 0,
      safeZoneBlockedChase: false,
      scene11Unlocked: true,
      currentSceneIndex: 8,
      tension: 0.72,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.7,
      bankedBrains: 6
    });
    expect(pressure.nextState).toBe('PRESSURE');
    expect(pressure.forceHidden).toBe(false);
    expect(pressure.tier).toBe(2);

    const chase = resolveRabbitState({
      phase: 'CONNECTOR',
      rabbitMode: 'CORNER_PEEK',
      rabbitState: 'PRESSURE',
      rabbitCooldownSec: 0,
      safeZoneBlockedChase: false,
      scene11Unlocked: true,
      currentSceneIndex: 11,
      tension: 0.8,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.8,
      bankedBrains: 10
    });
    expect(chase.nextState).toBe('CHASE');
  });

  it('forces cooldown and hide when chase is blocked by safe zone', () => {
    const blocked = resolveRabbitState({
      phase: 'SCENE',
      rabbitMode: 'FULL_FLASH',
      rabbitState: 'CHASE',
      rabbitCooldownSec: 0.1,
      safeZoneBlockedChase: true,
      scene11Unlocked: true,
      currentSceneIndex: 6,
      tension: 0.92,
      postBrainWindowSec: 12,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.85,
      bankedBrains: 5
    });

    expect(blocked.nextState).toBe('COOLDOWN');
    expect(blocked.nextCooldownSec).toBeGreaterThanOrEqual(0.85);
    expect(blocked.forceHidden).toBe(true);
  });

  it('delays scene chase escalation when catch assist is active', () => {
    const assisted = resolveRabbitState({
      phase: 'SCENE',
      rabbitMode: 'FULL_FLASH',
      rabbitState: 'PRESSURE',
      rabbitCooldownSec: 0,
      safeZoneBlockedChase: false,
      catchAssistActive: true,
      catchesInCurrentScene: 3,
      scene11Unlocked: true,
      currentSceneIndex: 10,
      tension: 0.9,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.72,
      bankedBrains: 9
    });

    expect(assisted.nextState).toBe('OBSERVE');

    const overwhelmed = resolveRabbitState({
      phase: 'SCENE',
      rabbitMode: 'FULL_FLASH',
      rabbitState: 'PRESSURE',
      rabbitCooldownSec: 0,
      safeZoneBlockedChase: false,
      catchAssistActive: true,
      catchesInCurrentScene: 3,
      scene11Unlocked: true,
      currentSceneIndex: 10,
      tension: 0.98,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.72,
      bankedBrains: 9
    });

    expect(overwhelmed.nextState).toBe('CHASE');
  });

  it('gates relocation attempts by occlusion/state/visibility cadence', () => {
    expect(
      shouldAttemptRabbitRelocation({
        nowSec: 10,
        rabbitLastTeleportAtSec: 9.7,
        phase: 'CONNECTOR',
        rabbitState: 'OBSERVE',
        tier: 2,
        relocationAllowed: true
      })
    ).toBe(true);

    expect(
      shouldAttemptRabbitRelocation({
        nowSec: 10,
        rabbitLastTeleportAtSec: 9.95,
        phase: 'CONNECTOR',
        rabbitState: 'OBSERVE',
        tier: 2,
        relocationAllowed: true
      })
    ).toBe(false);

    expect(
      shouldAttemptRabbitRelocation({
        nowSec: 10,
        rabbitLastTeleportAtSec: 8,
        phase: 'CONNECTOR',
        rabbitState: 'CHASE',
        tier: 2,
        relocationAllowed: true
      })
    ).toBe(false);

    expect(
      shouldAttemptRabbitRelocation({
        nowSec: 10,
        rabbitLastTeleportAtSec: 7,
        phase: 'CONNECTOR',
        rabbitState: 'COOLDOWN',
        tier: 3,
        relocationAllowed: true
      })
    ).toBe(false);
  });

  it('derives relocation cadence from phase/state/tier', () => {
    expect(resolveRabbitRelocationCadenceSec('CONNECTOR', 'PRESSURE', 0)).toBeCloseTo(0.26);
    expect(resolveRabbitRelocationCadenceSec('CONNECTOR', 'PRESSURE', 3)).toBeCloseTo(0.2);
    expect(resolveRabbitRelocationCadenceSec('SCENE', 'OBSERVE', 2)).toBeCloseTo(0.24);
    expect(resolveRabbitRelocationCadenceSec('SCENE', 'STALK', 1)).toBeCloseTo(0.28);
  });

  it('applies scene pacing relocation cadence scales', () => {
    const baseConnector = resolveRabbitRelocationCadenceSec('CONNECTOR', 'OBSERVE', 2);
    const scaledConnector = resolveRabbitRelocationCadenceSec('CONNECTOR', 'OBSERVE', 2, {
      sceneIndex: 9,
      chaseTensionThresholdDoorsUnlocked: 0.78,
      chaseTensionThresholdLocked: 0.86,
      postBrainChaseThresholdDoorsUnlocked: 0.54,
      postBrainChaseThresholdLocked: 0.62,
      assistMinTension: 0.97,
      connectorPressureIntensity: 0.62,
      sceneRelocationCadenceScale: 1.1,
      connectorRelocationCadenceScale: 0.9,
      sceneRelocationVisibilityScale: 1.05,
      connectorRelocationVisibilityScale: 0.95,
      sceneSideRearBiasChance: 0.72,
      connectorSideRearBiasChance: 0.68,
      sceneFrontalRetreatDot: 0.82,
      fullFlashFrontalRetreatDot: 0.94
    });
    expect(scaledConnector).toBeCloseTo(baseConnector * 0.9);

    const baseScene = resolveRabbitRelocationCadenceSec('SCENE', 'STALK', 1);
    const scaledScene = resolveRabbitRelocationCadenceSec('SCENE', 'STALK', 1, {
      sceneIndex: 3,
      chaseTensionThresholdDoorsUnlocked: 0.92,
      chaseTensionThresholdLocked: 0.98,
      postBrainChaseThresholdDoorsUnlocked: 0.68,
      postBrainChaseThresholdLocked: 0.76,
      assistMinTension: 0.99,
      connectorPressureIntensity: 0.68,
      sceneRelocationCadenceScale: 1.15,
      connectorRelocationCadenceScale: 1.1,
      sceneRelocationVisibilityScale: 1.05,
      connectorRelocationVisibilityScale: 1.02,
      sceneSideRearBiasChance: 0.75,
      connectorSideRearBiasChance: 0.7,
      sceneFrontalRetreatDot: 0.79,
      fullFlashFrontalRetreatDot: 0.93
    });
    expect(scaledScene).toBeCloseTo(baseScene * 1.15);
  });

  it('respects scene pacing connector pressure threshold before entering PRESSURE', () => {
    const belowThreshold = resolveRabbitState({
      phase: 'CONNECTOR',
      rabbitMode: 'CORNER_PEEK',
      rabbitState: 'STALK',
      rabbitCooldownSec: 0,
      safeZoneBlockedChase: false,
      scenePacing: {
        sceneIndex: 8,
        chaseTensionThresholdDoorsUnlocked: 0.8,
        chaseTensionThresholdLocked: 0.88,
        postBrainChaseThresholdDoorsUnlocked: 0.56,
        postBrainChaseThresholdLocked: 0.64,
        assistMinTension: 0.97,
        connectorPressureIntensity: 0.75,
        sceneRelocationCadenceScale: 1.02,
        connectorRelocationCadenceScale: 1.04,
        sceneRelocationVisibilityScale: 0.9,
        connectorRelocationVisibilityScale: 0.92,
        sceneSideRearBiasChance: 0.78,
        connectorSideRearBiasChance: 0.74,
        sceneFrontalRetreatDot: 0.8,
        fullFlashFrontalRetreatDot: 0.92
      },
      scene11Unlocked: true,
      currentSceneIndex: 8,
      tension: 0.3,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.7,
      bankedBrains: 0
    });
    expect(belowThreshold.nextState).toBe('STALK');

    const aboveThreshold = resolveRabbitState({
      phase: 'CONNECTOR',
      rabbitMode: 'CORNER_PEEK',
      rabbitState: 'STALK',
      rabbitCooldownSec: 0,
      safeZoneBlockedChase: false,
      scenePacing: {
        sceneIndex: 8,
        chaseTensionThresholdDoorsUnlocked: 0.8,
        chaseTensionThresholdLocked: 0.88,
        postBrainChaseThresholdDoorsUnlocked: 0.56,
        postBrainChaseThresholdLocked: 0.64,
        assistMinTension: 0.97,
        connectorPressureIntensity: 0.75,
        sceneRelocationCadenceScale: 1.02,
        connectorRelocationCadenceScale: 1.04,
        sceneRelocationVisibilityScale: 0.9,
        connectorRelocationVisibilityScale: 0.92,
        sceneSideRearBiasChance: 0.78,
        connectorSideRearBiasChance: 0.74,
        sceneFrontalRetreatDot: 0.8,
        fullFlashFrontalRetreatDot: 0.92
      },
      scene11Unlocked: true,
      currentSceneIndex: 8,
      tension: 0.3,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.8,
      bankedBrains: 0
    });
    expect(aboveThreshold.nextState).toBe('PRESSURE');
  });

  it('computes relocation visibility chance by phase/mode/tier', () => {
    expect(
      rabbitRelocationVisibilityChance({
        phase: 'CONNECTOR',
        rabbitState: 'PRESSURE',
        rabbitMode: 'CORNER_PEEK',
        tier: 3
      })
    ).toBeCloseTo(0.32);

    expect(
      rabbitRelocationVisibilityChance({
        phase: 'SCENE',
        rabbitState: 'OBSERVE',
        rabbitMode: 'CORNER_PEEK',
        tier: 1
      })
    ).toBeCloseTo(0.42);

    expect(
      rabbitRelocationVisibilityChance({
        phase: 'SCENE',
        rabbitState: 'STALK',
        rabbitMode: 'CORNER_PEEK',
        tier: 1
      })
    ).toBe(0);

    expect(
      rabbitRelocationVisibilityChance({
        phase: 'CONNECTOR',
        rabbitState: 'PRESSURE',
        rabbitMode: 'CORNER_PEEK',
        tier: 3,
        scenePacing: {
          sceneIndex: 10,
          chaseTensionThresholdDoorsUnlocked: 0.76,
          chaseTensionThresholdLocked: 0.84,
          postBrainChaseThresholdDoorsUnlocked: 0.52,
          postBrainChaseThresholdLocked: 0.6,
          assistMinTension: 0.96,
          connectorPressureIntensity: 0.61,
          sceneRelocationCadenceScale: 0.94,
          connectorRelocationCadenceScale: 0.87,
          sceneRelocationVisibilityScale: 1.08,
          connectorRelocationVisibilityScale: 1.1,
          sceneSideRearBiasChance: 0.72,
          connectorSideRearBiasChance: 0.67,
          sceneFrontalRetreatDot: 0.77,
          fullFlashFrontalRetreatDot: 0.91
        }
      })
    ).toBeCloseTo(0.352);
  });

  it('keeps hide/cooldown/capture guards deterministic', () => {
    expect(shouldHideRabbitForAudioOnlySceneModes('SCENE', 'AUDIO_ONLY', 'STALK')).toBe(true);
    expect(shouldHideRabbitForAudioOnlySceneModes('CONNECTOR', 'AUDIO_ONLY', 'STALK')).toBe(false);

    expect(shouldHideRabbitAfterFullFlashPeek('SCENE', 'FULL_FLASH', true, 'OBSERVE', 20, 19)).toBe(true);
    expect(shouldHideRabbitAfterFullFlashPeek('SCENE', 'FULL_FLASH', true, 'CHASE', 20, 19)).toBe(false);

    expect(shouldExitRabbitCooldown('COOLDOWN', 0)).toBe(true);
    expect(shouldExitRabbitCooldown('COOLDOWN', 0.1)).toBe(false);

    expect(shouldTriggerRabbitCapture(1.1, 1.2, true, 0.4)).toBe(true);
    expect(shouldTriggerRabbitCapture(1.1, 1.2, false, 0.7)).toBe(false);
    expect(shouldTriggerRabbitCapture(1.3, 1.2, true, 1)).toBe(false);
  });
});
