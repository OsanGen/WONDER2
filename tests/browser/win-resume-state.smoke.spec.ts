import { expect, test } from '@playwright/test';
import {
  clickVisibleMenuButton,
  fastForwardToReturnMenu,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors
} from './runtimeGate';

test('resuming a saved WIN run restores return menu instead of entering active gameplay', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  await fastForwardToReturnMenu(page);
  const atWin = await readRequiredDevBridgeSnapshot(page);
  expect(atWin.phase).toBe('WIN');
  expect(atWin.currentSceneIndex).toBe(11);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('RETURN');

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }

  const clickedResume = await clickVisibleMenuButton(page, 'Resume Saved Run');
  expect(clickedResume).toBe(true);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('RETURN');

  const resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.phase).toBe('WIN');
  expect(resumed.currentSceneIndex).toBe(11);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
