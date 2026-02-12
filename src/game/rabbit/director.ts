import type { GamePhase, RabbitPresenceMode, RabbitScenePacingDef, RabbitState } from '../types';
import { resolveIdleState, shouldEnterChase, tierFromBankedBrains, type RabbitEscalationTier } from './pressure';

export interface ResolveRabbitStateInput {
  phase: GamePhase;
  rabbitMode: RabbitPresenceMode;
  rabbitState: RabbitState;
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
  directorIntensity: number;
  bankedBrains: number;
}

export interface ResolveRabbitStateResult {
  nextState: RabbitState;
  nextCooldownSec: number;
  forceHidden: boolean;
  tier: RabbitEscalationTier;
}

export function resolveRabbitState(input: ResolveRabbitStateInput): ResolveRabbitStateResult {
  const tier = tierFromBankedBrains(input.bankedBrains);
  let nextState = input.rabbitState;
  let nextCooldownSec = input.rabbitCooldownSec;
  let forceHidden = false;

  const chaseIntent = shouldEnterChase({
    phase: input.phase,
    rabbitMode: input.rabbitMode,
    rabbitCooldownSec: input.rabbitCooldownSec,
    safeZoneBlockedChase: input.safeZoneBlockedChase,
    catchAssistActive: input.catchAssistActive,
    catchesInCurrentScene: input.catchesInCurrentScene,
    scenePacing: input.scenePacing,
    scene11Unlocked: input.scene11Unlocked,
    currentSceneIndex: input.currentSceneIndex,
    tension: input.tension,
    postBrainWindowSec: input.postBrainWindowSec,
    doorsAlwaysUnlocked: input.doorsAlwaysUnlocked
  });

  const pressureThreshold = input.scenePacing?.connectorPressureIntensity ?? 0.62;
  const pressureIntent =
    input.phase === 'CONNECTOR' && input.directorIntensity > pressureThreshold && input.rabbitCooldownSec <= 0;
  if (pressureIntent) {
    nextState = 'PRESSURE';
  }

  if (chaseIntent && input.rabbitCooldownSec <= 0) {
    nextState = 'CHASE';
  } else if (input.safeZoneBlockedChase && nextState === 'CHASE') {
    nextState = 'COOLDOWN';
    nextCooldownSec = Math.max(input.rabbitCooldownSec, 0.85);
    forceHidden = true;
  } else if (!pressureIntent && nextState !== 'COOLDOWN' && nextState !== 'CAPTURE') {
    nextState = resolveIdleState(input.phase, input.tension, input.rabbitMode, tier);
  }

  return {
    nextState,
    nextCooldownSec,
    forceHidden,
    tier
  };
}

export interface RabbitRelocationInput {
  nowSec: number;
  rabbitLastTeleportAtSec: number;
  phase: GamePhase;
  rabbitState: RabbitState;
  tier: RabbitEscalationTier;
  relocationAllowed: boolean;
  scenePacing?: RabbitScenePacingDef;
}

export function resolveRabbitRelocationCadenceSec(
  phase: GamePhase,
  rabbitState: RabbitState,
  tier: RabbitEscalationTier,
  scenePacing?: RabbitScenePacingDef
): number {
  let cadenceSec = phase === 'CONNECTOR' ? 0.22 : 0.28;
  if (rabbitState === 'PRESSURE') {
    cadenceSec = phase === 'CONNECTOR' ? 0.26 - tier * 0.02 : 0.24;
  } else if (rabbitState === 'OBSERVE') {
    cadenceSec = phase === 'CONNECTOR' ? 0.2 : 0.24;
  }

  const scale =
    phase === 'CONNECTOR'
      ? (scenePacing?.connectorRelocationCadenceScale ?? 1)
      : (scenePacing?.sceneRelocationCadenceScale ?? 1);
  return Math.max(0.12, Math.min(0.5, cadenceSec * scale));
}

export function shouldAttemptRabbitRelocation(input: RabbitRelocationInput): boolean {
  if (!input.relocationAllowed) {
    return false;
  }
  if (
    input.rabbitState === 'CHASE' ||
    input.rabbitState === 'CAPTURE' ||
    input.rabbitState === 'COOLDOWN'
  ) {
    return false;
  }

  const cadenceSec = resolveRabbitRelocationCadenceSec(
    input.phase,
    input.rabbitState,
    input.tier,
    input.scenePacing
  );
  return input.nowSec - input.rabbitLastTeleportAtSec >= cadenceSec;
}

export interface RabbitRelocationVisibilityInput {
  phase: GamePhase;
  rabbitState: RabbitState;
  rabbitMode: RabbitPresenceMode;
  tier: RabbitEscalationTier;
  scenePacing?: RabbitScenePacingDef;
}

export function rabbitRelocationVisibilityChance(input: RabbitRelocationVisibilityInput): number {
  let baseChance = 0;
  if (input.phase === 'CONNECTOR') {
    baseChance = 0.14 + input.tier * 0.06;
  } else {
    const canSceneRender =
      input.rabbitMode === 'REFLECTION_ONLY' || input.rabbitMode === 'CORNER_PEEK' || input.rabbitMode === 'FULL_FLASH';
    if (!canSceneRender || input.rabbitState !== 'OBSERVE') {
      return 0;
    }

    if (input.rabbitMode === 'CORNER_PEEK') {
      baseChance = 0.42;
    } else if (input.rabbitMode === 'FULL_FLASH') {
      baseChance = 0.24;
    } else {
      baseChance = 0.16;
    }
  }

  const scale =
    input.phase === 'CONNECTOR'
      ? (input.scenePacing?.connectorRelocationVisibilityScale ?? 1)
      : (input.scenePacing?.sceneRelocationVisibilityScale ?? 1);
  return Math.max(0, Math.min(0.92, baseChance * scale));
}

export function shouldHideRabbitForAudioOnlySceneModes(
  phase: GamePhase,
  rabbitMode: RabbitPresenceMode,
  rabbitState: RabbitState
): boolean {
  return (
    phase === 'SCENE' &&
    (rabbitMode === 'AUDIO_ONLY' || rabbitMode === 'PHONE_VOICE' || rabbitMode === 'BEHIND_DOOR_AUDIO') &&
    rabbitState !== 'CHASE' &&
    rabbitState !== 'CAPTURE'
  );
}

export function shouldHideRabbitAfterFullFlashPeek(
  phase: GamePhase,
  rabbitMode: RabbitPresenceMode,
  rabbitVisible: boolean,
  rabbitState: RabbitState,
  nowSec: number,
  rabbitLastTeleportAtSec: number
): boolean {
  return (
    phase === 'SCENE' &&
    rabbitMode === 'FULL_FLASH' &&
    rabbitVisible &&
    rabbitState !== 'CHASE' &&
    nowSec - rabbitLastTeleportAtSec > 0.92
  );
}

export function shouldExitRabbitCooldown(rabbitState: RabbitState, rabbitCooldownSec: number): boolean {
  return rabbitState === 'COOLDOWN' && rabbitCooldownSec <= 0;
}

export function shouldTriggerRabbitCapture(
  distance: number,
  captureRadius: number,
  rabbitBehind: boolean,
  tension: number
): boolean {
  if (distance > captureRadius) {
    return false;
  }
  if (!rabbitBehind && tension < 0.9) {
    return false;
  }
  return true;
}
