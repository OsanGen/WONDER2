import type { ScareEncounterRole, ScareEventDef } from './types';

export interface ScareEligibilityInput {
  events: ScareEventDef[];
  type: 'MICRO' | 'MESO';
  intensity: number;
  nowSec: number;
  roomType: string;
  lastFiredAt: Map<string, number>;
  history: string[];
  signatureHistory: string[];
  noRepeatWithin: number;
  noSignatureRepeatWithin: number;
  blockedEventIds?: Set<string>;
}

export interface ScareWeightingInput {
  nowSec: number;
  lastFiredAt: Map<string, number>;
  postFireWeightScale?: number;
  recoverySec?: number;
  recentRoles?: ReadonlyArray<ScareEncounterRole>;
  roleCycle?: ReadonlyArray<ScareEncounterRole>;
  expectedRoleBonusScale?: number;
  sameRolePenaltyScale?: number;
  repeatRoleWindow?: number;
  roleBias?: Partial<Record<ScareEncounterRole, number>>;
}

const DEFAULT_ROLE_CYCLE: ScareEncounterRole[] = ['SETUP', 'STRIKE', 'RECOVERY'];

export function scareEventEncounterRole(event: ScareEventDef): ScareEncounterRole {
  if (event.encounterRole) {
    return event.encounterRole;
  }
  return event.type === 'MESO' ? 'STRIKE' : 'SETUP';
}

function normalizeRoleCycle(weighting: ScareWeightingInput | undefined): ScareEncounterRole[] {
  const cycle = weighting?.roleCycle?.filter((role): role is ScareEncounterRole => Boolean(role)) ?? [];
  if (cycle.length > 0) {
    return cycle;
  }
  return DEFAULT_ROLE_CYCLE;
}

function expectedRoleFromHistory(
  history: ReadonlyArray<ScareEncounterRole>,
  roleCycle: ReadonlyArray<ScareEncounterRole>
): ScareEncounterRole | null {
  if (roleCycle.length === 0) {
    return null;
  }
  if (history.length === 0) {
    return roleCycle[0] ?? null;
  }
  const lastRole = history[history.length - 1];
  const idx = roleCycle.indexOf(lastRole);
  if (idx < 0) {
    return roleCycle[0] ?? null;
  }
  return roleCycle[(idx + 1) % roleCycle.length] ?? null;
}

export function scareEventRoleWeightScale(event: ScareEventDef, weighting?: ScareWeightingInput): number {
  if (!weighting) {
    return 1;
  }

  const eventRole = scareEventEncounterRole(event);
  let scale = 1;
  const roleBiasScale = weighting.roleBias?.[eventRole];
  if (typeof roleBiasScale === 'number' && Number.isFinite(roleBiasScale)) {
    scale *= Math.max(0.05, roleBiasScale);
  }

  const recentRoles = weighting.recentRoles ?? [];
  if (recentRoles.length === 0) {
    return Math.max(0.05, scale);
  }

  const roleCycle = normalizeRoleCycle(weighting);
  const repeatRoleWindow = Math.max(1, Math.floor(weighting.repeatRoleWindow ?? 1));
  const recentWindow = recentRoles.slice(-repeatRoleWindow);
  const sameRolePenaltyScale = Math.max(0.05, Math.min(1, weighting.sameRolePenaltyScale ?? 0.62));
  if (recentWindow.length > 0 && recentWindow.every((role) => role === eventRole)) {
    scale *= sameRolePenaltyScale;
  }

  const expectedRole = expectedRoleFromHistory(recentRoles, roleCycle);
  const expectedRoleBonusScale = Math.max(1, weighting.expectedRoleBonusScale ?? 1.3);
  if (expectedRole && eventRole === expectedRole) {
    scale *= expectedRoleBonusScale;
  }

  return Math.max(0.05, scale);
}

export function scareEventAllowedInRoom(event: ScareEventDef, roomType: string): boolean {
  if (event.allowedRoomTypes && event.allowedRoomTypes.length > 0) {
    return event.allowedRoomTypes.includes(roomType);
  }
  return true;
}

export function scareEventVariantWeight(event: ScareEventDef, roomType: string): number {
  if (event.variants && event.variants.length > 0) {
    const variant = event.variants.find((entry) => entry.roomType === roomType);
    if (variant) {
      return Math.max(0.05, variant.weight ?? 1);
    }
    return 0.2;
  }
  return 1;
}

export function scareEventDynamicWeight(
  event: ScareEventDef,
  roomType: string,
  weighting?: ScareWeightingInput
): number {
  const baseWeight =
    Math.max(0.01, event.selectionWeight ?? 1) *
    scareEventVariantWeight(event, roomType) *
    scareEventRoleWeightScale(event, weighting);
  if (!weighting) {
    return baseWeight;
  }

  const firedAt = weighting.lastFiredAt.get(event.eventId);
  if (firedAt === undefined) {
    return baseWeight;
  }

  const recoverySec = Math.max(1, weighting.recoverySec ?? 90);
  const postFireScale = Math.max(0.01, Math.min(1, weighting.postFireWeightScale ?? 0.2));
  const elapsed = weighting.nowSec - firedAt;

  if (!Number.isFinite(elapsed) || elapsed <= 0) {
    return baseWeight * postFireScale;
  }
  if (elapsed >= recoverySec) {
    return baseWeight;
  }

  const recoverT = elapsed / recoverySec;
  const scale = postFireScale + (1 - postFireScale) * recoverT;
  return baseWeight * scale;
}

export function filterEligibleScareEvents(input: ScareEligibilityInput): ScareEventDef[] {
  const recentEvent = input.history.slice(-input.noRepeatWithin);
  const recentSignature = input.signatureHistory.slice(-input.noSignatureRepeatWithin);

  return input.events.filter((event) => {
    if (event.type !== input.type) {
      return false;
    }
    if (input.blockedEventIds?.has(event.eventId)) {
      return false;
    }
    if (input.intensity < event.minIntensity) {
      return false;
    }
    if (!scareEventAllowedInRoom(event, input.roomType)) {
      return false;
    }
    if (input.nowSec - (input.lastFiredAt.get(event.eventId) ?? -1000) < event.cooldownSec) {
      return false;
    }
    if (recentEvent.includes(event.eventId)) {
      return false;
    }
    if (recentSignature.includes(event.signature)) {
      return false;
    }
    return true;
  });
}

export function pickWeightedScareEvent(
  events: ScareEventDef[],
  roomType: string,
  nextRandom: () => number,
  weighting?: ScareWeightingInput
): ScareEventDef | null {
  if (events.length === 0) {
    return null;
  }

  let total = 0;
  for (const event of events) {
    total += scareEventDynamicWeight(event, roomType, weighting);
  }

  const roll0 = nextRandom();
  const roll = (Number.isFinite(roll0) ? Math.max(0, Math.min(0.999999, roll0)) : 0.5) * total;
  let cursor = roll;

  for (const event of events) {
    cursor -= scareEventDynamicWeight(event, roomType, weighting);
    if (cursor <= 0) {
      return event;
    }
  }

  return events[events.length - 1] ?? null;
}
