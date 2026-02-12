import { describe, expect, it } from 'vitest';

import { connectors, rooms, scareEvents, tuning } from '../src/game/data';

describe('Scare pacing and guide lockout contract', () => {
  it('defines guide lockout and silence spacing per connector', () => {
    for (const connector of connectors) {
      expect(connector.rules.guideLockoutSec).toBeGreaterThanOrEqual(8);
      expect(connector.rules.silenceDropSpacingSec).toBeGreaterThanOrEqual(15);
      expect(connector.rules.mesoCooldownSec).toBeGreaterThanOrEqual(10);
      expect(connector.rules.postPeakLowSec).toBeGreaterThanOrEqual(15);
    }
  });

  it('keeps anti-repeat windows inside history bounds', () => {
    expect(tuning.scareDirector.recentHistory).toBeGreaterThanOrEqual(tuning.scareDirector.noRepeatWithin);
    expect(tuning.scareDirector.recentHistory).toBeGreaterThanOrEqual(tuning.scareDirector.noSignatureRepeatWithin);
  });

  it('has room-aware variants for every meso event', () => {
    const meso = scareEvents.filter((event) => event.type === 'MESO');
    for (const event of meso) {
      expect((event.allowedRoomTypes ?? []).length, `${event.eventId} room allowance`).toBeGreaterThan(0);
      expect((event.variants ?? []).length, `${event.eventId} variants`).toBeGreaterThan(0);
    }
  });

  it('keeps scare events multi-skinned for anti-habituation', () => {
    for (const event of scareEvents) {
      expect((event.variants ?? []).length, `${event.eventId} variant breadth`).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps variant metadata aligned with declared room allowances', () => {
    const knownRoomTypes = new Set(rooms.map((room) => room.type));

    for (const event of scareEvents) {
      const allowed = new Set(event.allowedRoomTypes ?? []);
      for (const roomType of allowed) {
        expect(knownRoomTypes.has(roomType), `${event.eventId} unknown allowed room ${roomType}`).toBe(true);
      }

      for (const variant of event.variants ?? []) {
        expect(allowed.has(variant.roomType), `${event.eventId} variant outside allowed rooms`).toBe(true);
        expect((variant.weight ?? 1) > 0, `${event.eventId} non-positive variant weight`).toBe(true);
      }
    }
  });

  it('ramps connector scare pressure from early to late chapters', () => {
    const ordered = [...connectors].sort((a, b) => a.fromSceneIndex - b.fromSceneIndex);
    const first = ordered[0];
    const last = ordered[ordered.length - 1];

    expect(first.scareBudget.microEventsMax).toBeLessThan(last.scareBudget.microEventsMax);
    expect(first.scareBudget.mesoEventsMax).toBeLessThanOrEqual(last.scareBudget.mesoEventsMax);
    expect(first.rules.mesoCooldownSec).toBeGreaterThanOrEqual(last.rules.mesoCooldownSec);
    expect(first.rules.postPeakLowSec).toBeGreaterThanOrEqual(last.rules.postPeakLowSec);
    expect(first.rules.silenceDropSpacingSec).toBeGreaterThan(last.rules.silenceDropSpacingSec);
    expect(first.rules.guideLockoutSec).toBeGreaterThanOrEqual(last.rules.guideLockoutSec);
    expect(first.rules.lostGuideSec).toBeGreaterThan(last.rules.lostGuideSec);
  });
});
