import type { GamePhase, RabbitPresenceMode, RabbitScenePacingDef, RabbitState } from '../types';

export type RabbitEscalationTier = 0 | 1 | 2 | 3;

export interface RabbitPressureInput {
  phase: GamePhase;
  rabbitMode: RabbitPresenceMode;
  rabbitCooldownSec: number;
  safeZoneBlockedChase: boolean;
  catchAssistActive?: boolean;
  catchesInCurrentScene?: number;
  scenePacing?: RabbitScenePacingDef;
  scene11Unlocked: boolean;
  currentSceneIndex: number;
  tension: number;
  postBrainWindowSec: number;
  doorsAlwaysUnlocked: boolean;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function tierFromBankedBrains(bankedBrains: number): RabbitEscalationTier {
  if (bankedBrains <= 1) {
    return 0;
  }
  if (bankedBrains <= 4) {
    return 1;
  }
  if (bankedBrains <= 8) {
    return 2;
  }
  return 3;
}

export function shouldEnterChase(input: RabbitPressureInput): boolean {
  const sceneModeAllowsChase =
    input.phase !== 'SCENE' ||
    input.rabbitMode === 'FULL_FLASH' ||
    input.rabbitMode === 'CHASE' ||
    input.currentSceneIndex >= 11;

  if (!sceneModeAllowsChase || input.safeZoneBlockedChase || !input.scene11Unlocked || input.rabbitCooldownSec > 0) {
    return false;
  }

  const catchesInCurrentScene = Math.max(0, input.catchesInCurrentScene ?? 0);
  const catchRelief = input.catchAssistActive ? Math.min(0.2, 0.08 + catchesInCurrentScene * 0.04) : 0;

  const chaseThresholdBase = input.doorsAlwaysUnlocked
    ? (input.scenePacing?.chaseTensionThresholdDoorsUnlocked ?? 0.74)
    : (input.scenePacing?.chaseTensionThresholdLocked ?? 0.82);
  const postBrainThresholdBase = input.doorsAlwaysUnlocked
    ? (input.scenePacing?.postBrainChaseThresholdDoorsUnlocked ?? 0.5)
    : (input.scenePacing?.postBrainChaseThresholdLocked ?? 0.6);

  const chaseTensionThreshold = chaseThresholdBase + catchRelief;
  const postBrainChaseThreshold = postBrainThresholdBase + catchRelief * 0.75;

  if (
    input.phase === 'SCENE' &&
    input.catchAssistActive &&
    input.currentSceneIndex < 11 &&
    input.postBrainWindowSec <= 0 &&
    input.tension < (input.scenePacing?.assistMinTension ?? 0.96)
  ) {
    return false;
  }

  return (
    input.currentSceneIndex >= 11 ||
    input.tension > chaseTensionThreshold ||
    (input.postBrainWindowSec > 0 && input.tension > postBrainChaseThreshold)
  );
}

export function resolveIdleState(
  phase: GamePhase,
  tension: number,
  rabbitMode: RabbitPresenceMode,
  tier: RabbitEscalationTier
): RabbitState {
  if (phase !== 'SCENE') {
    return tier >= 2 || tension > 0.62 ? 'PRESSURE' : 'STALK';
  }

  if (rabbitMode === 'AUDIO_ONLY' || rabbitMode === 'PHONE_VOICE' || rabbitMode === 'BEHIND_DOOR_AUDIO') {
    return tier >= 2 && tension > 0.58 ? 'PRESSURE' : 'STALK';
  }

  const observeBias = clamp01(tension * 0.72 + tier * 0.12);
  return observeBias >= 0.45 ? 'OBSERVE' : 'STALK';
}
