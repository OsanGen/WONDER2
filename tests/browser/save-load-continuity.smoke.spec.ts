import { expect, test, type Page } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  forceCaptureViaBridge,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

const SAVE_KEY = 'wonderland-yellow-brains-save-v1';

interface BrowserRunSaveState {
  catchesCount?: number;
  phase?: string;
  currentSceneIndex?: number;
  currentRoomId?: string;
  scareHistory?: string[];
  scareSignatureHistory?: string[];
  pendingMesoEventId?: string | null;
  pendingMesoDelaySec?: number;
  connectorMesoCount?: number;
  connectorMicroCount?: number;
  postPeakLowRemainingSec?: number;
  catchAssistRemainingSec?: number;
  timestamp?: string;
}

async function patchSavedRunState(page: Page, patch: BrowserRunSaveState): Promise<void> {
  await page.evaluate(
    ({ key, update }) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) {
        throw new Error('Saved run missing from localStorage.');
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Saved run payload is invalid.');
      }
      const next = {
        ...parsed,
        ...update,
        timestamp: new Date().toISOString()
      };
      window.localStorage.setItem(key, JSON.stringify(next));
    },
    { key: SAVE_KEY, update: patch }
  );
}

test('restores saved pacing and fairness counters after reload-resume without runtime faults', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  let snapshot = await readRequiredDevBridgeSnapshot(page);

  const forcedCapture = await forceCaptureViaBridge(page);
  expect(forcedCapture).toBe(true);
  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'PRESSURE';
  });
  snapshot = await readRequiredDevBridgeSnapshot(page);
  expect(snapshot.catchesCount).toBeGreaterThanOrEqual(1);

  const targetConnectorSceneIndex = 2;
  for (
    let step = 0;
    step < 6 && (snapshot.phase !== 'CONNECTOR' || snapshot.currentSceneIndex < targetConnectorSceneIndex);
    step += 1
  ) {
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
      if (snapshot.phase === 'CONNECTOR' && snapshot.currentSceneIndex >= targetConnectorSceneIndex) {
        break;
      }
    }
    await advanceViaBridgeOrHotkey(page);
    snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  }
  expect(snapshot.phase).toBe('CONNECTOR');
  expect(snapshot.currentSceneIndex).toBeGreaterThanOrEqual(targetConnectorSceneIndex);

  await patchSavedRunState(page, {
    phase: 'CONNECTOR',
    scareHistory: ['DOOR_DISTANCE_LIE', 'RABBIT_LOOM_WITHOUT_STEPS'],
    scareSignatureHistory: ['DOOR_DISTANCE_LIE', 'RABBIT_LOOM_WITHOUT_STEPS'],
    pendingMesoEventId: 'DOOR_DISTANCE_LIE',
    pendingMesoDelaySec: 2.4,
    connectorMesoCount: 1,
    connectorMicroCount: 2,
    postPeakLowRemainingSec: 18,
    catchAssistRemainingSec: 14
  });

  await page.reload();
  const startButtonAfterReload = await resolveStartRunButton(page, runtimeErrors);
  if (!startButtonAfterReload) {
    return;
  }

  const resumeButton = page.getByRole('button', { name: 'Resume Saved Run' });
  await expect(resumeButton).toBeVisible();
  await resumeButton.click();

  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'MENU';
  });

  let resumed = await readRequiredDevBridgeSnapshot(page);
  if (resumed.transitionBusy) {
    await page.waitForFunction(() => {
      const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { transitionBusy?: boolean } } })
        .__wonderDevBridge__;
      if (!bridge || typeof bridge.snapshot !== 'function') {
        return false;
      }
      return bridge.snapshot().transitionBusy !== true;
    });
    resumed = await readRequiredDevBridgeSnapshot(page);
  }

  expect(resumed.phase).toBe('CONNECTOR');
  expect(resumed.catchesCount).toBeGreaterThanOrEqual(1);
  expect(resumed.connectorMesoCount).toBeGreaterThanOrEqual(1);
  expect(resumed.connectorMesoCount).toBeLessThanOrEqual(2);
  expect(resumed.connectorMicroCount).toBeGreaterThanOrEqual(2);
  expect(resumed.connectorMicroCount).toBeLessThanOrEqual(4);
  expect(resumed.scareHistorySize).toBeGreaterThanOrEqual(2);
  expect(resumed.scareSignatureHistorySize).toBeGreaterThanOrEqual(2);
  expect(resumed.pendingMesoEventId).toBe('DOOR_DISTANCE_LIE');
  expect(resumed.pendingMesoRemainingSec).toBeGreaterThan(0);
  expect(resumed.postPeakLowRemainingSec).toBeGreaterThan(0);
  expect(resumed.postPeakLowRemainingSec).toBeLessThanOrEqual(18);
  expect(resumed.catchAssistRemainingSec).toBeGreaterThan(0);
  expect(resumed.catchAssistRemainingSec).toBeLessThanOrEqual(14);

  await page.waitForFunction(
    () => {
      const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { pendingMesoEventId?: string | null } } })
        .__wonderDevBridge__;
      if (!bridge || typeof bridge.snapshot !== 'function') {
        return false;
      }
      const live = bridge.snapshot();
      return live.pendingMesoEventId === null;
    },
    {},
    { timeout: 8_000 }
  );

  resumed = await readRequiredDevBridgeSnapshot(page);
  expect(resumed.pendingMesoEventId).toBeNull();
  expect(resumed.pendingMesoRemainingSec).toBe(0);
  expect(resumed.connectorMesoCount).toBeGreaterThanOrEqual(2);
  expect(resumed.scareHistorySize).toBeGreaterThanOrEqual(3);
  expect(resumed.scareSignatureHistorySize).toBeGreaterThanOrEqual(3);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
