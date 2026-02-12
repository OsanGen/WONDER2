import { describe, expect, it } from 'vitest';

import { scareEvents } from '../src/game/data';
import { SeededRng } from '../src/game/rng';
import { pickWeightedScareEvent, scareEventEncounterRole } from '../src/game/scareSelector';
import type { ScareEncounterRole, ScareEventDef } from '../src/game/types';

const ROLE_CYCLE: ScareEncounterRole[] = ['SETUP', 'STRIKE', 'RECOVERY'];

function buildRoleProbeEvents(): ScareEventDef[] {
  return [
    {
      eventId: 'ROLE_SETUP',
      type: 'MESO',
      minIntensity: 0,
      cooldownSec: 0,
      signature: 'ROLE_SIG_SETUP',
      selectionWeight: 1,
      encounterRole: 'SETUP',
      params: {}
    },
    {
      eventId: 'ROLE_STRIKE',
      type: 'MESO',
      minIntensity: 0,
      cooldownSec: 0,
      signature: 'ROLE_SIG_STRIKE',
      selectionWeight: 1,
      encounterRole: 'STRIKE',
      params: {}
    },
    {
      eventId: 'ROLE_RECOVERY',
      type: 'MESO',
      minIntensity: 0,
      cooldownSec: 0,
      signature: 'ROLE_SIG_RECOVERY',
      selectionWeight: 1,
      encounterRole: 'RECOVERY',
      params: {}
    },
    {
      eventId: 'ROLE_GUIDE',
      type: 'MESO',
      minIntensity: 0,
      cooldownSec: 0,
      signature: 'ROLE_SIG_GUIDE',
      selectionWeight: 1,
      encounterRole: 'GUIDE',
      params: {}
    }
  ];
}

function expectedRole(history: ReadonlyArray<ScareEncounterRole>): ScareEncounterRole {
  if (history.length === 0) {
    return ROLE_CYCLE[0]!;
  }
  const last = history[history.length - 1]!;
  const idx = ROLE_CYCLE.indexOf(last);
  if (idx < 0) {
    return ROLE_CYCLE[0]!;
  }
  return ROLE_CYCLE[(idx + 1) % ROLE_CYCLE.length]!;
}

interface RhythmStats {
  expectedHits: number;
  immediateRepeats: number;
  guideCount: number;
}

function simulateRoleRhythm(events: ScareEventDef[], useRoleWeighting: boolean): RhythmStats {
  const rng = new SeededRng(1337);
  const roleHistory: ScareEncounterRole[] = [];
  const lastFiredAt = new Map<string, number>();
  let expectedHits = 0;
  let immediateRepeats = 0;
  let guideCount = 0;

  for (let step = 0; step < 320; step += 1) {
    const weighting = useRoleWeighting
      ? {
          nowSec: step * 7,
          lastFiredAt,
          recentRoles: roleHistory.slice(-6),
          roleCycle: ROLE_CYCLE,
          expectedRoleBonusScale: 1.34,
          sameRolePenaltyScale: 0.58,
          repeatRoleWindow: 2,
          roleBias: {
            GUIDE: 0.76
          }
        }
      : undefined;

    const chosen = pickWeightedScareEvent(events, 'HALLWAY_A', () => rng.next(), weighting);
    if (!chosen) {
      throw new Error('Expected role rhythm probe to always pick an event.');
    }
    lastFiredAt.set(chosen.eventId, step * 7);

    const role = scareEventEncounterRole(chosen);
    if (role === 'GUIDE') {
      guideCount += 1;
    }
    if (roleHistory.length > 0 && roleHistory[roleHistory.length - 1] === role) {
      immediateRepeats += 1;
    }
    if (role === expectedRole(roleHistory)) {
      expectedHits += 1;
    }
    roleHistory.push(role);
  }

  return {
    expectedHits,
    immediateRepeats,
    guideCount
  };
}

describe('Scare encounter-role rhythm', () => {
  it('keeps authored scare data role-complete and distributed', () => {
    const roleCounts = new Map<ScareEncounterRole, number>([
      ['SETUP', 0],
      ['STRIKE', 0],
      ['RECOVERY', 0],
      ['GUIDE', 0]
    ]);

    for (const event of scareEvents) {
      const role = scareEventEncounterRole(event);
      roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
    }

    expect(roleCounts.get('SETUP')).toBeGreaterThan(0);
    expect(roleCounts.get('STRIKE')).toBeGreaterThan(0);
    expect(roleCounts.get('RECOVERY')).toBeGreaterThan(0);
    expect(roleCounts.get('GUIDE')).toBeGreaterThan(0);
  });

  it('biases toward setup-strike-recovery rhythm and reduces same-role streaking', () => {
    const events = buildRoleProbeEvents();
    const baseline = simulateRoleRhythm(events, false);
    const weighted = simulateRoleRhythm(events, true);

    expect(weighted.expectedHits).toBeGreaterThan(baseline.expectedHits);
    expect(weighted.immediateRepeats).toBeLessThan(baseline.immediateRepeats);
    expect(weighted.guideCount).toBeLessThan(baseline.guideCount);
  });
});
