import { describe, expect, it } from 'vitest';

import { scareEvents } from '../src/game/data';

describe('Scare library depth', () => {
  it('keeps a broad authored scare catalog for connector variety', () => {
    expect(scareEvents.length).toBeGreaterThanOrEqual(20);
    const meso = scareEvents.filter((event) => event.type === 'MESO');
    const micro = scareEvents.filter((event) => event.type === 'MICRO');
    expect(meso.length).toBeGreaterThanOrEqual(8);
    expect(micro.length).toBeGreaterThanOrEqual(8);
  });

  it('uses unique event ids and signatures', () => {
    const ids = new Set<string>();
    const signatures = new Set<string>();

    for (const event of scareEvents) {
      expect(ids.has(event.eventId), `duplicate event id ${event.eventId}`).toBe(false);
      expect(signatures.has(event.signature), `duplicate signature ${event.signature}`).toBe(false);
      ids.add(event.eventId);
      signatures.add(event.signature);
    }
  });

  it('keeps event intensity and cooldown in playable bounds', () => {
    for (const event of scareEvents) {
      expect(event.minIntensity).toBeGreaterThanOrEqual(0.2);
      expect(event.minIntensity).toBeLessThanOrEqual(0.9);
      expect(event.cooldownSec).toBeGreaterThanOrEqual(8);
      expect(event.cooldownSec).toBeLessThanOrEqual(30);
      if (event.allowedRoomTypes) {
        expect(event.allowedRoomTypes.length).toBeGreaterThan(0);
      }
      if (event.variants) {
        expect(event.variants.length).toBeGreaterThan(0);
      }
    }
  });
});
