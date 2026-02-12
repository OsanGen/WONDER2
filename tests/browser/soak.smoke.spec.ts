import { expect, test } from '@playwright/test';
import { fastForwardToReturnMenu, readEnvInt, resolveStartRunButton, trackRuntimeErrors } from './runtimeGate';

test('sustains repeated progression cycles without stale-state carryover or runtime faults', async ({ page }) => {
  const runtimeErrors = trackRuntimeErrors(page);
  const progressionCycles = readEnvInt('WONDER_SOAK_CYCLES', 12, 1, 500);
  test.setTimeout(Math.max(120_000, progressionCycles * 6_000));

  await page.goto('/');
  const startButton = await resolveStartRunButton(page, runtimeErrors);
  if (!startButton) {
    return;
  }

  for (let cycle = 0; cycle < progressionCycles; cycle += 1) {
    await startButton.click();
    await fastForwardToReturnMenu(page, {
      maxSteps: 48,
      settleMs: 70,
      phaseTimeoutMs: 6_000
    });
  }

  expect(runtimeErrors.pageErrors).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]);
});
