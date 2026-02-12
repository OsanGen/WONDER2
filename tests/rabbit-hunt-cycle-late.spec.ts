import { describe, expect, it } from 'vitest';

import { getRabbitScenePacing } from '../src/game/data';
import { resolveRabbitState, shouldExitRabbitCooldown } from '../src/game/rabbit/director';
import { SeededRng } from '../src/game/rng';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

interface HuntSimulationResult {
  bursts: number[];
  immediateRechaseViolation: boolean;
}

function simulateLateSceneHunt(sceneIndex: number, seed: number, assistActive: boolean): HuntSimulationResult {
  const rng = new SeededRng(seed * 97 + sceneIndex * 31 + (assistActive ? 11 : 3));
  const scenePacing = getRabbitScenePacing(sceneIndex);
  const burstMinSec = scenePacing.burstDurationMinSec ?? 1.4;
  const burstMaxSec = scenePacing.burstDurationMaxSec ?? 4.2;
  const burstWindowSec = scenePacing.burstPressureWindowSec ?? 2.6;
  const retreatRecoveryFloorSec = scenePacing.retreatRecoveryFloorSec ?? 0.85;

  let rabbitState: ReturnType<typeof resolveRabbitState>['nextState'] = 'STALK';
  let rabbitCooldownSec = 0;
  let immediateRechaseViolation = false;
  let burstStartedAt = -1;
  let activeBurstTargetSec = burstWindowSec;
  const bursts: number[] = [];

  const dt = 0.1;
  const durationSec = 46;

  for (let nowSec = 0; nowSec <= durationSec; nowSec += dt) {
    if (rabbitCooldownSec > 0) {
      rabbitCooldownSec = Math.max(0, rabbitCooldownSec - dt);
    }

    const wave = Math.sin(nowSec * 1.1 + seed * 0.07) * 0.03;
    const baseTension = assistActive ? 1.02 : 0.94;
    const relief = rabbitState === 'COOLDOWN' ? 0.28 : 0;
    const spike = rng.next() < 0.015 ? 0.07 : 0;
    const tension = clamp(baseTension + wave + spike - relief, 0.72, 1.05);

    let safeZoneBlockedChase = false;
    if (rabbitState === 'CHASE' && burstStartedAt >= 0 && nowSec - burstStartedAt >= activeBurstTargetSec) {
      safeZoneBlockedChase = true;
    }

    const resolved = resolveRabbitState({
      phase: 'CONNECTOR',
      rabbitMode: 'FULL_FLASH',
      rabbitState,
      rabbitCooldownSec,
      safeZoneBlockedChase,
      catchAssistActive: assistActive,
      catchesInCurrentScene: assistActive ? 3 : 0,
      scenePacing,
      scene11Unlocked: true,
      currentSceneIndex: sceneIndex,
      tension,
      postBrainWindowSec: 0,
      doorsAlwaysUnlocked: true,
      directorIntensity: 0.86,
      bankedBrains: Math.max(8, sceneIndex - 1)
    });

    if (rabbitState !== 'CHASE' && resolved.nextState === 'CHASE') {
      burstStartedAt = nowSec;
      const jitter = (rng.next() - 0.5) * 0.9;
      activeBurstTargetSec = clamp(burstWindowSec + jitter, burstMinSec, burstMaxSec);
    }

    if (rabbitState === 'CHASE' && resolved.nextState !== 'CHASE' && burstStartedAt >= 0) {
      bursts.push(nowSec - burstStartedAt);
      burstStartedAt = -1;
    }

    if (resolved.nextState === 'COOLDOWN') {
      rabbitCooldownSec = resolved.nextCooldownSec;
      if (resolved.nextCooldownSec < retreatRecoveryFloorSec) {
        immediateRechaseViolation = true;
      }
    }

    if (rabbitCooldownSec > 0 && resolved.nextState === 'CHASE') {
      immediateRechaseViolation = true;
    }

    rabbitState = resolved.nextState;
    if (shouldExitRabbitCooldown(rabbitState, rabbitCooldownSec)) {
      rabbitState = 'STALK';
    }
  }

  return {
    bursts,
    immediateRechaseViolation
  };
}

describe('Late-game rabbit hunt-cycle contract', () => {
  it('keeps burst/retreat/cooldown shape bounded and deterministic for scenes 9-11', () => {
    for (const sceneIndex of [9, 10, 11]) {
      const scenePacing = getRabbitScenePacing(sceneIndex);
      const burstMinSec = scenePacing.burstDurationMinSec ?? 1.4;
      const burstMaxSec = scenePacing.burstDurationMaxSec ?? 4.2;
      const retreatRecoveryFloorSec = scenePacing.retreatRecoveryFloorSec ?? 0.85;

      const forcedRetreat = resolveRabbitState({
        phase: 'SCENE',
        rabbitMode: 'FULL_FLASH',
        rabbitState: 'CHASE',
        rabbitCooldownSec: 0.1,
        safeZoneBlockedChase: true,
        scenePacing,
        scene11Unlocked: true,
        currentSceneIndex: sceneIndex,
        tension: 1,
        postBrainWindowSec: 1,
        doorsAlwaysUnlocked: true,
        directorIntensity: 0.9,
        bankedBrains: 10
      });
      expect(forcedRetreat.nextState, `scene ${sceneIndex} forced retreat state`).toBe('COOLDOWN');
      expect(forcedRetreat.nextCooldownSec, `scene ${sceneIndex} retreat cooldown floor`).toBeGreaterThanOrEqual(
        retreatRecoveryFloorSec
      );

      for (const assistActive of [false, true]) {
        for (const seed of [7, 11, 19, 29, 37, 53, 71, 89]) {
          const result = simulateLateSceneHunt(sceneIndex, seed, assistActive);
          const qualifiedBursts = result.bursts.filter((burstSec) => burstSec >= burstMinSec);
          expect(qualifiedBursts.length, `scene ${sceneIndex} seed ${seed} qualified burst count`).toBeGreaterThan(0);
          for (const burstSec of qualifiedBursts) {
            expect(burstSec, `scene ${sceneIndex} seed ${seed} burst min`).toBeGreaterThanOrEqual(burstMinSec);
            expect(burstSec, `scene ${sceneIndex} seed ${seed} burst max`).toBeLessThanOrEqual(burstMaxSec);
          }
          expect(result.immediateRechaseViolation, `scene ${sceneIndex} seed ${seed} immediate rechase`).toBe(false);
        }
      }
    }
  });
});
