import { describe, expect, it } from 'vitest';

import { resolveScareRuntimeCommit } from '../src/game/scareRuntimePolicy';

describe('Scare runtime commit policy', () => {
  it('commits micro events with connector counters, cooldown stamp, and history', () => {
    const result = resolveScareRuntimeCommit({
      eventId: 'MICRO_A',
      signature: 'SIG_A',
      type: 'MICRO',
      phase: 'CONNECTOR',
      nowSec: 25,
      recentHistoryCap: 4,
      postPeakLowSec: 5,
      currentLastMicroAtSec: -100,
      currentLastMesoAtSec: 10,
      currentPostPeakLowUntilSec: 12,
      currentConnectorMicroCount: 1,
      currentConnectorMesoCount: 0,
      connectorMicroMax: 2,
      connectorMesoMax: 2,
      historyEvents: ['MICRO_Z'],
      historySignatures: ['SIG_Z']
    });

    expect(result.nextLastMicroAtSec).toBe(25);
    expect(result.nextLastMesoAtSec).toBe(10);
    expect(result.nextPostPeakLowUntilSec).toBe(12);
    expect(result.nextConnectorMicroCount).toBe(2);
    expect(result.nextConnectorMesoCount).toBe(0);
    expect(result.nextHistoryEvents).toEqual(['MICRO_Z', 'MICRO_A']);
    expect(result.nextHistorySignatures).toEqual(['SIG_Z', 'SIG_A']);
  });

  it('commits meso events with post-peak-low and connector meso counters', () => {
    const result = resolveScareRuntimeCommit({
      eventId: 'MESO_A',
      signature: 'SIG_M',
      type: 'MESO',
      phase: 'CONNECTOR',
      nowSec: 40,
      recentHistoryCap: 5,
      postPeakLowSec: 3,
      currentLastMicroAtSec: 20,
      currentLastMesoAtSec: 12,
      currentPostPeakLowUntilSec: 38,
      currentConnectorMicroCount: 0,
      currentConnectorMesoCount: 1,
      connectorMicroMax: 3,
      connectorMesoMax: 2,
      historyEvents: ['A', 'B', 'C'],
      historySignatures: ['S1', 'S2', 'S3']
    });

    expect(result.nextLastMicroAtSec).toBe(20);
    expect(result.nextLastMesoAtSec).toBe(40);
    expect(result.nextPostPeakLowUntilSec).toBe(43);
    expect(result.nextConnectorMicroCount).toBe(0);
    expect(result.nextConnectorMesoCount).toBe(2);
    expect(result.nextHistoryEvents).toEqual(['A', 'B', 'C', 'MESO_A']);
    expect(result.nextHistorySignatures).toEqual(['S1', 'S2', 'S3', 'SIG_M']);
  });

  it('does not mutate connector budgets outside connector phase and respects history cap', () => {
    const result = resolveScareRuntimeCommit({
      eventId: 'MICRO_B',
      signature: 'SIG_B',
      type: 'MICRO',
      phase: 'SCENE',
      nowSec: 11,
      recentHistoryCap: 3,
      postPeakLowSec: 2,
      currentLastMicroAtSec: 8,
      currentLastMesoAtSec: 6,
      currentPostPeakLowUntilSec: 7,
      currentConnectorMicroCount: 2,
      currentConnectorMesoCount: 1,
      connectorMicroMax: 2,
      connectorMesoMax: 2,
      historyEvents: ['E1', 'E2', 'E3'],
      historySignatures: ['S1', 'S2', 'S3']
    });

    expect(result.nextConnectorMicroCount).toBe(2);
    expect(result.nextConnectorMesoCount).toBe(1);
    expect(result.nextHistoryEvents).toEqual(['E2', 'E3', 'MICRO_B']);
    expect(result.nextHistorySignatures).toEqual(['S2', 'S3', 'SIG_B']);
  });
});
