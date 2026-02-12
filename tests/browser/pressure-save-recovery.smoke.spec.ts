import { expect, test, type Page } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  fastForwardToReturnMenu,
  readEnvInt,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

const SAVE_KEY = 'wonderland-yellow-brains-save-v1';

async function overwriteSavedPhase(page: Page, phase: string): Promise<void> {
  await page.evaluate(
    ({ key, nextPhase }) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) {
        throw new Error('Expected existing save state before mutation.');
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      parsed.phase = nextPhase;
      parsed.timestamp = new Date().toISOString();
      window.localStorage.setItem(key, JSON.stringify(parsed));
    },
    { key: SAVE_KEY, nextPhase: phase }
  );
}

async function resumeSavedRun(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Resume Saved Run' }).click({ force: true });
  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'MENU';
  });
}

test('recovers safely from persisted PRESSURE-phase save payloads', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const prepMaxSteps = readEnvInt('WONDER_PRESSURE_SAVE_PREP_STEPS', 16, 6, 120);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  let snapshot = await readRequiredDevBridgeSnapshot(page);
  for (let step = 0; step < prepMaxSteps && snapshot.currentSceneIndex < 3; step += 1) {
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
      if (snapshot.currentSceneIndex >= 3) {
        break;
      }
    }
    await advanceViaBridgeOrHotkey(page);
    snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  }
  expect(snapshot.currentSceneIndex).toBeGreaterThanOrEqual(3);

  await overwriteSavedPhase(page, 'PRESSURE');

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }
  await resumeSavedRun(page);

  const resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.phase === 'SCENE' || resumed.phase === 'CONNECTOR').toBe(true);
  expect(resumed.phase).not.toBe('PRESSURE');

  await fastForwardToReturnMenu(page);
  const finished = await readRequiredDevBridgeSnapshot(page);
  expect(finished.phase).toBe('WIN');
  expect(finished.currentSceneIndex).toBe(11);
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('RETURN');

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});

test('recovers from persisted MENU-phase save payloads into SCENE when saved in-scene', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  const snapshot = await readRequiredDevBridgeSnapshot(page);
  expect(snapshot.phase).toBe('SCENE');
  expect(snapshot.currentSceneIndex).toBe(1);

  await overwriteSavedPhase(page, 'MENU');

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }
  await resumeSavedRun(page);

  const resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.phase).toBe('SCENE');
  expect(resumed.currentSceneIndex).toBe(1);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});

test('recovers from persisted MENU-phase save payloads into CONNECTOR when saved in-connector', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      throw new Error('Expected existing save state before mutation.');
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    parsed.phase = 'MENU';
    parsed.currentSceneIndex = 2;
    parsed.currentRoomId = 'HALLWAY_A_01';
    parsed.timestamp = new Date().toISOString();
    window.localStorage.setItem(key, JSON.stringify(parsed));
  }, SAVE_KEY);

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }
  await resumeSavedRun(page);

  const resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.phase).toBe('CONNECTOR');
  expect(resumed.currentSceneIndex).toBe(2);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});

test('downgrades persisted CONNECTOR payloads with invalid room-flow context into SCENE', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      throw new Error('Expected existing save state before mutation.');
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    parsed.phase = 'CONNECTOR';
    parsed.currentSceneIndex = 2;
    parsed.currentRoomId = 'ENTRY_HALL_01';
    parsed.timestamp = new Date().toISOString();
    window.localStorage.setItem(key, JSON.stringify(parsed));
  }, SAVE_KEY);

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }
  await resumeSavedRun(page);

  const resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.phase).toBe('SCENE');
  expect(resumed.currentSceneIndex).toBe(2);
  expect(resumed.currentRoomId).not.toBe('ENTRY_HALL_01');

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
