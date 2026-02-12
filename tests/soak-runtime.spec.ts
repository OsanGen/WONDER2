import { describe, expect, it } from 'vitest';

import { resolveCaptureAssistOutcome } from '../src/game/capturePolicy';
import { appendScareHistory } from '../src/game/scareState';

describe('Runtime soak guards', () => {
  it('caps scare history under long-session pressure', () => {
    let state = { events: [] as string[], signatures: [] as string[] };

    for (let index = 0; index < 10000; index += 1) {
      state = appendScareHistory(state, `EVENT_${index}`, `SIG_${index % 50}`, 8);
    }

    expect(state.events.length).toBeLessThanOrEqual(8);
    expect(state.signatures.length).toBeLessThanOrEqual(8);
    expect(state.events[state.events.length - 1]).toBe('EVENT_9999');
  });

  it('keeps assist windows stable across long repeated captures', () => {
    let catchesInCurrentScene = 0;
    let catchAssistUntilSec = -100;

    for (let index = 0; index < 500; index += 1) {
      const nowSec = index * 5;
      const outcome = resolveCaptureAssistOutcome({
        catchesInCurrentScene,
        catchAssistUntilSec,
        nowSec,
        phaseBeforeCapture: 'CONNECTOR'
      });

      catchesInCurrentScene = outcome.nextCatchesInCurrentScene;
      catchAssistUntilSec = outcome.nextCatchAssistUntilSec;

      expect(Number.isFinite(catchAssistUntilSec)).toBe(true);
      if (catchesInCurrentScene >= 2) {
        expect(outcome.followup).toBe('RUN_DOORFRAME_WARM_GUIDE');
      }
    }

    expect(catchesInCurrentScene).toBe(500);
    expect(catchAssistUntilSec).toBeGreaterThan(0);
  });
});
