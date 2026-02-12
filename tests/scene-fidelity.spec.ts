import { describe, expect, it } from 'vitest';

import { scenes } from '../src/game/data';

const supportedTargets = new Set([
  'shrine_drawer',
  'mirror',
  'restraints',
  'brain_jar',
  'monitor',
  'speaker',
  'desk',
  'sink',
  'cabinet',
  'bedroom_lock',
  'pillow',
  'doorknob',
  'phone',
  'phone_throw',
  'phone_landing',
  'window',
  'kitchen_sink',
  'chair_stack'
]);

const supportedCommands = new Set([
  'SHOW_MESSAGE',
  'SAY',
  'SILENCE_DROP',
  'ADD_TENSION',
  'SPAWN_BRAIN',
  'PLAY_SCENE_DIALOGUE',
  'START_CHASE',
  'SET_RABBIT_STATE',
  'RUN_MESO_EVENT',
  'RUN_SCARE_EVENT',
  'LOOP_REWIRE',
  'PULSE_LIGHT',
  'SET_VISUAL_POLICY',
  'SET_PSY_CUE',
  'CLEAR_PSY_CUE',
  'SET_COPY_COMPRESSION',
  'SHOW_PROOF_BLOCK',
  'SET_INPUT_LOCK',
  'BLACKOUT'
]);

const objectiveCounts = new Map<string, number>([
  ['SCENE_01_INVOCATION', 4],
  ['SCENE_02_DEATH_MONTAGE', 4],
  ['SCENE_03_DESK_WAKE', 5],
  ['SCENE_04_BATHROOM_RABBIT', 5],
  ['SCENE_05_BEDROOM_REFUGE', 4],
  ['SCENE_06_PHONE_PSA', 4],
  ['SCENE_07_NAME_GLITCH', 4],
  ['SCENE_08_PHONE_PANIC', 5],
  ['SCENE_09_JBL_DISTORTION', 4],
  ['SCENE_10_RABBIT_RETURNS', 5],
  ['SCENE_11_KITCHEN_CHAIRS', 5]
]);

const setPieceCounts = new Map<string, number>([
  ['SCENE_01_INVOCATION', 4],
  ['SCENE_02_DEATH_MONTAGE', 5],
  ['SCENE_03_DESK_WAKE', 4],
  ['SCENE_04_BATHROOM_RABBIT', 5],
  ['SCENE_05_BEDROOM_REFUGE', 4],
  ['SCENE_06_PHONE_PSA', 4],
  ['SCENE_07_NAME_GLITCH', 4],
  ['SCENE_08_PHONE_PANIC', 4],
  ['SCENE_09_JBL_DISTORTION', 4],
  ['SCENE_10_RABBIT_RETURNS', 4],
  ['SCENE_11_KITCHEN_CHAIRS', 4]
]);

const commandDensityMinimums = new Map<string, number>([
  ['SCENE_03_DESK_WAKE', 16],
  ['SCENE_06_PHONE_PSA', 18],
  ['SCENE_08_PHONE_PANIC', 16]
]);

function flattenSceneCommands(scene: (typeof scenes)[number]): Array<Record<string, unknown> & { cmd: string }> {
  const hooks = scene.commands;
  if (!hooks) {
    return [];
  }

  return [
    ...(hooks.onEnter ?? []),
    ...(hooks.onBrainPickup ?? []),
    ...(hooks.onExit ?? []),
    ...Object.values(hooks.onStepComplete ?? {}).flat()
  ] as Array<Record<string, unknown> & { cmd: string }>;
}

describe('Scene fidelity vertical slice', () => {
  it('matches canonical objective depth per chapter', () => {
    for (const scene of scenes) {
      expect(scene.objective.steps.length, `${scene.sceneId} objective depth`).toBe(objectiveCounts.get(scene.sceneId));
    }
  });

  it('matches canonical set-piece beat count per chapter', () => {
    for (const scene of scenes) {
      expect(scene.setPieceBeats.length, `${scene.sceneId} set-piece beat depth`).toBe(setPieceCounts.get(scene.sceneId));
    }
  });

  it('uses objective targets mapped to known gameplay props', () => {
    for (const scene of scenes) {
      for (const step of scene.objective.steps) {
        if (!step.target) {
          continue;
        }
        expect(supportedTargets.has(step.target), `${scene.sceneId} unknown target ${step.target}`).toBe(true);
      }
    }
  });

  it('uses only supported beat commands in scene command hooks', () => {
    for (const scene of scenes) {
      const commandGroups = flattenSceneCommands(scene);
      for (const command of commandGroups) {
        expect(supportedCommands.has(command.cmd), `${scene.sceneId} unsupported cmd ${command.cmd}`).toBe(true);
      }
    }
  });

  it('keeps scene step command hooks aligned to authored objective step ids', () => {
    for (const scene of scenes) {
      const stepIds = new Set(scene.objective.steps.map((step) => step.id));
      const hookIds = new Set(Object.keys(scene.commands?.onStepComplete ?? {}));

      for (const hookId of hookIds) {
        expect(stepIds.has(hookId), `${scene.sceneId} has orphan step hook ${hookId}`).toBe(true);
      }
      for (const stepId of stepIds) {
        expect(hookIds.has(stepId), `${scene.sceneId} missing step hook ${stepId}`).toBe(true);
      }
    }
  });

  it('keeps authored command density in chapter-critical scenes', () => {
    for (const scene of scenes) {
      const minimum = commandDensityMinimums.get(scene.sceneId);
      if (minimum === undefined) {
        continue;
      }
      const commandCount = flattenSceneCommands(scene).length;
      expect(commandCount, `${scene.sceneId} command density floor`).toBeGreaterThanOrEqual(minimum);
    }
  });

  it('locks chapter-signature beat commands for scenes 3, 6, and 8', () => {
    const scene3 = scenes.find((scene) => scene.sceneId === 'SCENE_03_DESK_WAKE');
    expect(scene3).toBeTruthy();
    const scene3Commands = flattenSceneCommands(scene3!);
    expect(
      scene3Commands.some((command) => command.cmd === 'RUN_SCARE_EVENT' && command.eventId === 'FRACTAL_INK_UPHILL'),
      'SCENE_03_DESK_WAKE should trigger fractal surge'
    ).toBe(true);
    expect(
      scene3Commands.some((command) => command.cmd === 'SILENCE_DROP'),
      'SCENE_03_DESK_WAKE should include monitor-cut silence pressure'
    ).toBe(true);
    expect(
      scene3Commands.some(
        (command) => command.cmd === 'SET_PSY_CUE' && command.cue === 'MIRROR_MISMATCH'
      ),
      'SCENE_03_DESK_WAKE should assert monitor reflection mismatch cue'
    ).toBe(true);

    const scene6 = scenes.find((scene) => scene.sceneId === 'SCENE_06_PHONE_PSA');
    expect(scene6).toBeTruthy();
    const scene6Commands = flattenSceneCommands(scene6!);
    expect(
      scene6Commands.some(
        (command) =>
          command.cmd === 'SAY' &&
          typeof command.text === 'string' &&
          command.text.toLowerCase().includes('lesson one')
      ),
      'SCENE_06_PHONE_PSA should keep Lesson one dialogue'
    ).toBe(true);
    expect(
      scene6Commands.some((command) => command.cmd === 'RUN_SCARE_EVENT' && command.eventId === 'AUDIO_SOURCE_SWAP'),
      'SCENE_06_PHONE_PSA should include room-localized audio swap beat'
    ).toBe(true);
    expect(
      scene6Commands.some((command) => command.cmd === 'BLACKOUT'),
      'SCENE_06_PHONE_PSA should hard-cut into glitch blackout'
    ).toBe(true);

    const scene8 = scenes.find((scene) => scene.sceneId === 'SCENE_08_PHONE_PANIC');
    expect(scene8).toBeTruthy();
    const scene8Commands = flattenSceneCommands(scene8!);
    expect(
      scene8Commands.some(
        (command) =>
          command.cmd === 'SILENCE_DROP' &&
          typeof command.ms === 'number' &&
          command.ms >= 900
      ),
      'SCENE_08_PHONE_PANIC should preserve weaponized silence cut'
    ).toBe(true);
    expect(
      scene8Commands.some(
        (command) => command.cmd === 'RUN_SCARE_EVENT' && command.eventId === 'FOOTSTEP_ECHO_DESYNC'
      ),
      'SCENE_08_PHONE_PANIC should include crawl-phase footstep desync scare'
    ).toBe(true);
    expect(
      scene8Commands.some(
        (command) =>
          command.cmd === 'SAY' &&
          typeof command.text === 'string' &&
          command.text.toLowerCase().includes('you came back')
      ),
      'SCENE_08_PHONE_PANIC should preserve corner-peek line'
    ).toBe(true);
  });
});
