import { effectiveCatchAssistDurationSec, shouldArmCatchAssist, shouldTriggerAssistGuideCue } from './fairness';
import type { GamePhase } from './types';

export const DEFAULT_CAPTURE_ASSIST_DURATION_SEC = 35;

export interface CaptureAssistInput {
  catchesInCurrentScene: number;
  catchAssistUntilSec: number;
  nowSec: number;
  phaseBeforeCapture: GamePhase;
  sceneIndex?: number;
  assistDurationSec?: number;
}

export type CaptureAssistFollowup = 'NONE' | 'RUN_DOORFRAME_WARM_GUIDE' | 'SHOW_ASSIST_MESSAGE';

export interface CaptureAssistOutcome {
  nextCatchesInCurrentScene: number;
  nextCatchAssistUntilSec: number;
  followup: CaptureAssistFollowup;
}

export function resolveCaptureAssistOutcome(input: CaptureAssistInput): CaptureAssistOutcome {
  const nextCatchesInCurrentScene = input.catchesInCurrentScene + 1;
  if (!shouldArmCatchAssist(nextCatchesInCurrentScene)) {
    return {
      nextCatchesInCurrentScene,
      nextCatchAssistUntilSec: input.catchAssistUntilSec,
      followup: 'NONE'
    };
  }

  const baseAssistDurationSec = input.assistDurationSec ?? DEFAULT_CAPTURE_ASSIST_DURATION_SEC;
  const assistDurationSec = effectiveCatchAssistDurationSec(
    baseAssistDurationSec,
    nextCatchesInCurrentScene,
    input.sceneIndex ?? 1
  );
  const nextCatchAssistUntilSec = Math.max(input.catchAssistUntilSec, input.nowSec + assistDurationSec);
  return {
    nextCatchesInCurrentScene,
    nextCatchAssistUntilSec,
    followup: input.phaseBeforeCapture === 'CONNECTOR' ? 'RUN_DOORFRAME_WARM_GUIDE' : 'SHOW_ASSIST_MESSAGE'
  };
}

export type CaptureAssistGuideDispatch = 'NONE' | 'RUN_GUIDE_MESO' | 'SHOW_ASSIST_MESSAGE';

export interface CaptureAssistGuideDispatchInput {
  pendingAssistGuideCue: boolean;
  phaseAfterRelocation: 'SCENE' | 'CONNECTOR';
  nowSec: number;
  lastGuideCueAtSec: number;
  guideLockoutSec: number;
}

export function resolveCaptureAssistGuideDispatch(input: CaptureAssistGuideDispatchInput): CaptureAssistGuideDispatch {
  if (!input.pendingAssistGuideCue) {
    return 'NONE';
  }
  if (input.phaseAfterRelocation !== 'CONNECTOR') {
    return 'SHOW_ASSIST_MESSAGE';
  }
  if (!shouldTriggerAssistGuideCue(input.nowSec, input.lastGuideCueAtSec, input.guideLockoutSec)) {
    return 'SHOW_ASSIST_MESSAGE';
  }
  return 'RUN_GUIDE_MESO';
}

export interface CaptureRelocationInput {
  previousPhaseBeforeCapture: GamePhase;
  connectorStartRoomId: string | null;
  sceneAnchorRoomId: string;
  checkpointRoomId: string;
}

export interface CaptureRelocationOutcome {
  phase: 'SCENE' | 'CONNECTOR';
  roomId: string;
}

export function resolveCaptureRelocationOutcome(input: CaptureRelocationInput): CaptureRelocationOutcome {
  if (input.previousPhaseBeforeCapture === 'CONNECTOR' && input.connectorStartRoomId) {
    return {
      phase: 'CONNECTOR',
      roomId: input.connectorStartRoomId
    };
  }

  return {
    phase: 'SCENE',
    roomId: input.checkpointRoomId
  };
}

export function resolveCaptureCooldownSec(
  cooldownMinSec: number,
  cooldownMaxSec: number,
  nextRandom: () => number
): number {
  if (cooldownMaxSec <= cooldownMinSec) {
    return cooldownMinSec;
  }
  const roll0 = nextRandom();
  const roll = Number.isFinite(roll0) ? Math.max(0, Math.min(0.999999, roll0)) : 0.5;
  return cooldownMinSec + roll * (cooldownMaxSec - cooldownMinSec);
}

export function applyCaptureTensionFloor(currentTension: number, captureFloor: number): number {
  return Math.max(currentTension, captureFloor);
}
