import { describe, expect, it } from 'vitest';

import { connectors, scenes } from '../src/game/data';

describe('Scene sequencing', () => {
  it('walks deterministically from scene 1 to scene 11 using connector table', () => {
    const byFrom = new Map(connectors.map((connector) => [connector.fromSceneIndex, connector]));

    let sceneIndex = 1;
    for (let step = 0; step < 10; step += 1) {
      const connector = byFrom.get(sceneIndex);
      expect(connector, `missing connector from scene ${sceneIndex}`).toBeTruthy();
      if (!connector) {
        return;
      }
      sceneIndex = connector.toSceneIndex;
    }

    expect(sceneIndex).toBe(11);
    expect(scenes.find((scene) => scene.index === sceneIndex)?.sceneId).toBe('SCENE_11_KITCHEN_CHAIRS');
  });

  it('keeps one connector per from-scene for deterministic traversal', () => {
    const counts = new Map<number, number>();

    for (const connector of connectors) {
      counts.set(connector.fromSceneIndex, (counts.get(connector.fromSceneIndex) ?? 0) + 1);
    }

    for (let sceneIndex = 1; sceneIndex <= 10; sceneIndex += 1) {
      expect(counts.get(sceneIndex), `connector fanout for scene ${sceneIndex}`).toBe(1);
    }
  });
});
