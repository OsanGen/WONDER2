import { expect, test } from '@playwright/test';
import {
  clickVisibleMenuButton,
  dispatchEscapeHotkey,
  forceCaptureViaBridge,
  readEnvInt,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors
} from './runtimeGate';

test('pause-menu main-menu resume loops recover cleanly without stale save/runtime state', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const resumeCycles = readEnvInt('WONDER_MENU_RESUME_CYCLES', 6, 1, 64);
  test.setTimeout(Math.max(120_000, resumeCycles * 12_000));

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  const title = page.locator('.menu.show .menu-card h1');
  let previousCatchCount = 0;

  for (let cycle = 0; cycle < resumeCycles; cycle += 1) {
    const forced = await forceCaptureViaBridge(page);
    expect(forced).toBe(true);

    await page.waitForFunction(() => {
      const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
      if (!bridge || typeof bridge.snapshot !== 'function') {
        return false;
      }
      return bridge.snapshot().phase !== 'PRESSURE';
    });

    const afterCapture = await readRequiredDevBridgeSnapshot(page);
    expect(afterCapture.catchesCount).toBeGreaterThan(previousCatchCount);
    previousCatchCount = afterCapture.catchesCount;

    await dispatchEscapeHotkey(page);
    await expect(title).toHaveText('PAUSED');

    const clickedMainMenu = await clickVisibleMenuButton(page, 'Main Menu');
    expect(clickedMainMenu).toBe(true);
    await page.waitForFunction(() => {
      const menuTitle = document.querySelector('.menu.show .menu-card h1');
      return menuTitle?.textContent?.trim() === 'WONDERLAND: YELLOW BRAINS';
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
    expect(resumed.catchesCount).toBeGreaterThanOrEqual(previousCatchCount);
    expect(resumed.phase === 'SCENE' || resumed.phase === 'CONNECTOR').toBe(true);
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
