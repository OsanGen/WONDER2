import { describe, expect, it } from 'vitest';

import { resolveAudioTargets } from '../src/game/audio';
import { connectors, rabbitScenePacing, sceneVisuals, tuning, visualPolicies } from '../src/game/data';

describe('Impact polish bounds', () => {
  it('keeps comfort caps and visual policy guardrails intact', () => {
    expect(tuning.comfort.flashMaxMs).toBeGreaterThan(0);
    expect(tuning.comfort.flashMaxMs).toBeLessThanOrEqual(320);
    expect(tuning.comfort.vignetteCap).toBeGreaterThan(0);
    expect(tuning.comfort.vignetteCap).toBeLessThanOrEqual(1);
    expect(tuning.comfort.caCap).toBeGreaterThan(0);
    expect(tuning.comfort.caCap).toBeLessThanOrEqual(1);

    const policyById = new Map(visualPolicies.map((policy) => [policy.policyId, policy]));
    for (const visual of sceneVisuals) {
      const policy = policyById.get(visual.policyId);
      expect(policy, `${visual.sceneId} missing visual policy`).toBeTruthy();
      if (!policy) {
        continue;
      }
      expect(visual.copyCompressionPct).toBeGreaterThanOrEqual(policy.copyCompression.minPct);
      expect(visual.copyCompressionPct).toBeLessThanOrEqual(policy.copyCompression.maxPct);
      expect(policy.maxCuesPerScene).toBe(1);
    }
  });

  it('ramps intensity signals toward late chapters while preserving readability constraints', () => {
    const connectorsOrdered = [...connectors].sort((a, b) => a.fromSceneIndex - b.fromSceneIndex);
    const pacingOrdered = [...rabbitScenePacing].sort((a, b) => a.sceneIndex - b.sceneIndex);
    const firstConnector = connectorsOrdered[0]!;
    const lastConnector = connectorsOrdered[connectorsOrdered.length - 1]!;
    const firstPacing = pacingOrdered[0]!;
    const lastPacing = pacingOrdered[pacingOrdered.length - 1]!;

    expect(firstConnector.scareBudget.microEventsMax).toBeLessThan(lastConnector.scareBudget.microEventsMax);
    expect(firstConnector.scareBudget.mesoEventsMax).toBeLessThanOrEqual(lastConnector.scareBudget.mesoEventsMax);
    expect(firstConnector.rules.lostGuideSec).toBeGreaterThan(lastConnector.rules.lostGuideSec);
    expect(firstConnector.rules.mesoCooldownSec).toBeGreaterThanOrEqual(lastConnector.rules.mesoCooldownSec);
    expect(firstPacing.chaseTensionThresholdDoorsUnlocked).toBeGreaterThan(lastPacing.chaseTensionThresholdDoorsUnlocked);
    expect(firstPacing.postBrainChaseThresholdDoorsUnlocked).toBeGreaterThan(
      lastPacing.postBrainChaseThresholdDoorsUnlocked
    );
    expect(firstPacing.connectorPressureIntensity).toBeGreaterThan(lastPacing.connectorPressureIntensity);
  });

  it('keeps audio pulse/gain envelopes bounded under combined panic and overdrive pressure', () => {
    const extreme = resolveAudioTargets({
      profileHz: 58,
      profileGain: 0.02,
      tension: 1,
      isChase: true,
      corridorPressure: 5,
      rush: 1,
      routeChain: 0,
      overdrive: 1,
      telegraphPanic: 1,
      telegraphCommit: 0
    });
    const relieved = resolveAudioTargets({
      profileHz: 58,
      profileGain: 0.02,
      tension: 0.72,
      isChase: false,
      corridorPressure: 2,
      rush: 0.2,
      routeChain: 1,
      overdrive: 0.3,
      telegraphPanic: 0.3,
      telegraphCommit: 0.5
    });

    expect(extreme.targetGain).toBeLessThanOrEqual(0.12);
    expect(extreme.pulse).toBeLessThanOrEqual(0.36);
    expect(extreme.targetFreq).toBeGreaterThan(relieved.targetFreq);
    expect(extreme.targetGain).toBeGreaterThan(relieved.targetGain);
  });
});
