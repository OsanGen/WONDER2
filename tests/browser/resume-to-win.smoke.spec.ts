import { expect, test } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  clickVisibleMenuButton,
  dispatchEscapeHotkey,
  fastForwardToReturnMenu,
  readEnvInt,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

test('mid-run save/resume can still complete to WIN without stale-state softlock', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const prepMaxSteps = readEnvInt('WONDER_RESUME_TO_WIN_PREP_STEPS', 20, 8, 120);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  let snapshot = await readRequiredDevBridgeSnapshot(page);
  for (let step = 0; step < prepMaxSteps && snapshot.currentSceneIndex < 4; step += 1) {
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
      if (snapshot.currentSceneIndex >= 4) {
        break;
      }
    }
    await advanceViaBridgeOrHotkey(page);
    snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  }

  expect(snapshot.currentSceneIndex).toBeGreaterThanOrEqual(4);

  await dispatchEscapeHotkey(page);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('PAUSED');
  const clickedMainMenu = await clickVisibleMenuButton(page, 'Main Menu');
  expect(clickedMainMenu).toBe(true);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('WONDERLAND: YELLOW BRAINS');

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }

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
  expect(resumed.currentSceneIndex).toBeGreaterThanOrEqual(4);
  expect(resumed.phase === 'SCENE' || resumed.phase === 'CONNECTOR').toBe(true);

  await fastForwardToReturnMenu(page);
  const finished = await readRequiredDevBridgeSnapshot(page);
  expect(finished.phase).toBe('WIN');
  expect(finished.currentSceneIndex).toBe(11);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('RETURN');

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
