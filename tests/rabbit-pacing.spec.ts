import { describe, expect, it } from 'vitest';

import { rabbitScenePacing, scenes } from '../src/game/data';

describe('Rabbit scene pacing data contract', () => {
  it('provides one pacing profile per scene index', () => {
    const sceneIndexes = scenes.map((scene) => scene.index).sort((a, b) => a - b);
    const pacingIndexes = rabbitScenePacing.map((profile) => profile.sceneIndex).sort((a, b) => a - b);
    expect(pacingIndexes).toEqual(sceneIndexes);
  });

  it('ramps chase and connector pressure thresholds down over chapter progression', () => {
    const ordered = [...rabbitScenePacing].sort((a, b) => a.sceneIndex - b.sceneIndex);
    const first = ordered[0];
    const last = ordered[ordered.length - 1];

    expect(first.chaseTensionThresholdDoorsUnlocked).toBeGreaterThan(last.chaseTensionThresholdDoorsUnlocked);
    expect(first.postBrainChaseThresholdDoorsUnlocked).toBeGreaterThan(last.postBrainChaseThresholdDoorsUnlocked);
    expect(first.connectorPressureIntensity).toBeGreaterThan(last.connectorPressureIntensity);
    expect(first.sceneRelocationCadenceScale).toBeGreaterThan(last.sceneRelocationCadenceScale);
    expect(first.connectorRelocationCadenceScale).toBeGreaterThan(last.connectorRelocationCadenceScale);
    expect(first.sceneRelocationVisibilityScale).toBeLessThan(last.sceneRelocationVisibilityScale);
    expect(first.connectorRelocationVisibilityScale).toBeLessThan(last.connectorRelocationVisibilityScale);
    expect(first.sceneSideRearBiasChance).toBeGreaterThan(last.sceneSideRearBiasChance);
    expect(first.connectorSideRearBiasChance).toBeGreaterThan(last.connectorSideRearBiasChance);
  });

  it('keeps per-scene pacing thresholds in sane bounds', () => {
    for (const profile of rabbitScenePacing) {
      expect(profile.chaseTensionThresholdDoorsUnlocked).toBeGreaterThan(0);
      expect(profile.chaseTensionThresholdDoorsUnlocked).toBeLessThanOrEqual(1.1);
      expect(profile.chaseTensionThresholdLocked).toBeGreaterThanOrEqual(
        profile.chaseTensionThresholdDoorsUnlocked
      );
      expect(profile.postBrainChaseThresholdDoorsUnlocked).toBeGreaterThan(0);
      expect(profile.postBrainChaseThresholdDoorsUnlocked).toBeLessThanOrEqual(
        profile.chaseTensionThresholdDoorsUnlocked
      );
      expect(profile.postBrainChaseThresholdLocked).toBeGreaterThanOrEqual(
        profile.postBrainChaseThresholdDoorsUnlocked
      );
      expect(profile.assistMinTension).toBeGreaterThan(0.8);
      expect(profile.assistMinTension).toBeLessThanOrEqual(1.1);
      expect(profile.connectorPressureIntensity).toBeGreaterThan(0);
      expect(profile.connectorPressureIntensity).toBeLessThanOrEqual(1);
      expect(profile.sceneRelocationCadenceScale).toBeGreaterThan(0.5);
      expect(profile.sceneRelocationCadenceScale).toBeLessThanOrEqual(1.5);
      expect(profile.connectorRelocationCadenceScale).toBeGreaterThan(0.5);
      expect(profile.connectorRelocationCadenceScale).toBeLessThanOrEqual(1.5);
      expect(profile.sceneRelocationVisibilityScale).toBeGreaterThan(0.4);
      expect(profile.sceneRelocationVisibilityScale).toBeLessThanOrEqual(1.5);
      expect(profile.connectorRelocationVisibilityScale).toBeGreaterThan(0.4);
      expect(profile.connectorRelocationVisibilityScale).toBeLessThanOrEqual(1.5);
      expect(profile.sceneSideRearBiasChance).toBeGreaterThanOrEqual(0);
      expect(profile.sceneSideRearBiasChance).toBeLessThanOrEqual(1);
      expect(profile.connectorSideRearBiasChance).toBeGreaterThanOrEqual(0);
      expect(profile.connectorSideRearBiasChance).toBeLessThanOrEqual(1);
      expect(profile.sceneFrontalRetreatDot).toBeGreaterThanOrEqual(-1);
      expect(profile.sceneFrontalRetreatDot).toBeLessThanOrEqual(1);
      expect(profile.fullFlashFrontalRetreatDot).toBeGreaterThanOrEqual(profile.sceneFrontalRetreatDot);
      expect(profile.fullFlashFrontalRetreatDot).toBeLessThanOrEqual(1);
    }
  });
});
