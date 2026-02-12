import { describe, expect, it } from 'vitest';

import { graphTemplate } from '../src/game/data';
import { HouseGraph } from '../src/game/graph';

describe('House graph restore hardening', () => {
  it('resets stale edge mutations when snapshot is partial or empty', () => {
    const graph = new HouseGraph(graphTemplate);
    const edgeId = graphTemplate.edges[0].edgeId;

    const loopApplied = graph.applyOneShotLoop(edgeId);
    expect(loopApplied).toBe(true);

    const looped = graph.getEdge(edgeId);
    expect(looped).toBeTruthy();
    if (!looped) {
      return;
    }
    expect(looped.loopRestorePending).toBe(true);

    graph.restoreEdgeDestinations([]);

    const restored = graph.getEdge(edgeId);
    expect(restored).toBeTruthy();
    if (!restored) {
      return;
    }
    expect(restored.toRoomId).toBe(restored.originalToRoomId);
    expect(restored.loopRestorePending).toBe(false);
  });

  it('ignores invalid destination rooms while applying valid edge restores', () => {
    const graph = new HouseGraph(graphTemplate);
    const firstEdgeId = graphTemplate.edges[0].edgeId;
    const secondEdgeId = graphTemplate.edges[1].edgeId;
    const validRoomId = graphTemplate.nodes[0];

    graph.restoreEdgeDestinations([
      { edgeId: firstEdgeId, toRoomId: 'ROOM_DOES_NOT_EXIST' },
      { edgeId: secondEdgeId, toRoomId: validRoomId },
      { edgeId: 'UNKNOWN_EDGE', toRoomId: validRoomId }
    ]);

    const first = graph.getEdge(firstEdgeId);
    const second = graph.getEdge(secondEdgeId);
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    if (!first || !second) {
      return;
    }

    expect(first.toRoomId).toBe(first.originalToRoomId);
    expect(second.toRoomId).toBe(validRoomId);
  });
});
