export function shouldArmCatchAssist(catchesInCurrentScene: number): boolean {
  return catchesInCurrentScene >= 2;
}

export function isCatchAssistActive(nowSec: number, assistUntilSec: number): boolean {
  return nowSec < assistUntilSec;
}

function assistTier(catchesInCurrentScene: number): 1 | 2 {
  return catchesInCurrentScene >= 4 ? 2 : 1;
}

function sceneAssistScale(sceneIndex: number): number {
  const clampedScene = Number.isFinite(sceneIndex) ? Math.max(1, Math.floor(sceneIndex)) : 1;
  if (clampedScene >= 10) {
    return 1.3;
  }
  if (clampedScene >= 8) {
    return 1.2;
  }
  if (clampedScene >= 4) {
    return 1.1;
  }
  return 1;
}

export function effectiveCatchAssistDurationSec(
  baseAssistDurationSec: number,
  catchesInCurrentScene: number,
  sceneIndex: number
): number {
  const safeBaseAssistDurationSec = Number.isFinite(baseAssistDurationSec) ? Math.max(8, baseAssistDurationSec) : 35;
  const durationSec =
    safeBaseAssistDurationSec * (assistTier(catchesInCurrentScene) === 2 ? 1.45 : 1) * sceneAssistScale(sceneIndex);
  return Math.min(95, durationSec);
}

export function effectiveLostGuideSec(
  baseLostGuideSec: number,
  assistActive: boolean,
  catchesInCurrentScene = 0
): number {
  if (!assistActive) {
    return baseLostGuideSec;
  }
  if (assistTier(catchesInCurrentScene) === 2) {
    return Math.max(8, baseLostGuideSec * 0.45);
  }
  return Math.max(10, baseLostGuideSec * 0.6);
}

export function effectiveMesoBudget(baseMesoBudget: number, assistActive: boolean, catchesInCurrentScene = 0): number {
  if (!assistActive) {
    return baseMesoBudget;
  }
  const reduction = assistTier(catchesInCurrentScene) === 2 ? 2 : 1;
  return Math.max(1, baseMesoBudget - reduction);
}

export function shouldAllowMesoEventDuringAssist(eventId: string, assistActive: boolean): boolean {
  if (!assistActive) {
    return true;
  }
  return eventId !== 'HALLWAY_LOOP_REWIRE';
}

export function shouldTriggerAssistGuideCue(
  nowSec: number,
  lastGuideCueAtSec: number,
  guideLockoutSec: number
): boolean {
  const lockoutSec = Number.isFinite(guideLockoutSec) ? Math.max(0, guideLockoutSec) : 0;
  return nowSec - lastGuideCueAtSec > lockoutSec;
}

export function shouldTriggerGuideCue(
  nowSec: number,
  noProgressSec: number,
  lostGuideSec: number,
  lastGuideCueAtSec: number,
  guideLockoutSec: number,
  rabbitCooldownSec: number
): boolean {
  if (noProgressSec <= lostGuideSec) {
    return false;
  }
  if (rabbitCooldownSec > 0) {
    return false;
  }
  return shouldTriggerAssistGuideCue(nowSec, lastGuideCueAtSec, guideLockoutSec);
}
