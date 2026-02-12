import { describe, expect, it } from 'vitest';

import {
  applyCaptureTensionFloor,
  resolveCaptureAssistOutcome,
  resolveCaptureAssistGuideDispatch,
  resolveCaptureCooldownSec,
  resolveCaptureRelocationOutcome
} from '../src/game/capturePolicy';

describe('Capture policy helpers', () => {
  it('arms assist after repeated catches and emits phase-correct followups', () => {
    const notArmed = resolveCaptureAssistOutcome({
      catchesInCurrentScene: 0,
      catchAssistUntilSec: -100,
      nowSec: 10,
      phaseBeforeCapture: 'SCENE'
    });
    expect(notArmed.nextCatchesInCurrentScene).toBe(1);
    expect(notArmed.followup).toBe('NONE');

    const sceneAssist = resolveCaptureAssistOutcome({
      catchesInCurrentScene: 1,
      catchAssistUntilSec: -100,
      nowSec: 10,
      phaseBeforeCapture: 'SCENE'
    });
    expect(sceneAssist.nextCatchesInCurrentScene).toBe(2);
    expect(sceneAssist.nextCatchAssistUntilSec).toBe(45);
    expect(sceneAssist.followup).toBe('SHOW_ASSIST_MESSAGE');

    const connectorAssist = resolveCaptureAssistOutcome({
      catchesInCurrentScene: 2,
      catchAssistUntilSec: 80,
      nowSec: 10,
      phaseBeforeCapture: 'CONNECTOR'
    });
    expect(connectorAssist.nextCatchAssistUntilSec).toBe(80);
    expect(connectorAssist.followup).toBe('RUN_DOORFRAME_WARM_GUIDE');

    const escalatedAssist = resolveCaptureAssistOutcome({
      catchesInCurrentScene: 3,
      catchAssistUntilSec: -100,
      nowSec: 10,
      phaseBeforeCapture: 'CONNECTOR'
    });
    expect(escalatedAssist.nextCatchesInCurrentScene).toBe(4);
    expect(escalatedAssist.nextCatchAssistUntilSec).toBeCloseTo(60.75);
    expect(escalatedAssist.followup).toBe('RUN_DOORFRAME_WARM_GUIDE');
  });

  it('scales assist window length by late-scene pressure', () => {
    const lateSceneAssist = resolveCaptureAssistOutcome({
      catchesInCurrentScene: 1,
      catchAssistUntilSec: -100,
      nowSec: 10,
      phaseBeforeCapture: 'SCENE',
      sceneIndex: 10
    });
    expect(lateSceneAssist.nextCatchAssistUntilSec).toBeCloseTo(55.5);

    const lateSceneTierTwoAssist = resolveCaptureAssistOutcome({
      catchesInCurrentScene: 3,
      catchAssistUntilSec: -100,
      nowSec: 10,
      phaseBeforeCapture: 'SCENE',
      sceneIndex: 11
    });
    expect(lateSceneTierTwoAssist.nextCatchAssistUntilSec).toBeCloseTo(75.975);
  });

  it('resolves relocation room/phase from pre-capture context', () => {
    const connectorRelocation = resolveCaptureRelocationOutcome({
      previousPhaseBeforeCapture: 'CONNECTOR',
      connectorStartRoomId: 'HALLWAY_A_01',
      sceneAnchorRoomId: 'BEDROOM_01',
      checkpointRoomId: 'BEDROOM_01'
    });
    expect(connectorRelocation.phase).toBe('CONNECTOR');
    expect(connectorRelocation.roomId).toBe('HALLWAY_A_01');

    const sceneRelocation = resolveCaptureRelocationOutcome({
      previousPhaseBeforeCapture: 'SCENE',
      connectorStartRoomId: 'HALLWAY_A_01',
      sceneAnchorRoomId: 'BEDROOM_01',
      checkpointRoomId: 'BEDROOM_01'
    });
    expect(sceneRelocation.phase).toBe('SCENE');
    expect(sceneRelocation.roomId).toBe('BEDROOM_01');
  });

  it('dispatches queued assist guide cues only when post-relocation gating allows it', () => {
    expect(
      resolveCaptureAssistGuideDispatch({
        pendingAssistGuideCue: false,
        phaseAfterRelocation: 'CONNECTOR',
        nowSec: 20,
        lastGuideCueAtSec: 0,
        guideLockoutSec: 10
      })
    ).toBe('NONE');

    expect(
      resolveCaptureAssistGuideDispatch({
        pendingAssistGuideCue: true,
        phaseAfterRelocation: 'SCENE',
        nowSec: 20,
        lastGuideCueAtSec: 0,
        guideLockoutSec: 10
      })
    ).toBe('SHOW_ASSIST_MESSAGE');

    expect(
      resolveCaptureAssistGuideDispatch({
        pendingAssistGuideCue: true,
        phaseAfterRelocation: 'CONNECTOR',
        nowSec: 20,
        lastGuideCueAtSec: 15,
        guideLockoutSec: 10
      })
    ).toBe('SHOW_ASSIST_MESSAGE');

    expect(
      resolveCaptureAssistGuideDispatch({
        pendingAssistGuideCue: true,
        phaseAfterRelocation: 'CONNECTOR',
        nowSec: 20,
        lastGuideCueAtSec: 8,
        guideLockoutSec: 10
      })
    ).toBe('RUN_GUIDE_MESO');
  });

  it('keeps capture cooldown deterministic and bounded', () => {
    expect(resolveCaptureCooldownSec(8, 12, () => 0)).toBeCloseTo(8);
    expect(resolveCaptureCooldownSec(8, 12, () => 1)).toBeCloseTo(11.999996);
    expect(resolveCaptureCooldownSec(8, 12, () => Number.POSITIVE_INFINITY)).toBeCloseTo(10);
    expect(resolveCaptureCooldownSec(8, 8, () => 0.7)).toBe(8);
  });

  it('applies tension floor without lowering existing tension', () => {
    expect(applyCaptureTensionFloor(0.4, 0.65)).toBe(0.65);
    expect(applyCaptureTensionFloor(0.8, 0.65)).toBe(0.8);
  });
});
