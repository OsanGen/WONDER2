export type RabbitOcclusionEvent = 'DOOR_TRANSITION' | 'BLACKOUT' | 'PHONE_FOCUS';

const OCCLUSION_WINDOW_SEC: Record<RabbitOcclusionEvent, number> = {
  DOOR_TRANSITION: 0.95,
  BLACKOUT: 0.85,
  PHONE_FOCUS: 1.1
};

export function openTeleportWindow(
  nowSec: number,
  event: RabbitOcclusionEvent,
  currentWindowUntilSec: number
): number {
  const duration = OCCLUSION_WINDOW_SEC[event] ?? 0.9;
  return Math.max(currentWindowUntilSec, nowSec + duration);
}

export function canRelocateByOcclusion(nowSec: number, windowUntilSec: number): boolean {
  return nowSec <= windowUntilSec;
}
