import { expect, test } from '@playwright/test';
import { fastForwardToReturnMenu, resolveStartRunButton, trackRuntimeErrors } from './runtimeGate';

test('progresses from scene 1 to return screen without softlock or uncaught runtime errors', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }

  await startButton.click();
  await fastForwardToReturnMenu(page);
  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
