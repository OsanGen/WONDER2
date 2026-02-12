import { describe, expect, it } from 'vitest';

import { connectors, graphTemplate, rooms, scenes } from '../src/game/data';
import { HouseGraph } from '../src/game/graph';
import { SeededRng } from '../src/game/rng';

describe('House graph softlock safety', () => {
  it('base graph reaches each scene anchor from every room', () => {
    const graph = new HouseGraph(graphTemplate);

    for (const scene of scenes) {
      for (const room of rooms) {
        expect(graph.isReachable(room.roomId, scene.anchorRoomId), `${room.roomId} -> ${scene.anchorRoomId}`).toBe(true);
      }
    }
  });

  it('safe rewiring preserves protected forward path', () => {
    const graph = new HouseGraph(graphTemplate);
    const rng = new SeededRng(42);

    let currentRoom = 'ENTRY_HALL_01';

    for (const scene of scenes) {
      graph.protectPath(currentRoom, scene.anchorRoomId);
      graph.safeRewire(rng, currentRoom, scene.anchorRoomId, 3);
      expect(graph.isReachable(currentRoom, scene.anchorRoomId)).toBe(true);
      currentRoom = scene.anchorRoomId;
    }
  });

  it('each connector has a path to next anchor after rewires', () => {
    const rng = new SeededRng(99);

    for (const connector of connectors) {
      const graph = new HouseGraph(graphTemplate);
      const start = connector.roomFlow[0];
      const nextScene = scenes.find((scene) => scene.index === connector.toSceneIndex);
      expect(nextScene).toBeTruthy();
      if (!nextScene) {
        continue;
      }

      graph.protectPath(start, nextScene.anchorRoomId);
      graph.safeRewire(rng, start, nextScene.anchorRoomId, 4);
      expect(graph.isReachable(start, nextScene.anchorRoomId), `${connector.connectorId}`).toBe(true);
    }
  });
});
