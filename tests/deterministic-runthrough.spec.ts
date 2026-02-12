import { describe, expect, it } from 'vitest';

import { connectors, graphTemplate, scenes } from '../src/game/data';
import { HouseGraph } from '../src/game/graph';

describe('Deterministic run-through contract', () => {
  it('walks all connectors in order and reaches each next scene anchor', () => {
    const graph = new HouseGraph(graphTemplate);
    const sceneByIndex = new Map(scenes.map((scene) => [scene.index, scene]));
    const connectorByFrom = new Map(connectors.map((connector) => [connector.fromSceneIndex, connector]));

    let currentRoom = sceneByIndex.get(1)?.anchorRoomId ?? 'ENTRY_HALL_01';

    for (let sceneIndex = 1; sceneIndex <= 10; sceneIndex += 1) {
      const scene = sceneByIndex.get(sceneIndex);
      expect(scene, `missing scene ${sceneIndex}`).toBeTruthy();
      if (!scene) {
        return;
      }

      expect(
        graph.isReachable(currentRoom, scene.anchorRoomId),
        `run-through cannot reach scene anchor ${scene.anchorRoomId}`
      ).toBe(true);

      const connector = connectorByFrom.get(sceneIndex);
      expect(connector, `missing connector for scene ${sceneIndex}`).toBeTruthy();
      if (!connector) {
        return;
      }

      expect(connector.toSceneIndex).toBe(sceneIndex + 1);
      expect(connector.roomFlow.length, `${connector.connectorId} has empty room flow`).toBeGreaterThan(0);

      let flowCursor = scene.anchorRoomId;
      for (const roomId of connector.roomFlow) {
        expect(
          graph.isReachable(flowCursor, roomId),
          `${connector.connectorId} flow unreachable: ${flowCursor} -> ${roomId}`
        ).toBe(true);
        flowCursor = roomId;
      }

      const nextScene = sceneByIndex.get(sceneIndex + 1);
      expect(nextScene, `missing scene ${sceneIndex + 1}`).toBeTruthy();
      if (!nextScene) {
        return;
      }

      expect(
        graph.isReachable(flowCursor, nextScene.anchorRoomId),
        `${connector.connectorId} cannot reach next anchor ${nextScene.anchorRoomId}`
      ).toBe(true);

      currentRoom = nextScene.anchorRoomId;
    }
  });

  it('retains one unique brain assignment per scene across the run', () => {
    const brainIds = new Set<string>();

    for (const scene of scenes) {
      expect(scene.brain.spawnOptions.length, `${scene.sceneId} spawn options`).toBeGreaterThan(0);
      expect(brainIds.has(scene.brain.brainId), `duplicate brain id ${scene.brain.brainId}`).toBe(false);
      brainIds.add(scene.brain.brainId);
    }

    expect(brainIds.size).toBe(11);
  });
});
