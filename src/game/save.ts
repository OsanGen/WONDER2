import type { RunSaveState, UpgradeId } from './types';

const SAVE_KEY = 'wonderland-yellow-brains-save-v1';
const WINDOW_DISABLED_SEC = -100;
const MAX_WINDOW_SEC = 120;
const ELAPSED_DISABLED_SEC = -1;
const MAX_ELAPSED_SEC = 600;
export const CURRENT_SAVE_VERSION: RunSaveState['version'] = 5;

type RunSaveStateLike = Omit<Partial<RunSaveState>, 'version'> & {
  version?: unknown;
  pendingMesoFireAt?: unknown;
  rabbitTeleportWindowUntilSec?: unknown;
  catchAssistUntilSec?: unknown;
  pressureLaneBiasUntilSec?: unknown;
  telegraphMasteryUntilSec?: unknown;
};

const VALID_PHASES: RunSaveState['phase'][] = ['MENU', 'SCENE', 'CONNECTOR', 'PRESSURE', 'WIN'];
const VALID_RABBIT_STATES: RunSaveState['rabbitState'][] = [
  'HIDDEN',
  'STALK',
  'OBSERVE',
  'GUIDE',
  'PRESSURE',
  'CHASE',
  'CAPTURE',
  'COOLDOWN'
];
const VALID_UPGRADES: UpgradeId[] = ['FAST_HANDS', 'BOMB_DEPTH', 'NERVE_SHIELD'];

function toFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return value;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function normalizeUpgradeArray(value: unknown): UpgradeId[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is UpgradeId => typeof entry === 'string' && VALID_UPGRADES.includes(entry as UpgradeId));
}

function normalizeNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  return value;
}

function normalizeRunSeed(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.floor(value));
}

function normalizeNonNegativeNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, value);
}

function normalizeNonNegativeInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.floor(value));
}

function normalizeSceneIndex(value: unknown): number | null {
  const index = normalizeNonNegativeInt(value);
  if (index === null || index <= 0) {
    return null;
  }
  return index;
}

function normalizeBrainsBanked(value: unknown): number[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const normalized = value
    .map((entry) => normalizeSceneIndex(entry))
    .filter((entry): entry is number => entry !== null);

  return Array.from(new Set(normalized)).sort((a, b) => a - b);
}

function normalizeGraphEdges(value: unknown): Array<{ edgeId: string; toRoomId: string }> | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const normalized: Array<{ edgeId: string; toRoomId: string }> = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const candidate = entry as { edgeId?: unknown; toRoomId?: unknown };
    const edgeId = normalizeNonEmptyString(candidate.edgeId);
    const toRoomId = normalizeNonEmptyString(candidate.toRoomId);
    if (!edgeId || !toRoomId) {
      continue;
    }
    normalized.push({ edgeId, toRoomId });
  }

  return normalized;
}

function normalizePhase(value: unknown): RunSaveState['phase'] | null {
  if (typeof value !== 'string') {
    return null;
  }
  return VALID_PHASES.includes(value as RunSaveState['phase']) ? (value as RunSaveState['phase']) : null;
}

function normalizeRabbitState(value: unknown): RunSaveState['rabbitState'] | null {
  if (typeof value !== 'string') {
    return null;
  }
  return VALID_RABBIT_STATES.includes(value as RunSaveState['rabbitState'])
    ? (value as RunSaveState['rabbitState'])
    : null;
}

function normalizeLane(value: unknown): RunSaveState['pressureLaneBias'] {
  if (value === 'LEFT' || value === 'RIGHT' || value === 'FRONT' || value === 'REAR') {
    return value;
  }
  return null;
}

function normalizeWindowSec(value: unknown): number {
  const window = toFiniteNumber(value, WINDOW_DISABLED_SEC);
  if (window <= 0) {
    return WINDOW_DISABLED_SEC;
  }
  return Math.min(window, MAX_WINDOW_SEC);
}

function normalizeElapsedSec(value: unknown): number {
  const elapsed = toFiniteNumber(value, ELAPSED_DISABLED_SEC);
  if (elapsed < 0) {
    return ELAPSED_DISABLED_SEC;
  }
  return Math.min(elapsed, MAX_ELAPSED_SEC);
}

function normalizeScareRecentFires(value: unknown): Array<{ eventId: string; elapsedSec: number }> {
  if (!Array.isArray(value)) {
    return [];
  }

  const freshestByEventId = new Map<string, number>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const candidate = entry as { eventId?: unknown; elapsedSec?: unknown };
    if (typeof candidate.eventId !== 'string') {
      continue;
    }
    const elapsedSec = normalizeElapsedSec(candidate.elapsedSec);
    if (elapsedSec < 0) {
      continue;
    }

    const current = freshestByEventId.get(candidate.eventId);
    if (current === undefined || elapsedSec < current) {
      freshestByEventId.set(candidate.eventId, elapsedSec);
    }
  }

  return Array.from(freshestByEventId.entries())
    .map(([eventId, elapsedSec]) => ({ eventId, elapsedSec }))
    .sort((a, b) => a.elapsedSec - b.elapsedSec);
}

export function migrateRunSaveState(raw: unknown): RunSaveState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const candidate = raw as RunSaveStateLike;
  if (
    candidate.version !== 1 &&
    candidate.version !== 2 &&
    candidate.version !== 3 &&
    candidate.version !== 4 &&
    candidate.version !== 5
  ) {
    return null;
  }

  const isV4 = candidate.version === 4;
  const isV5 = candidate.version === 5;
  const base = candidate as RunSaveStateLike;
  const runSeed = normalizeRunSeed(base.runSeed);
  const currentSceneIndex = normalizeSceneIndex(base.currentSceneIndex);
  const currentRoomId = normalizeNonEmptyString(base.currentRoomId);
  const phase = normalizePhase(base.phase);
  const brainsBanked = normalizeBrainsBanked(base.brainsBanked);
  const tension = normalizeNonNegativeNumber(base.tension);
  const baseTensionFloor = normalizeNonNegativeNumber(base.baseTensionFloor);
  const graphEdges = normalizeGraphEdges(base.graphEdges);
  const rabbitState = normalizeRabbitState(base.rabbitState);
  const catchesCount = normalizeNonNegativeInt(base.catchesCount);
  const timestamp = normalizeNonEmptyString(base.timestamp);
  const rawBrainCarriedScene =
    base.brainCarriedScene === undefined || base.brainCarriedScene === null
      ? null
      : normalizeSceneIndex(base.brainCarriedScene);

  if (
    runSeed === null ||
    currentSceneIndex === null ||
    currentRoomId === null ||
    phase === null ||
    brainsBanked === null ||
    tension === null ||
    baseTensionFloor === null ||
    graphEdges === null ||
    rabbitState === null ||
    catchesCount === null ||
    timestamp === null ||
    (base.brainCarriedScene !== undefined && base.brainCarriedScene !== null && rawBrainCarriedScene === null)
  ) {
    return null;
  }

  const rawPendingMesoEventId = typeof base.pendingMesoEventId === 'string' ? base.pendingMesoEventId : null;
  const pendingMesoDelaySec =
    (isV4 || isV5) && rawPendingMesoEventId !== null
      ? normalizeWindowSec(base.pendingMesoDelaySec)
      : WINDOW_DISABLED_SEC;
  const pendingMesoEventId = pendingMesoDelaySec > 0 ? rawPendingMesoEventId : null;
  const pressureLaneBias = normalizeLane(base.pressureLaneBias);
  const telegraphMasteryChain = Math.max(0, toFiniteNumber(base.telegraphMasteryChain, 0));
  const connectorMesoCount = Math.max(0, Math.floor(toFiniteNumber(base.connectorMesoCount, 0)));
  const connectorMicroCount = Math.max(0, Math.floor(toFiniteNumber(base.connectorMicroCount, 0)));
  const migrated: RunSaveState = {
    version: 5,
    runSeed,
    currentSceneIndex,
    currentRoomId,
    phase,
    objectiveStepIndex: Math.max(0, Math.floor(toFiniteNumber(base.objectiveStepIndex, 0))),
    objectiveTimerSec: Math.max(0, toFiniteNumber(base.objectiveTimerSec, 0)),
    holdTimerSec: Math.max(0, toFiniteNumber(base.holdTimerSec, 0)),
    brainsBanked,
    brainCarriedScene: rawBrainCarriedScene,
    tension,
    baseTensionFloor,
    graphEdges,
    rabbitState,
    catchesCount,
    upgrades: normalizeUpgradeArray(base.upgrades),
    lessonsLearned: normalizeStringArray(base.lessonsLearned),
    scareHistory: normalizeStringArray(base.scareHistory),
    scareSignatureHistory: normalizeStringArray(base.scareSignatureHistory),
    scareRecentFires: isV5 ? normalizeScareRecentFires(base.scareRecentFires) : [],
    pendingMesoEventId,
    pendingMesoDelaySec,
    rabbitCooldownSec: Math.max(0, toFiniteNumber(base.rabbitCooldownSec, 0)),
    rabbitTeleportWindowSec: isV4 || isV5 ? normalizeWindowSec(base.rabbitTeleportWindowSec) : WINDOW_DISABLED_SEC,
    catchesInCurrentScene: Math.max(0, Math.floor(toFiniteNumber(base.catchesInCurrentScene, 0))),
    catchAssistRemainingSec: isV4 || isV5 ? normalizeWindowSec(base.catchAssistRemainingSec) : WINDOW_DISABLED_SEC,
    pressureLaneBias,
    pressureLaneBiasRemainingSec:
      (isV4 || isV5) && pressureLaneBias !== null
        ? normalizeWindowSec(base.pressureLaneBiasRemainingSec)
        : WINDOW_DISABLED_SEC,
    corridorPressureSec: Math.max(0, toFiniteNumber(base.corridorPressureSec, 0)),
    corridorFlowSec: Math.max(0, toFiniteNumber(base.corridorFlowSec, 0)),
    connectorTraverseChain: Math.max(0, toFiniteNumber(base.connectorTraverseChain, 0)),
    connectorMesoCount,
    connectorMicroCount,
    lastMesoElapsedSec: isV5 ? normalizeElapsedSec(base.lastMesoElapsedSec) : ELAPSED_DISABLED_SEC,
    lastMicroElapsedSec: isV5 ? normalizeElapsedSec(base.lastMicroElapsedSec) : ELAPSED_DISABLED_SEC,
    postPeakLowRemainingSec: isV5 ? normalizeWindowSec(base.postPeakLowRemainingSec) : WINDOW_DISABLED_SEC,
    retreatDebtSec: Math.max(0, toFiniteNumber(base.retreatDebtSec, 0)),
    noiseDebtSec: Math.max(0, toFiniteNumber(base.noiseDebtSec, 0)),
    telegraphMasteryChain,
    telegraphMasteryRemainingSec:
      (isV4 || isV5) && telegraphMasteryChain > 0
        ? normalizeWindowSec(base.telegraphMasteryRemainingSec)
        : WINDOW_DISABLED_SEC,
    timestamp
  };

  return migrated;
}

export function saveRun(state: RunSaveState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function loadRun(): RunSaveState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    return migrateRunSaveState(parsed);
  } catch {
    return null;
  }
}

export function clearRun(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
