import { describe, expect, it } from 'vitest';

import { computeBehaviorTags, predictAction } from '../src/game/rabbit/awareness';
import { canRelocateByOcclusion, openTeleportWindow } from '../src/game/rabbit/navigation';
import { resolveIdleState, shouldEnterChase, tierFromBankedBrains } from '../src/game/rabbit/pressure';

describe('Rabbit behavior stack', () => {
  it('maps banked brains to escalation tiers', () => {
    expect(tierFromBankedBrains(0)).toBe(0);
    expect(tierFromBankedBrains(2)).toBe(1);
    expect(tierFromBankedBrains(6)).toBe(2);
    expect(tierFromBankedBrains(10)).toBe(3);
  });

  it('requires chase gates to pass before entering chase', () => {
    expect(
      shouldEnterChase({
        phase: 'CONNECTOR',
        rabbitMode: 'CORNER_PEEK',
        rabbitCooldownSec: 0,
        safeZoneBlockedChase: false,
        scene11Unlocked: true,
        currentSceneIndex: 8,
        tension: 0.8,
        postBrainWindowSec: 0,
        doorsAlwaysUnlocked: true
      })
    ).toBe(true);

    expect(
      shouldEnterChase({
        phase: 'SCENE',
        rabbitMode: 'AUDIO_ONLY',
        rabbitCooldownSec: 0,
        safeZoneBlockedChase: true,
        scene11Unlocked: true,
        currentSceneIndex: 5,
        tension: 0.92,
        postBrainWindowSec: 12,
        doorsAlwaysUnlocked: true
      })
    ).toBe(false);

    expect(
      shouldEnterChase({
        phase: 'SCENE',
        rabbitMode: 'FULL_FLASH',
        rabbitCooldownSec: 0,
        safeZoneBlockedChase: false,
        catchAssistActive: true,
        catchesInCurrentScene: 3,
        scene11Unlocked: true,
        currentSceneIndex: 10,
        tension: 0.9,
        postBrainWindowSec: 0,
        doorsAlwaysUnlocked: true
      })
    ).toBe(false);

    expect(
      shouldEnterChase({
        phase: 'SCENE',
        rabbitMode: 'FULL_FLASH',
        rabbitCooldownSec: 0,
        safeZoneBlockedChase: false,
        catchAssistActive: true,
        catchesInCurrentScene: 3,
        scene11Unlocked: true,
        currentSceneIndex: 10,
        tension: 0.98,
        postBrainWindowSec: 0,
        doorsAlwaysUnlocked: true
      })
    ).toBe(true);

    expect(
      shouldEnterChase({
        phase: 'SCENE',
        rabbitMode: 'FULL_FLASH',
        rabbitCooldownSec: 0,
        safeZoneBlockedChase: false,
        scenePacing: {
          sceneIndex: 8,
          chaseTensionThresholdDoorsUnlocked: 0.9,
          chaseTensionThresholdLocked: 0.98,
          postBrainChaseThresholdDoorsUnlocked: 0.7,
          postBrainChaseThresholdLocked: 0.78,
          assistMinTension: 0.96,
          connectorPressureIntensity: 0.62,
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
        tension: 0.85,
        postBrainWindowSec: 0,
        doorsAlwaysUnlocked: true
      })
    ).toBe(false);

    expect(
      shouldEnterChase({
        phase: 'SCENE',
        rabbitMode: 'FULL_FLASH',
        rabbitCooldownSec: 0,
        safeZoneBlockedChase: false,
        scenePacing: {
          sceneIndex: 8,
          chaseTensionThresholdDoorsUnlocked: 0.9,
          chaseTensionThresholdLocked: 0.98,
          postBrainChaseThresholdDoorsUnlocked: 0.7,
          postBrainChaseThresholdLocked: 0.78,
          assistMinTension: 0.96,
          connectorPressureIntensity: 0.62,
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
        tension: 0.72,
        postBrainWindowSec: 8,
        doorsAlwaysUnlocked: true
      })
    ).toBe(true);
  });

  it('keeps occlusion windows explicit for relocation', () => {
    const opened = openTeleportWindow(10, 'DOOR_TRANSITION', -100);
    expect(canRelocateByOcclusion(10.2, opened)).toBe(true);
    expect(canRelocateByOcclusion(11.5, opened)).toBe(false);
  });

  it('derives prediction tags from behavior telemetry', () => {
    const tags = computeBehaviorTags({
      nowSec: 100,
      sprintingSec: 3,
      stillnessSec: 0,
      panicLookSec: 1.2,
      phoneOpenSec: 0,
      doorFixatedSec: 1.8,
      rabbitStareSec: 0,
      transitionHistory: []
    });

    const prediction = predictAction(tags);
    expect(prediction.action).toBe('OPEN_DOOR');
    expect(prediction.confidence).toBeGreaterThanOrEqual(0.65);
  });

  it('resolves non-chase idle states by phase and tier', () => {
    expect(resolveIdleState('CONNECTOR', 0.7, 'CORNER_PEEK', 2)).toBe('PRESSURE');
    expect(resolveIdleState('SCENE', 0.2, 'AUDIO_ONLY', 0)).toBe('STALK');
  });
});
