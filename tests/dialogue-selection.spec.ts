import { describe, expect, it } from 'vitest';

import { computeDialogueWeight, DialogueSystem } from '../src/game/dialogue';
import { SeededRng } from '../src/game/rng';
import type { DialogueData, DialogueLine } from '../src/game/types';

function makeLine(overrides: Partial<DialogueLine> = {}): DialogueLine {
  return {
    id: 'line_base',
    text: 'base',
    tags: ['scene:1', 'mode:AUDIO_ONLY'],
    cooldownSec: 0,
    weight: 1,
    delivery: 'WHISPER',
    ...overrides
  };
}

describe('Dialogue selection weighting', () => {
  it('scales line weight with scene escalation and tension', () => {
    const line = makeLine({ weight: 2 });

    const earlyCalm = computeDialogueWeight(line, {
      sceneIndex: 1,
      tension: 0,
      behaviorTags: []
    });
    const lateHot = computeDialogueWeight(line, {
      sceneIndex: 11,
      tension: 1,
      behaviorTags: []
    });

    expect(earlyCalm).toBeCloseTo(2);
    expect(lateHot).toBeGreaterThan(earlyCalm);
  });

  it('boosts lines that match active behavior tags', () => {
    const line = makeLine({
      tags: ['scene:6', 'mode:PHONE_VOICE', 'behavior:RUNNER']
    });

    const neutral = computeDialogueWeight(line, {
      sceneIndex: 6,
      tension: 0.5,
      behaviorTags: []
    });
    const matched = computeDialogueWeight(line, {
      sceneIndex: 6,
      tension: 0.5,
      behaviorTags: ['RUNNER']
    });

    expect(matched).toBeGreaterThan(neutral);
  });

  it('changes deterministic picks when behavior weighting applies', () => {
    const data: DialogueData = {
      banks: [
        makeLine({
          id: 'generic',
          tags: ['scene:5', 'mode:PHONE_VOICE'],
          text: 'Generic pressure line'
        }),
        makeLine({
          id: 'runner',
          tags: ['scene:5', 'mode:PHONE_VOICE', 'behavior:RUNNER'],
          text: 'Runner pressure line'
        })
      ]
    };

    const noBehaviorSystem = new DialogueSystem(data, new SeededRng(24));
    const withBehaviorSystem = new DialogueSystem(data, new SeededRng(24));

    const noBehaviorPick = noBehaviorSystem.pickSceneLine(100, 5, 'PHONE_VOICE', [], 0.2);
    const withBehaviorPick = withBehaviorSystem.pickSceneLine(100, 5, 'PHONE_VOICE', ['RUNNER'], 0.2);

    expect(noBehaviorPick?.id).toBe('generic');
    expect(withBehaviorPick?.id).toBe('runner');
  });
});
