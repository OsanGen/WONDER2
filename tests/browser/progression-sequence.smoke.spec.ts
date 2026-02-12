import { expect, test } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  readEnvInt,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

test('progresses through scenes 1..11 in order and reaches WIN without softlock', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const maxSteps = readEnvInt('WONDER_SEQUENCE_MAX_STEPS', 40, 20, 200);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  const visitedScenes = new Set<number>();
  const visitedConnectors = new Set<string>();
  let sawConnectorPhase = false;
  let snapshot = await readRequiredDevBridgeSnapshot(page);

  for (let step = 0; step < maxSteps; step += 1) {
    if (snapshot.phase === 'SCENE') {
      visitedScenes.add(snapshot.currentSceneIndex);
    }
    if (snapshot.phase === 'CONNECTOR') {
      sawConnectorPhase = true;
      if (snapshot.connectorId) {
        visitedConnectors.add(snapshot.connectorId);
      }
    }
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
      if (snapshot.phase === 'WIN') {
        break;
      }
    }

    await advanceViaBridgeOrHotkey(page);
    snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  }

  expect(snapshot.phase).toBe('WIN');
  expect(snapshot.currentSceneIndex).toBe(11);
  expect(sawConnectorPhase).toBe(true);
  expect(visitedScenes.has(1)).toBe(true);
  expect(visitedScenes.has(11)).toBe(true);
  const expectedConnectors = [
    'C01_TO_C02',
    'C02_TO_C03',
    'C03_TO_C04',
    'C04_TO_C05',
    'C05_TO_C06',
    'C06_TO_C07',
    'C07_TO_C08',
    'C08_TO_C09',
    'C09_TO_C10',
    'C10_TO_C11'
  ];
  for (const connectorId of expectedConnectors) {
    expect(visitedConnectors.has(connectorId)).toBe(true);
  }
  await expect(page.locator('.menu.show .menu-card h1')).toHaveText('RETURN');
  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
