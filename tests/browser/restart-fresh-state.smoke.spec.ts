import { expect, test } from '@playwright/test';
import {
  forceCaptureViaBridge,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  startNewRunViaBridge,
  trackRuntimeErrors
} from './runtimeGate';

test('start-new-run resets stale runtime state after captures without runtime faults', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  for (let cycle = 0; cycle < 2; cycle += 1) {
    const forced = await forceCaptureViaBridge(page);
    expect(forced).toBe(true);
    await page.waitForFunction(() => {
      const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
      if (!bridge || typeof bridge.snapshot !== 'function') {
        return false;
      }
      return bridge.snapshot().phase !== 'PRESSURE';
    });
  }

  const preRestart = await readRequiredDevBridgeSnapshot(page);
  expect(preRestart.catchesCount).toBeGreaterThanOrEqual(2);

  const restarted = await startNewRunViaBridge(page);
  expect(restarted).toBe(true);

  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    const snapshot = bridge.snapshot();
    return snapshot.phase === 'SCENE' && snapshot.currentSceneIndex === 1;
  });

  const postRestart = await readRequiredDevBridgeSnapshot(page);
  expect(postRestart.phase).toBe('SCENE');
  expect(postRestart.currentSceneIndex).toBe(1);
  expect(postRestart.connectorId).toBeNull();
  expect(postRestart.catchesCount).toBe(0);
  expect(postRestart.connectorMesoCount).toBe(0);
  expect(postRestart.connectorMicroCount).toBe(0);
  expect(postRestart.scareHistorySize).toBe(0);
  expect(postRestart.scareSignatureHistorySize).toBe(0);
  expect(postRestart.postPeakLowRemainingSec).toBe(0);
  expect(postRestart.catchAssistRemainingSec).toBe(0);
  expect(postRestart.pressureLaneBias).toBeNull();
  expect(postRestart.pressureLaneBiasRemainingSec).toBe(0);
  expect(postRestart.telegraphMasteryChain).toBe(0);
  expect(postRestart.telegraphMasteryRemainingSec).toBe(0);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
