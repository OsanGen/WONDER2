import { describe, expect, it } from 'vitest';

import { dialogueData } from '../src/game/data';

const requiredSceneModes = new Map<number, string>([
  [1, 'REFLECTION_ONLY'],
  [2, 'AUDIO_ONLY'],
  [3, 'REFLECTION_ONLY'],
  [4, 'REFLECTION_ONLY'],
  [5, 'BEHIND_DOOR_AUDIO'],
  [6, 'PHONE_VOICE'],
  [7, 'PHONE_VOICE'],
  [8, 'CORNER_PEEK'],
  [9, 'AUDIO_ONLY'],
  [10, 'FULL_FLASH'],
  [11, 'CHASE']
]);

const requiredPredictionTags = [
  'predict:OPEN_DOOR',
  'predict:SPRINT_FORWARD',
  'predict:BACKTRACK_AGAIN',
  'predict:KEEP_WATCHING',
  'predict:HIDE'
] as const;

const requiredBehaviorTags = [
  'behavior:RUNNER',
  'behavior:HESITATOR',
  'behavior:BACKTRACKER',
  'behavior:DOOR_FIXATED',
  'behavior:PHONE_LOCK',
  'behavior:STARE_RABBIT',
  'behavior:PANIC_LOOK'
] as const;

function countLinesMatching(allTags: string[], lines: Array<{ tags: string[] }>): number {
  return lines.filter((line) => allTags.every((tag) => line.tags.includes(tag))).length;
}

describe('Dialogue coverage contract', () => {
  it('keeps broad scene/mode coverage for each chapter', () => {
    for (const [sceneIndex, mode] of requiredSceneModes.entries()) {
      const count = countLinesMatching([`scene:${sceneIndex}`, `mode:${mode}`], dialogueData.banks);
      expect(count, `scene:${sceneIndex} mode:${mode} dialogue count`).toBeGreaterThanOrEqual(4);
    }
  });

  it('keeps prediction lines broad enough for anti-repeat selection', () => {
    for (const tag of requiredPredictionTags) {
      const count = countLinesMatching([tag], dialogueData.banks);
      expect(count, `${tag} dialogue count`).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps behavior-tag lines broad enough for anti-repeat selection', () => {
    for (const tag of requiredBehaviorTags) {
      const count = countLinesMatching([tag], dialogueData.banks);
      expect(count, `${tag} dialogue count`).toBeGreaterThanOrEqual(3);
    }
  });
});
