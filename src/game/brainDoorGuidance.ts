export type DoorGuidanceColor = 'GREEN' | 'RED';

export interface DoorGuidanceEdge {
  edgeId: string;
  toRoomId: string;
}

export interface ResolveBrainDoorGuidanceInput {
  currentRoomId: string;
  targetRoomId: string;
  outgoingEdges: ReadonlyArray<DoorGuidanceEdge>;
  resolvePathLength: (fromRoomId: string, toRoomId: string) => number;
}

export function resolveBrainDoorGuidance(input: ResolveBrainDoorGuidanceInput): Map<string, DoorGuidanceColor> {
  const result = new Map<string, DoorGuidanceColor>();
  if (input.outgoingEdges.length === 0) {
    return result;
  }

  if (input.currentRoomId === input.targetRoomId) {
    for (const edge of input.outgoingEdges) {
      result.set(edge.edgeId, 'RED');
    }
    return result;
  }

  let shortestCost = Number.POSITIVE_INFINITY;
  const hopCostByEdgeId = new Map<string, number>();

  for (const edge of input.outgoingEdges) {
    let hopCost = Number.POSITIVE_INFINITY;
    if (edge.toRoomId === input.targetRoomId) {
      hopCost = 1;
    } else {
      const pathLength = input.resolvePathLength(edge.toRoomId, input.targetRoomId);
      if (Number.isFinite(pathLength) && pathLength >= 0) {
        hopCost = 1 + pathLength;
      }
    }
    hopCostByEdgeId.set(edge.edgeId, hopCost);
    shortestCost = Math.min(shortestCost, hopCost);
  }

  const hasReachablePath = Number.isFinite(shortestCost);
  for (const edge of input.outgoingEdges) {
    const hopCost = hopCostByEdgeId.get(edge.edgeId) ?? Number.POSITIVE_INFINITY;
    const isGreen = hasReachablePath && hopCost === shortestCost;
    result.set(edge.edgeId, isGreen ? 'GREEN' : 'RED');
  }

  return result;
}
