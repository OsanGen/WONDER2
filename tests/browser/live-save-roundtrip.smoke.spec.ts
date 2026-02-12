import { expect, test } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  clickVisibleMenuButton,
  dispatchEscapeHotkey,
  fastForwardToReturnMenu,
  forceCaptureViaBridge,
  readEnvInt,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

const SAVE_KEY = 'wonderland-yellow-brains-save-v1';

interface PersistedRunState {
  version?: number;
  currentSceneIndex?: number;
  phase?: string;
  catchesCount?: number;
  catchAssistRemainingSec?: number;
}

test('live pause-save roundtrip preserves counters and resumed run still completes', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const prepMaxSteps = readEnvInt('WONDER_LIVE_SAVE_PREP_STEPS', 24, 8, 160);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  let snapshot = await readRequiredDevBridgeSnapshot(page);
  for (let step = 0; step < prepMaxSteps && snapshot.currentSceneIndex < 5; step += 1) {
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
      if (snapshot.currentSceneIndex >= 5) {
        break;
      }
    }
    await advanceViaBridgeOrHotkey(page);
    snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  }
  expect(snapshot.currentSceneIndex).toBeGreaterThanOrEqual(5);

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
  expect(snapshot.catchesCount).toBeGreaterThanOrEqual(2);
  const beforeSave = snapshot;

  await dispatchEscapeHotkey(page);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('PAUSED');
  const clickedMainMenu = await clickVisibleMenuButton(page, 'Main Menu');
  expect(clickedMainMenu).toBe(true);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('WONDERLAND: YELLOW BRAINS');

  const persisted = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as PersistedRunState;
    } catch {
      return null;
    }
  }, SAVE_KEY);
  expect(persisted).not.toBeNull();
  if (!persisted) {
    return;
  }

  expect(persisted.version).toBe(5);
  expect(persisted.currentSceneIndex).toBe(beforeSave.currentSceneIndex);
  expect(persisted.phase === 'SCENE' || persisted.phase === 'CONNECTOR').toBe(true);
  expect((persisted.catchesCount ?? 0)).toBeGreaterThanOrEqual(beforeSave.catchesCount);
  if (beforeSave.catchAssistRemainingSec > 0) {
    expect((persisted.catchAssistRemainingSec ?? 0)).toBeGreaterThan(0);
  }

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
  expect(resumed.currentSceneIndex).toBe(persisted.currentSceneIndex);
  expect(resumed.catchesCount).toBeGreaterThanOrEqual(persisted.catchesCount ?? 0);
  if ((persisted.catchAssistRemainingSec ?? 0) > 0) {
    expect(resumed.catchAssistRemainingSec).toBeGreaterThan(0);
  }

  await fastForwardToReturnMenu(page);
  const finished = await readRequiredDevBridgeSnapshot(page);
  expect(finished.phase).toBe('WIN');
  expect(finished.currentSceneIndex).toBe(11);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('RETURN');

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
