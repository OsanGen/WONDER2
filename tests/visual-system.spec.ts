import { describe, expect, it } from 'vitest';

import {
  apartmentSetpieceProfiles,
  apartmentVisualProfiles,
  scenes,
  rooms,
  sceneVisuals,
  visualPolicies
} from '../src/game/data';

describe('PsyCorp visual system', () => {
  it('assigns a visual directive to every scene', () => {
    const sceneIds = new Set(scenes.map((scene) => scene.sceneId));
    const visualSceneIds = new Set(sceneVisuals.map((sceneVisual) => sceneVisual.sceneId));

    for (const sceneId of sceneIds) {
      expect(visualSceneIds.has(sceneId), `${sceneId} missing visual directive`).toBe(true);
    }
  });

  it('keeps scene directives within policy guardrails', () => {
    const policyById = new Map(visualPolicies.map((policy) => [policy.policyId, policy]));

    for (const visual of sceneVisuals) {
      const policy = policyById.get(visual.policyId);
      expect(policy, `${visual.sceneId} uses unknown policy ${visual.policyId}`).toBeTruthy();

      if (!policy) {
        continue;
      }

      expect(visual.copyCompressionPct).toBeGreaterThanOrEqual(policy.copyCompression.minPct);
      expect(visual.copyCompressionPct).toBeLessThanOrEqual(policy.copyCompression.maxPct);

      if (policy.proofRegion.requireCueOutside) {
        expect(visual.psyCue.outsideProofRegion).toBe(true);
      }

      expect(policy.maxCuesPerScene).toBe(1);
    }
  });

  it('covers every room type with an apartment visual profile', () => {
    const roomTypes = new Set(rooms.map((room) => room.type));
    const profileTypes = new Set(apartmentVisualProfiles.map((profile) => profile.roomType));

    for (const roomType of roomTypes) {
      expect(profileTypes.has(roomType), `${roomType} missing apartment profile`).toBe(true);
    }
  });

  it('covers every room type with apartment setpieces', () => {
    const roomTypes = new Set(rooms.map((room) => room.type));
    const setpieceTypes = new Set(apartmentSetpieceProfiles.map((profile) => profile.roomType));

    for (const roomType of roomTypes) {
      expect(setpieceTypes.has(roomType), `${roomType} missing setpieces profile`).toBe(true);
    }
  });

  it('keeps key apartment rooms visually dense for photo fidelity', () => {
    const byRoomType = new Map(apartmentSetpieceProfiles.map((profile) => [profile.roomType, profile.props.length]));
    const minimums = new Map<string, number>([
      ['ENTRY_HALL', 7],
      ['LIVING_ROOM', 9],
      ['KITCHEN', 8],
      ['HALLWAY_A', 6],
      ['HALLWAY_B', 9],
      ['BASEMENT', 9],
      ['BATHROOM', 5],
      ['BEDROOM', 6]
    ]);

    for (const [roomType, minCount] of minimums.entries()) {
      expect((byRoomType.get(roomType) ?? 0) >= minCount, `${roomType} setpiece density`).toBe(true);
    }
  });

  it('uses a dedicated late-game visual policy tier for the final scene', () => {
    const policyIds = new Set(visualPolicies.map((policy) => policy.policyId));
    expect(policyIds.has('PSYCORP_CRUCIBLE')).toBe(true);
    expect(policyIds.size).toBeGreaterThanOrEqual(3);

    const finalSceneVisual = sceneVisuals.find((visual) => visual.sceneId === 'SCENE_11_KITCHEN_CHAIRS');
    expect(finalSceneVisual).toBeTruthy();
    expect(finalSceneVisual?.policyId).toBe('PSYCORP_CRUCIBLE');
  });

  it('uses only supported Psy cues in beat command payloads', () => {
    const allowed = new Set([
      'ECHO_LAYER',
      'RECURSION_WINDOW',
      'MIRROR_MISMATCH',
      'TYPE_ECHO',
      'RECURSIVE_ICON',
      'IMPOSSIBLE_CONTINUITY'
    ]);

    for (const scene of scenes) {
      const hooks = scene.commands;
      if (!hooks) {
        continue;
      }

      const commandGroups = [
        ...(hooks.onEnter ?? []),
        ...(hooks.onBrainPickup ?? []),
        ...(hooks.onExit ?? []),
        ...Object.values(hooks.onStepComplete ?? {}).flat()
      ];

      for (const command of commandGroups) {
        if (command.cmd === 'SET_PSY_CUE') {
          expect(allowed.has(command.cue), `${scene.sceneId} has unsupported cue ${command.cue}`).toBe(true);
        }
      }
    }
  });
});
