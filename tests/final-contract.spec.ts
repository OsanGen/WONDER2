import { describe, expect, it } from 'vitest';

import { connectors, dialogueData, graphTemplate, rooms, scenes } from '../src/game/data';
import { HouseGraph } from '../src/game/graph';

function collectConnectorCommands(): Array<{ cmd: string }> {
  return connectors.flatMap((connector) => {
    const commands = connector.commands;
    if (!commands) {
      return [];
    }
    return [...(commands.onEnter ?? []), ...(commands.onExit ?? [])] as Array<{ cmd: string }>;
  });
}

describe('Final build contract', () => {
  it('keeps strict 11-scene order with one scene per index', () => {
    expect(scenes.length).toBe(11);
    const sorted = [...scenes].sort((a, b) => a.index - b.index);

    for (let index = 0; index < sorted.length; index += 1) {
      expect(sorted[index].index).toBe(index + 1);
      expect(sorted[index].brain.brainId).toMatch(/^BRAIN_/);
      expect(sorted[index].brain.spawnOptions.length).toBeGreaterThan(0);
    }
  });

  it('keeps connectors brain-free and strictly sequential', () => {
    expect(connectors.length).toBe(10);
    for (const connector of connectors) {
      expect(connector.toSceneIndex).toBe(connector.fromSceneIndex + 1);
    }

    const connectorCommands = collectConnectorCommands();
    for (const command of connectorCommands) {
      expect(command.cmd).not.toBe('SPAWN_BRAIN');
    }
  });

  it('maintains softlock safety on base graph reachability', () => {
    const graph = new HouseGraph(graphTemplate);

    for (const scene of scenes) {
      for (const room of rooms) {
        expect(graph.isReachable(room.roomId, scene.anchorRoomId), `${room.roomId} -> ${scene.anchorRoomId}`).toBe(true);
      }
    }
  });

  it('keeps the no-brain-drop override in data/command contracts', () => {
    for (const scene of scenes) {
      expect(scene.brain.bankRule).toBe('BANK_ON_SCENE_EXIT');
    }

    const connectorCommands = collectConnectorCommands();
    for (const command of connectorCommands) {
      expect(command.cmd).not.toContain('DROP_BRAIN');
      expect(command.cmd).not.toContain('RESET_BRAIN');
    }
  });

  it('keeps dialogue coverage broad enough for late-game anti-repetition', () => {
    expect(dialogueData.banks.length).toBeGreaterThanOrEqual(60);
  });
});
