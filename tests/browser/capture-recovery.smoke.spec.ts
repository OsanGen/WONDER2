import { expect, test } from '@playwright/test';
import {
  forceCaptureViaBridge,
  readDevBridgeSnapshot,
  readEnvInt,
  resolveStartRunButton,
  trackRuntimeErrors
} from './runtimeGate';

test('recovers from repeated capture loops without stale runtime state carryover', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const captureCycles = readEnvInt('WONDER_CAPTURE_CYCLES', 8, 1, 64);
  test.setTimeout(Math.max(120_000, captureCycles * 9_000));

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  let previousCatchCount = 0;
  for (let cycle = 0; cycle < captureCycles; cycle += 1) {
    const forced = await forceCaptureViaBridge(page);
    expect(forced).toBe(true);

    await page.waitForFunction(() => {
      const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
      if (!bridge || typeof bridge.snapshot !== 'function') {
        return false;
      }
      const snapshot = bridge.snapshot();
      return snapshot.phase !== 'PRESSURE';
    });

    const snapshot = await readDevBridgeSnapshot(page);
    expect(snapshot).not.toBeNull();
    if (!snapshot) {
      return;
    }
    expect(snapshot.catchesCount).toBeGreaterThan(previousCatchCount);
    expect(snapshot.phase === 'SCENE' || snapshot.phase === 'CONNECTOR').toBe(true);
    previousCatchCount = snapshot.catchesCount;
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
