import type { GamePhase, RabbitPresenceMode, RabbitScenePacingDef } from '../types';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

function normalize2D(v: Vec3Like): Vec3Like {
  const len = Math.hypot(v.x, v.z);
  if (len <= 0.0001) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: v.x / len, y: 0, z: v.z / len };
}

function dot2D(a: Vec3Like, b: Vec3Like): number {
  return a.x * b.x + a.z * b.z;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function shouldForceFrontalRetreat(
  frontDot: number,
  mode: RabbitPresenceMode,
  scenePacing?: RabbitScenePacingDef
): boolean {
  const frontLimit =
    mode === 'FULL_FLASH'
      ? (scenePacing?.fullFlashFrontalRetreatDot ?? 0.94)
      : (scenePacing?.sceneFrontalRetreatDot ?? 0.8);
  return frontDot > frontLimit;
}

export function collectSideOrRearSpawns(
  spawns: Vec3Like[],
  cameraPos: Vec3Like,
  forwardDir: Vec3Like
): Vec3Like[] {
  const sideOrRearIndexes = collectSideOrRearSpawnIndexes(spawns, cameraPos, forwardDir);
  return sideOrRearIndexes.map((index) => spawns[index]!);
}

export function collectSideOrRearSpawnIndexes(
  spawns: Vec3Like[],
  cameraPos: Vec3Like,
  forwardDir: Vec3Like
): number[] {
  const forward = normalize2D(forwardDir);
  const indexes: number[] = [];
  spawns.forEach((spawn, index) => {
    const toSpawn = normalize2D({ x: spawn.x - cameraPos.x, y: 0, z: spawn.z - cameraPos.z });
    if (dot2D(forward, toSpawn) < 0.2) {
      indexes.push(index);
    }
  });
  return indexes;
}

export function resolveSideRearBiasChance(
  phase: GamePhase,
  scenePacing?: RabbitScenePacingDef
): number {
  if (!scenePacing) {
    return 1;
  }
  const chance =
    phase === 'CONNECTOR'
      ? scenePacing.connectorSideRearBiasChance
      : scenePacing.sceneSideRearBiasChance;
  return clamp01(chance);
}

export function shouldPreferSideRearSpawns(
  phase: GamePhase,
  scenePacing: RabbitScenePacingDef | undefined,
  nextRandom: () => number
): boolean {
  const rollRaw = nextRandom();
  const roll = Number.isFinite(rollRaw) ? clamp01(rollRaw) : 0.5;
  return roll <= resolveSideRearBiasChance(phase, scenePacing);
}

export function pickSpawnIndexWithAntiRepeat(
  candidateIndexes: number[],
  lastSpawnIndex: number,
  nextRandom: () => number
): number {
  if (candidateIndexes.length === 0) {
    return -1;
  }

  const filtered = candidateIndexes.filter((index) => index !== lastSpawnIndex);
  const pool = filtered.length > 0 ? filtered : candidateIndexes;
  const raw = nextRandom();
  const normalized = Number.isFinite(raw) ? raw : 0;
  const random = Math.max(0, Math.min(0.999999, normalized));
  const pickIndex = Math.floor(random * pool.length);
  return pool[pickIndex] ?? pool[0] ?? -1;
}
