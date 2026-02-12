import type { BehaviorTags } from '../types';

export interface TransitionRecord {
  from: string;
  to: string;
  at: number;
}

export interface BehaviorTelemetryInput {
  nowSec: number;
  sprintingSec: number;
  stillnessSec: number;
  panicLookSec: number;
  phoneOpenSec: number;
  doorFixatedSec: number;
  rabbitStareSec: number;
  transitionHistory: TransitionRecord[];
}

export type RabbitPredictionAction =
  | 'OPEN_DOOR'
  | 'SPRINT_FORWARD'
  | 'BACKTRACK_AGAIN'
  | 'KEEP_WATCHING'
  | 'HIDE';

export function computeBehaviorTags(input: BehaviorTelemetryInput): BehaviorTags {
  const recent = input.transitionHistory.slice(-3);
  let backtracker = false;

  if (recent.length >= 2) {
    const last = recent[recent.length - 1]!;
    const prev = recent[recent.length - 2]!;
    if (last.to === prev.from && last.from === prev.to && input.nowSec - prev.at < 20) {
      backtracker = true;
    }
  }

  return {
    RUNNER: input.sprintingSec > 2,
    HESITATOR: input.stillnessSec > 4,
    BACKTRACKER: backtracker,
    DOOR_FIXATED: input.doorFixatedSec > 1.5,
    PHONE_LOCK: input.phoneOpenSec > 3,
    STARE_RABBIT: input.rabbitStareSec > 0.5,
    PANIC_LOOK: input.panicLookSec > 1
  };
}

export function predictAction(tags: BehaviorTags): { action: RabbitPredictionAction; confidence: number } {
  if (tags.DOOR_FIXATED) {
    return { action: 'OPEN_DOOR', confidence: 0.8 };
  }
  if (tags.RUNNER) {
    return { action: 'SPRINT_FORWARD', confidence: 0.72 };
  }
  if (tags.BACKTRACKER) {
    return { action: 'BACKTRACK_AGAIN', confidence: 0.68 };
  }
  if (tags.PHONE_LOCK) {
    return { action: 'KEEP_WATCHING', confidence: 0.67 };
  }
  return { action: 'HIDE', confidence: tags.HESITATOR ? 0.7 : 0.45 };
}

export function computeStressScore(tags: BehaviorTags): number {
  let stress = 0;
  if (tags.RUNNER) stress += 0.2;
  if (tags.PANIC_LOOK) stress += 0.25;
  if (tags.BACKTRACKER) stress += 0.2;
  if (tags.HESITATOR) stress += 0.15;
  if (tags.STARE_RABBIT) stress += 0.2;
  return Math.max(0, Math.min(1, stress));
}
