import { expect, test } from '@playwright/test';
import {
  advanceViaBridgeOrHotkey,
  readRequiredDevBridgeSnapshot,
  resolveStartRunButton,
  trackRuntimeErrors,
  waitForBridgeSnapshotChange
} from './runtimeGate';

const SAVE_KEY = 'wonderland-yellow-brains-save-v1';

interface PersistedSaveState {
  version?: number;
  currentSceneIndex?: number;
  phase?: string;
}

test('ignores corrupted save payloads and starts a clean run without runtime faults', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.addInitScript((key) => {
    window.localStorage.setItem(key, '{not-valid-json');
  }, SAVE_KEY);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }

  const resumeButton = page.getByRole('button', { name: 'Resume Saved Run' });
  await expect(resumeButton).toHaveCount(0);

  await startButton.click();
  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'MENU';
  });

  const snapshot = await readRequiredDevBridgeSnapshot(page);
  expect(snapshot.phase).toBe('SCENE');
  expect(snapshot.currentSceneIndex).toBe(1);
  expect(snapshot.catchesCount).toBe(0);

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
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});

test('ignores parseable malformed save payloads and starts a clean run without runtime faults', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.addInitScript((key) => {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        version: 5,
        runSeed: 17,
        currentSceneIndex: '4',
        currentRoomId: 'KITCHEN_01',
        phase: 'SCENE',
        objectiveStepIndex: 1,
        objectiveTimerSec: 0.5,
        holdTimerSec: 0,
        brainsBanked: [1, 2, 3],
        brainCarriedScene: null,
        tension: 0.42,
        baseTensionFloor: 0.2,
        graphEdges: [],
        rabbitState: 'STALK',
        catchesCount: 0,
        timestamp: new Date().toISOString()
      })
    );
  }, SAVE_KEY);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }

  const resumeButton = page.getByRole('button', { name: 'Resume Saved Run' });
  await expect(resumeButton).toHaveCount(0);

  await startButton.click();
  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'MENU';
  });

  const snapshot = await readRequiredDevBridgeSnapshot(page);
  expect(snapshot.phase).toBe('SCENE');
  expect(snapshot.currentSceneIndex).toBe(1);
  expect(snapshot.catchesCount).toBe(0);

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
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});

test('falls back to a clean run when resume payload is parseable but semantically invalid', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.addInitScript((key) => {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        version: 5,
        runSeed: 23,
        currentSceneIndex: 1,
        currentRoomId: 'ROOM_DOES_NOT_EXIST',
        phase: 'SCENE',
        objectiveStepIndex: 0,
        objectiveTimerSec: 0,
        holdTimerSec: 0,
        brainsBanked: [],
        brainCarriedScene: null,
        tension: 0.28,
        baseTensionFloor: 0.2,
        graphEdges: [],
        rabbitState: 'STALK',
        catchesCount: 0,
        timestamp: new Date().toISOString()
      })
    );
  }, SAVE_KEY);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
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

  const snapshot = await readRequiredDevBridgeSnapshot(page);
  expect(snapshot.phase).toBe('SCENE');
  expect(snapshot.currentSceneIndex).toBe(1);
  expect(snapshot.catchesCount).toBe(0);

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
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});

test('resumes safely when persisted graph edge destinations include invalid rooms', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }
  await startButton.click();

  await page.waitForFunction(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => { phase?: string } } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return false;
    }
    return bridge.snapshot().phase !== 'MENU';
  });

  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      throw new Error('Expected existing save state before graph-edge mutation.');
    }
    const parsed = JSON.parse(raw) as { graphEdges?: Array<{ edgeId?: string; toRoomId?: string }>; timestamp?: string };
    if (!Array.isArray(parsed.graphEdges) || parsed.graphEdges.length === 0) {
      throw new Error('Expected graphEdges array in saved run payload.');
    }
    const [first, ...rest] = parsed.graphEdges;
    parsed.graphEdges = [
      {
        ...first,
        toRoomId: 'ROOM_DOES_NOT_EXIST'
      },
      ...rest
    ];
    parsed.timestamp = new Date().toISOString();
    window.localStorage.setItem(key, JSON.stringify(parsed));
  }, SAVE_KEY);

  await page.goto('/');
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

  let snapshot = await readRequiredDevBridgeSnapshot(page);
  expect(snapshot.phase).toBe('SCENE');
  expect(snapshot.currentSceneIndex).toBe(1);

  await advanceViaBridgeOrHotkey(page);
  snapshot = await waitForBridgeSnapshotChange(page, snapshot);
  expect(snapshot.phase === 'SCENE' || snapshot.phase === 'CONNECTOR').toBe(true);

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
