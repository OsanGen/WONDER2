import type { EdgeDef, GraphTemplate } from './types';
import type { SeededRng } from './rng';

export interface EdgeState extends EdgeDef {
  toRoomId: string;
  locked: boolean;
  protected: boolean;
  originalToRoomId: string;
  loopRestorePending: boolean;
}

export class HouseGraph {
  readonly nodes: string[];
  private edgesById = new Map<string, EdgeState>();
  private adjacency = new Map<string, string[]>();

  constructor(template: GraphTemplate) {
    this.nodes = [...template.nodes];
    for (const edge of template.edges) {
      const state: EdgeState = {
        ...edge,
        toRoomId: edge.toRoomId,
        locked: false,
        protected: false,
        originalToRoomId: edge.toRoomId,
        loopRestorePending: false
      };
      this.edgesById.set(edge.edgeId, state);
      if (!this.adjacency.has(edge.fromRoomId)) {
        this.adjacency.set(edge.fromRoomId, []);
      }
      this.adjacency.get(edge.fromRoomId)!.push(edge.edgeId);
    }
  }

  getEdge(edgeId: string): EdgeState | undefined {
    return this.edgesById.get(edgeId);
  }

  getEdgesFrom(roomId: string): EdgeState[] {
    const edgeIds = this.adjacency.get(roomId) ?? [];
    return edgeIds
      .map((edgeId) => this.edgesById.get(edgeId))
      .filter((edge): edge is EdgeState => Boolean(edge));
  }

  setLocked(edgeId: string, locked: boolean): void {
    const edge = this.edgesById.get(edgeId);
    if (edge) {
      edge.locked = locked;
    }
  }

  clearAllLocks(): void {
    for (const edge of this.edgesById.values()) {
      edge.locked = false;
    }
  }

  clearProtection(): void {
    for (const edge of this.edgesById.values()) {
      edge.protected = false;
    }
  }

  protectPath(currentRoomId: string, targetRoomId: string): string[] {
    this.clearProtection();
    const path = this.findPath(currentRoomId, targetRoomId, true);
    for (const edgeId of path) {
      const edge = this.edgesById.get(edgeId);
      if (edge) {
        edge.protected = true;
      }
    }
    return path;
  }

  findPath(fromRoomId: string, toRoomId: string, ignoreLocks = false): string[] {
    if (fromRoomId === toRoomId) {
      return [];
    }

    const queue: string[] = [fromRoomId];
    const visited = new Set<string>([fromRoomId]);
    const viaEdge = new Map<string, string>();
    const fromNode = new Map<string, string>();

    while (queue.length > 0) {
      const roomId = queue.shift()!;
      const edges = this.getEdgesFrom(roomId);
      for (const edge of edges) {
        if (!ignoreLocks && edge.locked) {
          continue;
        }
        const nextRoom = edge.toRoomId;
        if (visited.has(nextRoom)) {
          continue;
        }
        visited.add(nextRoom);
        viaEdge.set(nextRoom, edge.edgeId);
        fromNode.set(nextRoom, roomId);
        if (nextRoom === toRoomId) {
          const path: string[] = [];
          let cursor = toRoomId;
          while (cursor !== fromRoomId) {
            const edgeId = viaEdge.get(cursor);
            const prev = fromNode.get(cursor);
            if (!edgeId || !prev) {
              return [];
            }
            path.unshift(edgeId);
            cursor = prev;
          }
          return path;
        }
        queue.push(nextRoom);
      }
    }

    return [];
  }

  isReachable(fromRoomId: string, toRoomId: string): boolean {
    return this.findPath(fromRoomId, toRoomId).length > 0 || fromRoomId === toRoomId;
  }

  safeRewire(
    rng: SeededRng,
    currentRoomId: string,
    targetRoomId: string,
    maxOps: number
  ): number {
    let applied = 0;
    for (let i = 0; i < maxOps; i += 1) {
      const candidates = this.collectRewireCandidates();
      if (candidates.length < 1) {
        break;
      }

      const pair = candidates[rng.nextInt(0, candidates.length)];
      const edgeA = this.edgesById.get(pair[0]);
      const edgeB = this.edgesById.get(pair[1]);
      if (!edgeA || !edgeB) {
        continue;
      }

      const oldA = edgeA.toRoomId;
      const oldB = edgeB.toRoomId;
      edgeA.toRoomId = oldB;
      edgeB.toRoomId = oldA;

      const stillReachable = this.isReachable(currentRoomId, targetRoomId);
      if (!stillReachable) {
        edgeA.toRoomId = oldA;
        edgeB.toRoomId = oldB;
        continue;
      }

      applied += 1;
    }

    return applied;
  }

  applyOneShotLoop(edgeId: string): boolean {
    const edge = this.edgesById.get(edgeId);
    if (!edge) {
      return false;
    }
    if (edge.protected) {
      return false;
    }
    edge.toRoomId = edge.fromRoomId;
    edge.loopRestorePending = true;
    return true;
  }

  onEdgeTraversed(edgeId: string): void {
    const edge = this.edgesById.get(edgeId);
    if (!edge || !edge.loopRestorePending) {
      return;
    }
    edge.toRoomId = edge.originalToRoomId;
    edge.loopRestorePending = false;
  }

  snapshotEdgeDestinations(): Array<{ edgeId: string; toRoomId: string }> {
    return Array.from(this.edgesById.values()).map((edge) => ({
      edgeId: edge.edgeId,
      toRoomId: edge.toRoomId
    }));
  }

  restoreEdgeDestinations(snapshot: Array<{ edgeId: string; toRoomId: string }>): void {
    const validRooms = new Set(this.nodes);
    for (const edge of this.edgesById.values()) {
      edge.toRoomId = edge.originalToRoomId;
      edge.loopRestorePending = false;
    }

    for (const item of snapshot) {
      const edge = this.edgesById.get(item.edgeId);
      if (edge && validRooms.has(item.toRoomId)) {
        edge.toRoomId = item.toRoomId;
      }
    }
  }

  listEdges(): EdgeState[] {
    return Array.from(this.edgesById.values());
  }

  private collectRewireCandidates(): Array<[string, string]> {
    const buckets = new Map<string, string[]>();
    for (const edge of this.edgesById.values()) {
      if (edge.protected || edge.locked) {
        continue;
      }
      const key = `${edge.rewireGroup}:${edge.fromRoomId}`;
      if (!buckets.has(key)) {
        buckets.set(key, []);
      }
      buckets.get(key)!.push(edge.edgeId);
    }

    const pairs: Array<[string, string]> = [];
    for (const bucket of buckets.values()) {
      if (bucket.length < 2) {
        continue;
      }
      for (let i = 0; i < bucket.length; i += 1) {
        for (let j = i + 1; j < bucket.length; j += 1) {
          pairs.push([bucket[i], bucket[j]]);
        }
      }
    }
    return pairs;
  }
}

export function makeGraphFromTemplate(template: GraphTemplate): HouseGraph {
  return new HouseGraph(template);
}

export function cloneEdgeDefs(edges: EdgeDef[]): EdgeDef[] {
  return edges.map((edge) => ({ ...edge }));
}
