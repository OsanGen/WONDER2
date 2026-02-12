import { describe, expect, it } from 'vitest';

import { clearRun, loadRun, migrateRunSaveState, saveRun } from '../src/game/save';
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

describe('Save migration', () => {
  it('migrates v1 saves to v5 with safe defaults', () => {
    const migrated = migrateRunSaveState({
      version: 1,
      runSeed: 42,
      currentSceneIndex: 4,
      currentRoomId: 'BATHROOM_01',
      phase: 'SCENE',
      objectiveStepIndex: 2,
      objectiveTimerSec: 1.2,
      holdTimerSec: 0,
      brainsBanked: [1, 2, 3],
      brainCarriedScene: null,
      tension: 0.44,
      baseTensionFloor: 0.18,
      graphEdges: [],
      rabbitState: 'OBSERVE',
      catchesCount: 2,
      upgrades: ['FAST_HANDS'],
      lessonsLearned: ['STILLNESS_PROTOCOL'],
      timestamp: '2026-02-11T00:00:00.000Z'
    });

    expect(migrated).toBeTruthy();
    expect(migrated?.version).toBe(5);
    expect(migrated?.scareHistory).toEqual([]);
    expect(migrated?.scareSignatureHistory).toEqual([]);
    expect(migrated?.scareRecentFires).toEqual([]);
    expect(migrated?.pendingMesoEventId).toBeNull();
    expect(migrated?.pendingMesoDelaySec).toBe(-100);
    expect(migrated?.rabbitCooldownSec).toBe(0);
    expect(migrated?.rabbitTeleportWindowSec).toBe(-100);
    expect(migrated?.catchesInCurrentScene).toBe(0);
    expect(migrated?.catchAssistRemainingSec).toBe(-100);
    expect(migrated?.pressureLaneBias).toBeNull();
    expect(migrated?.pressureLaneBiasRemainingSec).toBe(-100);
    expect(migrated?.corridorPressureSec).toBe(0);
    expect(migrated?.corridorFlowSec).toBe(0);
    expect(migrated?.connectorMesoCount).toBe(0);
    expect(migrated?.connectorMicroCount).toBe(0);
    expect(migrated?.lastMesoElapsedSec).toBe(-1);
    expect(migrated?.lastMicroElapsedSec).toBe(-1);
    expect(migrated?.postPeakLowRemainingSec).toBe(-100);
    expect(migrated?.telegraphMasteryChain).toBe(0);
    expect(migrated?.telegraphMasteryRemainingSec).toBe(-100);
  });

  it('migrates v3 absolute runtime deadlines to safe relative-window defaults', () => {
    const migrated = migrateRunSaveState({
      version: 3,
      runSeed: 9,
      currentSceneIndex: 8,
      currentRoomId: 'HALLWAY_A_01',
      phase: 'CONNECTOR',
      objectiveStepIndex: 1,
      objectiveTimerSec: 0.4,
      holdTimerSec: 0,
      brainsBanked: [1, 2, 3, 4, 5, 6, 7],
      brainCarriedScene: null,
      tension: 0.72,
      baseTensionFloor: 0.41,
      graphEdges: [],
      rabbitState: 'PRESSURE',
      catchesCount: 6,
      upgrades: ['FAST_HANDS'],
      lessonsLearned: ['VOICE_PREDICTION'],
      scareHistory: ['RABBIT_LOOM_WITHOUT_STEPS'],
      scareSignatureHistory: ['SPACE_AUDIO_SHEPARD'],
      pendingMesoEventId: 'DOOR_DISTANCE_LIE',
      pendingMesoFireAt: 123.4,
      rabbitCooldownSec: 4.1,
      rabbitTeleportWindowUntilSec: 130.2,
      catchesInCurrentScene: 2,
      catchAssistUntilSec: 160.5,
      pressureLaneBias: 'LEFT',
      pressureLaneBiasUntilSec: 132,
      corridorPressureSec: 3.6,
      corridorFlowSec: 2.1,
      connectorTraverseChain: 5,
      retreatDebtSec: 1.8,
      noiseDebtSec: 1.1,
      telegraphMasteryChain: 3,
      telegraphMasteryUntilSec: 170.4,
      timestamp: '2026-02-11T00:00:00.000Z'
    });

    expect(migrated?.version).toBe(5);
    expect(migrated?.pendingMesoEventId).toBeNull();
    expect(migrated?.pendingMesoDelaySec).toBe(-100);
    expect(migrated?.rabbitCooldownSec).toBe(4.1);
    expect(migrated?.rabbitTeleportWindowSec).toBe(-100);
    expect(migrated?.catchesInCurrentScene).toBe(2);
    expect(migrated?.catchAssistRemainingSec).toBe(-100);
    expect(migrated?.pressureLaneBias).toBe('LEFT');
    expect(migrated?.pressureLaneBiasRemainingSec).toBe(-100);
    expect(migrated?.corridorPressureSec).toBe(3.6);
    expect(migrated?.scareRecentFires).toEqual([]);
    expect(migrated?.connectorMesoCount).toBe(0);
    expect(migrated?.connectorMicroCount).toBe(0);
    expect(migrated?.lastMesoElapsedSec).toBe(-1);
    expect(migrated?.lastMicroElapsedSec).toBe(-1);
    expect(migrated?.postPeakLowRemainingSec).toBe(-100);
    expect(migrated?.telegraphMasteryChain).toBe(3);
    expect(migrated?.telegraphMasteryRemainingSec).toBe(-100);
  });

  it('preserves v5 scare/runtime windows while sanitizing bounds', () => {
    const migrated = migrateRunSaveState({
      version: 5,
      runSeed: 9,
      currentSceneIndex: 8,
      currentRoomId: 'HALLWAY_A_01',
      phase: 'CONNECTOR',
      objectiveStepIndex: 1,
      objectiveTimerSec: 0.4,
      holdTimerSec: 0,
      brainsBanked: [1, 2, 3, 4, 5, 6, 7],
      brainCarriedScene: null,
      tension: 0.72,
      baseTensionFloor: 0.41,
      graphEdges: [],
      rabbitState: 'PRESSURE',
      catchesCount: 6,
      upgrades: ['FAST_HANDS'],
      lessonsLearned: ['VOICE_PREDICTION'],
      scareHistory: ['RABBIT_LOOM_WITHOUT_STEPS'],
      scareSignatureHistory: ['SPACE_AUDIO_SHEPARD'],
      scareRecentFires: [
        { eventId: 'DOOR_DISTANCE_LIE', elapsedSec: 4.2 },
        { eventId: 'DOOR_DISTANCE_LIE', elapsedSec: 8.1 },
        { eventId: 'FALSE_CALM_SNAP', elapsedSec: 712 }
      ],
      pendingMesoEventId: 'DOOR_DISTANCE_LIE',
      pendingMesoDelaySec: 1.8,
      rabbitCooldownSec: 4.1,
      rabbitTeleportWindowSec: 0.2,
      catchesInCurrentScene: 2,
      catchAssistRemainingSec: 9.2,
      pressureLaneBias: 'LEFT',
      pressureLaneBiasRemainingSec: 12,
      corridorPressureSec: 3.6,
      corridorFlowSec: 2.1,
      connectorTraverseChain: 5,
      connectorMesoCount: 7,
      connectorMicroCount: 6,
      lastMesoElapsedSec: 3.2,
      lastMicroElapsedSec: 1.1,
      postPeakLowRemainingSec: 170.4,
      retreatDebtSec: 1.8,
      noiseDebtSec: 1.1,
      telegraphMasteryChain: 3,
      telegraphMasteryRemainingSec: 170.4,
      timestamp: '2026-02-11T00:00:00.000Z'
    });

    expect(migrated?.version).toBe(5);
    expect(migrated?.pendingMesoEventId).toBe('DOOR_DISTANCE_LIE');
    expect(migrated?.pendingMesoDelaySec).toBe(1.8);
    expect(migrated?.scareRecentFires).toEqual([
      { eventId: 'DOOR_DISTANCE_LIE', elapsedSec: 4.2 },
      { eventId: 'FALSE_CALM_SNAP', elapsedSec: 600 }
    ]);
    expect(migrated?.rabbitTeleportWindowSec).toBe(0.2);
    expect(migrated?.catchAssistRemainingSec).toBe(9.2);
    expect(migrated?.pressureLaneBiasRemainingSec).toBe(12);
    expect(migrated?.connectorMesoCount).toBe(7);
    expect(migrated?.connectorMicroCount).toBe(6);
    expect(migrated?.lastMesoElapsedSec).toBe(3.2);
    expect(migrated?.lastMicroElapsedSec).toBe(1.1);
    expect(migrated?.postPeakLowRemainingSec).toBe(120);
    expect(migrated?.telegraphMasteryRemainingSec).toBe(120);
  });

  it('drops stale v4 windows when owning state is inactive', () => {
    const migrated = migrateRunSaveState({
      version: 4,
      runSeed: 77,
      currentSceneIndex: 5,
      currentRoomId: 'BEDROOM_01',
      phase: 'CONNECTOR',
      objectiveStepIndex: 1,
      objectiveTimerSec: 1.5,
      holdTimerSec: 0,
      brainsBanked: [1, 2],
      brainCarriedScene: null,
      tension: 0.53,
      baseTensionFloor: 0.2,
      graphEdges: [],
      rabbitState: 'PRESSURE',
      catchesCount: 2,
      upgrades: [],
      lessonsLearned: [],
      pendingMesoEventId: null,
      pendingMesoDelaySec: 5,
      rabbitCooldownSec: -4,
      pressureLaneBias: null,
      pressureLaneBiasRemainingSec: 9,
      telegraphMasteryChain: 0,
      telegraphMasteryRemainingSec: 7,
      timestamp: '2026-02-11T00:00:00.000Z'
    });

    expect(migrated?.version).toBe(5);
    expect(migrated?.pendingMesoDelaySec).toBe(-100);
    expect(migrated?.rabbitCooldownSec).toBe(0);
    expect(migrated?.pressureLaneBiasRemainingSec).toBe(-100);
    expect(migrated?.scareRecentFires).toEqual([]);
    expect(migrated?.lastMesoElapsedSec).toBe(-1);
    expect(migrated?.lastMicroElapsedSec).toBe(-1);
    expect(migrated?.postPeakLowRemainingSec).toBe(-100);
    expect(migrated?.telegraphMasteryRemainingSec).toBe(-100);
  });

  it('drops pending meso ids when v5 delay windows are invalid', () => {
    const migrated = migrateRunSaveState({
      version: 5,
      runSeed: 11,
      currentSceneIndex: 3,
      currentRoomId: 'LIVING_ROOM_01',
      phase: 'CONNECTOR',
      objectiveStepIndex: 1,
      objectiveTimerSec: 1,
      holdTimerSec: 0,
      brainsBanked: [1, 2],
      brainCarriedScene: null,
      tension: 0.5,
      baseTensionFloor: 0.24,
      graphEdges: [],
      rabbitState: 'PRESSURE',
      catchesCount: 0,
      upgrades: [],
      lessonsLearned: [],
      pendingMesoEventId: 'DOOR_DISTANCE_LIE',
      pendingMesoDelaySec: -1,
      scareRecentFires: [{ eventId: 'A', elapsedSec: Number.NaN }],
      lastMesoElapsedSec: Number.POSITIVE_INFINITY,
      lastMicroElapsedSec: -2,
      postPeakLowRemainingSec: Number.NaN,
      timestamp: '2026-02-11T00:00:00.000Z'
    });

    expect(migrated?.pendingMesoEventId).toBeNull();
    expect(migrated?.pendingMesoDelaySec).toBe(-100);
    expect(migrated?.scareRecentFires).toEqual([]);
    expect(migrated?.lastMesoElapsedSec).toBe(-1);
    expect(migrated?.lastMicroElapsedSec).toBe(-1);
    expect(migrated?.postPeakLowRemainingSec).toBe(-100);
  });

  it('rejects malformed save payloads', () => {
    expect(migrateRunSaveState(null)).toBeNull();
    expect(migrateRunSaveState({ version: 99 })).toBeNull();
    expect(
      migrateRunSaveState({
        version: 5,
        runSeed: 7,
        currentSceneIndex: '6',
        currentRoomId: 'HALLWAY_A_01',
        phase: 'SCENE',
        brainsBanked: [1, 2, 3],
        brainCarriedScene: null,
        tension: 0.4,
        baseTensionFloor: 0.2,
        graphEdges: [],
        rabbitState: 'PRESSURE',
        catchesCount: 1,
        timestamp: '2026-02-11T00:00:00.000Z'
      })
    ).toBeNull();
    expect(
      migrateRunSaveState({
        version: 5,
        runSeed: 7,
        currentSceneIndex: 6,
        currentRoomId: 'HALLWAY_A_01',
        phase: 'SCENE',
        brainsBanked: [1, 2, 3],
        brainCarriedScene: null,
        tension: 0.4,
        baseTensionFloor: 0.2,
        graphEdges: [],
        rabbitState: 'UNKNOWN',
        catchesCount: 1,
        timestamp: '2026-02-11T00:00:00.000Z'
      })
    ).toBeNull();
    expect(
      migrateRunSaveState({
        version: 5,
        runSeed: 7,
        currentSceneIndex: 6,
        currentRoomId: '',
        phase: 'SCENE',
        brainsBanked: [1, 2, 3],
        brainCarriedScene: null,
        tension: 0.4,
        baseTensionFloor: 0.2,
        graphEdges: [],
        rabbitState: 'PRESSURE',
        catchesCount: 1,
        timestamp: '2026-02-11T00:00:00.000Z'
      })
    ).toBeNull();
  });

  it('sanitizes malformed v5 pressure, telegraph, and scare pacing fields', () => {
    const migrated = migrateRunSaveState({
      version: 5,
      runSeed: 7,
      currentSceneIndex: 6,
      currentRoomId: 'HALLWAY_A_01',
      phase: 'CONNECTOR',
      objectiveStepIndex: 1,
      objectiveTimerSec: 0.5,
      holdTimerSec: 0,
      brainsBanked: [1, 2, 3],
      brainCarriedScene: null,
      tension: 0.4,
      baseTensionFloor: 0.2,
      graphEdges: [],
      rabbitState: 'PRESSURE',
      catchesCount: 1,
      upgrades: [],
      lessonsLearned: [],
      pressureLaneBias: 'UP',
      pressureLaneBiasRemainingSec: Number.NaN,
      corridorPressureSec: -5,
      corridorFlowSec: Number.POSITIVE_INFINITY,
      connectorTraverseChain: -3,
      connectorMesoCount: -5,
      connectorMicroCount: Number.NaN,
      lastMesoElapsedSec: Number.NaN,
      lastMicroElapsedSec: Number.POSITIVE_INFINITY,
      postPeakLowRemainingSec: Number.POSITIVE_INFINITY,
      retreatDebtSec: -1,
      noiseDebtSec: Number.NaN,
      telegraphMasteryChain: -2,
      telegraphMasteryRemainingSec: Number.POSITIVE_INFINITY,
      timestamp: '2026-02-11T00:00:00.000Z'
    } as unknown as RunSaveState);

    expect(migrated?.version).toBe(5);
    expect(migrated?.pressureLaneBias).toBeNull();
    expect(migrated?.pressureLaneBiasRemainingSec).toBe(-100);
    expect(migrated?.corridorPressureSec).toBe(0);
    expect(migrated?.corridorFlowSec).toBe(0);
    expect(migrated?.connectorTraverseChain).toBe(0);
    expect(migrated?.connectorMesoCount).toBe(0);
    expect(migrated?.connectorMicroCount).toBe(0);
    expect(migrated?.lastMesoElapsedSec).toBe(-1);
    expect(migrated?.lastMicroElapsedSec).toBe(-1);
    expect(migrated?.postPeakLowRemainingSec).toBe(-100);
    expect(migrated?.retreatDebtSec).toBe(0);
    expect(migrated?.noiseDebtSec).toBe(0);
    expect(migrated?.telegraphMasteryChain).toBe(0);
    expect(migrated?.telegraphMasteryRemainingSec).toBe(-100);
  });

  it('round-trips v5 runtime fields through save/load without data loss', () => {
    withMockLocalStorage(() => {
      const state: RunSaveState = {
        version: 5,
        runSeed: 123,
        currentSceneIndex: 9,
        currentRoomId: 'HALLWAY_B_01',
        phase: 'CONNECTOR',
        objectiveStepIndex: 2,
        objectiveTimerSec: 5.2,
        holdTimerSec: 0.4,
        brainsBanked: [1, 2, 3, 4, 5],
        brainCarriedScene: null,
        tension: 0.68,
        baseTensionFloor: 0.31,
        graphEdges: [
          {
            edgeId: 'E1',
            toRoomId: 'BEDROOM_01'
          }
        ],
        rabbitState: 'PRESSURE',
        catchesCount: 3,
        upgrades: ['FAST_HANDS'],
        lessonsLearned: ['VOICE_PREDICTION'],
        scareHistory: ['A', 'B', 'C'],
        scareSignatureHistory: ['SIG_A', 'SIG_B', 'SIG_C'],
        scareRecentFires: [
          { eventId: 'A', elapsedSec: 2.2 },
          { eventId: 'B', elapsedSec: 6.8 }
        ],
        pendingMesoEventId: 'RABBIT_LOOM_WITHOUT_STEPS',
        pendingMesoDelaySec: 1.6,
        rabbitCooldownSec: 2.5,
        rabbitTeleportWindowSec: 0.9,
        catchesInCurrentScene: 1,
        catchAssistRemainingSec: -100,
        pressureLaneBias: 'FRONT',
        pressureLaneBiasRemainingSec: 4.2,
        corridorPressureSec: 4.1,
        corridorFlowSec: 2.8,
        connectorTraverseChain: 6,
        connectorMesoCount: 1,
        connectorMicroCount: 3,
        lastMesoElapsedSec: 1.4,
        lastMicroElapsedSec: 0.6,
        postPeakLowRemainingSec: 2.1,
        retreatDebtSec: 2.2,
        noiseDebtSec: 1.4,
        telegraphMasteryChain: 4,
        telegraphMasteryRemainingSec: 8.7,
        timestamp: '2026-02-11T00:00:00.000Z'
      };

      saveRun(state);
      expect(loadRun()).toEqual(state);

      clearRun();
      expect(loadRun()).toBeNull();
    });
  });
});
