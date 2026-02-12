import { describe, expect, it } from 'vitest';

import { connectors, scareEvents, scenes } from '../src/game/data';

describe('Scare event integrity', () => {
  it('references only known meso events from scene/connector command hooks', () => {
    const knownEvents = new Set(scareEvents.map((event) => event.eventId));

    const sceneCommands = scenes.flatMap((scene) => {
      const commands = scene.commands;
      if (!commands) {
        return [];
      }
      return [
        ...(commands.onEnter ?? []),
        ...(commands.onBrainPickup ?? []),
        ...(commands.onExit ?? []),
        ...Object.values(commands.onStepComplete ?? {}).flat()
      ];
    });

    const connectorCommands = connectors.flatMap((connector) => {
      const commands = connector.commands;
      if (!commands) {
        return [];
      }
      return [...(commands.onEnter ?? []), ...(commands.onExit ?? [])];
    });

    for (const command of [...sceneCommands, ...connectorCommands]) {
      if (command.cmd !== 'RUN_MESO_EVENT' && command.cmd !== 'RUN_SCARE_EVENT') {
        continue;
      }
      expect(knownEvents.has(command.eventId), `unknown scare event ${command.eventId}`).toBe(true);
    }
  });
});
