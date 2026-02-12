import { expect, test } from '@playwright/test';
import {
  clickVisibleMenuButton,
  fastForwardToReturnMenu,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors
} from './runtimeGate';

const SAVE_KEY = 'wonderland-yellow-brains-save-v1';

interface PersistedSaveState {
  version?: number;
  currentSceneIndex?: number;
  phase?: string;
  catchesCount?: number;
}

test('win return-screen restart begins a clean new run without stale end-state carryover', async ({ page }) => {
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

  const clickedRestart = await clickVisibleMenuButton(page, 'Start New Run');
  expect(clickedRestart).toBe(true);

  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string; currentSceneIndex?: number } } })
      .__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    const snapshot = bridge.snapshot();
    return snapshot.phase === 'SCENE' && snapshot.currentSceneIndex === 1;
  });

  const restarted = await readRequiredDevBridgeSnapshot(page);
  expect(restarted.phase).toBe('SCENE');
  expect(restarted.currentSceneIndex).toBe(1);
  expect(restarted.catchesCount).toBe(0);
  expect(restarted.connectorId).toBeNull();
  expect(restarted.connectorMesoCount).toBe(0);
  expect(restarted.connectorMicroCount).toBe(0);
  expect(restarted.scareHistorySize).toBe(0);
  expect(restarted.scareSignatureHistorySize).toBe(0);
  expect(restarted.catchAssistRemainingSec).toBe(0);

  const persisted = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as PersistedSaveState;
    } catch {
      return null;
    }
  }, SAVE_KEY);
  expect(persisted).not.toBeNull();
  if (persisted) {
    expect(persisted.version).toBe(5);
    expect(persisted.currentSceneIndex).toBe(1);
    expect(persisted.phase).toBe('SCENE');
    expect(persisted.catchesCount).toBe(0);
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
