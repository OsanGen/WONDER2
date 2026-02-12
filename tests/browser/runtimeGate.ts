import { expect, type Locator, type Page } from '@playwright/test';

export interface RuntimeErrorBuffers {
  pageErrors: string[];
  consoleErrors: string[];
}

function shouldIgnoreRuntimeError(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes('pointer lock requires the window to have focus') ||
    normalized.includes('pointerlockcontrols: unable to use pointer lock api')
  );
}

export function readEnv(name: string): string | undefined {
  const withProcess = globalThis as { process?: { env?: Record<string, string | undefined> } };
  return withProcess.process?.env?.[name];
}

export function readEnvInt(name: string, fallback: number, min = 1, max = 10_000): number {
  const raw = readEnv(name);
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, parsed));
}

export function trackRuntimeErrors(page: Page): RuntimeErrorBuffers {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (error) => {
    if (!shouldIgnoreRuntimeError(error.message)) {
      pageErrors.push(error.message);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!shouldIgnoreRuntimeError(text)) {
        consoleErrors.push(text);
      }
    }
  });

  return { pageErrors, consoleErrors };
}

export async function resolveStartRunButton(
  page: Page,
  buffers: RuntimeErrorBuffers
): Promise<Locator | null> {
  const startButton = page.getByRole('button', { name: 'Start New Run' });
  const startVisible = await startButton.isVisible().catch(() => false);
  if (startVisible) {
    await expect(startButton).toBeVisible();
    return startButton;
  }

  const combinedErrors = [...buffers.pageErrors, ...buffers.consoleErrors].join('\n');
  const strictBoot = readEnv('WONDER_STRICT_WEBGL') === '1';
  if (strictBoot) {
    throw new Error(
      `Runtime failed strict boot gate: Start button missing.\nCaptured runtime errors:\n${
        combinedErrors.length > 0 ? combinedErrors : '<none>'
      }`
    );
  }

  const normalized = combinedErrors.toLowerCase();
  expect(normalized.includes('webgl')).toBe(true);
  return null;
}

export async function dispatchDevAdvanceHotkey(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'F3',
        key: 'F3',
        bubbles: true
      })
    );
  });
}

export async function dispatchEscapeHotkey(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'Escape',
        key: 'Escape',
        bubbles: true
      })
    );
  });
}

interface FastForwardOptions {
  maxSteps?: number;
  settleMs?: number;
  phaseTimeoutMs?: number;
}

export interface DevBridgeSnapshot {
  phase: string;
  currentSceneIndex: number;
  currentRoomId: string;
  catchesCount: number;
  connectorId: string | null;
  transitionBusy: boolean;
  connectorMesoCount: number;
  connectorMicroCount: number;
  pendingMesoEventId: string | null;
  pendingMesoRemainingSec: number;
  postPeakLowRemainingSec: number;
  scareHistorySize: number;
  scareSignatureHistorySize: number;
  catchAssistRemainingSec: number;
  pressureLaneBias: 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR' | null;
  pressureLaneBiasRemainingSec: number;
  telegraphMasteryChain: number;
  telegraphMasteryRemainingSec: number;
}

export async function readDevBridgeSnapshot(page: Page): Promise<DevBridgeSnapshot | null> {
  return page.evaluate(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => unknown } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.snapshot !== 'function') {
      return null;
    }
    return bridge.snapshot() as DevBridgeSnapshot;
  });
}

export async function readRequiredDevBridgeSnapshot(page: Page): Promise<DevBridgeSnapshot> {
  const snapshot = await readDevBridgeSnapshot(page);
  if (!snapshot) {
    throw new Error('Wonder DEV bridge is unavailable in browser test runtime.');
  }
  return snapshot;
}

export async function waitForBridgeSnapshotChange(
  page: Page,
  previous: DevBridgeSnapshot,
  timeoutMs = 6_000
): Promise<DevBridgeSnapshot> {
  await page.waitForFunction(
    (prev) => {
      const bridge = (window as Window & { __wonderDevBridge__?: { snapshot?: () => unknown } }).__wonderDevBridge__;
      if (!bridge || typeof bridge.snapshot !== 'function') {
        return false;
      }
      const next = bridge.snapshot() as DevBridgeSnapshot;
      return (
        next.phase !== prev.phase ||
        next.currentSceneIndex !== prev.currentSceneIndex ||
        next.currentRoomId !== prev.currentRoomId ||
        next.catchesCount !== prev.catchesCount ||
        next.connectorId !== prev.connectorId ||
        next.transitionBusy !== prev.transitionBusy
      );
    },
    previous,
    { timeout: timeoutMs }
  );
  return readRequiredDevBridgeSnapshot(page);
}

export async function advanceViaBridgeOrHotkey(page: Page): Promise<void> {
  const usedBridge = await page.evaluate(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { advance?: () => void } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.advance !== 'function') {
      return false;
    }
    bridge.advance();
    return true;
  });
  if (!usedBridge) {
    await dispatchDevAdvanceHotkey(page);
  }
}

export async function forceCaptureViaBridge(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { forceCapture?: () => boolean } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.forceCapture !== 'function') {
      return false;
    }
    return bridge.forceCapture() === true;
  });
}

export async function startNewRunViaBridge(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const bridge = (window as Window & { __wonderDevBridge__?: { startNewRun?: () => void } }).__wonderDevBridge__;
    if (!bridge || typeof bridge.startNewRun !== 'function') {
      return false;
    }
    bridge.startNewRun();
    return true;
  });
}

export async function clickVisibleMenuButton(page: Page, label: string): Promise<boolean> {
  return page.evaluate((targetLabel) => {
    const menu = document.querySelector('.menu.show');
    if (!menu) {
      return false;
    }
    const buttons = Array.from(menu.querySelectorAll('button'));
    const target = buttons.find((button) => button.textContent?.trim() === targetLabel);
    if (!target) {
      return false;
    }
    target.click();
    return true;
  }, label);
}

export async function fastForwardToReturnMenu(page: Page, options?: FastForwardOptions): Promise<void> {
  const maxSteps = readEnvInt('WONDER_MAX_FAST_FORWARD_STEPS', options?.maxSteps ?? 40, 1, 256);
  const settleMs = options?.settleMs ?? 80;
  const phaseTimeoutMs = options?.phaseTimeoutMs ?? 4_000;
  const returnTitle = page.locator('.menu.show .menu-card h1');

  for (let step = 0; step < maxSteps; step += 1) {
    const isReturnVisible = await returnTitle.isVisible().catch(() => false);
    if (isReturnVisible) {
      await expect(returnTitle).toHaveText('RETURN');
      return;
    }

    const phaseSnapshot = (await page.locator('.phase').textContent().catch(() => '')) ?? '';
    await advanceViaBridgeOrHotkey(page);
    if (settleMs > 0) {
      await page.waitForTimeout(settleMs);
    }
    await page
      .waitForFunction(
        ({ previousPhase }) => {
          const title = document.querySelector('.menu.show .menu-card h1');
          if (title && title.textContent?.trim() === 'RETURN') {
            return true;
          }
          const phaseText = document.querySelector('.phase')?.textContent ?? '';
          return phaseText !== previousPhase;
        },
        { previousPhase: phaseSnapshot },
        { timeout: phaseTimeoutMs }
      )
      .catch(() => {});
  }

  await expect(returnTitle).toHaveText('RETURN');
}
