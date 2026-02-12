import { describe, expect, it } from 'vitest';

import {
  filterEligibleScareEvents,
  pickWeightedScareEvent,
  scareEventEncounterRole,
  scareEventAllowedInRoom,
  scareEventDynamicWeight,
  scareEventRoleWeightScale,
  scareEventVariantWeight
} from '../src/game/scareSelector';
import type { ScareEventDef } from '../src/game/types';

function makeEvent(overrides: Partial<ScareEventDef> = {}): ScareEventDef {
  return {
    eventId: 'E_BASE',
    type: 'MICRO',
    minIntensity: 0.3,
    cooldownSec: 10,
    signature: 'SIG_BASE',
    selectionWeight: 1,
    params: {},
    ...overrides
  };
}

describe('Scare selector', () => {
  it('filters events by pacing and anti-repeat rules', () => {
    const nowSec = 100;
    const events: ScareEventDef[] = [
      makeEvent({ eventId: 'OK', signature: 'SIG_OK', allowedRoomTypes: ['BASEMENT'] }),
      makeEvent({ eventId: 'WRONG_TYPE', type: 'MESO' }),
      makeEvent({ eventId: 'TOO_INTENSE', minIntensity: 0.9 }),
      makeEvent({ eventId: 'COOLDOWN', cooldownSec: 30 }),
      makeEvent({ eventId: 'WRONG_ROOM', allowedRoomTypes: ['KITCHEN'] }),
      makeEvent({ eventId: 'REPEAT_EVENT' }),
      makeEvent({ eventId: 'REPEAT_SIGNATURE', signature: 'SIG_REPEAT' }),
      makeEvent({ eventId: 'BLOCKED' })
    ];

    const lastFiredAt = new Map<string, number>([
      ['COOLDOWN', 80],
      ['OK', 0]
    ]);
    const history = ['A', 'REPEAT_EVENT'];
    const signatureHistory = ['X', 'SIG_REPEAT'];
    const blockedEventIds = new Set(['BLOCKED']);

    const eligible = filterEligibleScareEvents({
      events,
      type: 'MICRO',
      intensity: 0.5,
      nowSec,
      roomType: 'BASEMENT',
      lastFiredAt,
      history,
      signatureHistory,
      noRepeatWithin: 2,
      noSignatureRepeatWithin: 2,
      blockedEventIds
    });

    expect(eligible.map((event) => event.eventId)).toEqual(['OK']);
  });

  it('applies room allowances and variant weights', () => {
    const roomBound = makeEvent({
      eventId: 'ROOM_BOUND',
      allowedRoomTypes: ['BASEMENT', 'HALLWAY_A'],
      variants: [
        { roomType: 'BASEMENT', skinId: 'BASE', weight: 1.8 },
        { roomType: 'HALLWAY_A', skinId: 'HALL', weight: 0.6 }
      ]
    });
    const universal = makeEvent({ eventId: 'UNIVERSAL', variants: undefined, allowedRoomTypes: undefined });

    expect(scareEventAllowedInRoom(roomBound, 'BASEMENT')).toBe(true);
    expect(scareEventAllowedInRoom(roomBound, 'BEDROOM')).toBe(false);
    expect(scareEventAllowedInRoom(universal, 'BEDROOM')).toBe(true);

    expect(scareEventVariantWeight(roomBound, 'BASEMENT')).toBeCloseTo(1.8);
    expect(scareEventVariantWeight(roomBound, 'KITCHEN')).toBeCloseTo(0.2);
    expect(scareEventVariantWeight(universal, 'KITCHEN')).toBe(1);
  });

  it('picks weighted events deterministically from random input', () => {
    const events: ScareEventDef[] = [
      makeEvent({
        eventId: 'A',
        signature: 'SIG_A',
        selectionWeight: 1,
        variants: [{ roomType: 'BASEMENT', skinId: 'A1', weight: 1 }]
      }),
      makeEvent({
        eventId: 'B',
        signature: 'SIG_B',
        selectionWeight: 3,
        variants: [{ roomType: 'BASEMENT', skinId: 'B1', weight: 2 }]
      })
    ];

    const pickA = pickWeightedScareEvent(events, 'BASEMENT', () => 0.1);
    const pickB = pickWeightedScareEvent(events, 'BASEMENT', () => 0.2);
    const pickFallback = pickWeightedScareEvent(events, 'BASEMENT', () => Number.POSITIVE_INFINITY);

    expect(pickA?.eventId).toBe('A');
    expect(pickB?.eventId).toBe('B');
    expect(pickFallback?.eventId).toBe('B');
  });

  it('returns null when no events are eligible', () => {
    expect(pickWeightedScareEvent([], 'BASEMENT', () => 0.5)).toBeNull();
  });

  it('decays recently fired event weights then recovers them over time', () => {
    const events: ScareEventDef[] = [
      makeEvent({
        eventId: 'A',
        signature: 'SIG_A',
        selectionWeight: 1,
        variants: [{ roomType: 'BASEMENT', skinId: 'A1', weight: 1 }]
      }),
      makeEvent({
        eventId: 'B',
        signature: 'SIG_B',
        selectionWeight: 1,
        variants: [{ roomType: 'BASEMENT', skinId: 'B1', weight: 1 }]
      })
    ];

    const noDecayPick = pickWeightedScareEvent(events, 'BASEMENT', () => 0.2);
    expect(noDecayPick?.eventId).toBe('A');

    const decayedPick = pickWeightedScareEvent(events, 'BASEMENT', () => 0.2, {
      nowSec: 100,
      lastFiredAt: new Map([['A', 100]])
    });
    expect(decayedPick?.eventId).toBe('B');

    const fullyRecoveredWeight = scareEventDynamicWeight(events[0], 'BASEMENT', {
      nowSec: 191,
      lastFiredAt: new Map([['A', 100]])
    });
    const baseWeight = scareEventDynamicWeight(events[0], 'BASEMENT');
    expect(fullyRecoveredWeight).toBeCloseTo(baseWeight);
  });

  it('applies role rhythm weighting for setup-strike-recovery pacing', () => {
    const setup = makeEvent({ eventId: 'SETUP_A', signature: 'SIG_SETUP', encounterRole: 'SETUP' });
    const strike = makeEvent({ eventId: 'STRIKE_A', signature: 'SIG_STRIKE', encounterRole: 'STRIKE' });
    const recovery = makeEvent({ eventId: 'RECOVERY_A', signature: 'SIG_RECOVERY', encounterRole: 'RECOVERY' });

    const weighting = {
      nowSec: 80,
      lastFiredAt: new Map<string, number>(),
      recentRoles: ['SETUP', 'SETUP'] as const,
      roleCycle: ['SETUP', 'STRIKE', 'RECOVERY'] as const,
      sameRolePenaltyScale: 0.5,
      expectedRoleBonusScale: 1.4,
      repeatRoleWindow: 2
    };

    const setupScale = scareEventRoleWeightScale(setup, weighting);
    const strikeScale = scareEventRoleWeightScale(strike, weighting);
    const recoveryScale = scareEventRoleWeightScale(recovery, weighting);
    expect(strikeScale).toBeGreaterThan(setupScale);
    expect(strikeScale).toBeGreaterThan(recoveryScale);

    const picked = pickWeightedScareEvent([setup, strike, recovery], 'BASEMENT', () => 0.42, weighting);
    expect(picked?.eventId).toBe('STRIKE_A');
  });

  it('resolves encounter role fallback from event type', () => {
    expect(scareEventEncounterRole(makeEvent({ type: 'MESO' }))).toBe('STRIKE');
    expect(scareEventEncounterRole(makeEvent({ type: 'MICRO' }))).toBe('SETUP');
  });
});
