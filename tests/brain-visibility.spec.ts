import { describe, expect, it } from 'vitest';

import { getRoom, scenes } from '../src/game/data';

const hiddenSockets = new Set(['desk_drawer', 'sink_drawer', 'center', 'bedroom_door']);

describe('Brain visibility placement', () => {
  it('keeps scene brain options in each scene anchor room', () => {
    for (const scene of scenes) {
      for (const option of scene.brain.spawnOptions) {
        expect(option.roomId, `${scene.sceneId} uses off-anchor room ${option.roomId}`).toBe(scene.anchorRoomId);
      }
    }
  });

  it('uses visible sockets and valid room socket names', () => {
    for (const scene of scenes) {
      for (const option of scene.brain.spawnOptions) {
        expect(hiddenSockets.has(option.socket), `${scene.sceneId} uses hidden socket ${option.socket}`).toBe(false);
        const room = getRoom(option.roomId);
        expect(Boolean(room.sockets[option.socket]), `${scene.sceneId} missing socket ${option.socket}`).toBe(true);
      }
    }
  });
});
