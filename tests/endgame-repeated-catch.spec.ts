import { describe, expect, it } from 'vitest';

import {
  resolveCaptureAssistGuideDispatch,
  resolveCaptureAssistOutcome,
  resolveCaptureRelocationOutcome
} from '../src/game/capturePolicy';
import { effectiveMesoBudget, isCatchAssistActive } from '../src/game/fairness';
import { clearRun, loadRun, saveRun } from '../src/game/save';
import type { RunSaveState } from '../src/game/types';

function withMockLocalStorage(run: () => void): void {
  const storage = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return storage.size;
    },
    clear(): void {
      storage.clear();
    },
    getItem(key: string): string | null {
      return storage.has(key) ? storage.get(key) ?? null : null;
    },
    key(index: number): string | null {
      return Array.from(storage.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      storage.delete(key);
    },
    setItem(key: string, value: string): void {
      storage.set(key, String(value));
    }
  };

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: mockStorage
  });

  try {
    run();
  } finally {
    if (descriptor) {
      Object.defineProperty(globalThis, 'localStorage', descriptor);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
}

describe('Endgame repeated-catch fairness', () => {
  it('arms assist quickly in scenes 9-11 while keeping guide lockout and meso compression stable', () => {
    for (const sceneIndex of [9, 10, 11]) {
      let catchesInCurrentScene = 0;
      let catchAssistUntilSec = -100;
      let lastGuideCueAtSec = -100;
      const baseMesoBudget = 3;

      for (let catchIndex = 0; catchIndex < 6; catchIndex += 1) {
        const nowSec = 12 + catchIndex * 14;
        const assist = resolveCaptureAssistOutcome({
          catchesInCurrentScene,
          catchAssistUntilSec,
          nowSec,
          phaseBeforeCapture: 'CONNECTOR',
          sceneIndex
        });

        catchesInCurrentScene = assist.nextCatchesInCurrentScene;
        catchAssistUntilSec = assist.nextCatchAssistUntilSec;

        if (catchesInCurrentScene >= 2) {
          expect(catchAssistUntilSec, `scene ${sceneIndex} catch ${catchIndex + 1} assist window`).toBeGreaterThan(nowSec);
        }

        const assistActive = isCatchAssistActive(nowSec + 0.1, catchAssistUntilSec);
        const mesoBudget = effectiveMesoBudget(baseMesoBudget, assistActive, catchesInCurrentScene);
        expect(mesoBudget, `scene ${sceneIndex} catch ${catchIndex + 1} meso budget`).toBeLessThanOrEqual(baseMesoBudget);
        if (assistActive && catchesInCurrentScene >= 2) {
          expect(mesoBudget).toBeLessThan(baseMesoBudget);
        }

        const shouldRunGuide = assist.followup === 'RUN_DOORFRAME_WARM_GUIDE';
        const dispatch = resolveCaptureAssistGuideDispatch({
          pendingAssistGuideCue: shouldRunGuide,
          phaseAfterRelocation: 'CONNECTOR',
          nowSec: nowSec + 1,
          lastGuideCueAtSec,
          guideLockoutSec: 10
        });

        if (dispatch === 'RUN_GUIDE_MESO') {
          lastGuideCueAtSec = nowSec + 1;
        }

        if (dispatch === 'RUN_GUIDE_MESO') {
          const blocked = resolveCaptureAssistGuideDispatch({
            pendingAssistGuideCue: true,
            phaseAfterRelocation: 'CONNECTOR',
            nowSec: nowSec + 3,
            lastGuideCueAtSec,
            guideLockoutSec: 10
          });
          expect(blocked).toBe('SHOW_ASSIST_MESSAGE');
        }

        const relocation = resolveCaptureRelocationOutcome({
          previousPhaseBeforeCapture: 'CONNECTOR',
          connectorStartRoomId: 'HALLWAY_A_01',
          sceneAnchorRoomId: 'KITCHEN_01',
          checkpointRoomId: 'BEDROOM_01'
        });
        expect(relocation.phase).toBe('CONNECTOR');
      }
    }
  });

  it('round-trips endgame assist pacing state through save/load without stale carryover corruption', () => {
    withMockLocalStorage(() => {
      const state: RunSaveState = {
        version: 5,
        runSeed: 777,
        currentSceneIndex: 10,
        currentRoomId: 'HALLWAY_B_01',
        phase: 'CONNECTOR',
        objectiveStepIndex: 2,
        objectiveTimerSec: 1.2,
        holdTimerSec: 0.2,
        brainsBanked: [1, 2, 3, 4, 5, 6, 7, 8, 9],
        brainCarriedScene: 10,
        tension: 0.81,
        baseTensionFloor: 0.38,
        graphEdges: [],
        rabbitState: 'PRESSURE',
        catchesCount: 5,
        upgrades: [],
        lessonsLearned: [],
        scareHistory: ['DOOR_DISTANCE_LIE', 'RABBIT_LOOM_WITHOUT_STEPS'],
        scareSignatureHistory: ['SPACE_AUDIO_SHEPARD', 'RABBIT_MANIFEST'],
        scareRecentFires: [{ eventId: 'DOOR_DISTANCE_LIE', elapsedSec: 2.2 }],
        pendingMesoEventId: 'DOOR_DISTANCE_LIE',
        pendingMesoDelaySec: 1.1,
        rabbitCooldownSec: 1.3,
        rabbitTeleportWindowSec: 0.8,
        catchesInCurrentScene: 4,
        catchAssistRemainingSec: 32,
        pressureLaneBias: 'FRONT',
        pressureLaneBiasRemainingSec: 5,
        corridorPressureSec: 4.3,
        corridorFlowSec: 2.4,
        connectorTraverseChain: 7,
        connectorMesoCount: 1,
        connectorMicroCount: 2,
        lastMesoElapsedSec: 2.8,
        lastMicroElapsedSec: 1.1,
        postPeakLowRemainingSec: 4.2,
        retreatDebtSec: 2.2,
        noiseDebtSec: 1.6,
        telegraphMasteryChain: 3,
        telegraphMasteryRemainingSec: 7.5,
        timestamp: '2026-02-12T00:00:00.000Z'
      };

      saveRun(state);
      const loaded = loadRun();
      expect(loaded).toEqual(state);

      clearRun();
      expect(loadRun()).toBeNull();
    });
  });
});
