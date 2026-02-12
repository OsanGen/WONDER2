import { expect, test } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  clickVisibleMenuButton,
  dispatchEscapeHotkey,
  forceCaptureViaBridge,
  readEnvInt,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

test('late-scene repeated captures arm assist window and preserve it across menu resume', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const maxAdvanceSteps = readEnvInt('WONDER_ENDGAME_MAX_ADVANCE_STEPS', 36, 12, 120);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  let snapshot = await readRequiredDevBridgeSnapshot(page);
  for (let step = 0; step < maxAdvanceSteps && snapshot.currentSceneIndex < 9; step += 1) {
    if (snapshot.phase === 'WIN') {
      break;
    }
    if (snapshot.transitionBusy) {
      await page.waitForFunction(() => {
        const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { transitionBusy?: boolean } } })
          .__wonderDevBridge__;
        if (!bridge || typeof bridge.snapshot !== 'function') {
          return false;
        }
        return bridge.snapshot().transitionBusy !== true;
      });
      snapshot = await readRequiredDevBridgeSnapshot(page);
      if (snapshot.currentSceneIndex >= 9) {
        break;
      }
    }
    await advanceViaBridgeOrHotkey(page);
    snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  }

  expect(snapshot.currentSceneIndex).toBeGreaterThanOrEqual(9);
  expect(snapshot.phase).not.toBe('WIN');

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
    snapshot = await readRequiredDevBridgeSnapshot(page);
  }

  expect(snapshot.catchAssistRemainingSec).toBeGreaterThan(0);
  const assistBeforeMenuResume = snapshot.catchAssistRemainingSec;
  const catchesBeforeMenuResume = snapshot.catchesCount;

  await dispatchEscapeHotkey(page);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('PAUSED');

  const clickedMainMenu = await clickVisibleMenuButton(page, 'Main Menu');
  expect(clickedMainMenu).toBe(true);
  await page.waitForFunction(() => {
    const title = document.querySelector('.menu.show .menu-card h1');
    return title?.textContent?.trim() === 'WONDERLAND: YELLOW BRAINS';
  });

  const clickedResume = await clickVisibleMenuButton(page, 'Resume Saved Run');
  expect(clickedResume).toBe(true);
  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'MENU';
  });

  const resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.currentSceneIndex).toBeGreaterThanOrEqual(9);
  expect(resumed.phase === 'SCENE' || resumed.phase === 'CONNECTOR').toBe(true);
  expect(resumed.catchesCount).toBeGreaterThanOrEqual(catchesBeforeMenuResume);
  expect(resumed.catchAssistRemainingSec).toBeGreaterThan(0);
  expect(resumed.catchAssistRemainingSec).toBeLessThanOrEqual(assistBeforeMenuResume);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
