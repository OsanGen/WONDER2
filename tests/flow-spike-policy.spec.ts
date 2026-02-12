import { describe, expect, it } from 'vitest';

import {
  canTriggerNoiseSpike,
  canTriggerRetreatSpike,
  selectNoiseLane,
  selectPressureLane,
  selectSurgeLane,
  resolvePanicFunnelGate,
  resolveSurgeGate
} from '../src/game/flowSpikePolicy';

describe('Flow spike policy', () => {
  it('gates retreat spikes by debt/cooldown/signal blockers', () => {
    expect(
      canTriggerRetreatSpike({
        phase: 'CONNECTOR',
        nowSec: 20,
        noiseSignalUntilSec: 0,
        panicFunnelSec: 0,
        surgeSec: 0,
        retreatDebtSec: 2.5,
        retreatSpikeThreshold: 2.2,
        lastRetreatSpikeAtSec: 0,
        retreatSpikeCooldownSec: 8
      })
    ).toBe(true);

    expect(
      canTriggerRetreatSpike({
        phase: 'CONNECTOR',
        nowSec: 20,
        noiseSignalUntilSec: 21,
        panicFunnelSec: 0,
        surgeSec: 0,
        retreatDebtSec: 2.5,
        retreatSpikeThreshold: 2.2,
        lastRetreatSpikeAtSec: 0,
        retreatSpikeCooldownSec: 8
      })
    ).toBe(false);
  });

  it('resolves panic funnel gate with pressure scalar', () => {
    const open = resolvePanicFunnelGate({
      phase: 'CONNECTOR',
      nowSec: 30,
      lastPanicFunnelAtSec: 0,
      funnelCooldownSec: 8,
      surgeSec: 0,
      retreatSignalUntilSec: 0,
      huntSignalUntilSec: 0,
      noiseSignalUntilSec: 0,
      hasQueuedThreat: false,
      gauntletShotsRemaining: 0,
      corridorPressureSec: 3.7,
      funnelPressureThreshold: 2.4,
      noProgressSec: 4
    });
    expect(open.ready).toBe(true);
    expect(open.pressureScalar).toBeGreaterThan(0);

    const blocked = resolvePanicFunnelGate({
      phase: 'CONNECTOR',
      nowSec: 30,
      lastPanicFunnelAtSec: 29,
      funnelCooldownSec: 8,
      surgeSec: 0,
      retreatSignalUntilSec: 0,
      huntSignalUntilSec: 0,
      noiseSignalUntilSec: 0,
      hasQueuedThreat: false,
      gauntletShotsRemaining: 0,
      corridorPressureSec: 3.7,
      funnelPressureThreshold: 2.4,
      noProgressSec: 4
    });
    expect(blocked.ready).toBe(false);
  });

  it('resolves surge gate with pressure scalar', () => {
    const open = resolveSurgeGate({
      phase: 'CONNECTOR',
      nowSec: 30,
      lastSurgeAtSec: 0,
      surgeCooldownSec: 8,
      panicFunnelSec: 0,
      huntSignalUntilSec: 0,
      retreatSignalUntilSec: 0,
      panicFunnelSignalUntilSec: 0,
      noiseSignalUntilSec: 0,
      hasQueuedThreat: false,
      gauntletShotsRemaining: 0,
      corridorPressureSec: 3.6,
      surgePressureThreshold: 2.3,
      noProgressSec: 3
    });
    expect(open.ready).toBe(true);
    expect(open.pressureScalar).toBeGreaterThan(0);

    const blocked = resolveSurgeGate({
      phase: 'CONNECTOR',
      nowSec: 30,
      lastSurgeAtSec: 0,
      surgeCooldownSec: 8,
      panicFunnelSec: 0.2,
      huntSignalUntilSec: 0,
      retreatSignalUntilSec: 0,
      panicFunnelSignalUntilSec: 0,
      noiseSignalUntilSec: 0,
      hasQueuedThreat: false,
      gauntletShotsRemaining: 0,
      corridorPressureSec: 3.6,
      surgePressureThreshold: 2.3,
      noProgressSec: 3
    });
    expect(blocked.ready).toBe(false);
  });

  it('gates noise spikes by debt/cooldown/signal blockers', () => {
    expect(
      canTriggerNoiseSpike({
        phase: 'CONNECTOR',
        nowSec: 30,
        noiseDebtSec: 2.6,
        noiseSpikeThreshold: 2.2,
        lastNoiseSpikeAtSec: 0,
        noiseSpikeCooldownSec: 10,
        huntSignalUntilSec: 0,
        retreatSignalUntilSec: 0,
        panicFunnelSignalUntilSec: 0,
        surgeSignalUntilSec: 0,
        hasQueuedThreat: false,
        gauntletShotsRemaining: 0,
        panicFunnelSec: 0,
        surgeSec: 0
      })
    ).toBe(true);

    expect(
      canTriggerNoiseSpike({
        phase: 'CONNECTOR',
        nowSec: 30,
        noiseDebtSec: 2.6,
        noiseSpikeThreshold: 2.2,
        lastNoiseSpikeAtSec: 0,
        noiseSpikeCooldownSec: 10,
        huntSignalUntilSec: 0,
        retreatSignalUntilSec: 0,
        panicFunnelSignalUntilSec: 0,
        surgeSignalUntilSec: 31,
        hasQueuedThreat: false,
        gauntletShotsRemaining: 0,
        panicFunnelSec: 0,
        surgeSec: 0
      })
    ).toBe(false);
  });

  it('selects pressure lanes with prior-lane penalty', () => {
    expect(
      selectPressureLane({
        pressureScalar: 0,
        dreadActive: false,
        previousLane: null,
        randomRoll: 0
      })
    ).toBe('LEFT');

    expect(
      selectPressureLane({
        pressureScalar: 0,
        dreadActive: false,
        previousLane: null,
        randomRoll: 0.9999
      })
    ).toBe('REAR');

    expect(
      selectPressureLane({
        pressureScalar: 1,
        dreadActive: true,
        previousLane: 'LEFT',
        randomRoll: 0.3
      })
    ).toBe('RIGHT');
  });

  it('selects surge lane using front/side fallback rules', () => {
    expect(
      selectSurgeLane({
        previousLane: 'FRONT',
        chooseSideRoll: 0.1,
        sideLaneRoll: 0.1
      })
    ).toBe('FRONT');

    expect(
      selectSurgeLane({
        previousLane: 'REAR',
        chooseSideRoll: 0.2,
        sideLaneRoll: 0.3
      })
    ).toBe('LEFT');

    expect(
      selectSurgeLane({
        previousLane: null,
        chooseSideRoll: 0.7,
        sideLaneRoll: 0.2
      })
    ).toBe('FRONT');
  });

  it('selects noise lane using front deflect behavior', () => {
    expect(
      selectNoiseLane({
        previousLane: 'LEFT',
        frontDeflectRoll: 0.1,
        sideLaneRoll: 0.9
      })
    ).toBe('LEFT');

    expect(
      selectNoiseLane({
        previousLane: 'FRONT',
        frontDeflectRoll: 0.4,
        sideLaneRoll: 0.8
      })
    ).toBe('RIGHT');

    expect(
      selectNoiseLane({
        previousLane: 'FRONT',
        frontDeflectRoll: 0.8,
        sideLaneRoll: 0.1
      })
    ).toBe('REAR');
  });
});
