import { describe, expect, it } from 'vitest';

import { connectors, tuning } from '../src/game/data';
import { effectiveMesoBudget } from '../src/game/fairness';
import { SeededRng } from '../src/game/rng';
import {
  canFireMesoEvent,
  canFireMicroEvent,
  canTriggerGuideCue,
  resolveConnectorMesoWarmupSec,
  resolveConnectorMicroChance,
  resolveScareRuleWindows
} from '../src/game/scareDirector';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function hasActionInEveryWindow(actionTimesSec: number[], windowSec: number, durationSec: number): boolean {
  for (let windowStart = 0; windowStart <= durationSec - windowSec; windowStart += 1) {
    const windowEnd = windowStart + windowSec;
    const hasAction = actionTimesSec.some((at) => at >= windowStart && at <= windowEnd);
    if (!hasAction) {
      return false;
    }
  }
  return true;
}

interface CadenceSimulationResult {
  maxSilentSec: number;
  actionTimesSec: number[];
}

function simulateConnectorCadence(connectorIndex: number, seed: number): CadenceSimulationResult {
  const connector = connectors[connectorIndex]!;
  const rng = new SeededRng(seed + connectorIndex * 4099);
  const rules = resolveScareRuleWindows({
    connectorRules: connector.rules,
    tuning: tuning.scareDirector
  });
  const durationSec = 180;
  const effectiveMesoMax = effectiveMesoBudget(connector.scareBudget.mesoEventsMax, false, 0);
  const guideCueMaxPerMinute = connector.rules.guideCueMaxPerMinute ?? 6;
  const cadenceWindowSec = Math.min(20, connector.rules.maxDeadAirSec ?? 20);

  let lastMicroAtSec = -100;
  let lastMesoAtSec = -100;
  let lastGuideCueAtSec = -100;
  let postPeakLowUntilSec = -100;
  let connectorMicroCount = 0;
  let connectorMesoCount = 0;
  let lastActionAtSec = 0;
  let maxSilentSec = 0;
  const guideCueHistorySec: number[] = [];
  const actionTimesSec: number[] = [];

  for (let second = 1; second <= durationSec; second += 1) {
    const chapterScalar = clamp01((connector.fromSceneIndex - 1) / 9);
    const elapsedScalar = clamp01(second / durationSec);
    const wave = 0.48 + chapterScalar * 0.22 + elapsedScalar * 0.12 + Math.sin((second + seed) * 0.11) * 0.08;
    const intensity = clamp01(wave + (rng.next() - 0.5) * 0.08);

    const silentForSec = second - lastActionAtSec;
    const inPostPeakLow = second < postPeakLowUntilSec;

    if (
      canFireMicroEvent({
        nowSec: second,
        lastMicroAtSec,
        connectorMicroCount,
        microEventsMax: connector.scareBudget.microEventsMax,
        microMinIntervalSec: tuning.scareDirector.microMinIntervalSec
      })
    ) {
      const microChance = resolveConnectorMicroChance({
        intensity,
        connectorElapsedSec: second,
        connectorMicroCount,
        microEventsMax: connector.scareBudget.microEventsMax,
        inPostPeakLow,
        comfortModeEnabled: false,
        assistActive: false
      });
      if (rng.next() < microChance) {
        connectorMicroCount += 1;
        lastMicroAtSec = second;
        lastActionAtSec = second;
        actionTimesSec.push(second);
      }
    }

    const connectorMesoWarmupSec = resolveConnectorMesoWarmupSec({
      fromSceneIndex: connector.fromSceneIndex,
      assistActive: false,
      connectorMesoCount,
      effectiveMesoMax
    });
    const mesoChance = clamp01(0.13 + intensity * 0.26 + chapterScalar * 0.09 - clamp01(connectorMesoCount / Math.max(1, effectiveMesoMax)) * 0.2);
    if (
      rng.next() < mesoChance &&
      canFireMesoEvent({
        nowSec: second,
        intensity,
        lastMesoAtSec,
        mesoCooldownSec: rules.mesoCooldownSec,
        inPostPeakLow: second < postPeakLowUntilSec,
        lastGuideCueAtSec,
        guideLockoutSec: rules.guideLockoutSec,
        connectorMesoCount,
        effectiveMesoMax,
        connectorStartedAtSec: 0,
        connectorWarmupSec: connectorMesoWarmupSec
      })
    ) {
      connectorMesoCount += 1;
      lastMesoAtSec = second;
      postPeakLowUntilSec = Math.max(postPeakLowUntilSec, second + rules.postPeakLowSec);
      lastActionAtSec = second;
      actionTimesSec.push(second);
    }

    if (
      second - lastActionAtSec >= cadenceWindowSec &&
      canTriggerGuideCue({
        nowSec: second,
        lastGuideCueAtSec,
        guideLockoutSec: rules.guideLockoutSec,
        guideCueHistorySec,
        guideCueMaxPerMinute
      })
    ) {
      lastGuideCueAtSec = second;
      guideCueHistorySec.push(second);
      lastActionAtSec = second;
      actionTimesSec.push(second);
    }

    maxSilentSec = Math.max(maxSilentSec, silentForSec);
  }

  maxSilentSec = Math.max(maxSilentSec, durationSec - lastActionAtSec);
  return {
    maxSilentSec,
    actionTimesSec
  };
}

describe('Scare cadence contract', () => {
  it('keeps connector cadence active with no dead-air regressions across fixed seeds', () => {
    for (let connectorIndex = 0; connectorIndex < connectors.length; connectorIndex += 1) {
      const connector = connectors[connectorIndex]!;
      const allowedMaxSilentSec = connector.rules.maxDeadAirSec ?? connector.rules.silenceDropSpacingSec + 2;
      for (let seed = 1; seed <= 256; seed += 1) {
        const result = simulateConnectorCadence(connectorIndex, seed);
        expect(result.maxSilentSec, `${connector.connectorId} seed ${seed} dead-air`).toBeLessThanOrEqual(allowedMaxSilentSec);
        expect(
          hasActionInEveryWindow(result.actionTimesSec, 20, 180),
          `${connector.connectorId} seed ${seed} rolling-20 cadence`
        ).toBe(true);
      }
    }
  });
});
