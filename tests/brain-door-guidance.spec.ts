import { describe, expect, it } from 'vitest';

import { resolveBrainDoorGuidance } from '../src/game/brainDoorGuidance';

function makeDistanceResolver(edges: Array<[string, string]>): (fromRoomId: string, toRoomId: string) => number {
  const adjacency = new Map<string, string[]>();
  for (const [fromRoomId, toRoomId] of edges) {
    const outgoing = adjacency.get(fromRoomId) ?? [];
    outgoing.push(toRoomId);
    adjacency.set(fromRoomId, outgoing);
  }

  return (fromRoomId: string, toRoomId: string): number => {
    if (fromRoomId === toRoomId) {
      return 0;
    }
    const visited = new Set<string>([fromRoomId]);
    const queue: Array<{ roomId: string; depth: number }> = [{ roomId: fromRoomId, depth: 0 }];

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) {
        break;
      }
      const nextRooms = adjacency.get(current.roomId) ?? [];
      for (const nextRoomId of nextRooms) {
        if (visited.has(nextRoomId)) {
          continue;
        }
        const depth = current.depth + 1;
        if (nextRoomId === toRoomId) {
          return depth;
        }
        visited.add(nextRoomId);
        queue.push({ roomId: nextRoomId, depth });
      }
    }

    return Number.POSITIVE_INFINITY;
  };
}

describe('Brain door guidance', () => {
  it('marks only shortest-path doors green', () => {
    const resolvePathLength = makeDistanceResolver([
      ['A', 'B'],
      ['A', 'C'],
      ['B', 'E'],
      ['C', 'D'],
      ['D', 'E']
    ]);

    const guidance = resolveBrainDoorGuidance({
      currentRoomId: 'A',
      targetRoomId: 'E',
      outgoingEdges: [
        { edgeId: 'A_TO_B', toRoomId: 'B' },
        { edgeId: 'A_TO_C', toRoomId: 'C' }
      ],
      resolvePathLength
    });

    expect(guidance.get('A_TO_B')).toBe('GREEN');
    expect(guidance.get('A_TO_C')).toBe('RED');
  });

  it('marks all tied shortest-path doors green', () => {
    const resolvePathLength = makeDistanceResolver([
      ['A', 'B'],
      ['A', 'C'],
      ['B', 'E'],
      ['C', 'E']
    ]);

    const guidance = resolveBrainDoorGuidance({
      currentRoomId: 'A',
      targetRoomId: 'E',
      outgoingEdges: [
        { edgeId: 'A_TO_B', toRoomId: 'B' },
        { edgeId: 'A_TO_C', toRoomId: 'C' }
      ],
      resolvePathLength
    });

    expect(guidance.get('A_TO_B')).toBe('GREEN');
    expect(guidance.get('A_TO_C')).toBe('GREEN');
  });

  it('forces all doors red when already in the target room', () => {
    const guidance = resolveBrainDoorGuidance({
      currentRoomId: 'E',
      targetRoomId: 'E',
      outgoingEdges: [
        { edgeId: 'E_TO_B', toRoomId: 'B' },
        { edgeId: 'E_TO_C', toRoomId: 'C' }
      ],
      resolvePathLength: () => 1
    });

    expect(guidance.get('E_TO_B')).toBe('RED');
    expect(guidance.get('E_TO_C')).toBe('RED');
  });

  it('falls back to all red when no route reaches the target', () => {
    const resolvePathLength = makeDistanceResolver([
      ['A', 'B'],
      ['A', 'C'],
      ['B', 'D'],
      ['C', 'D']
    ]);

    const guidance = resolveBrainDoorGuidance({
      currentRoomId: 'A',
      targetRoomId: 'Z',
      outgoingEdges: [
        { edgeId: 'A_TO_B', toRoomId: 'B' },
        { edgeId: 'A_TO_C', toRoomId: 'C' }
      ],
      resolvePathLength
    });

    expect(guidance.get('A_TO_B')).toBe('RED');
    expect(guidance.get('A_TO_C')).toBe('RED');
  });
});
