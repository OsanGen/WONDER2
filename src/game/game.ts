import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';

import { AudioDirector } from './audio';
import { resolveBrainDoorGuidance, type DoorGuidanceColor } from './brainDoorGuidance';
import {
  applyCaptureTensionFloor,
  resolveCaptureAssistOutcome,
  resolveCaptureAssistGuideDispatch,
  resolveCaptureCooldownSec,
  resolveCaptureRelocationOutcome
} from './capturePolicy';
import {
  audioProfiles,
  connectorsByFrom,
  dialogueData,
  getApartmentVisualProfile,
  getApartmentSetpieces,
  getConnector,
  getRabbitVisualProfile,
  getRabbitScenePacing,
  getRoom,
  getScene,
  getSceneVisual,
  graphTemplate,
  lightingProfiles,
  scareEvents,
  threatProfiles,
  tuning,
  visualPolicyById
} from './data';
import { BeatCommandRunner } from './commandRunner';
import { DialogueSystem } from './dialogue';
import {
  effectiveLostGuideSec,
  effectiveMesoBudget,
  isCatchAssistActive,
  shouldAllowMesoEventDuringAssist,
  shouldTriggerAssistGuideCue,
  shouldTriggerGuideCue
} from './fairness';
import {
  canTriggerNoiseSpike,
  canTriggerRetreatSpike,
  selectNoiseLane,
  selectPressureLane,
  selectSurgeLane,
  resolvePanicFunnelGate,
  resolveSurgeGate
} from './flowSpikePolicy';
import { HouseGraph } from './graph';
import {
  canRelocateByOcclusion,
  openTeleportWindow,
  type RabbitOcclusionEvent
} from './rabbit/navigation';
import {
  collectSideOrRearSpawnIndexes,
  pickSpawnIndexWithAntiRepeat,
  shouldPreferSideRearSpawns,
  shouldForceFrontalRetreat
} from './rabbit/presence';
import {
  rabbitRelocationVisibilityChance,
  resolveRabbitState,
  shouldAttemptRabbitRelocation,
  shouldExitRabbitCooldown,
  shouldHideRabbitAfterFullFlashPeek,
  shouldHideRabbitForAudioOnlySceneModes,
  shouldTriggerRabbitCapture
} from './rabbit/director';
import {
  computeBehaviorTags as deriveBehaviorTags,
  computeStressScore,
  predictAction as derivePrediction,
  type RabbitPredictionAction
} from './rabbit/awareness';
import { SeededRng } from './rng';
import {
  canTriggerGuideCue,
  canFireMesoEvent,
  canFireMicroEvent,
  collectBlockedMesoEventIds,
  pruneGuideCueHistory,
  resolveConnectorMesoWarmupSec,
  resolveConnectorMicroChance,
  resolveMesoAnticipationLeadSec,
  resolveScareRuleWindows,
  shouldDispatchAuthoredScareEvent
} from './scareDirector';
import { resolveScareRuntimeCommit } from './scareRuntimePolicy';
import { filterEligibleScareEvents, pickWeightedScareEvent } from './scareSelector';
import { CURRENT_SAVE_VERSION, clearRun, loadRun, saveRun } from './save';
import {
  decayTelegraphIdlePanicSec,
  resolveTelegraphBackpedalAdjustments,
  resolveTelegraphCommitApplyAdjustments,
  resolveTelegraphFinalePenaltyAdjustments,
  resolveTelegraphFinaleRewardAdjustments,
  resolveTelegraphFinaleTransition,
  resolveTelegraphFinaleWindowUntil,
  resolveTelegraphForwardCommitProgress,
  resolveTelegraphPanicCrushAdjustments,
  resolveTelegraphReactionRewardAdjustments,
  resolveTelegraphSpawnFinaleAdjustments,
  resolveTelegraphSpawnScalars,
  resolveTelegraphPanicCrushValues,
  resolveTelegraphReactionWindowSec,
  resolveTelegraphReadThreshold,
  resolveTelegraphSpawnPredictionThreshold,
  resolveTelegraphTickPlan,
  resolveTelegraphUnguidedDecayAdjustments
} from './telegraphPolicy';
import {
  canStartAmbientThreatSpawn,
  canQueueThreatSpawn,
  canStartPressureBreach,
  formatDirectedTelegraphCue,
  resolveAmbientThreatLeadSec,
  resolveAmbientThreatSpawnChance,
  resolveDecoySpawnChance,
  resolvePressureBreachChance,
  resolvePressureBreachLeadSec
} from './threatSpawnPolicy';
import { RoomVisualFactory } from './roomVisuals';
import { RabbitVisualFactory } from './rabbitVisuals';
import { VisualDirector } from './visualDirector';
import type {
  ApartmentSetpieceDef,
  ApartmentVisualProfile,
  BeatCommand,
  BehaviorTags,
  ConnectorDef,
  DialogueDelivery,
  FloorMutatorDef,
  GamePhase,
  RabbitPresenceMode,
  RabbitState,
  RoomDef,
  RunSaveState,
  ScareEncounterRole,
  ScareEventDef,
  SceneDef,
  SceneObjectiveStep,
  ThreatProfileDef,
  ThreatProfileId,
  RuntimePacingTelemetrySnapshot,
  UpgradeId
} from './types';

interface Interactable {
  id: string;
  kind: 'DOOR' | 'PROP' | 'BRAIN';
  mesh: THREE.Object3D;
  label: string;
  edgeId?: string;
}

interface UiRefs {
  root: HTMLDivElement;
  hud: HTMLDivElement;
  threatCue: HTMLDivElement;
  objective: HTMLDivElement;
  prompt: HTMLDivElement;
  banked: HTMLDivElement;
  phase: HTMLDivElement;
  abilities: HTMLDivElement;
  dialogue: HTMLDivElement;
  tensionFill: HTMLDivElement;
  fade: HTMLDivElement;
  debug: HTMLPreElement;
  menu: HTMLDivElement;
  menuTitle: HTMLHeadingElement;
  menuBody: HTMLDivElement;
  menuActions: HTMLDivElement;
  overlayEvent: HTMLDivElement;
  proofBlock: HTMLDivElement;
  proofLabel: HTMLSpanElement;
  proofValue: HTMLSpanElement;
  echoLayer: HTMLDivElement;
  recursionLayer: HTMLDivElement;
  reticle: HTMLDivElement;
}

interface ActivePrediction {
  action: PredictionAction;
  confidence: number;
  startedAt: number;
  expiresAt: number;
  resolved: boolean;
}

interface RuntimeSystem {
  id: string;
  run: (dt: number) => void;
}

interface PressureThreat {
  visualSlot: ThreatVisualSlot;
  mesh: THREE.Mesh;
  auraMesh: THREE.Mesh;
  speed: number;
  spawnedAt: number;
  panicScalarAtSpawn: number;
  fromTelegraphPanic: boolean;
  commitScalarAtSpawn: number;
  fromTelegraphCommit: boolean;
  readAdvantageSec: number;
  blindsideScalar: number;
  profile: ThreatProfileDef;
  intentDirection: ThreatIntentDirection;
  fromGauntlet: boolean;
  fromRetreat: boolean;
  fromFunnel: boolean;
  fromSurge: boolean;
  fromNoise: boolean;
  spawnedFromTelegraph: boolean;
  predictionRead: boolean;
  lateralSeed: number;
  lungeAt: number;
  willLunge: boolean;
  nearMissTriggered: boolean;
  nearMissAt: number;
  baseScaleX: number;
  baseScaleY: number;
}

interface PhantomEcho {
  visualSlot: PhantomEchoVisualSlot;
  mesh: THREE.Mesh;
  spawnedAt: number;
  expiresAt: number;
}

interface ThreatVisualSlot {
  mesh: THREE.Mesh;
  auraMesh: THREE.Mesh;
  inUse: boolean;
}

interface PhantomEchoVisualSlot {
  mesh: THREE.Mesh;
  inUse: boolean;
}

interface QueuedThreatSpawn {
  at: number;
  point: [number, number, number];
  profile: ThreatProfileDef;
  fromGauntlet: boolean;
  fromRetreat: boolean;
  fromFunnel: boolean;
  fromSurge: boolean;
  fromNoise: boolean;
}

type ThreatIntentDirection = 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR';

type PredictionAction = RabbitPredictionAction;

const PLAYER_HEIGHT = 1.65;
const PLAYER_CROUCH_HEIGHT = 1.15;
const PLAYER_RADIUS = 0.55;
const BRAIN_SCARE_NEAR_DISTANCE = 4.8;
const BRAIN_SCARE_CLOSE_DISTANCE = 2.45;
const BRAIN_SCARE_COOLDOWN_SEC = 1.1;
const BRAIN_TRIP_DURATION_SEC = 3.0;
const BRAIN_PROXIMITY_EFFECT_MAX_DISTANCE = 7.5;
const BRAIN_PROXIMITY_EFFECT_MIN_DISTANCE = 1.1;
const BRAIN_DOOR_GUIDE_GREEN = '#4eea6f';
const BRAIN_DOOR_GUIDE_RED = '#d34a4a';
const BRAIN_DOOR_GUIDE_GREEN_OPACITY_MIN = 0.52;
const BRAIN_DOOR_GUIDE_GREEN_OPACITY_MAX = 0.88;
const BRAIN_DOOR_GUIDE_RED_OPACITY_MIN = 0.36;
const BRAIN_DOOR_GUIDE_RED_OPACITY_MAX = 0.68;
const DOORS_ALWAYS_UNLOCKED = true;
const THREAT_VISUAL_POOL_SIZE = 24;
const PHANTOM_ECHO_VISUAL_POOL_SIZE = 24;
const UNLOCKED_DOOR_THREAT_DIFFICULTY_BONUS = 0.18;
const SAFE_ZONE_TAG = 'SAFE_ZONE_EARLY';
const EXIT_ANCHOR_TAG = 'EXIT_ANCHOR';
const EXIT_ANCHOR_PROP_ID = 'exit_anchor_window';
const EXIT_ANCHOR_GAZE_SEC = 3.0;
const SAFE_ZONE_SCENE_MAX = 6;
const DEV_TOOL_QUERY_PARAM = 'dev';
const DEV_TOOL_LOCAL_STORAGE_KEY = 'wonder-devtools-enabled';
const AUDIO_MUTED_STORAGE_KEY = 'wonder-audio-muted';

function parseBooleanParam(value: string | null): boolean {
  if (!value) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'on' || normalized === 'yes';
}

function readDevStorageFlag(): boolean {
  try {
    return parseBooleanParam(window.localStorage.getItem(DEV_TOOL_LOCAL_STORAGE_KEY));
  } catch {
    return false;
  }
}

function readAudioMuteFlag(): boolean {
  try {
    return parseBooleanParam(window.localStorage.getItem(AUDIO_MUTED_STORAGE_KEY));
  } catch {
    return false;
  }
}

function writeAudioMuteFlag(muted: boolean): void {
  try {
    window.localStorage.setItem(AUDIO_MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors; runtime audio remains unchanged.
  }
}

function isAutomationRuntime(): boolean {
  return typeof navigator === 'object' && navigator.webdriver === true;
}

function detectDevToolsEnabled(): boolean {
  if (!import.meta.env.DEV) {
    return false;
  }
  const queryValue = new URLSearchParams(window.location.search).get(DEV_TOOL_QUERY_PARAM);
  if (queryValue !== null) {
    return parseBooleanParam(queryValue);
  }
  if (readDevStorageFlag()) {
    return true;
  }
  return isAutomationRuntime();
}

const DEV_HOTKEYS_ENABLED = detectDevToolsEnabled();
const SCARE_ROLE_CYCLE: ScareEncounterRole[] = ['SETUP', 'STRIKE', 'RECOVERY'];
const SCARE_ROLE_BY_EVENT_ID = new Map(
  scareEvents.map((event) => [event.eventId, event.encounterRole ?? (event.type === 'MESO' ? 'STRIKE' : 'SETUP')])
);
const SCARE_EVENT_BY_ID = new Map(scareEvents.map((event) => [event.eventId, event]));

function matchesHotkey(event: KeyboardEvent, key: string): boolean {
  return event.code === key || event.key === key;
}

function normalizeInputCode(code: string): string {
  if (code === 'ArrowUp') {
    return 'KeyW';
  }
  if (code === 'ArrowDown') {
    return 'KeyS';
  }
  if (code === 'ArrowLeft') {
    return 'KeyA';
  }
  if (code === 'ArrowRight') {
    return 'KeyD';
  }
  if (code === 'ShiftRight') {
    return 'ShiftLeft';
  }
  if (code === 'ControlRight') {
    return 'ControlLeft';
  }
  return code;
}

interface WonderlandDevSnapshot {
  phase: GamePhase;
  currentSceneIndex: number;
  currentRoomId: string;
  catchesCount: number;
  connectorId: string | null;
  transitionBusy: boolean;
  connectorMesoCount: number;
  connectorMicroCount: number;
  pendingMesoEventId: string | null;
  pendingMesoRemainingSec: number;
  postPeakLowRemainingSec: number;
  scareHistorySize: number;
  scareSignatureHistorySize: number;
  catchAssistRemainingSec: number;
  pressureLaneBias: 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR' | null;
  pressureLaneBiasRemainingSec: number;
  telegraphMasteryChain: number;
  telegraphMasteryRemainingSec: number;
}

interface WonderlandRenderTextSnapshot {
  phase: GamePhase;
  player: {
    x: number;
    y: number;
    z: number;
  };
  scene: number;
  roomId: string;
  catches: number;
  connectorId: string | null;
  transitionBusy: boolean;
  objectiveStepIndex: number;
  rabbitState: RabbitState;
  rabbitVisible: boolean;
  rabbitReadiness: number;
  rabbitPresenceMode: RabbitPresenceMode;
  rabbitVisualState: string;
  pressureLaneBias: 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR' | null;
  catchAssistRemainingSec: number;
  telegraphMasteryChain: number;
}

interface WonderlandDevBridge {
  advance: () => void;
  forceCapture: () => boolean;
  startNewRun: () => void;
  snapshot: () => WonderlandDevSnapshot;
}

declare global {
  interface Window {
    __wonderDevBridge__?: WonderlandDevBridge;
    render_game_to_text?: () => string;
    advanceTime?: (ms: number) => Promise<void>;
  }
}

const SOCKET_ORDER: Record<string, string[]> = {
  ENTRY_HALL: ['front_exit', 'window', 'center'],
  BASEMENT: ['stairs', 'center', 'tray'],
  LIVING_ROOM: ['living_door', 'desk', 'speaker'],
  BATHROOM: ['bath_door', 'sink', 'sink_drawer'],
  BEDROOM: ['bedroom_door', 'window', 'doorknob'],
  KITCHEN: ['kitchen_door', 'front_exit', 'center'],
  HALLWAY_A: ['north', 'south', 'east', 'west'],
  HALLWAY_B: ['north', 'south', 'east', 'west']
};

const ROOM_COLORS: Record<string, string> = {
  ENTRY_HALL: '#2f2822',
  BASEMENT: '#1f2228',
  LIVING_ROOM: '#29231f',
  BATHROOM: '#1f2b27',
  BEDROOM: '#2e2428',
  KITCHEN: '#2c2d25',
  HALLWAY_A: '#1e2228',
  HALLWAY_B: '#1e2030'
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function vecFromTuple(tuple: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(tuple[0], tuple[1], tuple[2]);
}

let debugNowOverrideSec: number | null = null;

function nowSeconds(): number {
  return debugNowOverrideSec === null ? performance.now() / 1000 : debugNowOverrideSec;
}

function setDebugNowOverride(sec: number): void {
  debugNowOverrideSec = sec;
}

function clearDebugNowOverride(): void {
  debugNowOverrideSec = null;
}

function makeRabbitSilhouetteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Rabbit texture context unavailable.');
  }

  ctx.clearRect(0, 0, 256, 256);
  ctx.translate(128, 132);

  const drawShape = (fill: string): void => {
    ctx.fillStyle = fill;

    ctx.beginPath();
    ctx.arc(0, 16, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, -42, 36, 44, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(-18, -108, 13, 52, -0.12, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(18, -108, 13, 52, 0.12, 0, Math.PI * 2);
    ctx.fill();
  };

  // Crisp silhouette with a single warning outline for readability.
  drawShape('#efe66d');
  ctx.scale(0.94, 0.94);
  drawShape('#090a0b');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeThreatSilhouetteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Threat texture context unavailable.');
  }

  ctx.clearRect(0, 0, 192, 192);
  ctx.translate(96, 96);

  ctx.fillStyle = '#0a0b0d';
  ctx.beginPath();
  ctx.moveTo(0, -72);
  ctx.lineTo(62, -6);
  ctx.lineTo(42, 62);
  ctx.lineTo(-42, 62);
  ctx.lineTo(-62, -6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ff6d3f';
  ctx.beginPath();
  ctx.moveTo(0, -56);
  ctx.lineTo(46, -8);
  ctx.lineTo(28, 44);
  ctx.lineTo(-28, 44);
  ctx.lineTo(-46, -8);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeBrainDoorGlyphTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Brain door glyph texture context unavailable.');
  }

  ctx.clearRect(0, 0, 192, 192);
  ctx.translate(96, 96);

  // Outer warning ring.
  ctx.fillStyle = '#0a0b0d';
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6c63e';
  ctx.beginPath();
  ctx.arc(0, 0, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a0b0d';
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();

  // Simplified brain silhouette.
  ctx.fillStyle = '#f4ca49';
  ctx.beginPath();
  ctx.ellipse(-16, 2, 20, 24, -0.15, 0, Math.PI * 2);
  ctx.ellipse(14, 2, 22, 25, 0.12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#121315';
  ctx.beginPath();
  ctx.arc(-4, 18, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(10, 18, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#121315';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-30, -8);
  ctx.quadraticCurveTo(-15, -20, 0, -6);
  ctx.quadraticCurveTo(16, -20, 30, -8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-28, 6);
  ctx.quadraticCurveTo(-12, -2, 0, 8);
  ctx.quadraticCurveTo(14, -2, 28, 6);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export class WonderlandGame {
  private readonly ui: UiRefs;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(tuning.presentation.fovBase, 1, 0.1, 100);
  private readonly controls: PointerLockControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly graph = new HouseGraph(graphTemplate);

  private roomGroup = new THREE.Group();
  private propsGroup = new THREE.Group();
  private doorsGroup = new THREE.Group();
  private threatGroup = new THREE.Group();

  private ambientLight = new THREE.AmbientLight('#ffffff', 0.35);
  private pointLight = new THREE.PointLight('#ffd8b2', 0.8, 24);

  private rabbitMesh: THREE.Mesh;
  private readonly rabbitMaterial: THREE.MeshBasicMaterial;
  private rabbitVisible = false;
  private rabbitState: RabbitState = 'HIDDEN';
  private rabbitCooldownSec = 0;
  private rabbitStareSec = 0;
  private rabbitMode: RabbitPresenceMode = 'HIDDEN';
  private rabbitMenaceReadiness = 0;
  private rabbitLastTeleportAt = 0;
  private rabbitLastSpawnIndex = -1;
  private rabbitTeleportWindowUntilSec = -100;
  private rabbitVanishBurstUntilSec = -100;
  private rabbitVisualTextureKey: string | null = null;
  private rabbitVisualProfileAnimationMs = 0;
  private catchesInCurrentScene = 0;
  private catchAssistUntilSec = -100;

  private readonly audio = new AudioDirector('/audio/Wonderland.wav', 0.24);
  private audioMuted = false;
  private readonly beatRunner = new BeatCommandRunner(() => nowSeconds(), (command) =>
    this.executeBeatCommand(command)
  );
  private readonly roomVisualFactory = new RoomVisualFactory();
  private readonly rabbitVisualFactory = new RabbitVisualFactory();
  private readonly rabbitFallbackTexture = makeRabbitSilhouetteTexture();
  private readonly visualDirector: VisualDirector;
  private readonly threatTexture = makeThreatSilhouetteTexture();
  private readonly brainDoorGlyphTexture = makeBrainDoorGlyphTexture();
  private threatVisualPool: ThreatVisualSlot[] = [];
  private freeThreatVisualSlots: ThreatVisualSlot[] = [];
  private phantomEchoVisualPool: PhantomEchoVisualSlot[] = [];
  private freePhantomEchoVisualSlots: PhantomEchoVisualSlot[] = [];
  private rng = new SeededRng(Math.floor(Date.now() % 2_147_483_647));
  private dialogue = new DialogueSystem(dialogueData, this.rng);

  private phase: GamePhase = 'MENU';
  private currentSceneIndex = 1;
  private currentScene!: SceneDef;
  private currentConnector: ConnectorDef | null = null;
  private currentRoomId = 'ENTRY_HALL_01';
  private checkpointRoomId = 'ENTRY_HALL_01';

  private objectiveStepIndex = 0;
  private objectiveTimerSec = 0;
  private holdTimerSec = 0;
  private lastProgressAt = 0;
  private postBrainWindowSec = 0;

  private runSeed = Math.floor(Date.now() % 2_147_483_647);
  private catchesCount = 0;
  private upgrades = new Set<UpgradeId>();
  private lessonsLearned = new Set<string>();
  private banks = new Set<number>();
  private carriedBrainScene: number | null = null;
  private brainSpawnChoice: { roomId: string; socket: string } | null = null;
  private brainState: 'hidden' | 'spawned' | 'carried' | 'banked' = 'hidden';
  private brainMesh: THREE.Mesh | null = null;
  private brainScareStage = 0;
  private brainScareKey: string | null = null;
  private lastBrainScareAt = -100;
  private brainTripUntilSec = -100;
  private brainTripStartedAt = -100;
  private inputLockUntilSec = -100;
  private blackoutUntilSec = -100;

  private tension = tuning.tension.start;
  private baseTensionFloor = tuning.tension.start;
  private catchDecayLockSec = 0;

  private interactables: Interactable[] = [];
  private propsById = new Map<string, THREE.Object3D>();
  private doorGlyphByEdgeId = new Map<string, THREE.Mesh>();
  private lookTarget: Interactable | null = null;
  private transitionBusy = false;

  private inputEnabled = false;
  private keys = new Set<string>();
  private pulseCooldownSec = 0;
  private bombCooldownSec = 0;
  private movedDistanceAccumulator = 0;
  private lookAccumulator = 0;
  private lastForward = new THREE.Vector3(0, 0, -1);
  private stillnessSec = 0;
  private stillnessDecayAppliedSec = 0;
  private sprintingSec = 0;
  private panicLookSec = 0;
  private phoneOpenSec = 0;
  private doorFixatedSec = 0;
  private moveForwardIntent = 0;

  private previousPhaseBeforeCapture: GamePhase = 'SCENE';
  private captureRecoveryTimer = 0;

  private transitionHistory: Array<{ edgeId: string; from: string; to: string; at: number }> = [];
  private activePrediction: ActivePrediction | null = null;

  private scareHistory: string[] = [];
  private scareSignatureHistory: string[] = [];
  private scareLastFiredAt = new Map<string, number>();
  private activeFloorMutator: FloorMutatorDef | null = null;
  private lastMutatorAnnounced: string | null = null;
  private threats: PressureThreat[] = [];
  private phantomEchoes: PhantomEcho[] = [];
  private queuedThreatSpawn: QueuedThreatSpawn | null = null;
  private lastThreatSpawnAt = -100;
  private focusStreak = 0;
  private lastThreatClearAt = -100;
  private focusDecayAccumulator = 0;
  private threatIntentDirection: ThreatIntentDirection | null = null;
  private adrenalineSec = 0;
  private overdriveCharge = 0;
  private overdriveSec = 0;
  private corridorPressureSec = 0;
  private corridorFlowSec = 0;
  private connectorTraverseChain = 0;
  private lastConnectorTraverseAt = -100;
  private lastBacktrackPenaltyAt = -100;
  private executionWindowSec = 0;
  private executionChain = 0;
  private executionChainExpiresAt = -100;
  private pressureLaneBias: ThreatIntentDirection | null = null;
  private pressureLaneBiasUntil = -100;
  private lastLaneShiftAt = -100;
  private gauntletShotsRemaining = 0;
  private gauntletNextAt = -100;
  private gauntletLane: ThreatIntentDirection | null = null;
  private lastGauntletAt = -100;
  private huntClockSec = 0;
  private huntSignalUntilSec = -100;
  private lastHuntSpikeAt = -100;
  private retreatDebtSec = 0;
  private retreatSignalUntilSec = -100;
  private lastRetreatSpikeAt = -100;
  private panicFunnelSec = 0;
  private panicFunnelSignalUntilSec = -100;
  private lastPanicFunnelAt = -100;
  private surgeSec = 0;
  private surgeSignalUntilSec = -100;
  private lastSurgeAt = -100;
  private noiseDebtSec = 0;
  private noiseSignalUntilSec = -100;
  private lastNoiseSpikeAt = -100;
  private dreadWindowSec = 0;
  private lastDreadWindowAt = -100;
  private telegraphReadSec = 0;
  private telegraphPanicSec = 0;
  private telegraphCueUntilSec = -100;
  private telegraphTickUntilSec = -100;
  private telegraphFinaleUntilSec = -100;
  private telegraphReadPulseUntilSec = -100;
  private telegraphStartedAt = -100;
  private telegraphReadConfirmed = false;
  private telegraphCommitSec = 0;
  private telegraphCommitApplied = false;
  private telegraphFinaleRewarded = false;
  private telegraphFinalePenalized = false;
  private telegraphMasteryChain = 0;
  private telegraphMasteryUntilSec = -100;
  private lastTelegraphCrushAt = -100;
  private lastSnapReadAt = -100;
  private lastTelegraphMasteryAt = -100;
  private lastTelegraphTickAt = -100;
  private lastRabbitFeintAt = -100;
  private lastRabbitLaneCutAt = -100;
  private lastStallWarningAt = -100;
  private lastExecutionSlipAt = -100;
  private reticleKickUntilSec = 0;
  private reticleKickMode: 'pulse' | 'bomb' | null = null;
  private stillnessProtocolActive = false;
  private lastMesoAt = -100;
  private lastMicroAt = -100;
  private postPeakLowUntilSec = -100;
  private lastSilenceDropAt = -100;
  private pendingMesoEventId: string | null = null;
  private pendingMesoFireAt = -100;
  private loadSettleUntilSec = -100;
  private connectorMesoCount = 0;
  private connectorMicroCount = 0;
  private connectorStartedAt = 0;
  private lastGuideCueAt = -100;
  private guideCueHistorySec: number[] = [];
  private pendingAssistGuideCue = false;
  private lastDecisionHintAt = -100;
  private lightPulseUntilSec = 0;
  private lightPulseStrength = 1;

  private microReflectionLagUntilSec = -100;
  private microFootstepEchoUntilSec = -100;
  private displacedProp:
    | {
        mesh: THREE.Object3D;
        originalPosition: THREE.Vector3;
        untilSec: number;
      }
    | null = null;
  private scene2SequenceActive = false;
  private scene2SequencePulses = 0;
  private scene2SequenceNextPulseAt = -100;
  private scene8SilenceUntilSec = -100;
  private scene9RampActive = false;
  private scene9RampPulseCount = 0;
  private scene9RampNextAt = -100;
  private scene10BangingActive = false;
  private scene10BangingPulseCount = 0;
  private scene10BangingNextAt = -100;
  private scene10FlashNextAt = -100;
  private scene10RabbitFlashUntilSec = -100;
  private scene10RabbitFlashPropId: 'window' | 'doorknob' = 'doorknob';
  private scene11ChairMeshes: THREE.Mesh[] = [];
  private scene11ChairSetpieceActive = false;
  private scene11ChairSpawnCount = 0;
  private scene11ChairNextAt = -100;
  private scene11ChairLookBurstAt = -100;
  private exitAnchorFocusSec = 0;
  private returnedViaExitAnchor = false;
  private comfortModeEnabled = false;

  private debugEnabled = false;
  private animationHandle = 0;
  private lastFrameAt = performance.now();
  private debugNowSec: number | null = null;
  private advanceStepDepth = 0;
  private advanceStepSuppressUntil = 0;
  private systems: RuntimeSystem[] = [];
  private animatedProps: Array<{ mesh: THREE.Object3D; spinSpeed: number }> = [];
  private transientTimers = new Set<number>();
  private destroyed = false;
  private devBridge: WonderlandDevBridge | null = null;
  private devRenderToTextHook: (() => string) | null = null;
  private devAdvanceTimeHook: ((ms: number) => Promise<void>) | null = null;

  constructor(root: HTMLElement) {
    this.ui = this.buildUi(root);
    this.audioMuted = readAudioMuteFlag();
    this.audio.setMuted(this.audioMuted);
    this.visualDirector = new VisualDirector(
      {
        root: this.ui.root,
        overlayEvent: this.ui.overlayEvent,
        proofBlock: this.ui.proofBlock,
        proofLabel: this.ui.proofLabel,
        proofValue: this.ui.proofValue,
        echoLayer: this.ui.echoLayer,
        recursionLayer: this.ui.recursionLayer
      },
      visualPolicyById
    );
    this.ui.root.classList.toggle('hud-minimal', tuning.presentation.hudMinimal);

    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(
      Math.floor(window.innerWidth * tuning.presentation.pixelScale),
      Math.floor(window.innerHeight * tuning.presentation.pixelScale),
      false
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.imageRendering = 'pixelated';
    root.appendChild(this.renderer.domElement);

    this.controls = new PointerLockControls(this.camera, this.renderer.domElement);

    this.scene.background = new THREE.Color('#090a0b');
    this.scene.fog = new THREE.Fog('#090a0b', 6, 24);

    this.camera.position.set(0, PLAYER_HEIGHT, 0);

    this.roomGroup.name = 'room';
    this.propsGroup.name = 'props';
    this.doorsGroup.name = 'doors';
    this.threatGroup.name = 'threats';
    this.scene.add(this.roomGroup);
    this.scene.add(this.propsGroup);
    this.scene.add(this.doorsGroup);
    this.scene.add(this.threatGroup);
    this.initializeThreatVisualPools();

    this.scene.add(this.ambientLight);
    this.pointLight.position.set(0, 2.4, 0);
    this.scene.add(this.pointLight);

    const rabbitGeometry = new THREE.PlaneGeometry(1.4, 2.2);
    const rabbitMaterial = new THREE.MeshBasicMaterial({
      map: this.rabbitFallbackTexture,
      transparent: true,
      alphaTest: 0.4
    });
    this.rabbitMaterial = rabbitMaterial;
    this.rabbitMesh = new THREE.Mesh(rabbitGeometry, rabbitMaterial);
    this.rabbitMesh.visible = false;
    this.rabbitMesh.position.set(100, 100, 100);
    this.rabbitMesh.renderOrder = 12;
    this.scene.add(this.rabbitMesh);

    this.bindInput();
    this.initializeSystems();
    this.installDevBridge();

    const save = loadRun();
    this.showMenu(save !== null);

    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    this.animationHandle = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    cancelAnimationFrame(this.animationHandle);
    this.debugNowSec = null;
    clearDebugNowOverride();
    this.uninstallDevBridge();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('contextmenu', this.onContextMenu);
    this.controls.removeEventListener('unlock', this.onControlsUnlock);
    this.controls.removeEventListener('lock', this.onControlsLock);
    if (this.controls.isLocked) {
      this.controls.unlock();
    }
    this.controls.dispose();
    this.clearTransientTimeouts();
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.visualDirector.clearCue();
    this.clearBrainMesh();
    this.clearGroup(this.roomGroup);
    this.clearGroup(this.propsGroup);
    this.clearGroup(this.doorsGroup);
    this.propsById.clear();
    this.doorGlyphByEdgeId.clear();
    this.interactables = [];
    this.lookTarget = null;
    this.clearThreats();
    this.disposeThreatVisualPools();
    this.clearGroup(this.threatGroup);
    this.scene.remove(this.rabbitMesh);
    this.rabbitMesh.geometry.dispose();
    this.rabbitMaterial.map?.dispose();
    this.rabbitMaterial.dispose();
    this.brainDoorGlyphTexture.dispose();
    this.threatTexture.dispose();
    this.rabbitVisualFactory.dispose();
    this.roomVisualFactory.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.ui.root.remove();
    this.systems = [];
  }

  private scheduleTransientTimeout(callback: () => void, delayMs: number): number {
    const timerId = window.setTimeout(() => {
      this.transientTimers.delete(timerId);
      callback();
    }, delayMs);
    this.transientTimers.add(timerId);
    return timerId;
  }

  private clearTransientTimeouts(): void {
    for (const timerId of this.transientTimers) {
      window.clearTimeout(timerId);
    }
    this.transientTimers.clear();
  }

  private openRabbitTeleportWindow(event: RabbitOcclusionEvent): void {
    this.rabbitTeleportWindowUntilSec = openTeleportWindow(
      nowSeconds(),
      event,
      this.rabbitTeleportWindowUntilSec
    );
  }

  private resetBehaviorTelemetry(): void {
    this.stillnessSec = 0;
    this.stillnessDecayAppliedSec = 0;
    this.sprintingSec = 0;
    this.panicLookSec = 0;
    this.phoneOpenSec = 0;
    this.doorFixatedSec = 0;
    this.rabbitStareSec = 0;
  }

  private resetPredictionTelemetry(): void {
    this.transitionHistory = [];
    this.activePrediction = null;
  }

  private resetScareTelemetry(): void {
    this.scareHistory = [];
    this.scareSignatureHistory = [];
    this.scareLastFiredAt.clear();
    this.lastMesoAt = -100;
    this.lastMicroAt = -100;
  }

  private recentScareRoles(maxEvents = 6): ScareEncounterRole[] {
    const recentEvents = this.scareHistory.slice(-maxEvents);
    const roles: ScareEncounterRole[] = [];
    for (const eventId of recentEvents) {
      const role = SCARE_ROLE_BY_EVENT_ID.get(eventId);
      if (role) {
        roles.push(role);
      }
    }
    return roles;
  }

  private initializeThreatVisualPools(): void {
    for (let index = 0; index < THREAT_VISUAL_POOL_SIZE; index += 1) {
      const slot = this.createThreatVisualSlot();
      this.threatVisualPool.push(slot);
      this.freeThreatVisualSlots.push(slot);
    }
    for (let index = 0; index < PHANTOM_ECHO_VISUAL_POOL_SIZE; index += 1) {
      const slot = this.createPhantomEchoVisualSlot();
      this.phantomEchoVisualPool.push(slot);
      this.freePhantomEchoVisualSlots.push(slot);
    }
  }

  private createThreatVisualSlot(): ThreatVisualSlot {
    const auraGeometry = new THREE.PlaneGeometry(1.44, 2.02);
    const auraMaterial = new THREE.MeshBasicMaterial({
      map: this.threatTexture,
      transparent: true,
      alphaTest: 0.14,
      depthWrite: false,
      opacity: 0.28,
      color: '#ffc090',
      blending: THREE.AdditiveBlending
    });
    const auraMesh = new THREE.Mesh(auraGeometry, auraMaterial);
    auraMesh.renderOrder = 9;
    auraMesh.visible = false;
    auraMesh.position.y = -100;
    this.threatGroup.add(auraMesh);

    const geometry = new THREE.PlaneGeometry(1.2, 1.7);
    const material = new THREE.MeshBasicMaterial({
      map: this.threatTexture,
      transparent: true,
      alphaTest: 0.38,
      depthWrite: false,
      opacity: 0.92
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 10;
    mesh.visible = false;
    mesh.position.y = -100;
    this.threatGroup.add(mesh);

    return {
      mesh,
      auraMesh,
      inUse: false
    };
  }

  private createPhantomEchoVisualSlot(): PhantomEchoVisualSlot {
    const geometry = new THREE.PlaneGeometry(1.1, 1.62);
    const material = new THREE.MeshBasicMaterial({
      map: this.threatTexture,
      transparent: true,
      alphaTest: 0.22,
      depthWrite: false,
      opacity: 0.4,
      color: '#f09d70'
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 7;
    mesh.visible = false;
    mesh.position.y = -100;
    this.threatGroup.add(mesh);

    return {
      mesh,
      inUse: false
    };
  }

  private acquireThreatVisualSlot(): ThreatVisualSlot {
    if (this.freeThreatVisualSlots.length === 0) {
      const slot = this.createThreatVisualSlot();
      this.threatVisualPool.push(slot);
      this.freeThreatVisualSlots.push(slot);
    }
    const slot = this.freeThreatVisualSlots.pop();
    if (!slot) {
      throw new Error('Threat visual slot allocation failed.');
    }
    slot.inUse = true;
    slot.mesh.visible = true;
    slot.auraMesh.visible = true;
    return slot;
  }

  private acquirePhantomEchoVisualSlot(): PhantomEchoVisualSlot {
    if (this.freePhantomEchoVisualSlots.length === 0) {
      const slot = this.createPhantomEchoVisualSlot();
      this.phantomEchoVisualPool.push(slot);
      this.freePhantomEchoVisualSlots.push(slot);
    }
    const slot = this.freePhantomEchoVisualSlots.pop();
    if (!slot) {
      throw new Error('Phantom echo visual slot allocation failed.');
    }
    slot.inUse = true;
    slot.mesh.visible = true;
    return slot;
  }

  private releaseThreatVisualSlot(slot: ThreatVisualSlot): void {
    if (!slot.inUse) {
      return;
    }
    slot.inUse = false;
    slot.mesh.visible = false;
    slot.auraMesh.visible = false;
    slot.mesh.position.y = -100;
    slot.auraMesh.position.y = -100;

    const meshMaterial = slot.mesh.material as THREE.MeshBasicMaterial;
    meshMaterial.opacity = 0.92;
    meshMaterial.color.set('#ff6d3f');
    const auraMaterial = slot.auraMesh.material as THREE.MeshBasicMaterial;
    auraMaterial.opacity = 0.28;
    auraMaterial.color.set('#ffc090');

    this.freeThreatVisualSlots.push(slot);
  }

  private releasePhantomEchoVisualSlot(slot: PhantomEchoVisualSlot): void {
    if (!slot.inUse) {
      return;
    }
    slot.inUse = false;
    slot.mesh.visible = false;
    slot.mesh.position.y = -100;

    const material = slot.mesh.material as THREE.MeshBasicMaterial;
    material.opacity = 0.4;
    material.color.set('#f09d70');

    this.freePhantomEchoVisualSlots.push(slot);
  }

  private disposeThreatVisualPools(): void {
    for (const slot of this.threatVisualPool) {
      this.threatGroup.remove(slot.auraMesh);
      this.threatGroup.remove(slot.mesh);
      slot.auraMesh.geometry.dispose();
      slot.mesh.geometry.dispose();
      (slot.auraMesh.material as THREE.Material).dispose();
      (slot.mesh.material as THREE.Material).dispose();
      slot.inUse = false;
    }
    for (const slot of this.phantomEchoVisualPool) {
      this.threatGroup.remove(slot.mesh);
      slot.mesh.geometry.dispose();
      (slot.mesh.material as THREE.Material).dispose();
      slot.inUse = false;
    }
    this.threatVisualPool = [];
    this.freeThreatVisualSlots = [];
    this.phantomEchoVisualPool = [];
    this.freePhantomEchoVisualSlots = [];
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const normalizedCode = normalizeInputCode(event.code);

    if (DEV_HOTKEYS_ENABLED && matchesHotkey(event, 'F1')) {
      this.debugEnabled = !this.debugEnabled;
      return;
    }

    if (event.code === 'Escape') {
      this.inputEnabled = false;
      this.controls.unlock();
      if (this.phase !== 'MENU') {
        this.showPauseMenu();
      }
      return;
    }

    if (DEV_HOTKEYS_ENABLED && matchesHotkey(event, 'F2') && this.phase !== 'MENU') {
      this.teleportToCurrentAnchor();
      return;
    }

    if (DEV_HOTKEYS_ENABLED && matchesHotkey(event, 'F3') && this.phase !== 'MENU' && this.phase !== 'WIN') {
      this.devAdvance();
      return;
    }

    if (DEV_HOTKEYS_ENABLED && matchesHotkey(event, 'F4') && this.phase === 'SCENE') {
      if (this.brainState !== 'spawned') {
        this.spawnBrain();
      }
      return;
    }

    if (DEV_HOTKEYS_ENABLED && matchesHotkey(event, 'F5')) {
      this.rabbitVisible = !this.rabbitVisible;
      this.rabbitMesh.visible = this.rabbitVisible;
      return;
    }

    if (matchesHotkey(event, 'F6')) {
      this.comfortModeEnabled = !this.comfortModeEnabled;
      this.message(this.comfortModeEnabled ? 'Comfort mode ON' : 'Comfort mode OFF', 1.0);
      return;
    }

    if (matchesHotkey(event, 'KeyM') || matchesHotkey(event, 'F7')) {
      this.toggleAudioMute();
      return;
    }

    if (DEV_HOTKEYS_ENABLED && matchesHotkey(event, 'F9')) {
      // eslint-disable-next-line no-console
      console.log('runState', this.createSaveState());
      return;
    }

    if (this.isInputLocked()) {
      return;
    }

    this.keys.add(normalizedCode);

    if ((normalizedCode === 'KeyQ' || normalizedCode === 'KeyB') && this.inputEnabled && this.phase !== 'MENU') {
      this.useBomb();
    }

    if (normalizedCode === 'KeyE' || normalizedCode === 'Enter') {
      if (this.lookTarget) {
        this.handleInteract(this.lookTarget);
      }
    }

    if (normalizedCode === 'Space') {
      this.usePulse();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const normalizedCode = normalizeInputCode(event.code);
    this.keys.delete(normalizedCode);
  };

  private getAudioMenuLabel(): string {
    return this.audioMuted ? 'Unmute' : 'Mute';
  }

  private setAudioMuted(muted: boolean): void {
    this.audioMuted = muted;
    this.audio.setMuted(muted);
    writeAudioMuteFlag(muted);
    this.message(muted ? 'Sound muted' : 'Sound unmuted', 0.7);
  }

  private toggleAudioMute(): void {
    this.setAudioMuted(!this.audioMuted);
  }

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (this.phase === 'MENU') {
      return;
    }
    if (!this.controls.isLocked) {
      this.tryLockControls();
      this.inputEnabled = true;
      this.audio.arm();
      this.audio.restartBackgroundTrack();
      return;
    }

    if (this.inputEnabled && !this.isInputLocked() && event.button === 0) {
      this.usePulse();
    } else if (this.inputEnabled && !this.isInputLocked() && event.button === 2) {
      this.useBomb();
    }
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (this.controls.isLocked) {
      event.preventDefault();
    }
  };

  private readonly onControlsUnlock = (): void => {
    this.inputEnabled = false;
  };

  private readonly onControlsLock = (): void => {
    this.inputEnabled = true;
    this.hideMenu();
    this.audio.arm();
    this.audio.restartBackgroundTrack();
  };

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    this.controls.addEventListener('unlock', this.onControlsUnlock);
    this.controls.addEventListener('lock', this.onControlsLock);

    window.addEventListener('contextmenu', this.onContextMenu);
  }

  private createDevSnapshot(): WonderlandDevSnapshot {
    const now = nowSeconds();
    return {
      phase: this.phase,
      currentSceneIndex: this.currentSceneIndex,
      currentRoomId: this.currentRoomId,
      catchesCount: this.catchesCount,
      connectorId: this.currentConnector?.connectorId ?? null,
      transitionBusy: this.transitionBusy,
      connectorMesoCount: this.connectorMesoCount,
      connectorMicroCount: this.connectorMicroCount,
      pendingMesoEventId: this.pendingMesoEventId,
      pendingMesoRemainingSec: Math.max(0, this.pendingMesoFireAt - now),
      postPeakLowRemainingSec: Math.max(0, this.postPeakLowUntilSec - now),
      scareHistorySize: this.scareHistory.length,
      scareSignatureHistorySize: this.scareSignatureHistory.length,
      catchAssistRemainingSec: Math.max(0, this.catchAssistUntilSec - now),
      pressureLaneBias: this.pressureLaneBias,
      pressureLaneBiasRemainingSec: Math.max(0, this.pressureLaneBiasUntil - now),
      telegraphMasteryChain: this.telegraphMasteryChain,
      telegraphMasteryRemainingSec: Math.max(0, this.telegraphMasteryUntilSec - now)
    };
  }

  private createRenderTextSnapshot(): WonderlandRenderTextSnapshot {
    const snapshot = this.createDevSnapshot();
    const rabbitVisual = getRabbitVisualProfile(this.rabbitState, this.rabbitMode);
    return {
      phase: snapshot.phase,
      player: {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z
      },
      scene: snapshot.currentSceneIndex,
      roomId: snapshot.currentRoomId,
      catches: snapshot.catchesCount,
      connectorId: snapshot.connectorId,
      transitionBusy: snapshot.transitionBusy,
      objectiveStepIndex: this.objectiveStepIndex,
      rabbitState: this.rabbitState,
      rabbitVisible: this.rabbitVisible,
      rabbitReadiness: this.rabbitMenaceReadiness,
      rabbitPresenceMode: this.rabbitMode,
      rabbitVisualState: rabbitVisual?.visualAssetId ?? `${this.rabbitState}|${this.rabbitMode}`,
      pressureLaneBias: snapshot.pressureLaneBias,
      catchAssistRemainingSec: snapshot.catchAssistRemainingSec,
      telegraphMasteryChain: snapshot.telegraphMasteryChain
    };
  }

  private renderGameToText(): string {
    return JSON.stringify(this.createRenderTextSnapshot());
  }

  private advanceTime(ms: number): Promise<void> {
    if (this.destroyed || !Number.isFinite(ms) || ms <= 0) {
      return Promise.resolve();
    }

    const msPerFrame = 1000 / 60;
    const safeMs = Math.max(0, ms);
    const fullFrames = Math.floor(safeMs / msPerFrame);
    const remainderMs = safeMs - fullFrames * msPerFrame;
    const simulatedStepSec = 1 / 60;
    const remainderSec = remainderMs / 1000;
    const startedDepth = this.advanceStepDepth;

    if (this.phase === 'MENU') {
      return Promise.resolve();
    }

    this.advanceStepDepth += 1;
    if (this.debugNowSec === null) {
      this.debugNowSec = nowSeconds();
    }

    try {
      for (let i = 0; i < fullFrames; i += 1) {
        if (this.phase === 'WIN' || this.destroyed) {
          break;
        }
        this.debugNowSec += simulatedStepSec;
        setDebugNowOverride(this.debugNowSec);
        this.update(simulatedStepSec);
      }

      if (remainderSec > 0 && this.phase !== 'WIN' && !this.destroyed) {
        this.debugNowSec += remainderSec;
        setDebugNowOverride(this.debugNowSec);
        this.update(remainderSec);
      }
    } finally {
      this.advanceStepDepth = Math.max(0, startedDepth);
      this.advanceStepSuppressUntil = performance.now() + 80;
    }

    this.renderer.render(this.scene, this.camera);
    this.lastFrameAt = performance.now();
    return Promise.resolve();
  }

  private devAdvance(): void {
    if (this.phase === 'MENU' || this.phase === 'WIN') {
      return;
    }
    if (this.phase === 'SCENE') {
      this.forceSceneExit();
      void this.handleSceneExit();
      return;
    }
    if (this.phase === 'CONNECTOR') {
      this.forceConnectorAdvance();
    }
  }

  private installDevBridge(): void {
    if (!DEV_HOTKEYS_ENABLED) {
      return;
    }
    const renderGameToText = () => this.renderGameToText();
    const advanceTime = (ms: number) => this.advanceTime(ms);
    this.devBridge = {
      advance: () => this.devAdvance(),
      forceCapture: () => {
        if (this.phase === 'MENU' || this.phase === 'WIN' || this.phase === 'PRESSURE') {
          return false;
        }
        this.triggerCapture();
        return true;
      },
      startNewRun: () => this.startNewRun(),
      snapshot: () => this.createDevSnapshot()
    };
    this.devRenderToTextHook = renderGameToText;
    this.devAdvanceTimeHook = advanceTime;
    window.__wonderDevBridge__ = this.devBridge;
    window.render_game_to_text = renderGameToText;
    window.advanceTime = advanceTime;
  }

  private uninstallDevBridge(): void {
    if (!DEV_HOTKEYS_ENABLED) {
      return;
    }
    if (window.__wonderDevBridge__ === this.devBridge) {
      delete window.__wonderDevBridge__;
    }
    if (window.render_game_to_text === this.devRenderToTextHook) {
      delete window.render_game_to_text;
    }
    if (window.advanceTime === this.devAdvanceTimeHook) {
      delete window.advanceTime;
    }
    this.devRenderToTextHook = null;
    this.devAdvanceTimeHook = null;
    this.devBridge = null;
  }

  private tryLockControls(): void {
    try {
      this.controls.lock();
    } catch {
      // Pointer lock can throw in unfocused browser tabs (not fatal for runtime).
    }
  }

  private readonly handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    const renderScale = tuning.presentation.pixelScale;
    this.renderer.setSize(
      Math.max(320, Math.floor(window.innerWidth * renderScale)),
      Math.max(180, Math.floor(window.innerHeight * renderScale)),
      false
    );
  };

  private readonly frame = (timestamp: number): void => {
    const isAdvanceStepFrame = this.advanceStepDepth > 0 || this.advanceStepSuppressUntil > performance.now();
    if (this.destroyed) {
      return;
    }
    if (!isAdvanceStepFrame) {
      clearDebugNowOverride();
    }
    const dt = Math.min(0.033, (timestamp - this.lastFrameAt) / 1000);
    this.lastFrameAt = timestamp;

    if (this.phase !== 'MENU' && !isAdvanceStepFrame) {
      this.update(dt);
    }

    this.renderer.render(this.scene, this.camera);
    if (!this.destroyed) {
      this.animationHandle = requestAnimationFrame(this.frame);
    }
  };

  private initializeSystems(): void {
    this.systems = [
      {
        id: 'PlayerSystem',
        run: (dt) => {
          if (this.inputEnabled && !this.transitionBusy && !this.isInputLocked()) {
            this.updateMovement(dt);
            this.updateLookTarget();
            this.tryAutoCollectLookedBrain();
          }
        }
      },
      {
        id: 'SceneDirectorSystem',
        run: (dt) => this.updateObjective(dt)
      },
      {
        id: 'BrainPressureSystem',
        run: () => this.updateBrainPressure()
      },
      {
        id: 'FlowPressureSystem',
        run: (dt) => this.updateDreadWindow(dt)
      },
      {
        id: 'RabbitSystem',
        run: (dt) => this.updateRabbit(dt)
      },
      {
        id: 'ThreatSystem',
        run: (dt) => this.updateThreats(dt)
      },
      {
        id: 'TensionSystem',
        run: (dt) => this.updateTension(dt)
      },
      {
        id: 'ScareDirectorSystem',
        run: (dt) => {
          if (this.phase === 'CONNECTOR') {
            this.updateScareDirector(dt);
          }
        }
      },
      {
        id: 'LightingSystem',
        run: () => this.updateLighting()
      },
      {
        id: 'AmbientPropSystem',
        run: (dt) => this.updateAmbientProps(dt)
      },
      {
        id: 'AudioDirectorSystem',
        run: () =>
          this.audio.update(
            this.tension,
            this.rabbitState === 'CHASE',
            clamp01(this.corridorPressureSec / 4.5),
            clamp01(this.adrenalineSec / 3.2),
            clamp01(this.connectorTraverseChain / 6),
            this.overdriveNormalized(),
            clamp01(this.telegraphPanicSec / 1.25),
            clamp01(this.telegraphCommitSec / 0.45)
          )
      }
    ];
  }

  private runSystemPipeline(dt: number): void {
    for (const system of this.systems) {
      system.run(dt);
    }
  }

  private update(dt: number): void {
    this.updateLookAccumulator(dt);
    this.beatRunner.update();
    this.updateBrainTripVisuals();
    this.updateBeatBlackoutVisuals();
    this.updateMicroEventEffects();
    if (this.inputLockUntilSec > 0 && nowSeconds() >= this.inputLockUntilSec) {
      this.inputLockUntilSec = -100;
    }
    this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - dt);
    this.bombCooldownSec = Math.max(0, this.bombCooldownSec - dt);
    this.adrenalineSec = Math.max(0, this.adrenalineSec - dt);
    this.executionWindowSec = Math.max(0, this.executionWindowSec - dt);
    if (this.executionChain > 0 && nowSeconds() > this.executionChainExpiresAt) {
      this.executionChain = 0;
      this.executionChainExpiresAt = -100;
    }
    this.updateOverdrive(dt);
    if (nowSeconds() >= this.retreatSignalUntilSec) {
      this.retreatSignalUntilSec = -100;
    }
    if (nowSeconds() >= this.panicFunnelSignalUntilSec) {
      this.panicFunnelSignalUntilSec = -100;
    }
    if (nowSeconds() >= this.surgeSignalUntilSec) {
      this.surgeSignalUntilSec = -100;
    }
    if (nowSeconds() >= this.noiseSignalUntilSec) {
      this.noiseSignalUntilSec = -100;
    }
    if (nowSeconds() >= this.telegraphCueUntilSec) {
      this.telegraphCueUntilSec = -100;
    }
    if (nowSeconds() >= this.telegraphTickUntilSec) {
      this.telegraphTickUntilSec = -100;
    }
    if (nowSeconds() >= this.telegraphFinaleUntilSec) {
      this.telegraphFinaleUntilSec = -100;
    }
    if (nowSeconds() >= this.telegraphReadPulseUntilSec) {
      this.telegraphReadPulseUntilSec = -100;
    }
    if (nowSeconds() >= this.telegraphMasteryUntilSec) {
      this.telegraphMasteryChain = 0;
      this.telegraphMasteryUntilSec = -100;
      this.lastTelegraphMasteryAt = -100;
    }
    if (nowSeconds() >= this.reticleKickUntilSec) {
      this.reticleKickMode = null;
    }

    if (this.captureRecoveryTimer > 0) {
      this.captureRecoveryTimer -= dt;
      if (this.captureRecoveryTimer <= 0) {
        this.finishCaptureRelocation();
      }
      this.renderUi();
      return;
    }

    if (this.rabbitCooldownSec > 0) {
      this.rabbitCooldownSec -= dt;
      if (this.rabbitCooldownSec < 0) {
        this.rabbitCooldownSec = 0;
      }
    }

    if (this.postBrainWindowSec > 0) {
      this.postBrainWindowSec -= dt;
    }

    if (this.catchDecayLockSec > 0) {
      this.catchDecayLockSec -= dt;
    }

    this.runSystemPipeline(dt);
    this.updateBrainDoorGlyphs();
    this.updateExitAnchorFocus(dt);
    this.updateSceneSetpieces(dt);
    this.visualDirector.update(dt, this.tension);

    this.renderUi();
  }

  private updateMovement(dt: number): void {
    const moveForward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const moveRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    this.moveForwardIntent = moveForward;
    const hasMovementInput = moveForward !== 0 || moveRight !== 0;
    const isConnectorPhase = this.phase === 'CONNECTOR';

    const isCrouching = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    const isRunning = this.keys.has('ShiftLeft') && !isCrouching && hasMovementInput;

    const adrenalineMove = this.movementAdrenalineMultiplier();
    const overdriveMove = this.movementOverdriveMultiplier();
    const executionMove = this.executionMoveMultiplier();
    const flowMove = this.forwardFlowMultiplier();
    const stallSlow = 1 / this.stallPressureMultiplier();
    const funnelMove =
      isConnectorPhase && this.panicFunnelSec > 0
        ? moveForward > 0
          ? 1.08
          : 0.9
        : 1;
    const surgeMove =
      isConnectorPhase && this.surgeSec > 0
        ? moveForward > 0
          ? 1.06
          : 0.92
        : 1;
    const speed =
      (isCrouching ? 1.65 : isRunning ? 4.95 : 3.25) *
      adrenalineMove *
      overdriveMove *
      executionMove *
      flowMove *
      funnelMove *
      surgeMove *
      stallSlow;
    const frameSpeed = speed * dt;
    const connectorStrafeScale = THREE.MathUtils.lerp(
      0.42,
      0.72,
      clamp01(clamp01(this.corridorFlowSec / 5) * 0.56 + this.executionTempoNormalized() * 0.44)
    );
    const strafeScale = isConnectorPhase ? connectorStrafeScale * (moveForward > 0 ? 1 : 0.92) : 1;

    if (moveForward !== 0) {
      this.controls.moveForward(moveForward * frameSpeed);
    }
    if (moveRight !== 0) {
      this.controls.moveRight(moveRight * frameSpeed * strafeScale);
    }

    if (isConnectorPhase) {
      const autoForward = tuning.flow.connectorForwardBias * dt;
      if (moveForward <= 0) {
        this.controls.moveForward(autoForward);
      }
      if (moveForward < 0) {
        this.addTension(tuning.flow.backwardTensionPenaltyPerSec * dt);
      }

      const commitGain = this.hasLesson('FORWARD_COMMIT') ? 1.2 : 0.75;
      if (moveForward > 0) {
        this.corridorFlowSec = Math.min(5, this.corridorFlowSec + dt * commitGain);
        this.corridorPressureSec = Math.max(0, this.corridorPressureSec - dt * 0.9);
        const chargeGain =
          tuning.overdrive.baseGainPerSec *
          (1 + clamp01(this.corridorFlowSec / 5) * 0.35 + Math.min(0.24, this.connectorTraverseChain * 0.04));
        this.addOverdriveCharge(chargeGain * dt);
      } else {
        const stallGain = moveForward < 0 ? 1.55 : 1.05;
        this.corridorPressureSec = Math.min(5, this.corridorPressureSec + dt * stallGain);
        this.corridorFlowSec = Math.max(0, this.corridorFlowSec - dt * 1.1);
      }

      const idleSinceTraverse = nowSeconds() - this.lastConnectorTraverseAt;
      if (this.connectorTraverseChain > 0 && idleSinceTraverse > 5.4) {
        this.connectorTraverseChain = Math.max(0, this.connectorTraverseChain - dt * 0.65);
      }

      const pressureScalar = clamp01(this.corridorPressureSec / 4.5);
      if (moveForward < 0) {
        this.retreatDebtSec = Math.min(
          tuning.flow.retreatDebtCap,
          this.retreatDebtSec + dt * (1.15 + pressureScalar * 0.95)
        );
      } else if (moveForward > 0) {
        this.retreatDebtSec = Math.max(0, this.retreatDebtSec - dt * 1.8);
      } else {
        this.retreatDebtSec = Math.max(0, this.retreatDebtSec - dt * 0.72);
      }

      const executionTempo = this.executionTempoNormalized();
      if (this.executionWindowSec > 0.05 || this.executionChain > 0) {
        if (moveForward > 0) {
          // Keep aggressive lines alive a little longer to reward clean commitment.
          this.executionWindowSec = Math.min(3.2, this.executionWindowSec + dt * (0.06 + executionTempo * 0.08));
          this.executionChainExpiresAt = Math.max(this.executionChainExpiresAt, nowSeconds() + 0.55);
        } else {
          const slipScalar = moveForward < 0 ? 1.9 : 1.25;
          this.executionWindowSec = Math.max(
            0,
            this.executionWindowSec - dt * slipScalar * (0.24 + executionTempo * 0.3)
          );
          if (moveForward < 0) {
            this.corridorPressureSec = Math.min(5, this.corridorPressureSec + dt * (0.18 + executionTempo * 0.24));
            this.corridorFlowSec = Math.max(0, this.corridorFlowSec - dt * (0.24 + executionTempo * 0.18));
            const now = nowSeconds();
            if (this.executionWindowSec > 0.12 && now - this.lastExecutionSlipAt > 1.6) {
              this.lastExecutionSlipAt = now;
              this.message('Do not yield.', 0.28);
            }
          }
        }
      }
    }
    if (!isConnectorPhase) {
      this.corridorFlowSec = Math.max(0, this.corridorFlowSec - dt * 1.25);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - dt * 1.5);
      this.connectorTraverseChain = Math.max(0, this.connectorTraverseChain - dt * 1.4);
      this.retreatDebtSec = Math.max(0, this.retreatDebtSec - dt * 2.5);
    }

    const room = getRoom(this.currentRoomId);
    this.clampPlayerInRoom(room);

    if (hasMovementInput) {
      this.movedDistanceAccumulator += frameSpeed;
      this.lastProgressAt = nowSeconds();
    }

    if (isRunning) {
      this.sprintingSec += dt;
    } else {
      this.sprintingSec = Math.max(0, this.sprintingSec - dt * 0.5);
    }

    const cameraTargetY = isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
    this.camera.position.y += (cameraTargetY - this.camera.position.y) * Math.min(1, dt * 14);

    const fovTarget = THREE.MathUtils.lerp(
      tuning.presentation.fovBase,
      tuning.presentation.fovTensionMax,
      clamp01(
        this.tension +
          (isRunning ? 0.15 : 0) +
          (adrenalineMove - 1) * 0.55 +
          (overdriveMove - 1) * 0.46 +
          (executionMove - 1) * 0.5 +
          this.corridorPressureSec * 0.035 -
          this.corridorFlowSec * 0.012
      )
    );
    this.camera.fov += (fovTarget - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    if (!hasMovementInput && this.lookAccumulator < 0.06 && this.rabbitState !== 'CHASE') {
      this.stillnessSec += dt;
      if (this.stillnessSec > tuning.tension.stillnessDelaySec) {
        this.stillnessDecayAppliedSec = Math.min(
          this.stillnessDecayAppliedSec + dt,
          tuning.tension.stillnessMaxSec
        );
      }
    } else {
      this.stillnessSec = 0;
      this.stillnessDecayAppliedSec = 0;
    }

    if (this.lookAccumulator > 0.5) {
      this.panicLookSec += dt;
    } else {
      this.panicLookSec = Math.max(0, this.panicLookSec - dt * 0.4);
    }

    if (this.lookTarget?.kind === 'DOOR' && this.getDistanceToObject(this.lookTarget.mesh) < 2.2) {
      this.doorFixatedSec += dt;
    } else {
      this.doorFixatedSec = Math.max(0, this.doorFixatedSec - dt * 1.5);
    }
    if (this.lookTarget?.id !== 'phone') {
      this.phoneOpenSec = Math.max(0, this.phoneOpenSec - dt * 0.7);
    }

    if (isConnectorPhase) {
      const now = nowSeconds();
      const noProgressSec = now - this.lastProgressAt;
      if (noProgressSec > tuning.flow.decisionHintCadenceSec && now - this.lastDecisionHintAt > tuning.flow.decisionHintCadenceSec) {
        this.message('Forward. Do not stall.', 0.9);
        this.lastDecisionHintAt = now;
      }
    }
  }

  private clampPlayerInRoom(room: RoomDef): void {
    const halfX = room.size[0] * 0.5 - PLAYER_RADIUS;
    const halfZ = room.size[2] * 0.5 - PLAYER_RADIUS;
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -halfX, halfX);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -halfZ, halfZ);
  }

  private updateLookAccumulator(dt: number): void {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const angle = forward.angleTo(this.lastForward);
    this.lookAccumulator = THREE.MathUtils.clamp(angle / Math.max(0.0001, dt), 0, 2);
    this.lastForward.copy(forward);
  }

  private updateLookTarget(): void {
    const center = new THREE.Vector2(0, 0);
    this.raycaster.setFromCamera(center, this.camera);

    const meshes = this.interactables.map((entry) => entry.mesh);
    const intersections = this.raycaster.intersectObjects(meshes, false);
    if (intersections.length === 0) {
      this.lookTarget = null;
      return;
    }

    const hit = intersections[0];
    const target = this.interactables.find((entry) => entry.mesh === hit.object);
    if (!target) {
      this.lookTarget = null;
      return;
    }

    const isExitAnchor = target.kind === 'PROP' && target.id === EXIT_ANCHOR_PROP_ID;
    if (target.kind !== 'BRAIN' && !isExitAnchor && hit.distance > 3.2) {
      this.lookTarget = null;
      return;
    }

    this.lookTarget = target;
  }

  private tryAutoCollectLookedBrain(): void {
    if (
      !this.lookTarget ||
      this.lookTarget.kind !== 'BRAIN' ||
      this.brainState !== 'spawned' ||
      this.captureRecoveryTimer > 0
    ) {
      return;
    }
    this.pickupBrain();
    this.lookTarget = null;
  }

  private updateObjective(dt: number): void {
    if (this.phase !== 'SCENE') {
      return;
    }

    if (!this.currentScene) {
      return;
    }

    if (this.brainState === 'hidden') {
      this.spawnBrain();
    }

    const step = this.getCurrentStep();
    if (!step) {
      return;
    }

    const stepSeconds = this.scaledStepSeconds(step);

    switch (step.type) {
      case 'MOVE_LOOK': {
        const complete = this.movedDistanceAccumulator >= 1.8 && this.lookAccumulator > 0.12;
        if (complete) {
          this.completeStep(step);
        }
        break;
      }
      case 'TIMER': {
        this.objectiveTimerSec += dt;
        if (this.objectiveTimerSec >= stepSeconds) {
          this.completeStep(step);
        }
        break;
      }
      case 'STILLNESS': {
        this.objectiveTimerSec += this.stillnessSec > 0 ? dt : 0;
        if (this.objectiveTimerSec >= stepSeconds) {
          this.completeStep(step);
        }
        break;
      }
      case 'WATCH_PHONE': {
        const lookingPhone = this.lookTarget?.id === 'phone';
        if (lookingPhone) {
          this.phoneOpenSec += dt;
          this.objectiveTimerSec += dt;
        }
        if (this.objectiveTimerSec >= stepSeconds) {
          this.completeStep(step);
        }
        break;
      }
      case 'GAZE':
      case 'LOOK_AT': {
        const target = step.target;
        if (!target) {
          break;
        }
        if (this.lookTarget?.id === target) {
          this.objectiveTimerSec += dt;
          if (this.objectiveTimerSec >= stepSeconds) {
            this.completeStep(step);
          }
        } else {
          this.objectiveTimerSec = Math.max(0, this.objectiveTimerSec - dt * 0.75);
        }
        break;
      }
      case 'MOVE_AWAY': {
        const target = step.target ? this.propsById.get(step.target) : null;
        if (target) {
          const distance = target.getWorldPosition(new THREE.Vector3()).distanceTo(this.camera.position);
          if (distance >= (step.distance ?? 2.5) * tuning.flow.objectiveTimeScale) {
            this.completeStep(step);
          }
        }
        break;
      }
      case 'HOLD_INTERACT': {
        if (this.keys.has('KeyE') && this.lookTarget?.id === step.target) {
          this.holdTimerSec += dt;
          if (this.holdTimerSec >= stepSeconds) {
            this.completeStep(step);
          }
        } else {
          this.holdTimerSec = Math.max(0, this.holdTimerSec - dt * 1.5);
        }
        break;
      }
      case 'CRAWL_RETRIEVE': {
        const crouching = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
        if (crouching && this.lookTarget?.id === step.target && this.keys.has('KeyE')) {
          this.objectiveTimerSec += dt;
        } else {
          this.objectiveTimerSec = Math.max(0, this.objectiveTimerSec - dt);
        }
        if (this.objectiveTimerSec >= stepSeconds) {
          this.completeStep(step);
        }
        break;
      }
      default:
        break;
    }
  }

  private updateSceneSetpieces(dt: number): void {
    if (this.phase !== 'SCENE' || !this.currentScene) {
      return;
    }

    const now = nowSeconds();
    const step = this.getCurrentStep();

    const runningForcedSequence = this.currentSceneIndex === 2 && step?.id === 'survive_sequence';
    if (runningForcedSequence) {
      if (!this.scene2SequenceActive) {
        this.scene2SequenceActive = true;
        this.scene2SequencePulses = 0;
        this.scene2SequenceNextPulseAt = now + 0.35;
      }
      if (now >= this.scene2SequenceNextPulseAt && this.scene2SequencePulses < 3) {
        this.scene2SequencePulses += 1;
        const intensity = THREE.MathUtils.lerp(0.52, 0.9, this.scene2SequencePulses / 3);
        this.triggerScene2ForcedPulse(intensity);
        this.scene2SequenceNextPulseAt = now + THREE.MathUtils.lerp(0.48, 0.85, this.rng.next());
      }
    } else if (this.scene2SequenceActive) {
      this.scene2SequenceActive = false;
      this.scene2SequencePulses = 0;
      this.scene2SequenceNextPulseAt = -100;
    }

    if (this.scene8SilenceUntilSec > 0 && now >= this.scene8SilenceUntilSec) {
      this.scene8SilenceUntilSec = -100;
    }

    this.updateScene9Setpiece(step, now);
    this.updateScene10Setpiece(step, now);

    if (this.currentSceneIndex !== 11) {
      this.resetScene11ChairSetpiece();
      void dt;
      return;
    }

    const carryingFinalBrain = this.carriedBrainScene === 11;
    if (this.objectiveStepIndex >= 1 && !this.scene11ChairSetpieceActive) {
      this.scene11ChairSetpieceActive = true;
      this.scene11ChairSpawnCount = 0;
      this.scene11ChairNextAt = now + 0.65;
      this.scene11ChairLookBurstAt = -100;
      this.spawnScene11ChairBurst(2);
      this.message('Chairs scrape behind you.', 0.95);
      this.audio.playThreatCue('REAR', 0.46);
      this.addTension(0.018);
    }

    if (!this.scene11ChairSetpieceActive) {
      void dt;
      return;
    }

    const maxChairs = 8;
    if (!carryingFinalBrain && this.scene11ChairSpawnCount < maxChairs && now >= this.scene11ChairNextAt) {
      this.spawnScene11ChairBurst(1);
      this.scene11ChairNextAt = now + THREE.MathUtils.lerp(1.6, 2.8, this.rng.next());
    }

    const chairStack = this.propsById.get('chair_stack');
    if (
      chairStack &&
      !carryingFinalBrain &&
      this.scene11ChairSpawnCount < maxChairs &&
      now - this.scene11ChairLookBurstAt > 1.45
    ) {
      const stackPos = chairStack.getWorldPosition(new THREE.Vector3());
      if (this.isLookingTowardPoint([stackPos.x, stackPos.y, stackPos.z], 0.9)) {
        this.scene11ChairLookBurstAt = now;
        this.spawnScene11ChairBurst(1);
        this.addTension(0.012);
        if (this.rng.chance(0.5)) {
          this.message('Stacking.', 0.42);
        }
      }
    }

    if (carryingFinalBrain && this.rabbitCooldownSec <= 0 && this.rabbitState !== 'CAPTURE') {
      this.rabbitState = 'CHASE';
      this.rabbitVisible = true;
      this.rabbitMesh.visible = true;
    }

    void dt;
  }

  private triggerScene2ForcedPulse(intensity: number): void {
    const now = nowSeconds();
    const lockSec = THREE.MathUtils.lerp(0.16, 0.34, intensity);
    const blackoutSec = THREE.MathUtils.lerp(0.12, 0.28, intensity);
    this.inputLockUntilSec = Math.max(this.inputLockUntilSec, now + lockSec);
    this.keys.clear();
    this.blackoutUntilSec = Math.max(this.blackoutUntilSec, now + blackoutSec);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.14 + intensity * 0.36);
    this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.12 + intensity * 0.16);
    this.audio.playPanicTick(0.36 + intensity * 0.3, 'FRONT');
    if (this.rng.chance(0.45)) {
      this.message('Hold.', 0.36);
    }
  }

  private updateScene9Setpiece(step: SceneObjectiveStep | null, now: number): void {
    const active = this.currentSceneIndex === 9 && step?.id === 'endure_ramp';
    if (!active) {
      this.scene9RampActive = false;
      this.scene9RampPulseCount = 0;
      this.scene9RampNextAt = -100;
      return;
    }

    if (!this.scene9RampActive) {
      this.scene9RampActive = true;
      this.scene9RampPulseCount = 0;
      this.scene9RampNextAt = now + 0.42;
    }

    if (now < this.scene9RampNextAt) {
      return;
    }

    this.scene9RampPulseCount = Math.min(8, this.scene9RampPulseCount + 1);
    const progress = clamp01(this.scene9RampPulseCount / 8);
    const intensity = THREE.MathUtils.lerp(0.26, 0.9, progress);

    if (now - this.lastSilenceDropAt > 0.14) {
      this.audio.silenceDrop(Math.round(80 + intensity * 170));
      this.lastSilenceDropAt = now;
    }
    this.audio.playPanicTick(0.3 + intensity * 0.38, 'FRONT');
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.08 + intensity * 0.42);
    this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.08 + intensity * 0.12);
    if (this.scene9RampPulseCount % 3 === 0) {
      this.blackoutUntilSec = Math.max(this.blackoutUntilSec, now + 0.05 + intensity * 0.1);
    }
    if (this.scene9RampPulseCount === 4) {
      this.message('Louder.', 0.32);
    }
    this.addTension(0.004 + intensity * 0.01);

    const nextInterval =
      THREE.MathUtils.lerp(0.86, 0.32, progress) * THREE.MathUtils.lerp(0.88, 1.12, this.rng.next());
    this.scene9RampNextAt = now + nextInterval;
  }

  private updateScene10Setpiece(step: SceneObjectiveStep | null, now: number): void {
    if (this.currentSceneIndex !== 10) {
      if (this.scene10RabbitFlashUntilSec > 0 && this.rabbitState !== 'CHASE') {
        this.rabbitVisible = false;
        this.rabbitMesh.visible = false;
      }
      this.scene10BangingActive = false;
      this.scene10BangingPulseCount = 0;
      this.scene10BangingNextAt = -100;
      this.scene10FlashNextAt = -100;
      this.scene10RabbitFlashUntilSec = -100;
      return;
    }

    const currentStepId = step?.id ?? '';
    if (currentStepId === 'survive_banging') {
      if (!this.scene10BangingActive) {
        this.scene10BangingActive = true;
        this.scene10BangingPulseCount = 0;
        this.scene10BangingNextAt = now + 0.44;
        this.scene10FlashNextAt = now + 0.6;
      }

      if (now >= this.scene10BangingNextAt) {
        this.scene10BangingPulseCount = Math.min(9, this.scene10BangingPulseCount + 1);
        const intensity = clamp01(this.scene10BangingPulseCount / 9);
        this.triggerScene10BangPulse(intensity);
        this.scene10BangingNextAt =
          now + THREE.MathUtils.lerp(0.9, 0.38, intensity) * THREE.MathUtils.lerp(0.85, 1.12, this.rng.next());
      }
    } else {
      this.scene10BangingActive = false;
      this.scene10BangingPulseCount = 0;
      this.scene10BangingNextAt = -100;
    }

    if (currentStepId === 'look_window' && now >= this.scene10FlashNextAt) {
      this.scene10FlashNextAt = now + THREE.MathUtils.lerp(0.62, 1.06, this.rng.next());
      this.triggerScene10RabbitFlash('window', THREE.MathUtils.lerp(0.18, 0.32, this.rng.next()));
      this.audio.playPanicTick(0.46, 'FRONT');
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.22);
      this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.12);
      this.addTension(0.008);
    }

    if (currentStepId === 'align_knob' && now >= this.scene10FlashNextAt) {
      this.scene10FlashNextAt = now + THREE.MathUtils.lerp(0.42, 0.78, this.rng.next());
      this.triggerScene10RabbitFlash('doorknob', THREE.MathUtils.lerp(0.1, 0.2, this.rng.next()));
      this.audio.playPanicTick(0.42, 'REAR');
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.26);
      this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.11);
      this.addTension(0.009);
    }

    if (currentStepId === 'grip_knob' && now >= this.scene10FlashNextAt) {
      this.scene10FlashNextAt = now + THREE.MathUtils.lerp(0.36, 0.74, this.rng.next());
      this.triggerScene10RabbitFlash('doorknob', THREE.MathUtils.lerp(0.1, 0.22, this.rng.next()));
      this.audio.playThreatCue('REAR', 0.36);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.3);
      this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.1);
      if (this.rng.chance(0.45)) {
        this.blackoutUntilSec = Math.max(this.blackoutUntilSec, now + 0.08);
      }
      this.addTension(0.01);
    }

    if (now < this.scene10RabbitFlashUntilSec) {
      this.applyScene10RabbitFlashPose();
    } else if (this.scene10RabbitFlashUntilSec > 0) {
      this.scene10RabbitFlashUntilSec = -100;
      if (this.rabbitState !== 'CHASE') {
        this.rabbitVisible = false;
        this.rabbitMesh.visible = false;
      }
    }
  }

  private triggerScene10BangPulse(intensity: number): void {
    const now = nowSeconds();
    this.audio.playThreatCue('REAR', 0.26 + intensity * 0.32);
    this.audio.playPanicTick(0.32 + intensity * 0.38, 'REAR');
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.08 + intensity * 0.4);
    this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.08 + intensity * 0.12);
    if (intensity > 0.55 && this.rng.chance(0.38)) {
      this.blackoutUntilSec = Math.max(this.blackoutUntilSec, now + 0.06 + intensity * 0.08);
    }
    if (this.rng.chance(0.14 + intensity * 0.3)) {
      this.triggerScene10RabbitFlash('doorknob', THREE.MathUtils.lerp(0.08, 0.16, this.rng.next()));
    }
    this.addTension(0.004 + intensity * 0.008);
  }

  private triggerScene10RabbitFlash(propId: 'window' | 'doorknob', durationSec: number): void {
    this.scene10RabbitFlashPropId = propId;
    this.scene10RabbitFlashUntilSec = Math.max(this.scene10RabbitFlashUntilSec, nowSeconds() + durationSec);
    this.applyScene10RabbitFlashPose();
  }

  private applyScene10RabbitFlashPose(): void {
    const anchor = this.propsById.get(this.scene10RabbitFlashPropId);
    if (!anchor) {
      return;
    }
    const anchorPos = anchor.getWorldPosition(new THREE.Vector3());
    const offsetZ = this.scene10RabbitFlashPropId === 'doorknob' ? -0.34 : 0.26;
    this.rabbitMesh.position.set(anchorPos.x, 1.02, anchorPos.z + offsetZ);
    this.rabbitMesh.scale.set(1, 1, 1);
    this.rabbitVisible = true;
    this.rabbitMesh.visible = true;
  }

  private spawnScene11ChairBurst(count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.spawnScene11Chair();
    }
  }

  private spawnScene11Chair(): void {
    if (this.currentRoomId !== 'KITCHEN_01') {
      return;
    }
    const anchor = this.propsById.get('chair_stack');
    if (!anchor) {
      return;
    }
    const room = getRoom(this.currentRoomId);
    const anchorPos = anchor.getWorldPosition(new THREE.Vector3());
    const angle = this.rng.next() * Math.PI * 2;
    const radius = THREE.MathUtils.lerp(0.9, 2.6, this.rng.next());
    const x = anchorPos.x + Math.cos(angle) * radius;
    const z = anchorPos.z + Math.sin(angle) * radius;
    const halfX = room.size[0] * 0.5 - 0.7;
    const halfZ = room.size[2] * 0.5 - 0.7;
    const clampedX = THREE.MathUtils.clamp(x, -halfX, halfX);
    const clampedZ = THREE.MathUtils.clamp(z, -halfZ, halfZ);

    const chairPos = new THREE.Vector3(clampedX, 0.52, clampedZ);
    if (chairPos.distanceTo(this.camera.position) < 1.35) {
      chairPos.x = THREE.MathUtils.clamp(anchorPos.x + Math.cos(angle + Math.PI * 0.6) * 2.2, -halfX, halfX);
      chairPos.z = THREE.MathUtils.clamp(anchorPos.z + Math.sin(angle + Math.PI * 0.6) * 2.2, -halfZ, halfZ);
    }

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 1.02, 0.58),
      new THREE.MeshStandardMaterial({
        color: '#6f5843',
        roughness: 0.88,
        metalness: 0.04
      })
    );
    mesh.position.copy(chairPos);
    mesh.rotation.y = this.rng.next() * Math.PI * 2;
    this.propsGroup.add(mesh);
    this.scene11ChairMeshes.push(mesh);
    this.scene11ChairSpawnCount += 1;
    this.audio.playPanicTick(0.24 + Math.min(0.4, this.scene11ChairSpawnCount * 0.03), 'REAR');
  }

  private resetScene11ChairSetpiece(): void {
    if (this.scene11ChairMeshes.length > 0) {
      for (const mesh of this.scene11ChairMeshes) {
        this.propsGroup.remove(mesh);
        mesh.geometry.dispose();
        const material = mesh.material as THREE.Material;
        material.dispose();
      }
      this.scene11ChairMeshes = [];
    }
    this.scene11ChairSetpieceActive = false;
    this.scene11ChairSpawnCount = 0;
    this.scene11ChairNextAt = -100;
    this.scene11ChairLookBurstAt = -100;
  }

  private resetSceneSetpieceRuntime(): void {
    this.scene2SequenceActive = false;
    this.scene2SequencePulses = 0;
    this.scene2SequenceNextPulseAt = -100;
    this.scene8SilenceUntilSec = -100;
    this.scene9RampActive = false;
    this.scene9RampPulseCount = 0;
    this.scene9RampNextAt = -100;
    this.scene10BangingActive = false;
    this.scene10BangingPulseCount = 0;
    this.scene10BangingNextAt = -100;
    this.scene10FlashNextAt = -100;
    if (this.scene10RabbitFlashUntilSec > 0 && this.rabbitState !== 'CHASE') {
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }
    this.scene10RabbitFlashUntilSec = -100;
    this.resetScene11ChairSetpiece();
  }

  private completeStep(step: SceneObjectiveStep): void {
    const completedStepId = step.id;
    this.objectiveStepIndex += 1;
    this.objectiveTimerSec = 0;
    this.holdTimerSec = 0;

    if (step.type === 'THROW_PHONE') {
      this.message('Phone thrown. Silence.', 1.6);
      this.audio.silenceDrop(900);
      const now = nowSeconds();
      this.scene8SilenceUntilSec = now + 1.0;
      this.inputLockUntilSec = Math.max(this.inputLockUntilSec, this.scene8SilenceUntilSec);
      this.keys.clear();
      this.blackoutUntilSec = Math.max(this.blackoutUntilSec, now + 0.28);
    }

    if (step.id === 'ui_takeover') {
      this.message('PSILO // PSILO // PSILO', 1.6);
    }

    if (this.currentSceneIndex === 11 && step.id === 'navigate_chairs') {
      this.message('Brain on the stack. Move.', 0.9);
      this.addTension(0.026);
    }

    this.runSceneStepCommands(completedStepId);
    this.lastProgressAt = nowSeconds();
  }

  private getCurrentStep(): SceneObjectiveStep | null {
    const steps = this.currentScene.objective.steps;
    return steps[this.objectiveStepIndex] ?? null;
  }

  private areSceneObjectivesComplete(): boolean {
    return this.objectiveStepIndex >= this.currentScene.objective.steps.length;
  }

  private resetBrainScareProgress(): void {
    this.brainScareStage = 0;
    this.brainScareKey = null;
    this.lastBrainScareAt = -100;
  }

  private brainProximityVisualIntensity(): number {
    if (this.phase !== 'SCENE' || this.brainState !== 'spawned' || !this.brainSpawnChoice) {
      return 0;
    }

    // Marco-polo style fallback: give subtle heat even before entering the brain room.
    if (this.brainSpawnChoice.roomId !== this.currentRoomId || !this.brainMesh) {
      const hops = this.graph.findPath(this.currentRoomId, this.brainSpawnChoice.roomId, true).length;
      if (hops <= 0) {
        return 0.08;
      }
      return clamp01(0.42 - (hops - 1) * 0.1);
    }

    const distance = this.brainMesh.position.distanceTo(this.camera.position);
    const raw =
      (BRAIN_PROXIMITY_EFFECT_MAX_DISTANCE - distance) /
      Math.max(0.001, BRAIN_PROXIMITY_EFFECT_MAX_DISTANCE - BRAIN_PROXIMITY_EFFECT_MIN_DISTANCE);
    return Math.pow(clamp01(raw), 1.22);
  }

  private updateBrainTripVisuals(): void {
    const now = nowSeconds();
    const comfortScale = this.comfortIntensityScale();
    let tripIntensity = 0;
    let tripWave = 0;

    if (this.brainTripUntilSec > 0) {
      if (now >= this.brainTripUntilSec) {
        this.brainTripUntilSec = -100;
        this.brainTripStartedAt = -100;
      } else {
        const elapsed = Math.max(0, now - this.brainTripStartedAt);
        const remaining = clamp01((this.brainTripUntilSec - now) / BRAIN_TRIP_DURATION_SEC);
        tripWave = Math.sin(elapsed * 17.5) * 0.5 + 0.5;
        tripIntensity = remaining * comfortScale;
      }
    }

    const proximityIntensity = this.brainProximityVisualIntensity() * comfortScale;
    if (tripIntensity <= 0.0001 && proximityIntensity <= 0.0001) {
      this.renderer.domElement.style.filter = '';
      return;
    }

    const proximityWave = Math.sin(now * 9.2 + this.currentSceneIndex * 0.3) * 0.5 + 0.5;
    const hueRotate = Math.round((tripWave * 2 - 1) * 24 * tripIntensity + (proximityWave * 2 - 1) * 17 * proximityIntensity);
    const saturate = (1.03 + proximityIntensity * 0.78 + tripIntensity * 0.92 + proximityWave * 0.18 * proximityIntensity).toFixed(3);
    const contrast = (1.01 + proximityIntensity * 0.3 + tripIntensity * 0.24).toFixed(3);
    const brightness = (1.0 + proximityIntensity * 0.1 + tripIntensity * 0.1).toFixed(3);
    this.renderer.domElement.style.filter =
      `saturate(${saturate}) contrast(${contrast}) brightness(${brightness}) hue-rotate(${hueRotate}deg)`;
  }

  private resetBrainTripVisuals(): void {
    this.brainTripUntilSec = -100;
    this.brainTripStartedAt = -100;
    this.renderer.domElement.style.filter = '';
  }

  private updateMicroEventEffects(): void {
    const now = nowSeconds();
    this.ui.root.classList.toggle('micro-reflection-lag', now < this.microReflectionLagUntilSec);
    this.ui.root.classList.toggle('micro-footstep-echo', now < this.microFootstepEchoUntilSec);

    if (this.displacedProp && now >= this.displacedProp.untilSec) {
      this.displacedProp.mesh.position.copy(this.displacedProp.originalPosition);
      this.displacedProp = null;
    }
  }

  private clearMicroEventEffects(): void {
    if (this.displacedProp) {
      this.displacedProp.mesh.position.copy(this.displacedProp.originalPosition);
      this.displacedProp = null;
    }
    this.microReflectionLagUntilSec = -100;
    this.microFootstepEchoUntilSec = -100;
    this.ui.root.classList.remove('micro-reflection-lag');
    this.ui.root.classList.remove('micro-footstep-echo');
  }

  private isInputLocked(): boolean {
    return nowSeconds() < this.inputLockUntilSec;
  }

  private clearInputLock(): void {
    this.inputLockUntilSec = -100;
    this.keys.clear();
  }

  private roomHasTag(roomId: string, tag: string): boolean {
    return getRoom(roomId).tags.includes(tag);
  }

  private isEarlySafeZoneRoom(roomId = this.currentRoomId): boolean {
    if (this.phase !== 'SCENE' || this.currentSceneIndex > SAFE_ZONE_SCENE_MAX) {
      return false;
    }
    if (this.currentSceneIndex === 1) {
      return this.roomHasTag(roomId, EXIT_ANCHOR_TAG);
    }
    return this.roomHasTag(roomId, SAFE_ZONE_TAG);
  }

  private isExitAnchorRoom(roomId = this.currentRoomId): boolean {
    return this.roomHasTag(roomId, EXIT_ANCHOR_TAG);
  }

  private updateExitAnchorFocus(dt: number): void {
    if (
      this.phase === 'MENU' ||
      this.phase === 'WIN' ||
      this.phase === 'PRESSURE' ||
      this.captureRecoveryTimer > 0 ||
      !this.isExitAnchorRoom()
    ) {
      this.exitAnchorFocusSec = 0;
      return;
    }

    const lookingAtAnchor = this.lookTarget?.kind === 'PROP' && this.lookTarget.id === EXIT_ANCHOR_PROP_ID;
    if (!lookingAtAnchor) {
      this.exitAnchorFocusSec = Math.max(0, this.exitAnchorFocusSec - dt * 1.65);
      return;
    }

    this.exitAnchorFocusSec = Math.min(EXIT_ANCHOR_GAZE_SEC, this.exitAnchorFocusSec + dt);
    if (this.exitAnchorFocusSec >= EXIT_ANCHOR_GAZE_SEC) {
      this.exitAnchorFocusSec = 0;
      this.triggerExitAnchorReturn();
    }
  }

  private triggerExitAnchorReturn(): void {
    if (this.phase === 'WIN' || this.phase === 'MENU') {
      return;
    }
    this.returnedViaExitAnchor = true;
    this.phase = 'WIN';
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.clearThreats();
    this.rabbitVisible = false;
    this.rabbitMesh.visible = false;
    this.rabbitState = 'COOLDOWN';
    this.message('RETURN anchor accepted.', 1.4);
    this.ui.fade.classList.add('show');
    this.scheduleTransientTimeout(() => this.ui.fade.classList.remove('show'), 420);
    clearRun();
    this.showWinMenu();
  }

  private comfortIntensityScale(): number {
    return this.comfortModeEnabled ? Math.max(0.2, 1 - tuning.comfort.comfortReduction) : 1;
  }

  private comfortFlashScale(): number {
    return this.comfortModeEnabled ? Math.max(0.25, 1 - tuning.comfort.comfortReduction * 1.1) : 1;
  }

  private updateBeatBlackoutVisuals(): void {
    if (this.comfortModeEnabled && this.blackoutUntilSec > 0) {
      const maxFlashSec = (tuning.comfort.flashMaxMs / 1000) * this.comfortFlashScale();
      const now = nowSeconds();
      if (this.blackoutUntilSec - now > maxFlashSec) {
        this.blackoutUntilSec = now + maxFlashSec;
      }
    }
    const active = nowSeconds() < this.blackoutUntilSec;
    this.ui.fade.classList.toggle('beat-blackout', active);
    if (!active && this.blackoutUntilSec > 0) {
      this.blackoutUntilSec = -100;
    }
  }

  private resetBeatBlackoutVisuals(): void {
    this.blackoutUntilSec = -100;
    this.ui.fade.classList.remove('beat-blackout');
  }

  private scaledStepSeconds(step: SceneObjectiveStep): number {
    const base =
      step.seconds ??
      (step.type === 'CRAWL_RETRIEVE' ? 2 : step.type === 'HOLD_INTERACT' ? 1 : 1);
    const tempo = this.objectiveTempoScale();
    const stillnessAssist = step.type === 'STILLNESS' && this.hasLesson('STILLNESS_PROTOCOL') ? 0.82 : 1;
    return Math.max(0.4, base * tuning.flow.objectiveTimeScale * tempo * stillnessAssist);
  }

  private objectiveTempoScale(): number {
    if (this.phase !== 'SCENE') {
      return 1;
    }

    const adrenalineBonus = clamp01(this.adrenalineSec / 3.2) * 0.1;
    const overdriveBonus = this.overdriveNormalized() * 0.08;
    const executionBonus = this.executionNormalized() * 0.06;
    const streakBonus = Math.min(0.12, this.focusStreak * 0.025);
    const lessonBonus = this.hasLesson('FORWARD_COMMIT') ? 0.04 : 0;
    const chaseUrgency = this.rabbitState === 'CHASE' ? 0.05 : 0;
    const scale =
      1 - adrenalineBonus - overdriveBonus - executionBonus - streakBonus - lessonBonus - chaseUrgency;
    return THREE.MathUtils.clamp(scale, 0.68, 1.02);
  }

  private resolveFloorMutator(sceneIndex: number): FloorMutatorDef | null {
    return (
      tuning.progression.floorMutators.find(
        (mutator) => sceneIndex >= mutator.fromScene && sceneIndex <= mutator.toScene
      ) ?? null
    );
  }

  private applyFloorMutatorForScene(sceneIndex: number, announce: boolean): void {
    const mutator = this.resolveFloorMutator(sceneIndex);
    this.activeFloorMutator = mutator;

    if (!announce || !mutator || this.lastMutatorAnnounced === mutator.mutatorId) {
      return;
    }

    this.lastMutatorAnnounced = mutator.mutatorId;
    this.visualDirector.showProofBlock('floor mutator', mutator.label, 1.4);
    this.message(mutator.label, 0.85);
  }

  private chooseThreatProfile(): ThreatProfileDef {
    const sceneBias: Record<ThreatProfileId, number> = {
      DRIFTER: this.currentSceneIndex <= 3 ? 0.18 : 0,
      RUSHER: this.currentSceneIndex >= 8 ? 0.2 : 0.05,
      PHASE: this.currentSceneIndex >= 6 ? 0.12 : 0
    };

    const adjusted = threatProfiles.map((profile) => ({
      profile,
      weight: Math.max(0.01, profile.spawnWeight + (sceneBias[profile.profileId] ?? 0))
    }));

    const total = adjusted.reduce((sum, entry) => sum + entry.weight, 0);
    const roll = this.rng.next() * total;
    let cursor = 0;
    for (const entry of adjusted) {
      cursor += entry.weight;
      if (roll <= cursor) {
        return entry.profile;
      }
    }
    return adjusted[adjusted.length - 1].profile;
  }

  private applySceneVisuals(sceneId: string): void {
    const visual = getSceneVisual(sceneId);
    this.visualDirector.applySceneVisual(visual);
  }

  private runSceneCommands(phase: 'onEnter' | 'onBrainPickup' | 'onExit'): void {
    const commands = this.currentScene.commands?.[phase];
    this.beatRunner.enqueue(commands);
  }

  private runSceneStepCommands(stepId: string): void {
    const commands = this.currentScene.commands?.onStepComplete?.[stepId];
    this.beatRunner.enqueue(commands);
  }

  private runConnectorCommands(phase: 'onEnter' | 'onExit'): void {
    if (!this.currentConnector?.commands) {
      return;
    }
    this.beatRunner.enqueue(this.currentConnector.commands[phase]);
  }

  private executeBeatCommand(command: BeatCommand): void {
    switch (command.cmd) {
      case 'SHOW_MESSAGE': {
        this.message(command.text, command.durationSec ?? 1.2);
        break;
      }
      case 'SAY': {
        this.say(command.text, command.delivery ?? 'ROOM_VOICE');
        break;
      }
      case 'SILENCE_DROP': {
        this.audio.silenceDrop(command.ms);
        this.lastSilenceDropAt = nowSeconds();
        break;
      }
      case 'ADD_TENSION': {
        this.addTension(command.amount);
        break;
      }
      case 'SPAWN_BRAIN': {
        if (this.brainState === 'hidden') {
          this.spawnBrain();
        }
        break;
      }
      case 'PLAY_SCENE_DIALOGUE': {
        this.playSceneDialogue();
        break;
      }
      case 'START_CHASE': {
        this.rabbitState = 'CHASE';
        this.rabbitVisible = true;
        this.rabbitMesh.visible = true;
        break;
      }
      case 'SET_RABBIT_STATE': {
        this.rabbitState = command.state;
        if (command.visible !== undefined) {
          this.rabbitVisible = command.visible;
          this.rabbitMesh.visible = command.visible;
        }
        break;
      }
      case 'RUN_MESO_EVENT': {
        this.fireScareEvent(command.eventId);
        break;
      }
      case 'RUN_SCARE_EVENT': {
        this.fireScareEvent(command.eventId);
        break;
      }
      case 'LOOP_REWIRE': {
        const edges = this.graph.getEdgesFrom(this.currentRoomId).filter((e) => !e.protected && !e.locked);
        if (edges.length > 0) {
          const edge = edges[this.rng.nextInt(0, edges.length)];
          this.graph.applyOneShotLoop(edge.edgeId);
        }
        break;
      }
      case 'PULSE_LIGHT': {
        this.lightPulseStrength = Math.max(1, command.strength);
        this.lightPulseUntilSec = nowSeconds() + command.durationMs / 1000;
        break;
      }
      case 'SET_VISUAL_POLICY': {
        this.visualDirector.setPolicy(command.policyId);
        break;
      }
      case 'SET_PSY_CUE': {
        this.visualDirector.setCue(command.cue, command.intensity ?? 0.6);
        break;
      }
      case 'CLEAR_PSY_CUE': {
        this.visualDirector.clearCue();
        break;
      }
      case 'SET_COPY_COMPRESSION': {
        this.visualDirector.setCopyCompression(command.pct);
        break;
      }
      case 'SHOW_PROOF_BLOCK': {
        this.visualDirector.showProofBlock(command.label, command.value, command.durationSec ?? 1.9);
        break;
      }
      case 'SET_INPUT_LOCK': {
        const until = nowSeconds() + command.ms / 1000;
        this.inputLockUntilSec = Math.max(this.inputLockUntilSec, until);
        this.keys.clear();
        break;
      }
      case 'BLACKOUT': {
        const until = nowSeconds() + command.ms / 1000;
        this.blackoutUntilSec = Math.max(this.blackoutUntilSec, until);
        this.openRabbitTeleportWindow('BLACKOUT');
        break;
      }
      default:
        break;
    }
  }

  private hasUpgrade(id: UpgradeId): boolean {
    return this.upgrades.has(id);
  }

  private hasLesson(lessonId: string): boolean {
    return this.lessonsLearned.has(lessonId);
  }

  private overdriveNormalized(): number {
    return clamp01(this.overdriveSec / Math.max(0.01, tuning.overdrive.maxSec));
  }

  private overdriveChargeNormalized(): number {
    return clamp01(this.overdriveCharge / Math.max(1, tuning.overdrive.triggerCharge));
  }

  private retreatDebtNormalized(): number {
    return clamp01(this.retreatDebtSec / Math.max(0.01, tuning.flow.retreatDebtCap));
  }

  private panicFunnelNormalized(): number {
    return clamp01(this.panicFunnelSec / Math.max(0.01, tuning.flow.funnelMaxSec));
  }

  private surgeNormalized(): number {
    return clamp01(this.surgeSec / Math.max(0.01, tuning.flow.surgeMaxSec));
  }

  private noiseDebtNormalized(): number {
    return clamp01(this.noiseDebtSec / Math.max(0.01, tuning.flow.noiseDebtCap));
  }

  private executionNormalized(): number {
    return clamp01(this.executionWindowSec / 2.8);
  }

  private executionTempoNormalized(): number {
    if (this.phase !== 'CONNECTOR') {
      return 0;
    }
    const windowScalar = this.executionNormalized();
    const chainScalar = clamp01(this.executionChain / 6);
    return clamp01(windowScalar * 0.72 + chainScalar * 0.5);
  }

  private executionMoveMultiplier(): number {
    return 1 + this.executionNormalized() * 0.12;
  }

  private executionCooldownFactor(): number {
    const windowScalar = this.executionNormalized();
    const chainScalar = this.phase === 'CONNECTOR' ? clamp01(this.executionChain / 6) : 0;
    return Math.max(0.58, 1 - windowScalar * 0.32 - chainScalar * 0.12);
  }

  private registerExecutionHits(hits: number, now: number): void {
    if (hits <= 0 || this.phase !== 'CONNECTOR') {
      return;
    }

    if (this.executionWindowSec > 0) {
      this.executionWindowSec = Math.min(3.2, this.executionWindowSec + hits * 0.22);
      if (hits >= 2) {
        this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - 0.24);
      }
      return;
    }

    if (now <= this.executionChainExpiresAt) {
      this.executionChain = Math.min(6, this.executionChain + hits);
    } else {
      this.executionChain = Math.min(6, hits);
    }
    this.executionChainExpiresAt = now + 2.6;

    if (this.executionChain >= 3) {
      this.activateExecutionWindow(now);
    }
  }

  private activateExecutionWindow(now: number): void {
    this.executionWindowSec = Math.min(3.2, this.executionWindowSec + 2.2);
    this.executionChain = 0;
    this.executionChainExpiresAt = -100;
    this.corridorFlowSec = Math.min(5, this.corridorFlowSec + 0.4);
    this.corridorPressureSec = Math.max(0, this.corridorPressureSec - 0.34);
    this.addTension(-0.042);
    this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - 0.9);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.4);
    this.lightPulseUntilSec = now + 0.22;
    this.message('Execution window.', 0.36);
  }

  private updateOverdrive(dt: number): void {
    if (this.phase === 'MENU' || this.phase === 'WIN') {
      this.overdriveSec = 0;
      this.overdriveCharge = 0;
      this.executionWindowSec = 0;
      this.executionChain = 0;
      this.executionChainExpiresAt = -100;
      this.huntClockSec = 0;
      this.huntSignalUntilSec = -100;
      this.lastHuntSpikeAt = -100;
      this.retreatDebtSec = 0;
      this.retreatSignalUntilSec = -100;
      this.lastRetreatSpikeAt = -100;
      this.panicFunnelSec = 0;
      this.panicFunnelSignalUntilSec = -100;
      this.lastPanicFunnelAt = -100;
      this.surgeSec = 0;
      this.surgeSignalUntilSec = -100;
      this.lastSurgeAt = -100;
      this.noiseDebtSec = 0;
      this.noiseSignalUntilSec = -100;
      this.lastNoiseSpikeAt = -100;
      return;
    }

    if (this.overdriveSec > 0) {
      this.overdriveSec = Math.max(0, this.overdriveSec - dt);
      this.addTension(-tuning.overdrive.tensionReliefPerSec * dt);
      if (this.phase === 'CONNECTOR') {
        this.corridorPressureSec = Math.max(
          0,
          this.corridorPressureSec - tuning.overdrive.pressureReliefPerSec * dt
        );
        this.corridorFlowSec = Math.min(5, this.corridorFlowSec + dt * 0.18);
      }
      return;
    }

    const decayPerSec = this.phase === 'CONNECTOR'
      ? tuning.overdrive.decayPerSec * 0.62
      : tuning.overdrive.decayPerSec;
    this.overdriveCharge = Math.max(0, this.overdriveCharge - decayPerSec * dt);
  }

  private updateDreadWindow(dt: number): void {
    const now = nowSeconds();
    this.updatePressureLane(now);
    this.updateRetreatPunisher(now);
    this.updatePanicFunnel(dt, now);
    this.updateSurge(dt, now);
    this.updateNoisePunisher(dt, now);
    this.updateHuntClock(dt, now);
    this.updateGauntletBurst(now);

    if (this.phase !== 'CONNECTOR') {
      this.dreadWindowSec = Math.max(0, this.dreadWindowSec - dt * 2.6);
      return;
    }

    if (this.dreadWindowSec > 0) {
      this.dreadWindowSec = Math.max(0, this.dreadWindowSec - dt);
      this.addTension((0.006 + clamp01(this.corridorPressureSec / 4.5) * 0.01) * dt);
      return;
    }

    const pressureScalar = clamp01((this.corridorPressureSec - 2.6) / 2.1);
    if (pressureScalar <= 0) {
      return;
    }

    const noProgressSec = now - this.lastProgressAt;
    if (noProgressSec < 3.6) {
      return;
    }
    if (now - this.lastDreadWindowAt < 8.4) {
      return;
    }

    const chance = 0.08 + pressureScalar * 0.42 + Math.min(0.12, noProgressSec * 0.012);
    if (!this.rng.chance(Math.min(0.82, chance * dt * 2.8))) {
      return;
    }

    this.dreadWindowSec = THREE.MathUtils.lerp(2.4, 3.8, pressureScalar);
    this.lastDreadWindowAt = now;
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.28);
    this.lightPulseUntilSec = now + 0.28;
    this.audio.silenceDrop(120);
    this.message('Window closing.', 0.42);
  }

  private updatePressureLane(now: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.pressureLaneBias = null;
      this.pressureLaneBiasUntil = -100;
      return;
    }

    const pressureThreshold = tuning.flow.lanePressureThreshold;
    const pressureScalar = clamp01((this.corridorPressureSec - pressureThreshold) / Math.max(0.65, 5 - pressureThreshold));
    const dreadActive = this.dreadWindowSec > 0.05;
    const shouldBias = dreadActive || pressureScalar > 0;

    if (!shouldBias) {
      if (now >= this.pressureLaneBiasUntil) {
        this.pressureLaneBias = null;
      }
      return;
    }

    if (now < this.pressureLaneBiasUntil) {
      return;
    }
    if (now - this.lastLaneShiftAt < tuning.flow.laneShiftCooldownSec) {
      return;
    }

    const previous = this.pressureLaneBias;
    const lane = selectPressureLane({
      pressureScalar,
      dreadActive,
      previousLane: previous,
      randomRoll: this.rng.next()
    });

    this.pressureLaneBias = lane;
    this.lastLaneShiftAt = now;
    this.pressureLaneBiasUntil =
      now + THREE.MathUtils.lerp(tuning.flow.laneBiasMinSec, tuning.flow.laneBiasMaxSec, this.rng.next());

    if (this.rng.chance(0.48)) {
      this.message(`${lane} lane pressure.`, 0.33);
    }
  }

  private triggerTelegraphCue(intent: ThreatIntentDirection, intensityBoost = 0): void {
    const now = nowSeconds();
    const pressureScalar = clamp01(this.corridorPressureSec / 4.8);
    const intensity = clamp01(0.46 + pressureScalar * 0.3 + intensityBoost);
    this.telegraphCueUntilSec = Math.max(this.telegraphCueUntilSec, now + THREE.MathUtils.lerp(0.18, 0.34, intensity));
    this.audio.playThreatCue(intent, intensity);
  }

  private armTelegraphWindow(now: number): void {
    this.telegraphReadSec = 0;
    this.telegraphPanicSec = 0;
    this.telegraphTickUntilSec = -100;
    this.telegraphFinaleUntilSec = -100;
    this.telegraphStartedAt = now;
    this.telegraphReadConfirmed = false;
    this.telegraphCommitSec = 0;
    this.telegraphCommitApplied = false;
    this.telegraphFinaleRewarded = false;
    this.telegraphFinalePenalized = false;
    this.lastTelegraphCrushAt = -100;
    this.lastTelegraphTickAt = now - 0.24;
  }

  private telegraphMasteryNormalized(): number {
    if (this.phase !== 'CONNECTOR' || nowSeconds() >= this.telegraphMasteryUntilSec) {
      return 0;
    }
    return clamp01(this.telegraphMasteryChain / 5);
  }

  private grantTelegraphMastery(amount: number, now: number): void {
    if (amount <= 0 || this.phase !== 'CONNECTOR') {
      return;
    }
    const previous = this.telegraphMasteryChain;
    this.telegraphMasteryChain = Math.min(5, this.telegraphMasteryChain + amount);
    const masteryNorm = clamp01(this.telegraphMasteryChain / 5);
    const extend = THREE.MathUtils.lerp(2.2, 4.2, masteryNorm);
    this.telegraphMasteryUntilSec = Math.max(this.telegraphMasteryUntilSec, now + extend);
    if (this.telegraphMasteryChain >= 2 && this.telegraphMasteryChain > previous && now - this.lastTelegraphMasteryAt > 1.6) {
      this.lastTelegraphMasteryAt = now;
      this.message(this.telegraphMasteryChain >= 4 ? 'Rhythm locked.' : 'Rhythm up.', 0.28);
    }
  }

  private drainTelegraphMastery(amount: number): void {
    if (amount <= 0 || this.telegraphMasteryChain <= 0) {
      return;
    }
    this.telegraphMasteryChain = Math.max(0, this.telegraphMasteryChain - amount);
    if (this.telegraphMasteryChain <= 0.01) {
      this.telegraphMasteryChain = 0;
      this.telegraphMasteryUntilSec = -100;
    }
  }

  private resetTelegraphRuntimeState(): void {
    this.telegraphReadSec = 0;
    this.telegraphPanicSec = 0;
    this.telegraphCommitSec = 0;
    this.telegraphCommitApplied = false;
    this.telegraphTickUntilSec = -100;
    this.telegraphFinaleUntilSec = -100;
    this.telegraphFinaleRewarded = false;
    this.telegraphFinalePenalized = false;
    this.telegraphMasteryChain = 0;
    this.telegraphMasteryUntilSec = -100;
    this.lastTelegraphMasteryAt = -100;
    this.lastTelegraphTickAt = -100;
    this.telegraphCueUntilSec = -100;
    this.telegraphReadPulseUntilSec = -100;
    this.telegraphStartedAt = -100;
    this.telegraphReadConfirmed = false;
    this.lastTelegraphCrushAt = -100;
    this.lastSnapReadAt = -100;
  }

  private resetTelegraphWindowState(options?: {
    resetPanic?: boolean;
    clearCue?: boolean;
    resetTickClock?: boolean;
  }): void {
    const resetPanic = options?.resetPanic ?? true;
    const clearCue = options?.clearCue ?? false;
    const resetTickClock = options?.resetTickClock ?? false;

    this.telegraphReadSec = 0;
    if (resetPanic) {
      this.telegraphPanicSec = 0;
    }
    this.telegraphCommitSec = 0;
    this.telegraphCommitApplied = false;
    this.telegraphTickUntilSec = -100;
    this.telegraphFinaleUntilSec = -100;
    this.telegraphFinaleRewarded = false;
    this.telegraphFinalePenalized = false;
    this.telegraphReadConfirmed = false;
    this.telegraphStartedAt = -100;
    if (clearCue) {
      this.telegraphCueUntilSec = -100;
      this.telegraphReadPulseUntilSec = -100;
    }
    if (resetTickClock) {
      this.lastTelegraphTickAt = -100;
    }
  }

  private updateRetreatPunisher(now: number): void {
    if (
      !canTriggerRetreatSpike({
        phase: this.phase,
        nowSec: now,
        noiseSignalUntilSec: this.noiseSignalUntilSec,
        panicFunnelSec: this.panicFunnelSec,
        surgeSec: this.surgeSec,
        retreatDebtSec: this.retreatDebtSec,
        retreatSpikeThreshold: tuning.flow.retreatSpikeThreshold,
        lastRetreatSpikeAtSec: this.lastRetreatSpikeAt,
        retreatSpikeCooldownSec: tuning.flow.retreatSpikeCooldownSec
      })
    ) {
      return;
    }

    this.lastRetreatSpikeAt = now;
    this.retreatSignalUntilSec = now + tuning.flow.retreatSignalSec;
    this.retreatDebtSec = Math.max(0.45, this.retreatDebtSec * 0.42);
    this.addTension(0.028);
    this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.55);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.28);
    this.lightPulseUntilSec = now + 0.18;
    this.audio.silenceDrop(90);
    this.message('No retreat.', 0.32);

    this.pressureLaneBias = 'REAR';
    this.pressureLaneBiasUntil = Math.max(this.pressureLaneBiasUntil, now + tuning.flow.retreatLaneLockSec);

    const canQueueThreat = canQueueThreatSpawn({
      hasQueuedThreat: this.queuedThreatSpawn !== null,
      activeThreatCount: this.threats.length,
      maxActiveThreats: this.threatMaxActive()
    });
    if (!canQueueThreat) {
      return;
    }

    const room = getRoom(this.currentRoomId);
    const point = this.pickThreatSpawnPoint(room, 'REAR');
    if (!point) {
      return;
    }

    const profile = threatProfiles.find((profileDef) => profileDef.profileId === 'RUSHER') ?? this.chooseThreatProfile();
    const lead = this.hasLesson('VOICE_PREDICTION') ? 0.24 : 0.18;
    this.queuedThreatSpawn = {
      at: now + lead,
      point,
      profile,
      fromGauntlet: false,
      fromRetreat: true,
      fromFunnel: false,
      fromSurge: false,
      fromNoise: false
    };
    this.threatIntentDirection = this.resolveThreatIntentDirection(point);
    if (this.threatIntentDirection) {
      this.triggerTelegraphCue(this.threatIntentDirection, 0.18);
    }
    this.armTelegraphWindow(now);
    this.ui.root.classList.add('telegraph-on');
  }

  private updatePanicFunnel(dt: number, now: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.panicFunnelSec = Math.max(0, this.panicFunnelSec - dt * 2.4);
      this.panicFunnelSignalUntilSec = -100;
      return;
    }

    if (this.panicFunnelSec > 0) {
      this.panicFunnelSec = Math.max(0, this.panicFunnelSec - dt);
      const retreatScalar = this.retreatDebtNormalized();
      if (this.moveForwardIntent > 0) {
        this.corridorFlowSec = Math.min(5, this.corridorFlowSec + dt * (1.05 + this.panicFunnelNormalized() * 0.38));
        this.corridorPressureSec = Math.max(0, this.corridorPressureSec - dt * (1.22 + retreatScalar * 0.24));
        this.panicFunnelSec = Math.max(0, this.panicFunnelSec - dt * 0.45);
        this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - dt * 0.22);
      } else {
        const pressureScalar = clamp01(this.corridorPressureSec / 4.8);
        this.corridorPressureSec = Math.min(5, this.corridorPressureSec + dt * (0.22 + pressureScalar * 0.34));
        this.addTension((0.006 + pressureScalar * 0.012) * dt);
        if (this.moveForwardIntent < 0) {
          this.retreatDebtSec = Math.min(
            tuning.flow.retreatDebtCap,
            this.retreatDebtSec + dt * (0.36 + pressureScalar * 0.38)
          );
        }
      }
      return;
    }

    const noProgressSec = now - this.lastProgressAt;
    const panicGate = resolvePanicFunnelGate({
      phase: this.phase,
      nowSec: now,
      lastPanicFunnelAtSec: this.lastPanicFunnelAt,
      funnelCooldownSec: tuning.flow.funnelCooldownSec,
      surgeSec: this.surgeSec,
      retreatSignalUntilSec: this.retreatSignalUntilSec,
      huntSignalUntilSec: this.huntSignalUntilSec,
      noiseSignalUntilSec: this.noiseSignalUntilSec,
      hasQueuedThreat: this.queuedThreatSpawn !== null,
      gauntletShotsRemaining: this.gauntletShotsRemaining,
      corridorPressureSec: this.corridorPressureSec,
      funnelPressureThreshold: tuning.flow.funnelPressureThreshold,
      noProgressSec
    });
    if (!panicGate.ready) {
      return;
    }
    const pressureScalar = panicGate.pressureScalar;

    const retreatScalar = this.retreatDebtNormalized();
    const stallScalar = this.moveForwardIntent <= 0 ? 1 : 0;
    const chance =
      0.06 +
      pressureScalar * 0.34 +
      retreatScalar * 0.24 +
      stallScalar * 0.14 +
      Math.min(0.12, noProgressSec * 0.015);
    if (!this.rng.chance(Math.min(0.88, chance * dt * 2.4))) {
      return;
    }

    this.lastPanicFunnelAt = now;
    const durationMix = clamp01(pressureScalar * 0.72 + retreatScalar * 0.28);
    this.panicFunnelSec = THREE.MathUtils.lerp(tuning.flow.funnelMinSec, tuning.flow.funnelMaxSec, durationMix);
    this.panicFunnelSignalUntilSec = now + tuning.flow.funnelSignalSec;
    this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.32 + retreatScalar * 0.24);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.3);
    this.lightPulseUntilSec = now + 0.2;
    this.audio.silenceDrop(95);
    this.message('Keep moving.', 0.32);

    this.pressureLaneBias = 'FRONT';
    this.pressureLaneBiasUntil = Math.max(this.pressureLaneBiasUntil, now + tuning.flow.funnelLaneLockSec);

    if (this.threats.length >= this.threatMaxActive()) {
      return;
    }
    const room = getRoom(this.currentRoomId);
    const point = this.pickThreatSpawnPoint(room, 'FRONT');
    if (!point) {
      return;
    }
    const profile = threatProfiles.find((profileDef) => profileDef.profileId === 'RUSHER') ?? this.chooseThreatProfile();
    const lead = this.hasLesson('VOICE_PREDICTION') ? 0.22 : 0.18;
    this.queuedThreatSpawn = {
      at: now + lead,
      point,
      profile,
      fromGauntlet: false,
      fromRetreat: false,
      fromFunnel: true,
      fromSurge: false,
      fromNoise: false
    };
    this.threatIntentDirection = this.resolveThreatIntentDirection(point);
    if (this.threatIntentDirection) {
      this.triggerTelegraphCue(this.threatIntentDirection, 0.16);
    }
    this.armTelegraphWindow(now);
    this.ui.root.classList.add('telegraph-on');
  }

  private updateSurge(dt: number, now: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.surgeSec = Math.max(0, this.surgeSec - dt * 2.6);
      this.surgeSignalUntilSec = -100;
      return;
    }

    if (this.surgeSec > 0) {
      this.surgeSec = Math.max(0, this.surgeSec - dt);
      const surgeScalar = this.surgeNormalized();
      if (this.moveForwardIntent > 0) {
        this.corridorFlowSec = Math.min(5, this.corridorFlowSec + dt * (0.72 + surgeScalar * 0.36));
        this.corridorPressureSec = Math.max(0, this.corridorPressureSec - dt * (0.95 + surgeScalar * 0.28));
        this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - dt * 0.16);
      } else {
        this.corridorPressureSec = Math.min(5, this.corridorPressureSec + dt * (0.32 + surgeScalar * 0.42));
        this.addTension((0.005 + surgeScalar * 0.011) * dt);
      }
      return;
    }

    const noProgressSec = now - this.lastProgressAt;
    const surgeGate = resolveSurgeGate({
      phase: this.phase,
      nowSec: now,
      lastSurgeAtSec: this.lastSurgeAt,
      surgeCooldownSec: tuning.flow.surgeCooldownSec,
      panicFunnelSec: this.panicFunnelSec,
      huntSignalUntilSec: this.huntSignalUntilSec,
      retreatSignalUntilSec: this.retreatSignalUntilSec,
      panicFunnelSignalUntilSec: this.panicFunnelSignalUntilSec,
      noiseSignalUntilSec: this.noiseSignalUntilSec,
      hasQueuedThreat: this.queuedThreatSpawn !== null,
      gauntletShotsRemaining: this.gauntletShotsRemaining,
      corridorPressureSec: this.corridorPressureSec,
      surgePressureThreshold: tuning.flow.surgePressureThreshold,
      noProgressSec
    });
    if (!surgeGate.ready) {
      return;
    }
    const pressureScalar = surgeGate.pressureScalar;

    const stallScalar = this.moveForwardIntent <= 0 ? 1 : 0;
    const chance = 0.08 + pressureScalar * 0.4 + stallScalar * 0.16 + Math.min(0.1, noProgressSec * 0.012);
    if (!this.rng.chance(Math.min(0.86, chance * dt * 2.8))) {
      return;
    }

    this.lastSurgeAt = now;
    this.surgeSec = THREE.MathUtils.lerp(tuning.flow.surgeMinSec, tuning.flow.surgeMaxSec, pressureScalar);
    this.surgeSignalUntilSec = now + tuning.flow.surgeSignalSec;
    this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.38);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.31);
    this.lightPulseUntilSec = now + 0.18;
    this.audio.silenceDrop(90);
    this.message('Surge inbound.', 0.3);

    let chooseSideRoll = 1;
    let sideLaneRoll = 0;
    if (
      this.pressureLaneBias !== 'LEFT' &&
      this.pressureLaneBias !== 'RIGHT' &&
      this.pressureLaneBias !== 'FRONT'
    ) {
      chooseSideRoll = this.rng.next();
      if (chooseSideRoll < 0.5) {
        sideLaneRoll = this.rng.next();
      }
    }
    const lane = selectSurgeLane({
      previousLane: this.pressureLaneBias,
      chooseSideRoll,
      sideLaneRoll
    });
    this.pressureLaneBias = lane;
    this.pressureLaneBiasUntil = Math.max(this.pressureLaneBiasUntil, now + tuning.flow.surgeLaneLockSec);

    if (this.threats.length >= this.threatMaxActive()) {
      return;
    }

    const room = getRoom(this.currentRoomId);
    const point = this.pickThreatSpawnPoint(room, lane);
    if (!point) {
      return;
    }
    const profile = threatProfiles.find((profileDef) => profileDef.profileId === 'RUSHER') ?? this.chooseThreatProfile();
    const lead = this.hasLesson('VOICE_PREDICTION') ? 0.2 : 0.16;
    this.queuedThreatSpawn = {
      at: now + lead,
      point,
      profile,
      fromGauntlet: false,
      fromRetreat: false,
      fromFunnel: false,
      fromSurge: true,
      fromNoise: false
    };
    this.threatIntentDirection = this.resolveThreatIntentDirection(point);
    if (this.threatIntentDirection) {
      this.triggerTelegraphCue(this.threatIntentDirection, 0.22);
    }
    this.armTelegraphWindow(now);
    this.ui.root.classList.add('telegraph-on');
  }

  private updateNoisePunisher(dt: number, now: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.noiseDebtSec = Math.max(0, this.noiseDebtSec - dt * 2.8);
      this.noiseSignalUntilSec = -100;
      return;
    }

    const pressureScalar = clamp01(this.corridorPressureSec / 4.8);
    if (this.moveForwardIntent > 0) {
      this.noiseDebtSec = Math.max(0, this.noiseDebtSec - dt * (0.9 + pressureScalar * 0.45));
    } else {
      this.noiseDebtSec = Math.max(0, this.noiseDebtSec - dt * 0.24);
    }

    if (
      !canTriggerNoiseSpike({
        phase: this.phase,
        nowSec: now,
        noiseDebtSec: this.noiseDebtSec,
        noiseSpikeThreshold: tuning.flow.noiseSpikeThreshold,
        lastNoiseSpikeAtSec: this.lastNoiseSpikeAt,
        noiseSpikeCooldownSec: tuning.flow.noiseSpikeCooldownSec,
        huntSignalUntilSec: this.huntSignalUntilSec,
        retreatSignalUntilSec: this.retreatSignalUntilSec,
        panicFunnelSignalUntilSec: this.panicFunnelSignalUntilSec,
        surgeSignalUntilSec: this.surgeSignalUntilSec,
        hasQueuedThreat: this.queuedThreatSpawn !== null,
        gauntletShotsRemaining: this.gauntletShotsRemaining,
        panicFunnelSec: this.panicFunnelSec,
        surgeSec: this.surgeSec
      })
    ) {
      return;
    }

    this.lastNoiseSpikeAt = now;
    this.noiseSignalUntilSec = now + tuning.flow.noiseSignalSec;
    this.noiseDebtSec = Math.max(0.45, this.noiseDebtSec * 0.52);
    this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.42);
    this.addTension(0.022 + pressureScalar * 0.01);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.26);
    this.lightPulseUntilSec = now + 0.16;
    this.audio.silenceDrop(85);
    this.message('They heard that.', 0.3);

    let frontDeflectRoll = 1;
    let sideLaneRoll = 0;
    if (this.pressureLaneBias === 'FRONT') {
      frontDeflectRoll = this.rng.next();
      if (frontDeflectRoll < 0.55) {
        sideLaneRoll = this.rng.next();
      }
    }
    const lane = selectNoiseLane({
      previousLane: this.pressureLaneBias,
      frontDeflectRoll,
      sideLaneRoll
    });
    this.pressureLaneBias = lane;
    this.pressureLaneBiasUntil = Math.max(this.pressureLaneBiasUntil, now + tuning.flow.noiseLaneLockSec);

    if (this.threats.length >= this.threatMaxActive()) {
      return;
    }
    const room = getRoom(this.currentRoomId);
    const point = this.pickThreatSpawnPoint(room, lane);
    if (!point) {
      return;
    }
    const profile = threatProfiles.find((profileDef) => profileDef.profileId === 'PHASE') ?? this.chooseThreatProfile();
    const lead = this.hasLesson('VOICE_PREDICTION') ? 0.22 : 0.18;
    this.queuedThreatSpawn = {
      at: now + lead,
      point,
      profile,
      fromGauntlet: false,
      fromRetreat: false,
      fromFunnel: false,
      fromSurge: false,
      fromNoise: true
    };
    this.threatIntentDirection = this.resolveThreatIntentDirection(point);
    if (this.threatIntentDirection) {
      this.triggerTelegraphCue(this.threatIntentDirection, 0.24);
    }
    this.armTelegraphWindow(now);
    this.ui.root.classList.add('telegraph-on');
  }

  private updateHuntClock(dt: number, now: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.huntClockSec = Math.max(0, this.huntClockSec - dt * 2.4);
      this.huntSignalUntilSec = -100;
      return;
    }

    const hasThreatLoad =
      this.threats.length > 0 ||
      this.queuedThreatSpawn !== null ||
      this.gauntletShotsRemaining > 0 ||
      this.panicFunnelSec > 0.05 ||
      this.surgeSec > 0.05 ||
      this.noiseDebtSec > tuning.flow.noiseSpikeThreshold * 0.45;
    const advancing = this.moveForwardIntent > 0;
    const pressureScalar = clamp01(this.corridorPressureSec / 4.6);
    const chainRelief = clamp01(this.connectorTraverseChain / 6);

    if (!hasThreatLoad && !advancing) {
      const gain = 1 + pressureScalar * 0.75 + (1 - chainRelief) * 0.18;
      this.huntClockSec = Math.min(6.4, this.huntClockSec + dt * gain);
    } else {
      const decay = advancing ? 1.9 : hasThreatLoad ? 1.35 : 1.1;
      this.huntClockSec = Math.max(0, this.huntClockSec - dt * decay);
    }

    const threshold =
      4.45 - pressureScalar * 0.95 - chainRelief * 0.3 - (this.dreadWindowSec > 0.05 ? 0.3 : 0);
    if (this.huntClockSec < Math.max(2.4, threshold)) {
      return;
    }
    if (now - this.lastHuntSpikeAt < 7.2) {
      return;
    }

    this.lastHuntSpikeAt = now;
    this.huntSignalUntilSec = now + 0.75;
    this.huntClockSec = Math.max(0.8, this.huntClockSec * 0.42);
    this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.48);
    this.addTension(0.026 + pressureScalar * 0.012);
    this.audio.silenceDrop(90);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.24);
    this.lightPulseUntilSec = now + 0.16;
    this.message('Hunted.', 0.34);

    const room = getRoom(this.currentRoomId);
    const laneActive =
      this.pressureLaneBias !== null &&
      now < this.pressureLaneBiasUntil;
    const laneBias = laneActive ? this.pressureLaneBias : null;

    if (
      canQueueThreatSpawn({
        hasQueuedThreat: this.queuedThreatSpawn !== null,
        activeThreatCount: this.threats.length,
        maxActiveThreats: this.threatMaxActive()
      })
    ) {
      const point = this.pickThreatSpawnPoint(room, laneBias);
      if (point) {
        const profile = threatProfiles.find((profileDef) => profileDef.profileId === 'RUSHER') ?? this.chooseThreatProfile();
        const lead = this.hasLesson('VOICE_PREDICTION') ? 0.22 : 0.17;
        this.queuedThreatSpawn = {
          at: now + lead,
          point,
          profile,
          fromGauntlet: true,
          fromRetreat: false,
          fromFunnel: false,
          fromSurge: false,
          fromNoise: false
        };
        this.threatIntentDirection = this.resolveThreatIntentDirection(point);
        if (this.threatIntentDirection) {
          this.triggerTelegraphCue(this.threatIntentDirection, 0.18);
        }
        this.armTelegraphWindow(now);
        this.ui.root.classList.add('telegraph-on');
        const directedCue = formatDirectedTelegraphCue(this.threatIntentDirection, this.hasLesson('VOICE_PREDICTION'));
        this.message(`${profile.telegraphText}${directedCue}`, 0.32);
      }
      return;
    }

    if (this.gauntletShotsRemaining <= 0 && laneBias) {
      this.gauntletShotsRemaining = 2;
      this.gauntletLane = laneBias;
      this.gauntletNextAt = now + 0.16;
      this.lastGauntletAt = now;
    }
  }

  private updateGauntletBurst(now: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.gauntletShotsRemaining = 0;
      this.gauntletNextAt = -100;
      this.gauntletLane = null;
      return;
    }

    if (this.gauntletShotsRemaining > 0) {
      if (this.queuedThreatSpawn || now < this.gauntletNextAt) {
        return;
      }
      if (this.threats.length >= this.threatMaxActive()) {
        return;
      }

      const laneBias = this.gauntletLane ?? this.pressureLaneBias;
      if (!laneBias) {
        this.gauntletShotsRemaining = 0;
        this.gauntletNextAt = -100;
        this.gauntletLane = null;
        return;
      }

      const room = getRoom(this.currentRoomId);
      const point = this.pickThreatSpawnPoint(room, laneBias);
      if (!point) {
        this.gauntletShotsRemaining = 0;
        this.gauntletNextAt = -100;
        this.gauntletLane = null;
        return;
      }

      const rusher = threatProfiles.find((profile) => profile.profileId === 'RUSHER');
      const drifter = threatProfiles.find((profile) => profile.profileId === 'DRIFTER');
      const profile = this.rng.chance(0.68) ? rusher ?? this.chooseThreatProfile() : drifter ?? this.chooseThreatProfile();
      const lead = this.hasLesson('VOICE_PREDICTION') ? 0.22 : 0.16;
      this.queuedThreatSpawn = {
        at: now + lead,
        point,
        profile,
        fromGauntlet: true,
        fromRetreat: false,
        fromFunnel: false,
        fromSurge: false,
        fromNoise: false
      };
      this.threatIntentDirection = this.resolveThreatIntentDirection(point);
      if (this.threatIntentDirection) {
        this.triggerTelegraphCue(this.threatIntentDirection, 0.16);
      }
      this.armTelegraphWindow(now);
      this.ui.root.classList.add('telegraph-on');
      const directedCue = formatDirectedTelegraphCue(this.threatIntentDirection, this.hasLesson('VOICE_PREDICTION'));
      this.message(`${profile.telegraphText}${directedCue}`, 0.34);

      this.gauntletShotsRemaining -= 1;
      if (this.gauntletShotsRemaining > 0) {
        this.gauntletNextAt = now + THREE.MathUtils.lerp(0.38, 0.72, this.rng.next());
      } else {
        this.gauntletNextAt = -100;
        this.gauntletLane = null;
      }
      return;
    }

    if (this.queuedThreatSpawn) {
      return;
    }
    if (now - this.lastGauntletAt < 8.8) {
      return;
    }

    const laneActive =
      this.pressureLaneBias !== null &&
      now < this.pressureLaneBiasUntil;
    const lane = laneActive ? this.pressureLaneBias : null;
    if (!lane) {
      return;
    }

    const pressureScalar = clamp01((this.corridorPressureSec - 2.3) / 2.2);
    const dreadScalar = clamp01(this.dreadWindowSec / 3.6);
    if (pressureScalar <= 0 && dreadScalar <= 0.25) {
      return;
    }

    if (this.moveForwardIntent <= 0 && this.corridorFlowSec < 2.2) {
      return;
    }

    const chance =
      0.08 +
      pressureScalar * 0.28 +
      dreadScalar * 0.34 +
      clamp01(this.corridorFlowSec / 5) * 0.12 +
      Math.min(0.1, this.connectorTraverseChain * 0.016);
    if (!this.rng.chance(Math.min(0.82, chance))) {
      return;
    }

    this.gauntletShotsRemaining = this.rng.chance(0.34) ? 3 : 2;
    this.gauntletLane = lane;
    this.gauntletNextAt = now + THREE.MathUtils.lerp(0.08, 0.2, this.rng.next());
    this.lastGauntletAt = now;
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.3);
    this.lightPulseUntilSec = now + 0.2;
    this.audio.silenceDrop(100);
    this.message('Gauntlet sequence.', 0.45);
  }

  private addOverdriveCharge(amount: number): void {
    if (amount <= 0 || this.phase === 'MENU' || this.phase === 'WIN') {
      return;
    }

    if (this.overdriveSec > 0) {
      this.overdriveSec = Math.min(tuning.overdrive.maxSec, this.overdriveSec + amount * 0.008);
      return;
    }

    const previous = this.overdriveCharge;
    this.overdriveCharge = Math.min(tuning.overdrive.triggerCharge, this.overdriveCharge + amount);
    if (previous < tuning.overdrive.triggerCharge && this.overdriveCharge >= tuning.overdrive.triggerCharge) {
      this.activateOverdrive();
    }
  }

  private activateOverdrive(): void {
    this.overdriveCharge = 0;
    this.overdriveSec = Math.min(tuning.overdrive.maxSec, this.overdriveSec + tuning.overdrive.activationSec);
    this.corridorPressureSec = Math.max(0, this.corridorPressureSec - 0.55);
    this.corridorFlowSec = Math.min(5, this.corridorFlowSec + 0.45);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.42);
    this.lightPulseUntilSec = nowSeconds() + 0.3;
    this.message('OVERDRIVE', 0.45);
  }

  private forwardFlowMultiplier(): number {
    if (this.phase !== 'CONNECTOR') {
      return 1;
    }
    const cap = this.hasLesson('FORWARD_COMMIT') ? 4.2 : 2.6;
    const normalized = clamp01(this.corridorFlowSec / cap);
    const chainBonus = Math.min(0.14, this.connectorTraverseChain * 0.018);
    const executionBonus = this.moveForwardIntent > 0 ? this.executionTempoNormalized() * 0.12 : 0;
    return 1 + normalized * 0.16 + chainBonus + executionBonus;
  }

  private stallPressureMultiplier(): number {
    if (this.phase !== 'CONNECTOR') {
      return 1;
    }
    const normalized = clamp01(this.corridorPressureSec / 3.6);
    const chainRelief = Math.max(0.35, 1 - this.connectorTraverseChain * 0.1);
    return 1 + normalized * 0.26 * chainRelief;
  }

  private adrenalineCooldownFactor(): number {
    const normalized = clamp01(this.adrenalineSec / 3.2);
    return 1 - normalized * 0.18;
  }

  private movementAdrenalineMultiplier(): number {
    const normalized = clamp01(this.adrenalineSec / 3.2);
    return 1 + normalized * 0.22;
  }

  private movementOverdriveMultiplier(): number {
    return 1 + this.overdriveNormalized() * tuning.overdrive.movementBonus;
  }

  private overdriveCooldownFactor(): number {
    const normalized = this.overdriveNormalized();
    return 1 - normalized * (1 - tuning.overdrive.cooldownFactor);
  }

  private effectivePulseCooldownSec(): number {
    const upgradeFactor = this.hasUpgrade('FAST_HANDS') ? 0.72 : 1;
    const streakFactor = Math.max(0.7, 1 - this.focusStreak * 0.06);
    const masteryFactor = 1 - this.telegraphMasteryNormalized() * 0.08;
    return (
      tuning.abilities.pulseCooldownSec *
      upgradeFactor *
      streakFactor *
      masteryFactor *
      this.adrenalineCooldownFactor() *
      this.overdriveCooldownFactor() *
      this.executionCooldownFactor() *
      (1 / this.forwardFlowMultiplier())
    );
  }

  private effectiveBombCooldownSec(): number {
    const upgradeFactor = this.hasUpgrade('FAST_HANDS') ? 0.9 : 1;
    const streakFactor = Math.max(0.72, 1 - this.focusStreak * 0.04);
    const masteryFactor = 1 - this.telegraphMasteryNormalized() * 0.06;
    return (
      tuning.abilities.bombCooldownSec *
      upgradeFactor *
      streakFactor *
      masteryFactor *
      this.adrenalineCooldownFactor() *
      this.overdriveCooldownFactor() *
      this.executionCooldownFactor() *
      (1 / this.forwardFlowMultiplier())
    );
  }

  private effectivePulseRange(): number {
    return tuning.abilities.pulseRange + this.overdriveNormalized() * tuning.overdrive.pulseRangeBonus;
  }

  private effectiveBombRange(): number {
    return (
      tuning.abilities.bombRange +
      (this.hasUpgrade('BOMB_DEPTH') ? 1.8 : 0) +
      this.overdriveNormalized() * tuning.overdrive.bombRangeBonus
    );
  }

  private effectiveBombTensionDrop(): number {
    return tuning.abilities.bombTensionDrop + (this.hasUpgrade('BOMB_DEPTH') ? 0.05 : 0);
  }

  private addNoiseDebt(amount: number): void {
    if (amount <= 0 || this.phase !== 'CONNECTOR') {
      return;
    }
    const commitFactor = this.moveForwardIntent > 0 ? 0.82 : 1;
    this.noiseDebtSec = Math.min(tuning.flow.noiseDebtCap, this.noiseDebtSec + amount * commitFactor);
  }

  private usePulse(): void {
    if (this.phase === 'MENU' || this.phase === 'WIN' || this.captureRecoveryTimer > 0) {
      return;
    }

    if (this.pulseCooldownSec > 0) {
      this.message(`Pulse ${this.pulseCooldownSec.toFixed(1)}s`, 0.5);
      return;
    }

    this.pulseCooldownSec = this.effectivePulseCooldownSec();
    this.reticleKickMode = 'pulse';
    this.reticleKickUntilSec = nowSeconds() + 0.12;
    this.lightPulseStrength = 1.22;
    this.lightPulseUntilSec = nowSeconds() + 0.14;
    const threatHits = this.blastThreats(this.effectivePulseRange(), tuning.abilities.pulseConeDot);

    let hit = false;
    if (this.rabbitVisible) {
      const toRabbit = new THREE.Vector3().subVectors(this.rabbitMesh.position, this.camera.position);
      const distance = toRabbit.length();
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      const dot = forward.dot(toRabbit.normalize());

      if (distance <= this.effectivePulseRange() && dot >= tuning.abilities.pulseConeDot) {
        this.rabbitState = 'COOLDOWN';
        this.rabbitVisible = false;
        this.rabbitMesh.visible = false;
        this.rabbitCooldownSec = tuning.abilities.pulseRabbitCooldownSec;
        this.addTension(-tuning.abilities.pulseTensionDrop);
        this.message('Pulse hit.', 0.8);
        hit = true;
      }
    }

    if (threatHits > 0) {
      this.addTension(-Math.min(0.06, threatHits * 0.025));
      this.message(`Pulse cleared ${threatHits}.`, 0.7);
      hit = true;
    }

    if (!hit) {
      this.addNoiseDebt(0.55);
      this.message('Pulse spent.', 0.45);
    }
  }

  private useBomb(): void {
    if (this.phase === 'MENU' || this.phase === 'WIN' || this.captureRecoveryTimer > 0) {
      return;
    }

    if (this.bombCooldownSec > 0) {
      this.message(`Bomb ${this.bombCooldownSec.toFixed(1)}s`, 0.6);
      return;
    }

    this.bombCooldownSec = this.effectiveBombCooldownSec();
    this.reticleKickMode = 'bomb';
    this.reticleKickUntilSec = nowSeconds() + 0.2;
    this.audio.pulseShock();
    this.audio.silenceDrop(tuning.abilities.bombSilenceMs);
    this.lightPulseStrength = 1.8;
    this.lightPulseUntilSec = nowSeconds() + 0.3;
    this.pendingMesoEventId = null;
    this.pendingMesoFireAt = -100;
    const threatHits = this.blastThreats(this.effectiveBombRange(), -1);

    let hit = threatHits > 0;
    const distance = this.rabbitMesh.position.distanceTo(this.camera.position);
    if (this.rabbitVisible && distance <= this.effectiveBombRange()) {
      this.rabbitState = 'COOLDOWN';
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
      this.rabbitCooldownSec = tuning.abilities.bombRabbitCooldownSec;
      hit = true;
    }

    this.addTension(-this.effectiveBombTensionDrop());
    if (!hit) {
      this.addNoiseDebt(0.82);
    }
    this.message(threatHits > 0 ? `Shock bomb ${threatHits}.` : 'Shock bomb.', 0.9);
  }

  private handleInteract(interactable: Interactable): void {
    if (this.transitionBusy) {
      return;
    }

    if (interactable.kind === 'DOOR' && interactable.edgeId) {
      this.tryUseDoor(interactable.edgeId);
      return;
    }

    if (interactable.kind === 'BRAIN') {
      this.pickupBrain();
      return;
    }

    if (interactable.kind === 'PROP') {
      const step = this.getCurrentStep();
      if (!step) {
        return;
      }

      if (step.type === 'INTERACT' && step.target === interactable.id) {
        this.completeStep(step);
        this.handlePropSideEffects(interactable.id);
        return;
      }

      if (step.type === 'THROW_PHONE' && interactable.id === step.target) {
        this.completeStep(step);
        this.handlePropSideEffects('phone_throw');
      }
    }
  }

  private handlePropSideEffects(propId: string): void {
    if (propId === 'monitor') {
      this.message('Monitor signal loss.', 1.4);
      this.addTension(0.03);
    }

    if (propId === 'cabinet') {
      this.message('The cabinet door trembles.', 1.4);
    }

    if (propId === 'phone') {
      this.phoneOpenSec += 1.5;
      this.openRabbitTeleportWindow('PHONE_FOCUS');
      if (this.currentSceneIndex === 6) {
        this.message('Lesson one.', 1.2);
      }
      if (this.currentSceneIndex === 7) {
        this.message('Psilo.', 1.0);
      }
    }

    if (propId === 'speaker') {
      this.message('JBL connection active.', 1.2);
      this.addTension(0.04);
    }

    if (propId === 'kitchen_sink') {
      this.message('Chair scrape behind you.', 1.4);
      this.addTension(0.03);
    }

    if (propId === 'phone_throw') {
      this.message('Phone impact crack.', 1.2);
      this.addTension(0.04);
    }
  }

  private tryUseDoor(edgeId: string): void {
    const edge = this.graph.getEdge(edgeId);
    if (!edge) {
      return;
    }

    const isSceneExitDoor =
      this.phase === 'SCENE' &&
      this.currentScene &&
      edgeId === this.currentScene.exit.edgeId;
    const canTriggerSceneExit = Boolean(isSceneExitDoor && this.canExitCurrentScene());

    if (canTriggerSceneExit) {
      this.handleSceneExit();
      return;
    }

    if (isSceneExitDoor && this.phase === 'SCENE') {
      this.message('Exit route found. Bring objective + brain to complete scene.', 1.0);
    }

    void this.transitionToRoom(edge.toRoomId, edgeId, this.currentRoomId);
  }

  private canExitCurrentScene(): boolean {
    const objectivesComplete = this.areSceneObjectivesComplete();
    const hasCurrentBrain = this.carriedBrainScene === this.currentSceneIndex;
    return objectivesComplete && hasCurrentBrain;
  }

  private async handleSceneExit(): Promise<void> {
    this.runSceneCommands('onExit');
    this.bankCurrentBrain();
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();

    if (this.currentSceneIndex >= 11) {
      this.phase = 'WIN';
      this.returnedViaExitAnchor = false;
      this.message('RETURN // You escaped the house.', 3.2);
      this.ui.fade.classList.add('show');
      this.scheduleTransientTimeout(() => this.ui.fade.classList.remove('show'), 900);
      saveRun(this.createSaveState());
      this.showWinMenu();
      return;
    }

    this.phase = 'CONNECTOR';
    this.catchesInCurrentScene = 0;
    this.catchAssistUntilSec = -100;
    this.pendingAssistGuideCue = false;
    this.currentConnector = getConnector(this.currentSceneIndex);
    this.refreshConnectorWindow(nowSeconds());
    this.lastDecisionHintAt = -100;
    this.corridorPressureSec = 0;
    this.corridorFlowSec = 0;
    this.connectorTraverseChain = 0;
    this.executionWindowSec = 0;
    this.executionChain = 0;
    this.executionChainExpiresAt = -100;
    this.huntClockSec = 0;
    this.huntSignalUntilSec = -100;
    this.lastHuntSpikeAt = -100;
    this.retreatDebtSec = 0;
    this.retreatSignalUntilSec = -100;
    this.lastRetreatSpikeAt = -100;
    this.panicFunnelSec = 0;
    this.panicFunnelSignalUntilSec = -100;
    this.lastPanicFunnelAt = -100;
    this.surgeSec = 0;
    this.surgeSignalUntilSec = -100;
    this.lastSurgeAt = -100;
    this.noiseDebtSec = 0;
    this.noiseSignalUntilSec = -100;
    this.lastNoiseSpikeAt = -100;
    this.lastConnectorTraverseAt = nowSeconds();
    this.lastBacktrackPenaltyAt = -100;
    this.pressureLaneBias = null;
    this.pressureLaneBiasUntil = -100;
    this.lastLaneShiftAt = -100;
    this.gauntletShotsRemaining = 0;
    this.gauntletNextAt = -100;
    this.gauntletLane = null;
    this.lastGauntletAt = -100;
    this.dreadWindowSec = 0;
    this.lastDreadWindowAt = -100;
    this.resetTelegraphRuntimeState();
    this.lastRabbitFeintAt = -100;
    this.lastRabbitLaneCutAt = -100;
    this.lastStallWarningAt = -100;
    this.lastExecutionSlipAt = -100;
    this.stillnessProtocolActive = false;
    this.moveForwardIntent = 0;
    this.reticleKickMode = null;
    this.reticleKickUntilSec = 0;

    const firstRoom = this.currentConnector.roomFlow[0] ?? this.currentScene.anchorRoomId;
    this.graph.clearAllLocks();
    this.graph.protectPath(firstRoom, getScene(this.currentSceneIndex + 1).anchorRoomId);

    await this.transitionToRoom(firstRoom, null, this.currentRoomId);
    if (!this.currentConnector) {
      return;
    }
    this.message(`Connector ${this.currentConnector.connectorId}`, 1.8);
    this.runConnectorCommands('onEnter');
    this.autoSave();
  }

  private bankCurrentBrain(): void {
    if (this.carriedBrainScene === this.currentSceneIndex) {
      this.banks.add(this.currentSceneIndex);
      this.carriedBrainScene = null;
      this.brainState = 'banked';
      this.addTension(tuning.tension.brainBankedSpike);
      this.baseTensionFloor = clamp01(this.baseTensionFloor + tuning.tension.baseFloorIncreasePerBank);
      this.audio.silenceDrop(180);
      this.maybeGrantUpgrade();
    }
  }

  private maybeGrantUpgrade(): void {
    const milestones = tuning.progression.upgradeMilestones;
    const milestoneIndex = milestones.findIndex((milestone) => milestone === this.banks.size);
    if (milestoneIndex < 0) {
      return;
    }

    const nextUpgrade = tuning.progression.upgradeOrder[milestoneIndex];
    if (!nextUpgrade || this.upgrades.has(nextUpgrade)) {
      return;
    }

    this.upgrades.add(nextUpgrade);
    this.message(`Upgrade: ${this.getUpgradeLabel(nextUpgrade)}`, 1.3);
    this.visualDirector.showProofBlock('upgrade applied', this.getUpgradeLabel(nextUpgrade), 1.5);
  }

  private maybeUnlockLesson(sceneIndex: number): void {
    const lesson = tuning.progression.lessonSceneMap.find((entry) => entry.sceneIndex === sceneIndex);
    if (!lesson || this.lessonsLearned.has(lesson.lessonId)) {
      return;
    }
    this.lessonsLearned.add(lesson.lessonId);
    this.message(lesson.text, 1.6);
  }

  private getUpgradeLabel(id: UpgradeId): string {
    if (id === 'FAST_HANDS') return 'Fast Hands';
    if (id === 'BOMB_DEPTH') return 'Bomb Depth';
    return 'Nerve Shield';
  }

  private updateConnectorTraverseChain(fromRoomId: string, toRoomId: string, traverseAt: number): void {
    if (this.phase !== 'CONNECTOR') {
      this.connectorTraverseChain = 0;
      this.lastConnectorTraverseAt = traverseAt;
      return;
    }

    const recent = this.transitionHistory.slice(-2);
    let reversed = false;
    if (recent.length >= 2) {
      const prev = recent[0];
      const last = recent[1];
      reversed =
        !!prev &&
        !!last &&
        last.from === prev.to &&
        last.to === prev.from &&
        traverseAt - prev.at < 14;
    }

    if (reversed || (fromRoomId === toRoomId && this.connectorTraverseChain > 0)) {
      this.connectorTraverseChain = 0;
      this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.65);
      this.addTension(0.026);
      if (traverseAt - this.lastBacktrackPenaltyAt > 2.6) {
        this.message('Backtrack tax.', 0.55);
        this.lastBacktrackPenaltyAt = traverseAt;
      }
      this.lastConnectorTraverseAt = traverseAt;
      return;
    }

    const rapidWindow = this.hasLesson('FORWARD_COMMIT') ? 5.2 : 4.2;
    const rapidCommit = traverseAt - this.lastConnectorTraverseAt <= rapidWindow;
    if (rapidCommit) {
      this.connectorTraverseChain = Math.min(8, this.connectorTraverseChain + 1);
    } else {
      this.connectorTraverseChain = 1;
    }

    this.lastConnectorTraverseAt = traverseAt;

    if (this.connectorTraverseChain >= 2) {
      const routeRelief = Math.min(0.024, 0.006 + this.connectorTraverseChain * 0.0025);
      this.addTension(-routeRelief);
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + 0.55 + this.connectorTraverseChain * 0.08);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - 0.35);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - this.connectorTraverseChain * 0.08);
      this.addOverdriveCharge(
        tuning.overdrive.routeCharge * (0.8 + Math.min(0.45, this.connectorTraverseChain * 0.09))
      );
      if (this.connectorTraverseChain >= 4) {
        this.bombCooldownSec = Math.max(0, this.bombCooldownSec - 0.2);
      }
    }

    if (this.connectorTraverseChain === 3 || this.connectorTraverseChain === 5) {
      this.message(`Route x${this.connectorTraverseChain}`, 0.45);
    }
  }

  private async transitionToRoom(toRoomId: string, edgeId: string | null, fromRoomId: string): Promise<void> {
    if (this.transitionBusy) {
      return;
    }

    this.transitionBusy = true;
    this.openRabbitTeleportWindow('DOOR_TRANSITION');
    this.ui.fade.classList.add('show');

    await new Promise<void>((resolve) => {
      this.scheduleTransientTimeout(() => resolve(), 260);
    });

    if (edgeId) {
      const traverseAt = nowSeconds();
      this.graph.onEdgeTraversed(edgeId);
      this.transitionHistory.push({ edgeId, from: fromRoomId, to: toRoomId, at: traverseAt });
      if (this.transitionHistory.length > 20) {
        this.transitionHistory.shift();
      }

      if (this.phase === 'CONNECTOR') {
        this.updateConnectorTraverseChain(fromRoomId, toRoomId, traverseAt);
      }
    }

    this.currentRoomId = toRoomId;
    this.buildRoom(toRoomId);

    const room = getRoom(toRoomId);
    const spawn = vecFromTuple(room.spawnPoints.player);
    this.camera.position.x = spawn.x;
    this.camera.position.z = spawn.z;

    if (this.phase === 'CONNECTOR') {
      const nextScene = getScene(this.currentSceneIndex + 1);
      this.graph.protectPath(this.currentRoomId, nextScene.anchorRoomId);
      if (this.currentRoomId === nextScene.anchorRoomId) {
        this.enterScene(nextScene.index, true);
      }
    }

    if (this.phase === 'SCENE') {
      this.applySceneDoorLocks();
    }

    await new Promise<void>((resolve) => {
      this.scheduleTransientTimeout(() => resolve(), 190);
    });

    this.ui.fade.classList.remove('show');
    this.transitionBusy = false;
  }

  private enterScene(sceneIndex: number, fromConnector: boolean): void {
    this.runConnectorCommands('onExit');
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.currentSceneIndex = sceneIndex;
    this.catchesInCurrentScene = 0;
    this.catchAssistUntilSec = -100;
    this.pendingAssistGuideCue = false;
    this.currentScene = getScene(sceneIndex);
    this.applySceneVisuals(this.currentScene.sceneId);
    this.applyFloorMutatorForScene(sceneIndex, true);
    this.phase = 'SCENE';
    this.currentConnector = null;
    this.pendingMesoEventId = null;
    this.pendingMesoFireAt = -100;
    this.postPeakLowUntilSec = -100;
    this.lastGuideCueAt = -100;
    this.objectiveStepIndex = 0;
    this.objectiveTimerSec = 0;
    this.holdTimerSec = 0;
    this.movedDistanceAccumulator = 0;
    this.lastProgressAt = nowSeconds();
    this.corridorPressureSec = 0;
    this.corridorFlowSec = 0;
    this.connectorTraverseChain = 0;
    this.executionWindowSec = 0;
    this.executionChain = 0;
    this.executionChainExpiresAt = -100;
    this.huntClockSec = 0;
    this.huntSignalUntilSec = -100;
    this.lastHuntSpikeAt = -100;
    this.retreatDebtSec = 0;
    this.retreatSignalUntilSec = -100;
    this.lastRetreatSpikeAt = -100;
    this.panicFunnelSec = 0;
    this.panicFunnelSignalUntilSec = -100;
    this.lastPanicFunnelAt = -100;
    this.surgeSec = 0;
    this.surgeSignalUntilSec = -100;
    this.lastSurgeAt = -100;
    this.noiseDebtSec = 0;
    this.noiseSignalUntilSec = -100;
    this.lastNoiseSpikeAt = -100;
    this.lastConnectorTraverseAt = -100;
    this.lastBacktrackPenaltyAt = -100;
    this.pressureLaneBias = null;
    this.pressureLaneBiasUntil = -100;
    this.lastLaneShiftAt = -100;
    this.gauntletShotsRemaining = 0;
    this.gauntletNextAt = -100;
    this.gauntletLane = null;
    this.lastGauntletAt = -100;
    this.dreadWindowSec = 0;
    this.lastDreadWindowAt = -100;
    this.resetTelegraphRuntimeState();
    this.lastRabbitFeintAt = -100;
    this.lastRabbitLaneCutAt = -100;
    this.lastStallWarningAt = -100;
    this.lastExecutionSlipAt = -100;
    this.stillnessProtocolActive = false;
    this.moveForwardIntent = 0;
    this.brainState = 'hidden';
    this.brainSpawnChoice = null;
    this.resetBrainScareProgress();
    this.clearBrainMesh();
    this.rabbitMode = this.currentScene.rabbitPresence;
    this.rabbitState = 'STALK';
    this.rabbitVisible = false;
    this.rabbitMesh.visible = false;
    this.resetRabbitMenaceState();
    this.rabbitLastSpawnIndex = -1;
    this.rabbitLastTeleportAt = nowSeconds();
    this.maybeUnlockLesson(sceneIndex);

    const anchorRoom = this.currentScene.anchorRoomId;
    if (!fromConnector || this.currentRoomId !== anchorRoom) {
      this.currentRoomId = anchorRoom;
      this.buildRoom(anchorRoom);
      const room = getRoom(anchorRoom);
      const spawn = vecFromTuple(room.spawnPoints.player);
      this.camera.position.x = spawn.x;
      this.camera.position.z = spawn.z;
    }

    this.checkpointRoomId = anchorRoom;
    this.graph.clearAllLocks();
    this.graph.protectPath(this.currentRoomId, anchorRoom);
    this.applySceneDoorLocks();

    this.message(`${this.currentSceneIndex}. ${this.currentScene.name}`, 2.0);
    this.runSceneCommands('onEnter');
    this.autoSave();
  }

  private applySceneDoorLocks(): void {
    this.graph.clearAllLocks();
    if (!DOORS_ALWAYS_UNLOCKED) {
      const edges = this.graph.getEdgesFrom(this.currentRoomId);
      const exitId = this.currentScene.exit.edgeId;
      for (const edge of edges) {
        const allowExit = edge.edgeId === exitId && this.canExitCurrentScene();
        edge.locked = !allowExit;
      }
    }

    for (const interactable of this.interactables) {
      if (interactable.kind !== 'DOOR' || !interactable.edgeId) {
        continue;
      }
      const edge = this.graph.getEdge(interactable.edgeId);
      const material = (interactable.mesh as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const locked = Boolean(edge?.locked && !DOORS_ALWAYS_UNLOCKED);
      material.color.set(locked ? '#331f1f' : '#9a8356');
      material.emissive.set(locked ? '#160000' : '#2e1a06');
      material.emissiveIntensity = locked ? 0.08 : 0.25;
    }

    this.updateBrainDoorGlyphs();
  }

  private updateBrainDoorGlyphs(): void {
    if (this.doorGlyphByEdgeId.size === 0) {
      return;
    }

    const targetRoomId =
      this.phase === 'SCENE' && this.brainState === 'spawned' && this.brainSpawnChoice
        ? this.brainSpawnChoice.roomId
        : null;
    const pulse = 0.68 + Math.sin(nowSeconds() * 5.2) * 0.32;
    const guidanceByEdgeId = new Map<string, DoorGuidanceColor>();

    if (targetRoomId) {
      const outgoingEdges = this.graph.getEdgesFrom(this.currentRoomId).map((edge) => ({
        edgeId: edge.edgeId,
        toRoomId: edge.toRoomId
      }));
      const guidance = resolveBrainDoorGuidance({
        currentRoomId: this.currentRoomId,
        targetRoomId,
        outgoingEdges,
        resolvePathLength: (fromRoomId, toRoomId) => {
          if (fromRoomId === toRoomId) {
            return 0;
          }
          const path = this.graph.findPath(fromRoomId, toRoomId, true);
          return path.length > 0 ? path.length : Number.POSITIVE_INFINITY;
        }
      });
      guidance.forEach((color, edgeId) => guidanceByEdgeId.set(edgeId, color));
    }

    for (const interactable of this.interactables) {
      if (interactable.kind !== 'DOOR' || !interactable.edgeId) {
        continue;
      }
      const glyph = this.doorGlyphByEdgeId.get(interactable.edgeId);
      if (!glyph) {
        continue;
      }

      const mat = glyph.material as THREE.MeshBasicMaterial;
      if (!targetRoomId) {
        glyph.visible = false;
        mat.opacity = 0;
        glyph.scale.set(1, 1, 1);
        continue;
      }

      const color = guidanceByEdgeId.get(interactable.edgeId) ?? 'RED';
      const isGreen = color === 'GREEN';
      glyph.visible = true;
      mat.color.set(isGreen ? BRAIN_DOOR_GUIDE_GREEN : BRAIN_DOOR_GUIDE_RED);
      mat.opacity = isGreen
        ? THREE.MathUtils.lerp(BRAIN_DOOR_GUIDE_GREEN_OPACITY_MIN, BRAIN_DOOR_GUIDE_GREEN_OPACITY_MAX, pulse)
        : THREE.MathUtils.lerp(BRAIN_DOOR_GUIDE_RED_OPACITY_MIN, BRAIN_DOOR_GUIDE_RED_OPACITY_MAX, pulse);
      const scale = THREE.MathUtils.lerp(0.94, 1.1, pulse);
      glyph.scale.set(scale, scale, 1);
    }
  }

  private spawnBrain(): void {
    const scene = this.currentScene;
    if (!scene) {
      return;
    }

    if (!this.brainSpawnChoice) {
      const option = this.rng.pickWeighted(scene.brain.spawnOptions);
      this.brainSpawnChoice = { roomId: option.roomId, socket: option.socket };
    }

    this.brainState = 'spawned';
    if (this.brainSpawnChoice.roomId === this.currentRoomId) {
      this.createBrainMesh();
    }
  }

  private createBrainMesh(): void {
    if (!this.brainSpawnChoice) {
      return;
    }
    this.clearBrainMesh();

    const room = getRoom(this.brainSpawnChoice.roomId);
    const socket = room.sockets[this.brainSpawnChoice.socket] ?? room.sockets.center;

    const geometry = new THREE.IcosahedronGeometry(0.28, 1);
    const material = new THREE.MeshStandardMaterial({
      color: '#f2c53d',
      emissive: '#a55c02',
      emissiveIntensity: 1.2,
      roughness: 0.35,
      metalness: 0.1
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(socket[0], socket[1] + 0.35, socket[2]);
    mesh.userData.pulse = this.rng.next() * Math.PI * 2;

    this.propsGroup.add(mesh);
    this.brainMesh = mesh;
    this.interactables.push({
      id: 'brain',
      kind: 'BRAIN',
      mesh,
      label: 'Take Yellow Brain'
    });
  }

  private clearBrainMesh(): void {
    if (this.brainMesh) {
      this.propsGroup.remove(this.brainMesh);
      this.interactables = this.interactables.filter((i) => i.mesh !== this.brainMesh);
      this.brainMesh.geometry.dispose();
      const material = this.brainMesh.material as THREE.Material;
      material.dispose();
      this.brainMesh = null;
    }
  }

  private pickupBrain(): void {
    if (this.brainState !== 'spawned') {
      return;
    }

    this.clearBrainMesh();
    this.brainState = 'carried';
    this.carriedBrainScene = this.currentSceneIndex;
    this.brainTripStartedAt = nowSeconds();
    this.brainTripUntilSec = this.brainTripStartedAt + BRAIN_TRIP_DURATION_SEC;
    this.postBrainWindowSec = 12;
    this.addTension(tuning.tension.brainPickupSpike);
    this.lastProgressAt = nowSeconds();

    this.message(`Brain ${this.currentSceneIndex} carried. Reach the exit.`, 1.8);
    this.runSceneCommands('onBrainPickup');
    this.playSceneDialogue();

    this.applySceneDoorLocks();
  }

  private applyRabbitVisualProfile(): ReturnType<typeof getRabbitVisualProfile> {
    const profile = getRabbitVisualProfile(this.rabbitState, this.rabbitMode);
    const textureUrl = profile?.textureUrl?.trim();
    const key = `${this.rabbitState}|${this.rabbitMode}|${textureUrl ?? ''}|${profile?.scale ?? 1}|${profile?.emissiveHex ?? ''}|${profile?.animationMs ?? 0}`;
    if (this.rabbitVisualTextureKey === key) {
      return profile;
    }

    const texture = this.rabbitVisualFactory.getTexture(textureUrl, this.rabbitFallbackTexture, (nextTexture) => {
      this.rabbitMaterial.map = nextTexture;
      this.rabbitMaterial.needsUpdate = true;
    });
    this.rabbitMaterial.map = texture;

    const emissiveHex = profile?.emissiveHex ?? '#f6f2c7';
    this.rabbitMaterial.color.set('#f6f2c7');
    this.rabbitMaterial.emissive.set(emissiveHex);
    this.rabbitMaterial.emissiveIntensity = profile?.emissiveHex ? 0.18 : 0;
    this.rabbitMaterial.needsUpdate = true;

    this.rabbitVisualTextureKey = key;
    this.rabbitVisualProfileAnimationMs = profile?.animationMs ?? 0;
    return profile;
  }

  private getRabbitVisualScale(now: number): number {
    const profile = this.applyRabbitVisualProfile();
    const baseScale = profile?.scale ?? 1;
    const animationMs = profile?.animationMs;
    if (!animationMs || animationMs <= 0) {
      return baseScale;
    }
    const pulse = Math.sin((now * 1000) / animationMs * Math.PI * 2) * 0.03;
    return baseScale * (1 + pulse);
  }

  private getRabbitVisualStateTag(): string {
    return getRabbitVisualProfile(this.rabbitState, this.rabbitMode)?.visualAssetId ?? `${this.rabbitState}|${this.rabbitMode}`;
  }

  private updateRabbitMenaceReadiness(dt: number, rabbitDistance: number): void {
    if (dt <= 0) {
      return;
    }

    if (this.phase === 'MENU' || this.phase === 'WIN') {
      this.rabbitMenaceReadiness = Math.max(0, this.rabbitMenaceReadiness - dt);
      return;
    }

    const stillnessSignal = clamp01((this.stillnessSec - 0.8) / 3);
    const panicSignal = clamp01(this.panicLookSec / 1.8);
    const fixationSignal = clamp01(this.doorFixatedSec / 2.6);
    const proximitySignal = this.rabbitVisible ? clamp01((10 - rabbitDistance) / 7) : 0;
    const stareSignal = clamp01(this.rabbitStareSec / 1.2);
    const escapeSignal = this.rabbitState === 'CHASE' && this.moveForwardIntent < 0 ? 1 : 0;
    const corridorSignal = this.phase === 'CONNECTOR' ? clamp01(this.corridorPressureSec / 4) : 0;

    const pressureSignal = clamp01(
      0.2 * stillnessSignal +
        0.16 * panicSignal +
        0.14 * fixationSignal +
        0.2 * proximitySignal +
        0.16 * stareSignal +
        0.12 * corridorSignal +
        0.1 * escapeSignal +
        (this.rabbitState === 'PRESSURE' || this.rabbitState === 'CAPTURE' ? 0.14 : 0)
    );
    const baselineDecay =
      this.rabbitState === 'COOLDOWN'
        ? 0.62
        : this.rabbitState === 'HIDDEN'
          ? 0.35
          : this.rabbitState === 'CAPTURE'
            ? 0.4
            : 0.2;
    const hiddenPenalty = this.rabbitVisible ? 0 : 0.12;
    const capturePenalty = this.rabbitState === 'PRESSURE' ? 0.06 : 0;
    const delta = (pressureSignal - baselineDecay - hiddenPenalty - capturePenalty + 0.08) * dt;

    if (this.rabbitState === 'CAPTURE') {
      this.rabbitMenaceReadiness = clamp01(this.rabbitMenaceReadiness + delta * 1.3);
    } else {
      this.rabbitMenaceReadiness = clamp01(this.rabbitMenaceReadiness + delta);
    }
  }

  private resetRabbitMenaceState(): void {
    this.rabbitMenaceReadiness = 0;
    this.rabbitVanishBurstUntilSec = -100;
  }

  private startRabbitVanishBurst(
    scenePacing: { sceneRelocationVisibilityScale?: number } | undefined,
    boostSec = 0
  ): void {
    const readiness = clamp01(this.rabbitMenaceReadiness);
    const pacingScale = clamp01(scenePacing?.sceneRelocationVisibilityScale ?? 1);
    const baseDuration = THREE.MathUtils.lerp(0.16, 0.48, readiness) * THREE.MathUtils.lerp(0.82, 1.18, pacingScale);
    const phaseScale = this.phase === 'CONNECTOR' ? 0.88 : 1;
    const jitter = (this.rng.next() - 0.5) * 0.09;
    const durationSec = Math.max(0.08, baseDuration * phaseScale + boostSec + jitter);
    this.rabbitVanishBurstUntilSec = nowSeconds() + durationSec;
  }

  private updateRabbit(dt: number): void {
    const room = getRoom(this.currentRoomId);
    const playerPos = this.camera.position;
    const now = nowSeconds();
    const assistActive = isCatchAssistActive(now, this.catchAssistUntilSec);
    const scenePacing = getRabbitScenePacing(this.currentSceneIndex);
    let rabbitDistance = this.rabbitMesh.position.distanceTo(playerPos);
    this.updateRabbitMenaceReadiness(dt, rabbitDistance);

    const intensity = this.computeDirectorIntensity();
    const safeZoneBlockedChase = this.isEarlySafeZoneRoom();
    const scene11Unlocked =
      this.currentSceneIndex !== 11 || this.phase !== 'SCENE' || this.carriedBrainScene === 11;
    const previousRabbitState = this.rabbitState;
    const stateResolution = resolveRabbitState({
      phase: this.phase,
      rabbitMode: this.rabbitMode,
      rabbitState: this.rabbitState,
      rabbitCooldownSec: this.rabbitCooldownSec,
      safeZoneBlockedChase,
      catchAssistActive: assistActive,
      catchesInCurrentScene: this.catchesInCurrentScene,
      scenePacing,
      scene11Unlocked,
      currentSceneIndex: this.currentSceneIndex,
      tension: this.tension,
      postBrainWindowSec: this.postBrainWindowSec,
      doorsAlwaysUnlocked: DOORS_ALWAYS_UNLOCKED,
      directorIntensity: intensity,
      bankedBrains: this.banks.size,
      rabbitMenaceReadiness: this.rabbitMenaceReadiness
    });
    this.rabbitState = stateResolution.nextState;
    this.rabbitCooldownSec = stateResolution.nextCooldownSec;
    this.applyRabbitVisualProfile();
    if (
      previousRabbitState !== this.rabbitState &&
      this.rabbitState === 'OBSERVE' &&
      this.rabbitMenaceReadiness >= 0.5
    ) {
      this.startRabbitVanishBurst(scenePacing, 0.03);
    }
    if (stateResolution.forceHidden) {
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }

    if (
      this.rabbitState !== 'CHASE' &&
      this.rabbitState !== 'CAPTURE' &&
      now < this.rabbitVanishBurstUntilSec
    ) {
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }

    const spawnPoints = room.spawnPoints.rabbit.map((s) => vecFromTuple(s));
    const relocationAllowed = canRelocateByOcclusion(now, this.rabbitTeleportWindowUntilSec);
    const needsRelocation = shouldAttemptRabbitRelocation({
      nowSec: now,
      rabbitLastTeleportAtSec: this.rabbitLastTeleportAt,
      phase: this.phase,
      rabbitState: this.rabbitState,
      tier: stateResolution.tier,
      relocationAllowed,
      scenePacing
    });

    if (needsRelocation) {
      let candidateIndexes = spawnPoints.map((_, index) => index);
      if (this.rabbitState !== 'CHASE' && this.rabbitState !== 'CAPTURE') {
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        forward.y = 0;
        const sideOrRearIndexes = collectSideOrRearSpawnIndexes(
          spawnPoints,
          { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
          { x: forward.x, y: forward.y, z: forward.z }
        );
        if (
          sideOrRearIndexes.length > 0 &&
          shouldPreferSideRearSpawns(this.phase, scenePacing, () => this.rng.next())
        ) {
          candidateIndexes = sideOrRearIndexes;
        }
      }

      const spawnIndex = pickSpawnIndexWithAntiRepeat(
        candidateIndexes,
        this.rabbitLastSpawnIndex,
        () => this.rng.next()
      );
      if (spawnIndex >= 0) {
        const pick = spawnPoints[spawnIndex]!;
        this.rabbitMesh.position.copy(pick);
        this.rabbitLastTeleportAt = now;
        this.rabbitLastSpawnIndex = spawnIndex;
        this.rabbitTeleportWindowUntilSec = now + 0.08;
        const visibilityChance = rabbitRelocationVisibilityChance({
          phase: this.phase,
          rabbitState: this.rabbitState,
          rabbitMode: this.rabbitMode,
          tier: stateResolution.tier,
          scenePacing
        });
        this.rabbitVisible = visibilityChance > 0 && this.rng.chance(visibilityChance);
        this.rabbitMesh.visible = this.rabbitVisible;
      }
    }

    if (this.rabbitState === 'CHASE') {
      this.rabbitVisible = true;
      this.rabbitMesh.visible = true;
      const playerForward = new THREE.Vector3();
      this.camera.getWorldDirection(playerForward);
      playerForward.y = 0;
      if (playerForward.lengthSq() > 0.0001) {
        playerForward.normalize();
      } else {
        playerForward.set(0, 0, 1);
      }

      const leadStrength = clamp01(this.tension * 0.72 + (this.phase === 'CONNECTOR' ? 0.26 : 0));
      const leadDistance =
        THREE.MathUtils.lerp(0.45, 1.95, leadStrength) *
        THREE.MathUtils.lerp(0.58, 1, clamp01(this.moveForwardIntent));
      const chaseTarget = new THREE.Vector3().copy(playerPos).addScaledVector(playerForward, leadDistance);

      const toward = new THREE.Vector3().subVectors(chaseTarget, this.rabbitMesh.position);
      toward.y = 0;
      const dist = toward.length();
      toward.normalize();

      const distanceScalar = dist > 5.3 ? 1.24 : dist < 2 ? 0.84 : 1;
      const menaceChaseScale = 1 + this.rabbitMenaceReadiness * 0.22;
      const chaseSpeed =
        (1.8 + this.currentSceneIndex * 0.16 + this.tension * 1.2 + (this.phase === 'CONNECTOR' ? 0.14 : 0)) *
        distanceScalar *
        menaceChaseScale;
      this.rabbitMesh.position.addScaledVector(toward, chaseSpeed * dt);
      this.rabbitMesh.position.y = 1.05;
      this.tryRabbitFeint(room, playerPos, toward, now);
      this.tryRabbitLaneCut(room, playerPos, now);

      const toPlayerNow = new THREE.Vector3().subVectors(playerPos, this.rabbitMesh.position);
      toPlayerNow.y = 0;
      const captureDistance = toPlayerNow.length();
      if (captureDistance > 0.0001) {
        toPlayerNow.normalize();
      }
      this.checkCapture(captureDistance, toPlayerNow);
    } else if (this.rabbitVisible) {
      const wobble = Math.sin(now * 4.2) * 0.02;
      this.rabbitMesh.position.y = 1.0 + wobble;
    }

    rabbitDistance = this.rabbitMesh.position.distanceTo(playerPos);

    this.enforceRabbitPresenceRules(room);

    if (this.rabbitVisible) {
      const profileScale = this.getRabbitVisualScale(now);
      const silhouettePulse = 1 + Math.sin(now * 10.5) * tuning.presentation.silhouettePulse * 0.06;
      const scale = Math.max(0.25, profileScale * silhouettePulse);
      this.rabbitMesh.scale.set(scale, scale, scale);
      this.rabbitMesh.quaternion.copy(this.camera.quaternion);
    } else {
      this.rabbitMesh.scale.set(1, 1, 1);
    }

    if (rabbitDistance < 9 && this.rabbitVisible) {
      const gazeDir = new THREE.Vector3();
      this.camera.getWorldDirection(gazeDir);
      const toRabbit = new THREE.Vector3().subVectors(this.rabbitMesh.position, this.camera.position).normalize();
      const dot = gazeDir.dot(toRabbit);
      const stareThreshold =
        this.rabbitState === 'PRESSURE'
          ? 0.42
          : Math.max(0.28, 0.52 - this.rabbitMenaceReadiness * 0.16);
      if (dot > 0.94) {
        this.rabbitStareSec += dt;
      } else {
        this.rabbitStareSec = Math.max(0, this.rabbitStareSec - dt * 2);
      }

      if (this.rabbitStareSec > stareThreshold && this.rabbitState !== 'CHASE') {
        const vanishBoost =
          this.rabbitState === 'PRESSURE' ? 0.06 : this.rabbitMenaceReadiness > 0.55 ? 0.12 : 0.03;
        this.startRabbitVanishBurst(scenePacing, vanishBoost);
        this.rabbitVisible = false;
        this.rabbitMesh.visible = false;
      }
    }

    if (shouldHideRabbitForAudioOnlySceneModes(this.phase, this.rabbitMode, this.rabbitState)) {
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }

    if (
      shouldHideRabbitAfterFullFlashPeek(
        this.phase,
        this.rabbitMode,
        this.rabbitVisible,
        this.rabbitState,
        now,
        this.rabbitLastTeleportAt
      )
    ) {
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }

    if (shouldExitRabbitCooldown(this.rabbitState, this.rabbitCooldownSec)) {
      this.rabbitState = 'STALK';
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }
  }

  private enforceRabbitPresenceRules(room: RoomDef): void {
    const now = nowSeconds();
    if (
      now < this.rabbitVanishBurstUntilSec &&
      this.rabbitState !== 'CHASE' &&
      this.rabbitState !== 'CAPTURE'
    ) {
      return;
    }

    if (
      this.phase !== 'SCENE' ||
      !this.rabbitVisible ||
      this.rabbitState === 'CHASE' ||
      this.rabbitState === 'CAPTURE' ||
      this.rabbitMode === 'AUDIO_ONLY' ||
      this.rabbitMode === 'PHONE_VOICE' ||
      this.rabbitMode === 'BEHIND_DOOR_AUDIO'
    ) {
      return;
    }

    const toRabbit = new THREE.Vector3().subVectors(this.rabbitMesh.position, this.camera.position);
    toRabbit.y = 0;
    if (toRabbit.lengthSq() < 0.0001) {
      return;
    }

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) {
      return;
    }
    forward.normalize();
    const rabbitForward = toRabbit.clone().normalize();
    const frontDot = forward.dot(rabbitForward);
    if (
      !shouldForceFrontalRetreat(
        frontDot,
        this.rabbitMode,
        getRabbitScenePacing(this.currentSceneIndex),
        this.rabbitMenaceReadiness
      )
    ) {
      return;
    }

    const spawnPoints = room.spawnPoints.rabbit.map((spawn) => vecFromTuple(spawn));
    const scenePacing = getRabbitScenePacing(this.currentSceneIndex);
    const sideOrRearIndexes = collectSideOrRearSpawnIndexes(
      spawnPoints,
      { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      { x: forward.x, y: forward.y, z: forward.z }
    );

    if (sideOrRearIndexes.length === 0) {
      if (this.rabbitMode !== 'FULL_FLASH') {
        this.rabbitVisible = false;
        this.rabbitMesh.visible = false;
      }
      return;
    }

    const selectedIndex = pickSpawnIndexWithAntiRepeat(
      sideOrRearIndexes,
      this.rabbitLastSpawnIndex,
      () => this.rng.next()
    );
    if (selectedIndex < 0) {
      return;
    }
    const selected = spawnPoints[selectedIndex]!;
    this.rabbitMesh.position.set(selected.x, 1.0, selected.z);
    this.rabbitLastTeleportAt = nowSeconds();
    this.rabbitLastSpawnIndex = selectedIndex;
    if (this.rabbitState === 'PRESSURE' || this.rabbitMenaceReadiness > 0.5) {
      this.startRabbitVanishBurst(scenePacing);
    }
    if (this.rabbitMode !== 'FULL_FLASH') {
      this.rabbitVisible = false;
      this.rabbitMesh.visible = false;
    }
  }

  private checkCapture(distance: number, toRabbitDir: THREE.Vector3): void {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const rabbitBehind = forward.dot(toRabbitDir) < 0.25;

    if (!shouldTriggerRabbitCapture(distance, tuning.capture.radius, rabbitBehind, this.tension)) {
      return;
    }

    this.triggerCapture();
  }

  private tryRabbitFeint(
    room: RoomDef,
    playerPos: THREE.Vector3,
    towardPlayer: THREE.Vector3,
    now: number
  ): void {
    const distance = this.rabbitMesh.position.distanceTo(playerPos);
    if (distance < 2.2 || distance > 7.4) {
      return;
    }
    if (now - this.lastRabbitFeintAt < 2.6) {
      return;
    }

    const chance = 0.03 + this.tension * 0.07 + (this.phase === 'CONNECTOR' ? 0.03 : 0);
    if (!this.rng.chance(chance)) {
      return;
    }

    const side = new THREE.Vector3(-towardPlayer.z, 0, towardPlayer.x);
    if (side.lengthSq() < 0.0001) {
      return;
    }
    side.normalize();
    if (this.rng.chance(0.5)) {
      side.multiplyScalar(-1);
    }

    const candidate = new THREE.Vector3()
      .copy(playerPos)
      .addScaledVector(towardPlayer, -THREE.MathUtils.lerp(2.1, 3.2, this.rng.next()))
      .addScaledVector(side, THREE.MathUtils.lerp(0.9, 2.1, this.rng.next()));

    const halfX = room.size[0] * 0.5 - 0.9;
    const halfZ = room.size[2] * 0.5 - 0.9;
    candidate.x = THREE.MathUtils.clamp(candidate.x, -halfX, halfX);
    candidate.z = THREE.MathUtils.clamp(candidate.z, -halfZ, halfZ);

    const offset = new THREE.Vector3().subVectors(candidate, playerPos);
    offset.y = 0;
    if (offset.lengthSq() < 0.0001) {
      offset.set(0, 0, 1);
    }
    if (offset.length() < 1.75) {
      offset.normalize();
      candidate.copy(playerPos).addScaledVector(offset, 1.75);
      candidate.x = THREE.MathUtils.clamp(candidate.x, -halfX, halfX);
      candidate.z = THREE.MathUtils.clamp(candidate.z, -halfZ, halfZ);
    }

    this.rabbitMesh.position.x = candidate.x;
    this.rabbitMesh.position.z = candidate.z;
    this.rabbitMesh.position.y = 1.05;
    this.lastRabbitFeintAt = now;
    this.addTension(0.02 + this.corridorPressureSec * 0.002);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.26);
    this.lightPulseUntilSec = now + 0.14;
    if (this.rng.chance(0.35)) {
      this.message('Blink.', 0.25);
    }
  }

  private tryRabbitLaneCut(room: RoomDef, playerPos: THREE.Vector3, now: number): void {
    if (this.rabbitState !== 'CHASE' || this.phase === 'PRESSURE' || this.isEarlySafeZoneRoom()) {
      return;
    }
    if (now - this.lastRabbitLaneCutAt < 2.8) {
      return;
    }

    const distance = this.rabbitMesh.position.distanceTo(playerPos);
    if (distance < 3.1 || distance > 8.6) {
      return;
    }

    const retreating = this.moveForwardIntent < 0;
    const pressure = clamp01(this.tension * 0.8 + this.corridorPressureSec * 0.12 + (this.phase === 'CONNECTOR' ? 0.24 : 0));
    if (!retreating && pressure < 0.82) {
      return;
    }

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) {
      return;
    }
    forward.normalize();

    const side = new THREE.Vector3(-forward.z, 0, forward.x);
    if (side.lengthSq() < 0.0001) {
      return;
    }
    side.normalize();
    if (this.rng.chance(0.5)) {
      side.multiplyScalar(-1);
    }

    const ahead = THREE.MathUtils.lerp(1.6, 2.9, pressure);
    const lateral = THREE.MathUtils.lerp(1.2, 2.2, this.rng.next());
    const candidate = new THREE.Vector3().copy(playerPos).addScaledVector(forward, ahead).addScaledVector(side, lateral);

    const halfX = room.size[0] * 0.5 - 0.9;
    const halfZ = room.size[2] * 0.5 - 0.9;
    candidate.x = THREE.MathUtils.clamp(candidate.x, -halfX, halfX);
    candidate.z = THREE.MathUtils.clamp(candidate.z, -halfZ, halfZ);

    const offset = new THREE.Vector3().subVectors(candidate, playerPos);
    offset.y = 0;
    if (offset.length() < 1.9) {
      if (offset.lengthSq() < 0.0001) {
        offset.set(0, 0, 1);
      }
      offset.normalize();
      candidate.copy(playerPos).addScaledVector(offset, 1.9);
      candidate.x = THREE.MathUtils.clamp(candidate.x, -halfX, halfX);
      candidate.z = THREE.MathUtils.clamp(candidate.z, -halfZ, halfZ);
    }

    const laneGap = new THREE.Vector3().subVectors(candidate, this.rabbitMesh.position);
    laneGap.y = 0;
    if (laneGap.length() < 1.1) {
      return;
    }

    this.rabbitMesh.position.set(candidate.x, 1.05, candidate.z);
    this.rabbitLastTeleportAt = now;
    this.lastRabbitLaneCutAt = now;
    this.addTension(0.018 + pressure * 0.01);
    this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.24 + pressure * 0.08);
    this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.11);

    if (retreating || this.rng.chance(0.36)) {
      this.audio.playThreatCue('FRONT', 0.42 + pressure * 0.16);
    }
    if (retreating && this.rng.chance(0.4)) {
      this.message('Cut off.', 0.24);
    }
  }

  private triggerCapture(): void {
    if (this.phase === 'PRESSURE') {
      return;
    }

    const now = nowSeconds();
    this.previousPhaseBeforeCapture = this.phase;
    this.phase = 'PRESSURE';
    this.rabbitState = 'CAPTURE';
    this.rabbitMesh.visible = true;
    this.rabbitVisible = true;

    this.catchesCount += 1;
    this.pendingAssistGuideCue = false;
    const assist = resolveCaptureAssistOutcome({
      catchesInCurrentScene: this.catchesInCurrentScene,
      catchAssistUntilSec: this.catchAssistUntilSec,
      nowSec: now,
      phaseBeforeCapture: this.previousPhaseBeforeCapture,
      sceneIndex: this.currentSceneIndex
    });
    this.catchesInCurrentScene = assist.nextCatchesInCurrentScene;
    this.catchAssistUntilSec = assist.nextCatchAssistUntilSec;
    const assistGuideLockoutSec =
      this.previousPhaseBeforeCapture === 'CONNECTOR' ? this.currentConnector?.rules.guideLockoutSec ?? 10 : 10;
    const assistGuideCueMaxPerMinute =
      this.previousPhaseBeforeCapture === 'CONNECTOR' ? this.currentConnector?.rules.guideCueMaxPerMinute : undefined;
    if (assist.followup === 'RUN_DOORFRAME_WARM_GUIDE') {
      if (
        shouldTriggerAssistGuideCue(now, this.lastGuideCueAt, assistGuideLockoutSec) &&
        this.canDispatchGuideCue(now, assistGuideLockoutSec, assistGuideCueMaxPerMinute)
      ) {
        this.pendingAssistGuideCue = true;
      } else {
        this.message('Assist route active: keep forward pressure.', 0.9);
      }
    } else if (assist.followup === 'SHOW_ASSIST_MESSAGE') {
      this.message('Assist window armed.', 0.9);
    }
    this.catchDecayLockSec = tuning.tension.catchDecayLockSec;
    this.tension = applyCaptureTensionFloor(this.tension, tuning.tension.catchFloor);
    this.overdriveCharge = 0;
    this.overdriveSec = 0;
    this.executionWindowSec = 0;
    this.executionChain = 0;
    this.executionChainExpiresAt = -100;
    this.huntClockSec = 0;
    this.huntSignalUntilSec = -100;
    this.lastHuntSpikeAt = now;
    this.retreatDebtSec = 0;
    this.retreatSignalUntilSec = -100;
    this.lastRetreatSpikeAt = now;
    this.panicFunnelSec = 0;
    this.panicFunnelSignalUntilSec = -100;
    this.lastPanicFunnelAt = now;
    this.surgeSec = 0;
    this.surgeSignalUntilSec = -100;
    this.lastSurgeAt = now;
    this.noiseDebtSec = 0;
    this.noiseSignalUntilSec = -100;
    this.lastNoiseSpikeAt = now;
    this.pressureLaneBias = null;
    this.pressureLaneBiasUntil = -100;
    this.lastLaneShiftAt = now;
    this.gauntletShotsRemaining = 0;
    this.gauntletNextAt = -100;
    this.gauntletLane = null;
    this.lastGauntletAt = now;
    this.dreadWindowSec = 0;
    this.lastDreadWindowAt = now;
    this.telegraphMasteryChain = 0;
    this.telegraphMasteryUntilSec = -100;
    this.lastTelegraphMasteryAt = -100;
    this.lastExecutionSlipAt = -100;
    this.moveForwardIntent = 0;
    this.reticleKickMode = null;
    this.reticleKickUntilSec = 0;

    this.audio.pulseShock();
    this.message('again', 0.9);

    this.ui.fade.classList.add('shock');
    this.scheduleTransientTimeout(() => {
      this.ui.fade.classList.remove('shock');
      this.ui.fade.classList.add('show');
    }, tuning.capture.inputFreezeMs);

    this.captureRecoveryTimer = tuning.capture.fadeMs / 1000;
  }

  private finishCaptureRelocation(): void {
    this.ui.fade.classList.remove('show');
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    const now = nowSeconds();
    const relocation = resolveCaptureRelocationOutcome({
      previousPhaseBeforeCapture: this.previousPhaseBeforeCapture,
      connectorStartRoomId: this.currentConnector ? (this.currentConnector.roomFlow[0] ?? this.currentScene.anchorRoomId) : null,
      sceneAnchorRoomId: this.currentScene.anchorRoomId,
      checkpointRoomId: this.checkpointRoomId
    });
    this.currentRoomId = relocation.roomId;
    this.phase = relocation.phase;
    if (relocation.phase === 'CONNECTOR') {
      this.resetRuntimePressureState(now, now);
    } else {
      this.resetRuntimePressureState(-100, now);
    }

    this.buildRoom(this.currentRoomId);
    const room = getRoom(this.currentRoomId);
    const spawn = vecFromTuple(room.spawnPoints.player);
    this.camera.position.x = spawn.x;
    this.camera.position.z = spawn.z;

    this.rabbitState = 'COOLDOWN';
    this.rabbitCooldownSec = resolveCaptureCooldownSec(
      tuning.capture.cooldownMinSec,
      tuning.capture.cooldownMaxSec,
      () => this.rng.next()
    );
    this.rabbitMenaceReadiness = Math.min(1, this.rabbitMenaceReadiness + 0.28);
    this.pendingMesoEventId = null;
    this.pendingMesoFireAt = -100;

    this.graph.clearAllLocks();
    if (this.phase === 'SCENE') {
      this.applySceneDoorLocks();
    }

    if (this.pendingAssistGuideCue) {
      const cueNow = nowSeconds();
      const guideLockoutSec = this.phase === 'CONNECTOR' ? this.currentConnector?.rules.guideLockoutSec ?? 10 : 10;
      const dispatch = resolveCaptureAssistGuideDispatch({
        pendingAssistGuideCue: this.pendingAssistGuideCue,
        phaseAfterRelocation: this.phase,
        nowSec: cueNow,
        lastGuideCueAtSec: this.lastGuideCueAt,
        guideLockoutSec
      });
      if (dispatch === 'RUN_GUIDE_MESO') {
        this.fireMesoEvent('DOORFRAME_WARM_GUIDE');
      } else if (dispatch === 'SHOW_ASSIST_MESSAGE') {
        this.message('Assist window armed.', 0.9);
      }
      this.pendingAssistGuideCue = false;
    }

    this.autoSave();
  }

  private updateBrainPressure(): void {
    if (
      this.phase !== 'SCENE' ||
      this.brainState !== 'spawned' ||
      !this.brainMesh ||
      !this.brainSpawnChoice ||
      this.brainSpawnChoice.roomId !== this.currentRoomId
    ) {
      return;
    }

    const scareKey = `${this.currentSceneIndex}:${this.brainSpawnChoice.roomId}:${this.brainSpawnChoice.socket}`;
    if (this.brainScareKey !== scareKey) {
      this.brainScareKey = scareKey;
      this.brainScareStage = 0;
    }

    const point: [number, number, number] = [
      this.brainMesh.position.x,
      this.brainMesh.position.y,
      this.brainMesh.position.z
    ];
    const direction = this.resolveThreatIntentDirection(point);
    const distance = this.brainMesh.position.distanceTo(this.camera.position);
    const now = nowSeconds();

    if (this.brainScareStage === 0 && this.isLookingTowardPoint(point, 0.7)) {
      this.triggerBrainScare(1, now, direction);
      return;
    }
    if (this.brainScareStage === 1 && distance <= BRAIN_SCARE_NEAR_DISTANCE) {
      this.triggerBrainScare(2, now, direction);
      return;
    }
    if (this.brainScareStage === 2 && distance <= BRAIN_SCARE_CLOSE_DISTANCE) {
      this.triggerBrainScare(3, now, direction);
    }
  }

  private triggerBrainScare(stage: 1 | 2 | 3, now: number, direction: ThreatIntentDirection): void {
    if (now - this.lastBrainScareAt <= BRAIN_SCARE_COOLDOWN_SEC) {
      return;
    }

    this.lastBrainScareAt = now;
    this.brainScareStage = stage;

    if (stage === 1) {
      this.audio.playPanicTick(0.34, direction);
      this.telegraphCueUntilSec = Math.max(this.telegraphCueUntilSec, now + 0.16);
      this.message('It is waiting.', 0.28);
      return;
    }

    if (stage === 2) {
      this.audio.playThreatCue(direction, 0.42);
      this.audio.playPanicTick(0.5, direction);
      this.telegraphReadPulseUntilSec = Math.max(this.telegraphReadPulseUntilSec, now + 0.16);
      this.addTension(0.012);
      return;
    }

    this.audio.silenceDrop(120);
    this.lastSilenceDropAt = now;
    this.audio.playPanicTick(0.72, direction);
    this.telegraphPanicSec = Math.min(2.2, this.telegraphPanicSec + 0.2);
    this.telegraphTickUntilSec = Math.max(this.telegraphTickUntilSec, now + 0.14);
    this.message('Grab it. Move.', 0.32);
    this.addTension(0.018);
  }

  private updateTension(dt: number): void {
    if (this.sprintingSec > 0.01) {
      this.addTension(tuning.tension.sprintPerSecond * dt);
    }

    if (this.panicLookSec > 0.01) {
      this.addTension(tuning.tension.panicLookPerSecond * dt);
    }

    if (this.rabbitVisible) {
      const distance = this.rabbitMesh.position.distanceTo(this.camera.position);
      if (distance < 4) {
        this.addTension(tuning.tension.rabbitNear4PerSecond * dt);
      }
      if (distance < 2) {
        this.addTension(tuning.tension.rabbitNear2PerSecond * dt);
      }
    }

    const inSafeZone = this.isEarlySafeZoneRoom();
    const safeZoneDecay = inSafeZone ? 1.5 : 1;

    if (this.stillnessDecayAppliedSec > 0 && this.catchDecayLockSec <= 0) {
      const decayMul = this.hasLesson('STILLNESS_PROTOCOL') ? 1.35 : 1;
      const decay = tuning.tension.stillnessDecayPerSecond * decayMul * safeZoneDecay * dt;
      this.tension = Math.max(this.baseTensionFloor, this.tension - decay);
    }

    const protocolCalmActive =
      this.hasLesson('STILLNESS_PROTOCOL') &&
      this.phase === 'SCENE' &&
      this.stillnessSec > 2.1 &&
      this.rabbitState !== 'CHASE' &&
      this.threats.length === 0 &&
      !this.queuedThreatSpawn;
    if (protocolCalmActive) {
      this.addTension(-0.012 * safeZoneDecay * dt);
    } else if (this.stillnessProtocolActive && this.phase === 'SCENE') {
      this.addTension(0.018);
      if (this.rng.chance(0.4)) {
        this.message('Stillness broken.', 0.55);
      }
    }
    this.stillnessProtocolActive = protocolCalmActive;

    if (this.phase === 'CONNECTOR') {
      const masteryScalar = this.telegraphMasteryNormalized();
      if (masteryScalar > 0) {
        this.addTension(-(0.004 + masteryScalar * 0.009) * dt);
      }

      if (this.corridorPressureSec > 1.2) {
        const pressureScalar = clamp01((this.corridorPressureSec - 1.2) / 3.4);
        this.addTension((0.01 + pressureScalar * 0.03) * dt);
        const now = nowSeconds();
        if (pressureScalar > 0.35 && now - this.lastStallWarningAt > 3.4) {
          this.message('Move now.', 0.45);
          this.lastStallWarningAt = now;
        }
      }

      if (this.corridorFlowSec > 1.4) {
        const flowCalm = this.hasLesson('FORWARD_COMMIT') ? 0.013 : 0.008;
        this.addTension(-flowCalm * dt);
      }

      if (this.connectorTraverseChain >= 2) {
        const chainCalm = Math.min(0.017, 0.004 + this.connectorTraverseChain * 0.0018);
        this.addTension(-chainCalm * dt);
      }

      if (this.executionWindowSec > 0) {
        const executionCalm = 0.012 + this.executionNormalized() * 0.016;
        this.addTension(-executionCalm * dt);
      }

      if (this.huntClockSec > 2.2) {
        const huntScalar = clamp01((this.huntClockSec - 2.2) / 3.4);
        this.addTension((0.006 + huntScalar * 0.014) * dt);
      }

      if (this.retreatDebtSec > tuning.flow.retreatSpikeThreshold * 0.62) {
        const retreatScalar = this.retreatDebtNormalized();
        this.addTension((0.004 + retreatScalar * 0.01) * dt);
      }

      if (this.panicFunnelSec > 0) {
        const funnelScalar = this.panicFunnelNormalized();
        if (this.moveForwardIntent > 0) {
          this.addTension(-(0.008 + funnelScalar * 0.01) * dt);
        } else {
          this.addTension((0.006 + funnelScalar * 0.012) * dt);
        }
      }

      if (this.surgeSec > 0) {
        const surgeScalar = this.surgeNormalized();
        if (this.moveForwardIntent > 0) {
          this.addTension(-(0.005 + surgeScalar * 0.008) * dt);
        } else {
          this.addTension((0.007 + surgeScalar * 0.013) * dt);
        }
      }

      if (this.noiseDebtSec > tuning.flow.noiseSpikeThreshold * 0.52) {
        const noiseScalar = this.noiseDebtNormalized();
        this.addTension((0.003 + noiseScalar * 0.01) * dt);
      }
    }

    const now = nowSeconds();
    const assistActive = isCatchAssistActive(now, this.catchAssistUntilSec);
    const baseLostGuideSec = this.phase === 'CONNECTOR' ? this.currentConnector?.rules.lostGuideSec ?? 45 : 45;
    const lostGuideSec = effectiveLostGuideSec(baseLostGuideSec, assistActive, this.catchesInCurrentScene);
    const guideLockoutSec = this.phase === 'CONNECTOR' ? this.currentConnector?.rules.guideLockoutSec ?? 10 : 10;
    const guideCueMaxPerMinute = this.phase === 'CONNECTOR' ? this.currentConnector?.rules.guideCueMaxPerMinute : undefined;
    const noProgressSec = now - this.lastProgressAt;
    if (noProgressSec > lostGuideSec && this.phase !== 'PRESSURE') {
      this.addTension(tuning.tension.lostSpike * dt * 0.25);
      if (
        shouldTriggerGuideCue(
          now,
          noProgressSec,
          lostGuideSec,
          this.lastGuideCueAt,
          guideLockoutSec,
          this.rabbitCooldownSec
        ) &&
        this.canDispatchGuideCue(now, guideLockoutSec, guideCueMaxPerMinute)
      ) {
        this.rabbitState = 'GUIDE';
        this.message(assistActive ? 'Assist route active: follow the warmer doorframe.' : 'Follow the warmer doorframe.', 1.2);
        this.audio.playThreatCue('FRONT', 0.24);
        this.recordGuideCue(now);
      }
    }

    this.tension = clamp01(this.tension);
  }

  private addTension(delta: number): void {
    let applied = delta;
    if (delta > 0 && this.hasUpgrade('NERVE_SHIELD')) {
      applied *= 0.85;
    }
    this.tension = clamp01(this.tension + applied);
  }

  private updateLighting(): void {
    const room = getRoom(this.currentRoomId);
    const profile = lightingProfiles[room.lightingProfileId] ?? { ambient: 0.3, point: 0.8, color: '#ffd8bf' };
    const stallScalar = clamp01(this.corridorPressureSec / 4.5);
    const echoScalar = clamp01(this.phantomEchoes.length / 2);
    const chainScalar = clamp01(this.connectorTraverseChain / 6);
    const overdriveScalar = this.overdriveNormalized();
    const executionScalar = this.executionNormalized();
    const retreatScalar = this.retreatDebtNormalized();
    const funnelScalar = this.panicFunnelNormalized();
    const surgeScalar = this.surgeNormalized();
    const noiseScalar = this.noiseDebtNormalized();

    const high = this.tension > 0.7;
    const mid = this.tension > 0.35;

    let flicker = 1;
    if (mid) {
      const strength = high ? 0.22 : 0.08;
      flicker = 1 + Math.sin(performance.now() * 0.02 + this.currentSceneIndex) * strength;
    }
    if (stallScalar > 0.15) {
      flicker += Math.sin(performance.now() * 0.034 + this.currentSceneIndex * 0.3) * stallScalar * 0.16;
    }

    const comfortScale = this.comfortIntensityScale();
    const pulseMultiplier =
      nowSeconds() < this.lightPulseUntilSec ? 1 + (this.lightPulseStrength - 1) * comfortScale : 1;
    this.ambientLight.intensity =
      profile.ambient *
      THREE.MathUtils.lerp(
        1,
        0.55,
        this.tension +
          stallScalar * 0.22 +
          retreatScalar * 0.14 +
          funnelScalar * 0.08 -
          surgeScalar * 0.06 -
          noiseScalar * 0.06 +
          chainScalar * 0.16 -
          overdriveScalar * 0.12 -
          executionScalar * 0.16
      ) *
      flicker;
    this.pointLight.intensity =
      profile.point *
      THREE.MathUtils.lerp(
        1,
        0.45,
        this.tension +
          stallScalar * 0.24 +
          retreatScalar * 0.16 +
          funnelScalar * 0.1 -
          surgeScalar * 0.08 -
          noiseScalar * 0.08 +
          chainScalar * 0.1 -
          overdriveScalar * 0.2 -
          executionScalar * 0.22
      ) *
      flicker *
      pulseMultiplier;
    this.pointLight.color = new THREE.Color(profile.color);

    const fog = this.scene.fog as THREE.Fog;
    const fogPressure = clamp01(
        this.tension +
        stallScalar * 0.25 +
        retreatScalar * 0.17 +
        funnelScalar * 0.13 +
        surgeScalar * 0.11 +
        noiseScalar * 0.12 +
        echoScalar * 0.2 -
        chainScalar * 0.18 -
        overdriveScalar * 0.24 -
        executionScalar * 0.2
    );
    fog.near = THREE.MathUtils.lerp(5.5, 3.0, fogPressure);
    fog.far = THREE.MathUtils.lerp(24, 14, fogPressure);

    const vignetteCap = this.comfortModeEnabled
      ? tuning.comfort.vignetteCap * this.comfortIntensityScale()
      : tuning.comfort.vignetteCap;
    const vignette = Math.min(
      vignetteCap,
      Math.max(
        0.05,
          0.08 +
          this.tension * 0.24 +
          stallScalar * 0.06 +
          retreatScalar * 0.032 +
          funnelScalar * 0.02 -
          surgeScalar * 0.016 -
          noiseScalar * 0.016 +
          chainScalar * 0.03 -
          overdriveScalar * 0.04 -
          executionScalar * 0.028
      )
    );
    this.ui.root.style.setProperty('--vignette', `${vignette}`);
    this.ui.root.style.setProperty(
      '--scanline-strength',
      `${Math.max(0.04, 0.06 + this.tension * 0.18 + stallScalar * 0.04 + retreatScalar * 0.028 + funnelScalar * 0.02 + surgeScalar * 0.016 + noiseScalar * 0.016 + echoScalar * 0.03 - chainScalar * 0.015 - overdriveScalar * 0.025 - executionScalar * 0.022).toFixed(3)}`
    );
  }

  private updateAmbientProps(dt: number): void {
    if (this.animatedProps.length === 0) {
      return;
    }

    for (const animated of this.animatedProps) {
      animated.mesh.rotation.y += animated.spinSpeed * dt * (1 + this.tension * 0.18);
    }
  }

  private computeThreatDifficulty(): number {
    const floorScalar = (this.currentSceneIndex - 1) * 0.06;
    const bankScalar = this.banks.size * 0.03;
    const tensionScalar = this.tension * 0.28;
    const baseDifficulty = 1 + floorScalar + bankScalar + tensionScalar;
    return DOORS_ALWAYS_UNLOCKED
      ? baseDifficulty * (1 + UNLOCKED_DOOR_THREAT_DIFFICULTY_BONUS)
      : baseDifficulty;
  }

  private threatSpawnIntervalSec(): number {
    const mutatorScale = this.activeFloorMutator?.threatIntervalScale ?? 1;
    const masteryFactor = 1 - this.telegraphMasteryNormalized() * 0.12;
    const executionFactor = 1 - this.executionTempoNormalized() * (this.moveForwardIntent > 0 ? 0.16 : 0.08);
    const interval =
      ((tuning.abilities.threatSpawnIntervalSec * mutatorScale) / this.computeThreatDifficulty()) *
      masteryFactor *
      Math.max(0.74, executionFactor);
    return Math.max(1.82, interval);
  }

  private threatMaxActive(): number {
    const base = tuning.abilities.threatMaxActive;
    const bonus = this.currentSceneIndex >= 8 ? 1 : 0;
    const gauntletBonus = this.phase === 'CONNECTOR' && this.gauntletShotsRemaining > 0 ? 1 : 0;
    const retreatBonus = this.phase === 'CONNECTOR' && nowSeconds() < this.retreatSignalUntilSec ? 1 : 0;
    const funnelBonus = this.phase === 'CONNECTOR' && this.panicFunnelSec > 0.05 ? 1 : 0;
    const surgeBonus = this.phase === 'CONNECTOR' && this.surgeSec > 0.05 ? 1 : 0;
    const noiseBonus = this.phase === 'CONNECTOR' && nowSeconds() < this.noiseSignalUntilSec ? 1 : 0;
    return base + bonus + gauntletBonus + retreatBonus + funnelBonus + surgeBonus + noiseBonus;
  }

  private updateThreats(dt: number): void {
    if (this.phase === 'MENU' || this.phase === 'WIN') {
      this.clearThreats();
      return;
    }

    const now = nowSeconds();
    this.decayFocusStreak(dt, now);
    const spawnCadence = this.threatSpawnIntervalSec() * (this.surgeSec > 0 ? 0.78 : 1);

    const spawnWindowOpen =
      this.phase === 'CONNECTOR' ||
      (this.phase === 'SCENE' && (this.postBrainWindowSec > 0 || this.tension > 0.78));

    if (this.queuedThreatSpawn) {
      const readThreshold = resolveTelegraphReadThreshold(this.hasLesson('VOICE_PREDICTION'));
      const readingTelegraph = this.isLookingTowardPoint(this.queuedThreatSpawn.point, readThreshold);
      const timeToImpact = this.queuedThreatSpawn.at - now;
      if (this.phase === 'CONNECTOR' && timeToImpact > 0 && timeToImpact <= 0.36) {
        this.telegraphFinaleUntilSec = resolveTelegraphFinaleWindowUntil(
          this.phase,
          now,
          timeToImpact,
          this.telegraphFinaleUntilSec
        );
        const finaleTransition = resolveTelegraphFinaleTransition({
          phase: this.phase,
          timeToImpactSec: timeToImpact,
          readingTelegraph,
          moveForwardIntent: this.moveForwardIntent,
          finaleRewarded: this.telegraphFinaleRewarded,
          finalePenalized: this.telegraphFinalePenalized
        });

        if (finaleTransition.shouldReward) {
          const reward = resolveTelegraphFinaleRewardAdjustments(finaleTransition.finaleScalar);
          this.telegraphFinaleRewarded = true;
          this.corridorFlowSec = Math.min(5, this.corridorFlowSec + reward.flowDelta);
          this.corridorPressureSec = Math.max(0, this.corridorPressureSec + reward.pressureDelta);
          this.addOverdriveCharge(reward.overdriveChargeDelta);
          this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec + reward.panicDelta);
          this.telegraphReadPulseUntilSec = now + reward.readPulseSec;
          this.grantTelegraphMastery(reward.masteryDelta, now);
          if (this.rng.chance(0.5)) {
            this.message('Take the line.', 0.26);
          }
        } else if (finaleTransition.shouldPenalize) {
          const penalty = resolveTelegraphFinalePenaltyAdjustments(
            finaleTransition.finaleScalar,
            this.hasLesson('VOICE_PREDICTION')
          );
          this.telegraphFinalePenalized = true;
          this.telegraphPanicSec = Math.min(2.2, this.telegraphPanicSec + penalty.panicDelta);
          this.drainTelegraphMastery(penalty.masteryDrain);
          this.queuedThreatSpawn.at = Math.max(
            now + penalty.minLeadSec,
            this.queuedThreatSpawn.at - penalty.leadCompressSec
          );
          this.corridorPressureSec = Math.min(5, this.corridorPressureSec + penalty.pressureDelta);
          if (timeToImpact <= 0.17 && now - this.lastSilenceDropAt > 1.6) {
            this.audio.silenceDrop(95);
            this.lastSilenceDropAt = now;
          }
          if (this.rng.chance(0.45)) {
            this.message('Too late.', 0.24);
          }
        }
      }

      if (readingTelegraph) {
        this.telegraphReadSec = Math.min(1.2, this.telegraphReadSec + dt);
        this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec - dt * 2.1);
        if (this.phase === 'CONNECTOR') {
          const flowScalar = clamp01(this.corridorFlowSec / 5);
          if (this.moveForwardIntent > 0) {
            const commitProgress = resolveTelegraphForwardCommitProgress(dt, flowScalar);
            this.telegraphCommitSec = Math.min(1.2, this.telegraphCommitSec + commitProgress.commitDeltaSec);
            this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec + commitProgress.panicDelta);
            if (!this.telegraphCommitApplied && this.telegraphCommitSec >= 0.22) {
              this.telegraphCommitApplied = true;
              const commitApply = resolveTelegraphCommitApplyAdjustments(
                flowScalar,
                this.hasLesson('VOICE_PREDICTION')
              );
              this.queuedThreatSpawn.at = Math.min(
                now + commitApply.maxLeadSec,
                this.queuedThreatSpawn.at + commitApply.extendLeadSec
              );
              this.corridorFlowSec = Math.min(5, this.corridorFlowSec + commitApply.flowDelta);
              this.corridorPressureSec = Math.max(0, this.corridorPressureSec + commitApply.pressureDelta);
              this.addTension(commitApply.tensionDelta);
              this.addOverdriveCharge(commitApply.overdriveChargeDelta);
              this.telegraphReadPulseUntilSec = now + commitApply.readPulseSec;
              this.grantTelegraphMastery(commitApply.masteryDelta, now);
              if (this.rng.chance(0.6)) {
                this.message('Hold line.', 0.28);
              }
            }
          } else {
            this.telegraphCommitSec = Math.max(0, this.telegraphCommitSec - dt * 1.6);
            if (this.moveForwardIntent < 0) {
              const backpedal = resolveTelegraphBackpedalAdjustments(dt, this.moveForwardIntent);
              this.telegraphPanicSec = Math.min(2.2, this.telegraphPanicSec + backpedal.panicDelta);
              this.queuedThreatSpawn.at = Math.max(
                now + backpedal.minLeadSec,
                this.queuedThreatSpawn.at - backpedal.leadCompressSec
              );
            }
          }
        }
        if (!this.telegraphReadConfirmed && this.telegraphReadSec >= 0.24) {
          this.telegraphReadConfirmed = true;
          const reactionSec = now - this.telegraphStartedAt;
          const reactionWindow = resolveTelegraphReactionWindowSec(this.threatIntentDirection);
          if (this.phase === 'CONNECTOR') {
            const reward = resolveTelegraphReactionRewardAdjustments(
              reactionSec,
              reactionWindow,
              this.hasUpgrade('FAST_HANDS')
            );
            if (reward.eligible) {
              this.addTension(reward.tensionDelta);
              this.corridorFlowSec = Math.min(5, this.corridorFlowSec + reward.flowDelta);
              this.corridorPressureSec = Math.max(0, this.corridorPressureSec + reward.pressureDelta);
              this.addOverdriveCharge(reward.overdriveChargeDelta);
              this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec + reward.panicDelta);
              this.telegraphReadPulseUntilSec = now + reward.readPulseSec;
              this.grantTelegraphMastery(reward.masteryDelta, now);
              if (reward.pulseCooldownDelta < 0) {
                this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec + reward.pulseCooldownDelta);
              }
              if (reward.bombCooldownDelta < 0) {
                this.bombCooldownSec = Math.max(0, this.bombCooldownSec + reward.bombCooldownDelta);
              }
              if (now - this.lastSnapReadAt > 1.4) {
                this.lastSnapReadAt = now;
                this.message(this.threatIntentDirection === 'REAR' ? 'Snap read.' : 'Read it.', 0.28);
              }
            }
          }
        }
      } else {
        const unguidedDecay = resolveTelegraphUnguidedDecayAdjustments(dt, this.corridorPressureSec);
        this.telegraphReadSec = Math.max(0, this.telegraphReadSec + unguidedDecay.readDeltaSec);
        this.telegraphCommitSec = Math.max(0, this.telegraphCommitSec + unguidedDecay.commitDeltaSec);
        if (this.phase === 'CONNECTOR') {
          const pressureScalar = unguidedDecay.pressureScalar;
          this.telegraphPanicSec = Math.min(2.2, this.telegraphPanicSec + unguidedDecay.panicDelta);

          if (this.telegraphPanicSec > 0.44 && now - this.lastTelegraphCrushAt > 1.15) {
            this.lastTelegraphCrushAt = now;
            const crush = resolveTelegraphPanicCrushValues(this.telegraphPanicSec, this.hasLesson('VOICE_PREDICTION'));
            const crushAdjustments = resolveTelegraphPanicCrushAdjustments(pressureScalar);
            const minLead = crush.minLeadSec;
            const compress = crush.compressSec;
            this.queuedThreatSpawn.at = Math.max(now + minLead, this.queuedThreatSpawn.at - compress);
            this.corridorPressureSec = Math.min(5, this.corridorPressureSec + crushAdjustments.pressureDelta);
            this.addTension(crushAdjustments.tensionDelta);
            this.drainTelegraphMastery(crush.masteryDrain);
            this.pulseCooldownSec = Math.min(
              this.effectivePulseCooldownSec(),
              this.pulseCooldownSec + crushAdjustments.pulseCooldownDelta
            );
            this.bombCooldownSec = Math.min(
              this.effectiveBombCooldownSec(),
              this.bombCooldownSec + crushAdjustments.bombCooldownDelta
            );
            if (this.threatIntentDirection) {
              this.triggerTelegraphCue(this.threatIntentDirection, crushAdjustments.cueBoostIntensity);
            }
            if (this.rng.chance(0.42)) {
              this.message('Commit now.', 0.28);
            }
          }
        }
      }

      if (this.phase === 'CONNECTOR') {
        const tickPlan = resolveTelegraphTickPlan({
          phase: this.phase,
          panicSec: this.telegraphPanicSec,
          commitSec: this.telegraphCommitSec,
          readSec: this.telegraphReadSec,
          queuedThreatAtSec: this.queuedThreatSpawn?.at ?? null,
          nowSec: now,
          lastTickAtSec: this.lastTelegraphTickAt
        });
        if (tickPlan.shouldTick) {
          this.lastTelegraphTickAt = tickPlan.nextLastTickAtSec;
          this.audio.playPanicTick(tickPlan.tickIntensity, this.threatIntentDirection ?? 'FRONT');
          this.telegraphTickUntilSec = tickPlan.nextTickUntilSec;
        }
      }
    } else {
      this.telegraphPanicSec = decayTelegraphIdlePanicSec(this.telegraphPanicSec, dt);
      this.resetTelegraphWindowState({ resetPanic: false });
    }

    if (this.queuedThreatSpawn && now >= this.queuedThreatSpawn.at) {
      const finaleRewardedAtSpawn = this.telegraphFinaleRewarded;
      const finalePenalizedAtSpawn = this.telegraphFinalePenalized;
      const predictionThreshold = resolveTelegraphSpawnPredictionThreshold(
        this.hasLesson('VOICE_PREDICTION'),
        finaleRewardedAtSpawn
      );
      const predictionRead = this.telegraphReadSec >= predictionThreshold;
      const spawnScalars = resolveTelegraphSpawnScalars({
        panicSec: this.telegraphPanicSec,
        commitSec: this.telegraphCommitSec,
        finalePenalizedAtSpawn
      });
      this.spawnThreatAt(
        this.queuedThreatSpawn.point,
        this.queuedThreatSpawn.profile,
        now,
        predictionRead,
        this.queuedThreatSpawn.fromGauntlet,
        this.queuedThreatSpawn.fromRetreat,
        this.queuedThreatSpawn.fromFunnel,
        this.queuedThreatSpawn.fromSurge,
        this.queuedThreatSpawn.fromNoise,
        spawnScalars.panicScalarAtSpawn,
        spawnScalars.commitScalarAtSpawn
      );
      const finaleAdjustments = resolveTelegraphSpawnFinaleAdjustments(
        this.phase,
        finaleRewardedAtSpawn,
        finalePenalizedAtSpawn
      );
      if (finaleAdjustments.tensionDelta > 0) {
        this.addTension(finaleAdjustments.tensionDelta);
      }
      this.corridorFlowSec = Math.max(0, Math.min(5, this.corridorFlowSec + finaleAdjustments.flowDelta));
      this.corridorPressureSec = Math.max(0, Math.min(5, this.corridorPressureSec + finaleAdjustments.pressureDelta));
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec + finaleAdjustments.pulseCooldownDelta);
      this.queuedThreatSpawn = null;
      this.threatIntentDirection = null;
      this.resetTelegraphWindowState({
        resetPanic: true,
        clearCue: true,
        resetTickClock: true
      });
      this.ui.root.classList.remove('telegraph-on');
    }

    if (
      canStartAmbientThreatSpawn({
        spawnWindowOpen,
        hasQueuedThreat: this.queuedThreatSpawn !== null,
        gauntletShotsRemaining: this.gauntletShotsRemaining,
        activeThreatCount: this.threats.length,
        maxActiveThreats: this.threatMaxActive(),
        nowSec: now,
        lastThreatSpawnAtSec: this.lastThreatSpawnAt,
        spawnCadenceSec: spawnCadence
      })
    ) {
      const dreadActive = this.phase === 'CONNECTOR' && this.dreadWindowSec > 0.05;
      const chance = resolveAmbientThreatSpawnChance(this.phase, dreadActive);
      if (this.rng.chance(chance)) {
        const room = getRoom(this.currentRoomId);
        const laneActive =
          this.phase === 'CONNECTOR' &&
          this.pressureLaneBias !== null &&
          now < this.pressureLaneBiasUntil;
        const laneBias = laneActive ? this.pressureLaneBias : null;
        const point = this.pickThreatSpawnPoint(room, laneBias);
        if (point) {
          const profile = dreadActive
            ? threatProfiles.find((entry) => entry.profileId === 'RUSHER') ?? this.chooseThreatProfile()
            : this.chooseThreatProfile();
        const intent = this.resolveThreatIntentDirection(point);
        const lead = resolveAmbientThreatLeadSec({
          hasVoicePrediction: this.hasLesson('VOICE_PREDICTION'),
          telegraphMs: this.activeFloorMutator?.telegraphMs ?? 520,
          leadJitterRoll: this.rng.next(),
          phase: this.phase,
          executionTempoNormalized: this.executionTempoNormalized(),
          dreadActive
        });
        this.queuedThreatSpawn = {
          at: now + lead,
            point,
            profile,
            fromGauntlet: false,
            fromRetreat: false,
            fromFunnel: false,
            fromSurge: false,
            fromNoise: false
          };
          this.threatIntentDirection = intent;
          this.triggerTelegraphCue(intent, 0.14);
          this.armTelegraphWindow(now);
          this.ui.root.classList.add('telegraph-on');
          const directedCue = formatDirectedTelegraphCue(intent, this.hasLesson('VOICE_PREDICTION'));
          this.message(`${profile.telegraphText}${directedCue}`, this.hasLesson('VOICE_PREDICTION') ? 0.6 : 0.45);
          if (dreadActive && this.rng.chance(0.45)) {
            this.message('Hold line.', 0.3);
          }

          const decoyChance = resolveDecoySpawnChance(profile.profileId, this.corridorPressureSec, this.phase);
          if (this.rng.chance(decoyChance)) {
            this.spawnPhantomEcho(room, point, profile, now);
          }
        }
      }
    }

    for (let echoIndex = this.phantomEchoes.length - 1; echoIndex >= 0; echoIndex -= 1) {
      const echo = this.phantomEchoes[echoIndex];
      const lifetime = Math.max(0.001, echo.expiresAt - echo.spawnedAt);
      const age01 = clamp01((now - echo.spawnedAt) / lifetime);
      if (age01 >= 1) {
        this.removePhantomEchoAt(echoIndex);
        continue;
      }

      echo.mesh.quaternion.copy(this.camera.quaternion);
      const pulse = 1 + Math.sin((now - echo.spawnedAt) * 16) * 0.08;
      echo.mesh.scale.set(1.03 * pulse, 1.03 * pulse, pulse);
      const mat = echo.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0.08, (1 - age01) * (0.48 + Math.sin((now - echo.spawnedAt) * 11) * 0.14));
    }

    for (let index = this.threats.length - 1; index >= 0; index -= 1) {
      const threat = this.threats[index];
      const toPlayer = new THREE.Vector3().subVectors(this.camera.position, threat.mesh.position);
      toPlayer.y = 0;
      const distance = toPlayer.length();
      if (distance > 0.001) {
        toPlayer.normalize();
        const lateralPhase = (now - threat.spawnedAt) * threat.profile.wobbleHz + threat.lateralSeed;
        const lateral = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).multiplyScalar(
          Math.sin(lateralPhase) * threat.profile.wobbleAmp * 0.16
        );
        const drift = new THREE.Vector3().copy(toPlayer).add(lateral).normalize();

        const lungeBoost = threat.willLunge && now >= threat.lungeAt && now <= threat.lungeAt + 0.35 ? 1.35 : 1;
        const surgeSpeed = this.surgeSec > 0 ? 1 + this.surgeNormalized() * 0.26 : 1;
        const panicSpeed = 1 + threat.panicScalarAtSpawn * 0.24;
        const age = now - threat.spawnedAt;
        const commitWindowSec = THREE.MathUtils.lerp(1.35, 2.1, threat.commitScalarAtSpawn);
        const commitSpeed =
          threat.commitScalarAtSpawn > 0 && age < commitWindowSec
            ? THREE.MathUtils.lerp(0.62, 1, age / Math.max(0.01, commitWindowSec))
            : 1;
        const readSpeed =
          threat.readAdvantageSec > 0 && age < threat.readAdvantageSec
            ? THREE.MathUtils.lerp(0.7, 1, age / Math.max(0.01, threat.readAdvantageSec))
            : 1;
        const blindsideSpeed =
          threat.blindsideScalar > 0 && age < 1.45
            ? 1 + threat.blindsideScalar * (1 - age / 1.45)
            : 1;
        threat.mesh.position.addScaledVector(
          drift,
          threat.speed * lungeBoost * surgeSpeed * panicSpeed * commitSpeed * readSpeed * blindsideSpeed * dt
        );
      }

      threat.mesh.position.y = 1.05;
      threat.mesh.quaternion.copy(this.camera.quaternion);

      const pulse = 1 + Math.sin((now - threat.spawnedAt) * 12) * 0.12;
      threat.mesh.scale.set(threat.baseScaleX * pulse, threat.baseScaleY * pulse, pulse);
      const auraPulse = 1 + Math.sin((now - threat.spawnedAt) * 10 + threat.lateralSeed) * 0.1;
      threat.auraMesh.position.copy(threat.mesh.position);
      threat.auraMesh.quaternion.copy(this.camera.quaternion);
      threat.auraMesh.scale.set(threat.baseScaleX * 1.2 * auraPulse, threat.baseScaleY * 1.2 * auraPulse, auraPulse);

      const mat = threat.mesh.material as THREE.MeshBasicMaterial;
      const profileColor = new THREE.Color(threat.profile.color);
      const intensity = 0.62 + Math.sin((now - threat.spawnedAt) * 8.6) * 0.18 + this.tension * 0.08;
      mat.color.copy(profileColor.multiplyScalar(intensity));
      if (threat.profile.profileId === 'PHASE') {
        mat.opacity = 0.58 + Math.sin((now - threat.spawnedAt) * 14 + threat.lateralSeed) * 0.26;
      } else {
        mat.opacity = 0.92;
      }

      const auraMat = threat.auraMesh.material as THREE.MeshBasicMaterial;
      const auraColor = new THREE.Color(threat.profile.color).lerp(new THREE.Color('#ffd8ac'), 0.48);
      if (threat.fromNoise) {
        auraColor.lerp(new THREE.Color('#ffb47d'), 0.42);
      } else if (threat.fromSurge) {
        auraColor.lerp(new THREE.Color('#ff986a'), 0.34);
      } else if (threat.fromRetreat) {
        auraColor.lerp(new THREE.Color('#ff8f68'), 0.3);
      } else if (threat.fromTelegraphPanic) {
        auraColor.lerp(new THREE.Color('#ff8a62'), 0.32);
      } else if (threat.fromTelegraphCommit) {
        auraColor.lerp(new THREE.Color('#9de2c0'), 0.34);
      } else if (threat.readAdvantageSec > 0 && now - threat.spawnedAt < threat.readAdvantageSec) {
        auraColor.lerp(new THREE.Color('#bcd5ff'), 0.3);
      }
      auraMat.color.copy(auraColor);
      const sourceBoost = threat.fromNoise ? 0.11 : threat.fromSurge ? 0.08 : threat.fromRetreat ? 0.07 : threat.fromFunnel ? 0.05 : 0.04;
      const urgencyBoost =
        (now < this.noiseSignalUntilSec && threat.fromNoise ? 0.08 : 0) + threat.panicScalarAtSpawn * 0.08;
      const pulseBias = 0.23 + this.tension * 0.1 + sourceBoost + urgencyBoost;
      auraMat.opacity = Math.min(0.58, pulseBias + Math.sin((now - threat.spawnedAt) * 11 + threat.lateralSeed) * 0.06);

      if (!threat.nearMissTriggered && distance < 1.8) {
        threat.nearMissTriggered = true;
        threat.nearMissAt = now;
        this.addTension(0.012);
        if (this.rng.chance(0.42)) {
          this.message('Too close.', 0.35);
        }
      }

      if (distance < 0.95) {
        this.addTension(tuning.abilities.threatContactTension);
        if (threat.fromTelegraphPanic) {
          this.addTension(0.012 + threat.panicScalarAtSpawn * 0.012);
          if (this.rng.chance(0.52)) {
            this.message('Too late.', 0.32);
          }
        }
        if (threat.fromTelegraphCommit && now - threat.spawnedAt <= 2.2) {
          this.addTension(-Math.min(0.02, 0.008 + threat.commitScalarAtSpawn * 0.011));
          if (this.rng.chance(0.4)) {
            this.message('Window dropped.', 0.3);
          }
        }
        if (threat.spawnedFromTelegraph && !threat.predictionRead && now - threat.spawnedAt <= 1.9) {
          this.addTension(0.014 + threat.blindsideScalar * 0.012);
          this.telegraphPanicSec = Math.min(2.2, this.telegraphPanicSec + 0.24 + threat.blindsideScalar * 0.42);
          if (this.rng.chance(0.58)) {
            this.message('Blindsided.', 0.34);
          }
        }
        this.message('Impact.', 0.45);
        this.focusStreak = 0;
        this.focusDecayAccumulator = 0;
        this.overdriveCharge = Math.max(0, this.overdriveCharge - 26);
        this.overdriveSec = Math.max(0, this.overdriveSec - 0.75);
        this.removeThreatAt(index);
        continue;
      }

      if (now - threat.spawnedAt > 16) {
        this.removeThreatAt(index);
      }
    }
  }

  private pickThreatSpawnPoint(room: RoomDef, laneBias: ThreatIntentDirection | null = null): [number, number, number] | null {
    const spawnPoints = room.spawnPoints.rabbit;
    if (spawnPoints.length === 0) {
      return null;
    }

    if (!laneBias) {
      const pick = spawnPoints[this.rng.nextInt(0, spawnPoints.length)];
      return [pick[0], pick[1], pick[2]];
    }

    const scored = spawnPoints.map((pick) => {
      const tuple: [number, number, number] = [pick[0], pick[1], pick[2]];
      const intent = this.resolveThreatIntentDirection(tuple);
      const distance = new THREE.Vector3(pick[0], this.camera.position.y, pick[2]).distanceTo(this.camera.position);
      const distanceScale = THREE.MathUtils.clamp(distance / 3.2, 0.56, 1.32);

      let weight = intent === laneBias ? 1.75 : 0.24;
      if ((laneBias === 'LEFT' || laneBias === 'RIGHT') && intent === 'FRONT') {
        weight = Math.max(weight, 0.6);
      }
      if (laneBias === 'FRONT' && (intent === 'LEFT' || intent === 'RIGHT')) {
        weight = Math.max(weight, 0.66);
      }
      if (laneBias === 'REAR' && (intent === 'LEFT' || intent === 'RIGHT')) {
        weight = Math.max(weight, 0.5);
      }

      weight *= distanceScale;
      weight *= 0.9 + this.rng.next() * 0.2;
      return { tuple, weight };
    });

    const total = scored.reduce((sum, entry) => sum + entry.weight, 0);
    if (total <= 0.0001) {
      const pick = spawnPoints[this.rng.nextInt(0, spawnPoints.length)];
      return [pick[0], pick[1], pick[2]];
    }
    let roll = this.rng.next() * total;
    for (const entry of scored) {
      roll -= entry.weight;
      if (roll <= 0) {
        return entry.tuple;
      }
    }
    return scored[scored.length - 1].tuple;
  }

  private isLookingTowardPoint(point: [number, number, number], dotThreshold: number): boolean {
    const toPoint = new THREE.Vector3(point[0], this.camera.position.y, point[2]).sub(this.camera.position);
    toPoint.y = 0;
    if (toPoint.lengthSq() < 0.0001) {
      return true;
    }
    toPoint.normalize();

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) {
      return false;
    }
    forward.normalize();
    return forward.dot(toPoint) >= dotThreshold;
  }

  private resolveThreatIntentDirection(point: [number, number, number]): ThreatIntentDirection {
    const target = new THREE.Vector3(point[0], this.camera.position.y, point[2]);
    const toThreat = target.sub(this.camera.position);
    toThreat.y = 0;
    if (toThreat.lengthSq() < 0.0001) {
      return 'FRONT';
    }
    toThreat.normalize();

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) {
      return 'FRONT';
    }
    forward.normalize();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);

    const side = toThreat.dot(right);
    const front = toThreat.dot(forward);
    if (Math.abs(side) > Math.abs(front) * 0.72) {
      return side >= 0 ? 'RIGHT' : 'LEFT';
    }
    return front >= 0 ? 'FRONT' : 'REAR';
  }

  private pickPhantomEchoPoint(room: RoomDef, actualPoint: [number, number, number]): [number, number, number] | null {
    const spawnPoints = room.spawnPoints.rabbit;
    if (spawnPoints.length < 2) {
      return null;
    }

    const actual = new THREE.Vector3(actualPoint[0], 0, actualPoint[2]);
    let best: [number, number, number] | null = null;
    let bestScore = -999;

    for (const pick of spawnPoints) {
      const candidate = new THREE.Vector3(pick[0], 0, pick[2]);
      const separation = candidate.distanceTo(actual);
      if (separation < 1.4) {
        continue;
      }

      const toActual = new THREE.Vector3().subVectors(actual, this.camera.position);
      toActual.y = 0;
      const toCandidate = new THREE.Vector3().subVectors(candidate, this.camera.position);
      toCandidate.y = 0;
      if (toActual.lengthSq() < 0.0001 || toCandidate.lengthSq() < 0.0001) {
        continue;
      }
      toActual.normalize();
      toCandidate.normalize();

      const opposition = -toActual.dot(toCandidate);
      const distanceScore = Math.min(4, candidate.distanceTo(this.camera.position)) * 0.05;
      const score = opposition + distanceScore + this.rng.next() * 0.08;
      if (score > bestScore) {
        bestScore = score;
        best = [pick[0], pick[1], pick[2]];
      }
    }

    return best;
  }

  private spawnPhantomEcho(
    room: RoomDef,
    actualPoint: [number, number, number],
    profile: ThreatProfileDef,
    now: number
  ): void {
    const point = this.pickPhantomEchoPoint(room, actualPoint);
    if (!point) {
      return;
    }

    const visualSlot = this.acquirePhantomEchoVisualSlot();
    const mesh = visualSlot.mesh;
    const material = mesh.material as THREE.MeshBasicMaterial;
    material.color.set(profile.profileId === 'PHASE' ? '#f6d2a4' : '#f09d70');
    material.opacity = 0.4;
    mesh.position.set(point[0], 1.05, point[2]);

    const lifeSec = THREE.MathUtils.lerp(0.38, 0.72, this.rng.next());
    this.phantomEchoes.push({
      visualSlot,
      mesh,
      spawnedAt: now,
      expiresAt: now + lifeSec
    });

    if (this.hasLesson('VOICE_PREDICTION') && this.rng.chance(0.34)) {
      this.message('False vector.', 0.3);
    }
  }

  private spawnThreatAt(
    point: [number, number, number],
    profile: ThreatProfileDef,
    now: number,
    predictionRead = false,
    fromGauntlet = false,
    fromRetreat = false,
    fromFunnel = false,
    fromSurge = false,
    fromNoise = false,
    panicScalarAtSpawn = 0,
    commitScalarAtSpawn = 0
  ): void {
    const visualSlot = this.acquireThreatVisualSlot();
    const mesh = visualSlot.mesh;
    const auraMesh = visualSlot.auraMesh;
    const material = mesh.material as THREE.MeshBasicMaterial;
    const auraMaterial = auraMesh.material as THREE.MeshBasicMaterial;
    material.opacity = 0.92;
    material.color.set(profile.color);
    auraMaterial.opacity = 0.28;
    auraMaterial.color.set('#ffc090');

    auraMesh.position.set(point[0], 1.05, point[2]);
    let baseScaleX = 1;
    let baseScaleY = 1;
    if (profile.profileId === 'RUSHER') {
      baseScaleX = 0.86;
      baseScaleY = 1.12;
    } else if (profile.profileId === 'DRIFTER') {
      baseScaleX = 1.1;
      baseScaleY = 0.94;
    } else if (profile.profileId === 'PHASE') {
      baseScaleX = 0.98;
      baseScaleY = 1.06;
    }
    mesh.scale.set(baseScaleX, baseScaleY, 1);
    mesh.position.set(point[0], 1.05, point[2]);

    const mutatorSpeedScale = this.activeFloorMutator?.threatSpeedScale ?? 1;
    const difficulty = this.computeThreatDifficulty();
    const speedMin = tuning.abilities.threatSpeedMin * difficulty * profile.speedMul * mutatorSpeedScale;
    const speedMax = tuning.abilities.threatSpeedMax * difficulty * profile.speedMul * mutatorSpeedScale;
    const panicScalar = clamp01(panicScalarAtSpawn);
    const commitScalar = clamp01(commitScalarAtSpawn);
    const panicSpeedBoost = 1 + panicScalar * 0.22;
    const commitSpeedRelief = 1 - commitScalar * 0.08;
    const speed =
      (speedMin + this.rng.next() * Math.max(0.02, speedMax - speedMin)) * panicSpeedBoost * commitSpeedRelief;
    const readAdvantageSec = predictionRead ? THREE.MathUtils.lerp(0.58, 0.24, panicScalar) : 0;
    const blindsideScalar = predictionRead ? 0 : THREE.MathUtils.lerp(0.08, 0.34, panicScalar);
    const baseLungeAt = now + THREE.MathUtils.lerp(0.8, 3.2, this.rng.next());
    const lungeAt = Math.max(now + 0.42, baseLungeAt + readAdvantageSec * 0.36 + commitScalar * 0.4 - blindsideScalar * 0.5);
    const intentDirection = this.resolveThreatIntentDirection(point);
    this.threats.push({
      visualSlot,
      mesh,
      auraMesh,
      speed,
      spawnedAt: now,
      panicScalarAtSpawn: panicScalar,
      fromTelegraphPanic: panicScalar >= 0.34,
      commitScalarAtSpawn: commitScalar,
      fromTelegraphCommit: commitScalar >= 0.3,
      readAdvantageSec,
      blindsideScalar,
      profile,
      intentDirection,
      fromGauntlet,
      fromRetreat,
      fromFunnel,
      fromSurge,
      fromNoise,
      spawnedFromTelegraph: true,
      predictionRead,
      lateralSeed: this.rng.next() * Math.PI * 2,
      lungeAt,
      willLunge: this.rng.chance(profile.lungeChance),
      nearMissTriggered: false,
      nearMissAt: -100,
      baseScaleX,
      baseScaleY
    });
    this.lastThreatSpawnAt = now;
    this.addTension(this.activeFloorMutator?.spawnTensionSpike ?? 0);
  }

  private removeThreatAt(index: number): void {
    const threat = this.threats[index];
    if (!threat) {
      return;
    }

    this.releaseThreatVisualSlot(threat.visualSlot);
    this.threats.splice(index, 1);
  }

  private removePhantomEchoAt(index: number): void {
    const echo = this.phantomEchoes[index];
    if (!echo) {
      return;
    }
    this.releasePhantomEchoVisualSlot(echo.visualSlot);
    this.phantomEchoes.splice(index, 1);
  }

  private clearThreats(): void {
    for (let index = this.threats.length - 1; index >= 0; index -= 1) {
      this.removeThreatAt(index);
    }
    for (let index = this.phantomEchoes.length - 1; index >= 0; index -= 1) {
      this.removePhantomEchoAt(index);
    }
    this.queuedThreatSpawn = null;
    this.threatIntentDirection = null;
    this.pressureLaneBias = null;
    this.pressureLaneBiasUntil = -100;
    this.gauntletShotsRemaining = 0;
    this.gauntletNextAt = -100;
    this.gauntletLane = null;
    this.executionWindowSec = 0;
    this.executionChain = 0;
    this.executionChainExpiresAt = -100;
    this.huntClockSec = 0;
    this.huntSignalUntilSec = -100;
    this.lastHuntSpikeAt = -100;
    this.retreatDebtSec = 0;
    this.retreatSignalUntilSec = -100;
    this.lastRetreatSpikeAt = -100;
    this.panicFunnelSec = 0;
    this.panicFunnelSignalUntilSec = -100;
    this.lastPanicFunnelAt = -100;
    this.surgeSec = 0;
    this.surgeSignalUntilSec = -100;
    this.lastSurgeAt = -100;
    this.noiseDebtSec = 0;
    this.noiseSignalUntilSec = -100;
    this.lastNoiseSpikeAt = -100;
    this.resetTelegraphRuntimeState();
    this.dreadWindowSec = 0;
    this.lastExecutionSlipAt = -100;
    this.ui.root.classList.remove('telegraph-on');
  }

  private registerThreatClears(clears: number, now: number): void {
    if (clears <= 0) {
      return;
    }

    const chainWindowSec = 3.6;
    if (now - this.lastThreatClearAt <= chainWindowSec) {
      this.focusStreak = Math.min(5, this.focusStreak + clears);
    } else {
      this.focusStreak = Math.min(2, clears);
    }
    this.adrenalineSec = Math.min(3.2, this.adrenalineSec + clears * 0.9);
    this.addOverdriveCharge(clears * 6.5);
    if (this.phase === 'CONNECTOR') {
      this.huntClockSec = Math.max(0, this.huntClockSec - clears * 0.95);
      this.retreatDebtSec = Math.max(0, this.retreatDebtSec - clears * 0.55);
      this.surgeSec = Math.max(0, this.surgeSec - clears * 0.35);
      this.noiseDebtSec = Math.max(0, this.noiseDebtSec - clears * 0.3);
    }
    this.lastThreatClearAt = now;
    this.focusDecayAccumulator = 0;

    if (this.focusStreak >= 2) {
      this.message(`Flow x${this.focusStreak}`, 0.45);
    }
  }

  private decayFocusStreak(dt: number, now: number): void {
    if (this.focusStreak <= 0) {
      return;
    }

    if (now - this.lastThreatClearAt < 5) {
      return;
    }

    this.focusDecayAccumulator += dt;
    if (this.focusDecayAccumulator < 1.25) {
      return;
    }

    this.focusDecayAccumulator = 0;
    this.focusStreak = Math.max(0, this.focusStreak - 1);
  }

  private blastThreats(range: number, coneDot: number): number {
    if (this.threats.length === 0) {
      return 0;
    }

    const now = nowSeconds();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    let hits = 0;
    let clutchHits = 0;
    let preemptHits = 0;
    let pushHits = 0;
    let dreadHits = 0;
    let laneHits = 0;
    let gauntletHits = 0;
    let retreatHits = 0;
    let funnelHits = 0;
    let surgeHits = 0;
    let noiseHits = 0;
    let panicCutHits = 0;
    let readLockHits = 0;
    let blindsideCuts = 0;
    let commitHoldHits = 0;
    const dreadActive = this.dreadWindowSec > 0.05;
    const laneActive =
      this.phase === 'CONNECTOR' &&
      this.pressureLaneBias !== null &&
      now < this.pressureLaneBiasUntil;
    const laneValue = laneActive && this.pressureLaneBias ? this.pressureLaneBias : null;

    for (let index = this.threats.length - 1; index >= 0; index -= 1) {
      const threat = this.threats[index];
      const toThreat = new THREE.Vector3().subVectors(threat.mesh.position, this.camera.position);
      const distance = toThreat.length();
      if (distance > range) {
        continue;
      }
      const dot = forward.dot(toThreat.normalize());
      if (dot < coneDot) {
        continue;
      }

      hits += 1;
      if (threat.nearMissTriggered && now - threat.nearMissAt <= 1.85) {
        clutchHits += 1;
      }
      if (threat.spawnedFromTelegraph && threat.predictionRead && now - threat.spawnedAt <= 1.35) {
        preemptHits += 1;
      }
      if (
        this.moveForwardIntent > 0 &&
        dot >= Math.max(0.9, coneDot) &&
        distance <= Math.max(2.1, range * 0.86)
      ) {
        pushHits += 1;
      }
      if (dreadActive) {
        dreadHits += 1;
      }
      if (laneValue && threat.intentDirection === laneValue) {
        laneHits += 1;
      }
      if (threat.fromGauntlet && now - threat.spawnedAt <= 2.2) {
        gauntletHits += 1;
      }
      if (threat.fromRetreat && now - threat.spawnedAt <= 2.4) {
        retreatHits += 1;
      }
      if (threat.fromFunnel && now - threat.spawnedAt <= 2.6) {
        funnelHits += 1;
      }
      if (threat.fromSurge && now - threat.spawnedAt <= 2.5) {
        surgeHits += 1;
      }
      if (threat.fromNoise && now - threat.spawnedAt <= 2.5) {
        noiseHits += 1;
      }
      if (threat.fromTelegraphPanic && now - threat.spawnedAt <= 2.4) {
        panicCutHits += 1;
      }
      if (threat.fromTelegraphCommit && now - threat.spawnedAt <= 2.4) {
        commitHoldHits += 1;
      }
      if (threat.readAdvantageSec > 0 && now - threat.spawnedAt <= 2.1) {
        readLockHits += 1;
      }
      if (threat.blindsideScalar > 0.16 && now - threat.spawnedAt <= 1.8) {
        blindsideCuts += 1;
      }
      this.removeThreatAt(index);
    }

    if (hits > 0) {
      this.registerThreatClears(hits, now);
    }

    if (clutchHits > 0) {
      this.adrenalineSec = Math.min(3.2, this.adrenalineSec + clutchHits * 0.6);
      this.addOverdriveCharge(clutchHits * tuning.overdrive.clutchCharge);
      this.addTension(-Math.min(0.09, 0.016 + clutchHits * 0.02));
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - clutchHits * 0.34);
      this.bombCooldownSec = Math.max(0, this.bombCooldownSec - clutchHits * 0.75);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.3);
      this.lightPulseUntilSec = now + 0.2;
      this.message(clutchHits > 1 ? `Clutch x${clutchHits}` : 'Clutch', 0.42);
    }

    if (preemptHits > 0) {
      this.adrenalineSec = Math.min(3.2, this.adrenalineSec + preemptHits * 0.45);
      this.addOverdriveCharge(preemptHits * tuning.overdrive.preemptCharge);
      this.addTension(-Math.min(0.1, 0.02 + preemptHits * 0.018));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + preemptHits * 0.26);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - preemptHits * 0.24);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - preemptHits * 0.42);
      if (preemptHits >= 2) {
        this.bombCooldownSec = Math.max(0, this.bombCooldownSec - 0.5);
      }
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.35);
      this.lightPulseUntilSec = now + 0.24;
      this.message(preemptHits > 1 ? `Preempt x${preemptHits}` : 'Preempt', 0.4);
    }

    if (pushHits > 0) {
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + pushHits * 0.34);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - pushHits * 0.28);
      this.addOverdriveCharge(pushHits * 12);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - pushHits * 0.2);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.32);
      this.lightPulseUntilSec = now + 0.18;
      this.message(pushHits > 1 ? `Push clear x${pushHits}` : 'Push clear', 0.34);
    }

    if (dreadHits > 0) {
      this.addTension(-Math.min(0.07, 0.016 + dreadHits * 0.012));
      this.addOverdriveCharge(dreadHits * 10);
      this.dreadWindowSec = Math.max(0, this.dreadWindowSec - dreadHits * 0.55);
      if (this.rng.chance(0.5)) {
        this.message('Window held.', 0.32);
      }
    }

    if (laneHits > 0) {
      this.addTension(-Math.min(0.06, 0.012 + laneHits * 0.01));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + laneHits * 0.24);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - laneHits * 0.2);
      this.addOverdriveCharge(laneHits * 11);
      if (laneHits >= 2 || this.rng.chance(0.45)) {
        this.message(laneHits > 1 ? `Lane hold x${laneHits}` : 'Lane hold', 0.32);
      }
    }

    if (gauntletHits > 0) {
      this.addTension(-Math.min(0.08, 0.015 + gauntletHits * 0.014));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + gauntletHits * 0.28);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - gauntletHits * 0.24);
      this.addOverdriveCharge(gauntletHits * 14);
      this.bombCooldownSec = Math.max(0, this.bombCooldownSec - gauntletHits * 0.33);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.36);
      this.lightPulseUntilSec = now + 0.2;
      this.message(gauntletHits > 1 ? `Gauntlet break x${gauntletHits}` : 'Gauntlet break', 0.36);
    }

    if (retreatHits > 0) {
      this.retreatDebtSec = Math.max(0, this.retreatDebtSec - retreatHits * 1.15);
      this.retreatSignalUntilSec = -100;
      this.addTension(-Math.min(0.09, 0.02 + retreatHits * 0.022));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + retreatHits * 0.34);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - retreatHits * 0.3);
      this.addOverdriveCharge(retreatHits * 18);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - retreatHits * 0.28);
      this.bombCooldownSec = Math.max(0, this.bombCooldownSec - retreatHits * 0.38);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.38);
      this.lightPulseUntilSec = now + 0.24;
      this.message(retreatHits > 1 ? `Stand ground x${retreatHits}` : 'Stand ground', 0.36);
    }

    if (funnelHits > 0) {
      this.panicFunnelSec = Math.max(0, this.panicFunnelSec - funnelHits * 0.75);
      this.panicFunnelSignalUntilSec = -100;
      this.addTension(-Math.min(0.08, 0.018 + funnelHits * 0.014));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + funnelHits * 0.3);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - funnelHits * 0.22);
      this.addOverdriveCharge(funnelHits * 16);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - funnelHits * 0.24);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.34);
      this.lightPulseUntilSec = now + 0.2;
      this.message(funnelHits > 1 ? `Breakthrough x${funnelHits}` : 'Breakthrough', 0.34);
    }

    if (surgeHits > 0) {
      this.surgeSec = Math.max(0, this.surgeSec - surgeHits * 0.9);
      this.surgeSignalUntilSec = -100;
      this.addTension(-Math.min(0.09, 0.018 + surgeHits * 0.017));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + surgeHits * 0.28);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - surgeHits * 0.26);
      this.addOverdriveCharge(surgeHits * 17);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - surgeHits * 0.26);
      this.bombCooldownSec = Math.max(0, this.bombCooldownSec - surgeHits * 0.22);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.37);
      this.lightPulseUntilSec = now + 0.22;
      this.message(surgeHits > 1 ? `Surge cut x${surgeHits}` : 'Surge cut', 0.34);
    }

    if (noiseHits > 0) {
      this.noiseDebtSec = Math.max(0, this.noiseDebtSec - noiseHits * 1.2);
      this.noiseSignalUntilSec = -100;
      this.addTension(-Math.min(0.09, 0.02 + noiseHits * 0.02));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + noiseHits * 0.26);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - noiseHits * 0.24);
      this.addOverdriveCharge(noiseHits * 15);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - noiseHits * 0.2);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.35);
      this.lightPulseUntilSec = now + 0.2;
      this.message(noiseHits > 1 ? `Quiet cut x${noiseHits}` : 'Quiet cut', 0.34);
    }

    if (panicCutHits > 0) {
      this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec - panicCutHits * 0.72);
      this.lastTelegraphCrushAt = -100;
      this.grantTelegraphMastery(0.22 + panicCutHits * 0.15, now);
      this.addTension(-Math.min(0.08, 0.018 + panicCutHits * 0.016));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + panicCutHits * 0.22);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - panicCutHits * 0.2);
      this.addOverdriveCharge(panicCutHits * 12);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - panicCutHits * 0.18);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.33);
      this.lightPulseUntilSec = now + 0.18;
      this.message(panicCutHits > 1 ? `Nerve hold x${panicCutHits}` : 'Nerve hold', 0.32);
    }

    if (commitHoldHits > 0) {
      this.telegraphCommitSec = Math.max(0, this.telegraphCommitSec - commitHoldHits * 0.55);
      this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec - commitHoldHits * 0.34);
      this.lastTelegraphCrushAt = -100;
      this.grantTelegraphMastery(0.2 + commitHoldHits * 0.14, now);
      this.addTension(-Math.min(0.08, 0.016 + commitHoldHits * 0.014));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + commitHoldHits * 0.24);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - commitHoldHits * 0.22);
      this.addOverdriveCharge(commitHoldHits * 12);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - commitHoldHits * 0.19);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.34);
      this.lightPulseUntilSec = now + 0.2;
      this.message(commitHoldHits > 1 ? `Front foot x${commitHoldHits}` : 'Front foot', 0.32);
    }

    if (readLockHits > 0) {
      this.grantTelegraphMastery(0.18 + readLockHits * 0.12, now);
      this.addTension(-Math.min(0.07, 0.016 + readLockHits * 0.012));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + readLockHits * 0.18);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - readLockHits * 0.16);
      this.addOverdriveCharge(readLockHits * 10);
      this.pulseCooldownSec = Math.max(0, this.pulseCooldownSec - readLockHits * 0.16);
      if (readLockHits >= 2 || this.rng.chance(0.42)) {
        this.message(readLockHits > 1 ? `Read hold x${readLockHits}` : 'Read hold', 0.3);
      }
    }

    if (blindsideCuts > 0) {
      this.telegraphPanicSec = Math.max(0, this.telegraphPanicSec - blindsideCuts * 0.5);
      this.lastTelegraphCrushAt = -100;
      this.grantTelegraphMastery(0.2 + blindsideCuts * 0.14, now);
      this.addTension(-Math.min(0.07, 0.015 + blindsideCuts * 0.013));
      this.corridorFlowSec = Math.min(5, this.corridorFlowSec + blindsideCuts * 0.2);
      this.corridorPressureSec = Math.max(0, this.corridorPressureSec - blindsideCuts * 0.17);
      this.addOverdriveCharge(blindsideCuts * 11);
      if (blindsideCuts >= 2 || this.rng.chance(0.5)) {
        this.message(blindsideCuts > 1 ? `Blindside cut x${blindsideCuts}` : 'Blindside cut', 0.32);
      }
    }

    const executionHits =
      gauntletHits +
      laneHits +
      retreatHits +
      funnelHits +
      surgeHits +
      noiseHits +
      panicCutHits +
      commitHoldHits +
      readLockHits +
      blindsideCuts +
      (pushHits > 0 ? 1 : 0);
    this.registerExecutionHits(executionHits, now);

    return hits;
  }

  private computeBehaviorTags(): BehaviorTags {
    return deriveBehaviorTags({
      nowSec: nowSeconds(),
      sprintingSec: this.sprintingSec,
      stillnessSec: this.stillnessSec,
      panicLookSec: this.panicLookSec,
      phoneOpenSec: this.phoneOpenSec,
      doorFixatedSec: this.doorFixatedSec,
      rabbitStareSec: this.rabbitStareSec,
      transitionHistory: this.transitionHistory
    });
  }

  private predictAction(tags: BehaviorTags): { action: PredictionAction; confidence: number } {
    return derivePrediction(tags);
  }

  private computeDirectorIntensity(): number {
    const tags = this.computeBehaviorTags();
    const stress = computeStressScore(tags);

    const brains = this.banks.size;
    return clamp01(0.55 * this.tension + 0.25 * (brains / 11) + 0.2 * stress);
  }

  private updateScareDirector(dt: number): void {
    const now = nowSeconds();
    const room = getRoom(this.currentRoomId);
    const assistActive = isCatchAssistActive(now, this.catchAssistUntilSec);
    const corridorStress = this.phase === 'CONNECTOR' ? clamp01(this.corridorPressureSec / 4) * 0.18 : 0;
    const corridorRelief = this.phase === 'CONNECTOR' ? clamp01(this.corridorFlowSec / 4) * 0.08 : 0;
    const intensity = clamp01(this.computeDirectorIntensity() + corridorStress - corridorRelief);
    const rules = resolveScareRuleWindows({
      connectorRules: this.currentConnector?.rules,
      tuning: tuning.scareDirector
    });
    const microEventsMax = this.currentConnector?.scareBudget.microEventsMax ?? 4;
    const inPostPeakLow = now < this.postPeakLowUntilSec;
    const inLoadSettle = now < this.loadSettleUntilSec;
    const connectorElapsedSec = Math.max(0, now - this.connectorStartedAt);

    if (this.pendingMesoEventId && inLoadSettle) {
      this.pendingMesoFireAt = Math.max(this.pendingMesoFireAt, this.loadSettleUntilSec);
      this.resolvePrediction(now);
      return;
    }

    if (this.pendingMesoEventId && now >= this.pendingMesoFireAt) {
      const pending = this.pendingMesoEventId ? SCARE_EVENT_BY_ID.get(this.pendingMesoEventId) : undefined;
      if (pending && pending.type === 'MESO') {
        this.fireMesoEvent(pending.eventId);
        this.applyScareRuntimeCommit(pending, now, rules.postPeakLowSec);
      }
      this.pendingMesoEventId = null;
      this.pendingMesoFireAt = -100;
      this.resolvePrediction(now);
      return;
    }

    if (this.pendingMesoEventId) {
      this.resolvePrediction(now);
      return;
    }

    if (this.tryPressureBreach(now, intensity)) {
      this.resolvePrediction(now);
      return;
    }

    if (
      canFireMicroEvent({
        nowSec: now,
        lastMicroAtSec: this.lastMicroAt,
        connectorMicroCount: this.connectorMicroCount,
        microEventsMax,
        microMinIntervalSec: tuning.scareDirector.microMinIntervalSec
      })
    ) {
      const microChance = resolveConnectorMicroChance({
        intensity,
        connectorElapsedSec,
        connectorMicroCount: this.connectorMicroCount,
        microEventsMax,
        inPostPeakLow,
        comfortModeEnabled: this.comfortModeEnabled,
        assistActive
      });
      const microIntensityCap = inPostPeakLow ? 0.35 : this.comfortModeEnabled ? 0.72 : 1;
      const microEligible = filterEligibleScareEvents({
        events: scareEvents,
        type: 'MICRO',
        intensity,
        nowSec: now,
        roomType: room.type,
        lastFiredAt: this.scareLastFiredAt,
        history: this.scareHistory,
        signatureHistory: this.scareSignatureHistory,
        noRepeatWithin: tuning.scareDirector.noRepeatWithin,
        noSignatureRepeatWithin: tuning.scareDirector.noSignatureRepeatWithin
      });

      if (microEligible.length > 0 && this.rng.chance(microChance)) {
        const recentRoles = this.recentScareRoles(5);
        const chosenMicro = pickWeightedScareEvent(microEligible, room.type, () => this.rng.next(), {
          nowSec: now,
          lastFiredAt: this.scareLastFiredAt,
          postFireWeightScale: 0.16,
          recoverySec: 70,
          recentRoles,
          roleCycle: SCARE_ROLE_CYCLE,
          expectedRoleBonusScale: 1.22,
          sameRolePenaltyScale: 0.7,
          repeatRoleWindow: 2
        });
        if (!chosenMicro) {
          this.resolvePrediction(now);
          return;
        }
        this.fireMicroEvent(chosenMicro.eventId, assistActive ? Math.min(0.45, microIntensityCap) : microIntensityCap);
        this.applyScareRuntimeCommit(chosenMicro, now, rules.postPeakLowSec);
      }
    }

    const maxMesoEvents = this.currentConnector?.scareBudget.mesoEventsMax ?? 2;
    const effectiveMesoMax = effectiveMesoBudget(maxMesoEvents, assistActive, this.catchesInCurrentScene);
    const connectorMesoWarmupSec = resolveConnectorMesoWarmupSec({
      fromSceneIndex: this.currentConnector?.fromSceneIndex ?? this.currentSceneIndex,
      assistActive,
      connectorMesoCount: this.connectorMesoCount,
      effectiveMesoMax
    });
    if (now - this.connectorStartedAt < connectorMesoWarmupSec) {
      return;
    }

    if (
      !canFireMesoEvent({
        nowSec: now,
        intensity,
        lastMesoAtSec: this.lastMesoAt,
        mesoCooldownSec: rules.mesoCooldownSec,
        inPostPeakLow,
        lastGuideCueAtSec: this.lastGuideCueAt,
        guideLockoutSec: rules.guideLockoutSec,
        connectorMesoCount: this.connectorMesoCount,
        effectiveMesoMax,
        connectorStartedAtSec: this.connectorStartedAt,
        loadSettleUntilSec: this.loadSettleUntilSec,
        connectorWarmupSec: connectorMesoWarmupSec
      })
    ) {
      this.resolvePrediction(now);
      return;
    }

    const blockedMesoIds = collectBlockedMesoEventIds(
      scareEvents,
      assistActive,
      shouldAllowMesoEventDuringAssist
    );
    const eligible = filterEligibleScareEvents({
      events: scareEvents,
      type: 'MESO',
      intensity,
      nowSec: now,
      roomType: room.type,
      lastFiredAt: this.scareLastFiredAt,
      history: this.scareHistory,
      signatureHistory: this.scareSignatureHistory,
      noRepeatWithin: tuning.scareDirector.noRepeatWithin,
      noSignatureRepeatWithin: tuning.scareDirector.noSignatureRepeatWithin,
      blockedEventIds: blockedMesoIds
    });

    if (eligible.length === 0) {
      this.resolvePrediction(now);
      return;
    }

    const recentRoles = this.recentScareRoles(6);
    const chosen = pickWeightedScareEvent(eligible, room.type, () => this.rng.next(), {
      nowSec: now,
      lastFiredAt: this.scareLastFiredAt,
      postFireWeightScale: 0.12,
      recoverySec: 120,
      recentRoles,
      roleCycle: SCARE_ROLE_CYCLE,
      expectedRoleBonusScale: 1.34,
      sameRolePenaltyScale: 0.58,
      repeatRoleWindow: 2,
      roleBias: {
        GUIDE: 0.76
      }
    });
    if (!chosen) {
      this.resolvePrediction(now);
      return;
    }
    this.pendingMesoEventId = chosen.eventId;
    const anticipation = resolveMesoAnticipationLeadSec({
      baseLeadSec: tuning.flow.anticipationLeadSec,
      corridorPressureSec: this.corridorPressureSec,
      corridorFlowSec: this.corridorFlowSec,
      hasVoicePredictionLesson: this.hasLesson('VOICE_PREDICTION'),
      connectorElapsedSec,
      connectorMesoCount: this.connectorMesoCount,
      effectiveMesoMax
    });
    this.pendingMesoFireAt = now + anticipation;
    this.message('Air pressure rising.', 0.8);
    if (now - this.lastSilenceDropAt > rules.silenceSpacingSec) {
      this.audio.silenceDrop(220);
      this.lastSilenceDropAt = now;
    }
    this.lightPulseStrength = 1.25;
    this.lightPulseUntilSec = now + 0.35;
    this.resolvePrediction(now);
    void dt;
  }

  private tryPressureBreach(now: number, intensity: number): boolean {
    const cadenceFloor = Math.max(0.9, this.threatSpawnIntervalSec() * 0.34);
    if (
      !canStartPressureBreach({
        phase: this.phase,
        corridorPressureSec: this.corridorPressureSec,
        hasQueuedThreat: this.queuedThreatSpawn !== null,
        activeThreatCount: this.threats.length,
        maxActiveThreats: this.threatMaxActive(),
        nowSec: now,
        lastThreatSpawnAtSec: this.lastThreatSpawnAt,
        cadenceFloorSec: cadenceFloor
      })
    ) {
      return false;
    }

    const room = getRoom(this.currentRoomId);
    const laneActive =
      this.phase === 'CONNECTOR' &&
      this.pressureLaneBias !== null &&
      now < this.pressureLaneBiasUntil;
    const laneBias = laneActive ? this.pressureLaneBias : null;
    const point = this.pickThreatSpawnPoint(room, laneBias);
    if (!point) {
      return false;
    }

    const chance = resolvePressureBreachChance({
      corridorPressureSec: this.corridorPressureSec,
      dreadWindowSec: this.dreadWindowSec,
      intensity
    });
    if (!this.rng.chance(chance)) {
      return false;
    }

    const intent = this.resolveThreatIntentDirection(point);
    const forcedProfile = threatProfiles.find((profile) => profile.profileId === 'RUSHER') ?? this.chooseThreatProfile();
    const lead = resolvePressureBreachLeadSec(this.hasLesson('VOICE_PREDICTION'), this.dreadWindowSec);
    this.queuedThreatSpawn = {
      at: now + lead,
      point,
      profile: forcedProfile,
      fromGauntlet: false,
      fromRetreat: false,
      fromFunnel: false,
      fromSurge: false,
      fromNoise: false
    };
    this.threatIntentDirection = intent;
    this.triggerTelegraphCue(intent, 0.2);
    this.armTelegraphWindow(now);
    this.ui.root.classList.add('telegraph-on');
    this.addTension(0.02);
    if (this.rng.chance(0.7)) {
      this.message('Pressure breach.', 0.4);
    }
    this.audio.silenceDrop(120);
    this.lastMicroAt = now;
    this.connectorMicroCount = Math.min(
      this.currentConnector?.scareBudget.microEventsMax ?? 4,
      this.connectorMicroCount + 1
    );
    return true;
  }

  private applyScareRuntimeCommit(event: ScareEventDef, nowSec: number, postPeakLowSec: number): void {
    const commit = resolveScareRuntimeCommit({
      eventId: event.eventId,
      signature: event.signature,
      type: event.type,
      phase: this.phase,
      nowSec,
      recentHistoryCap: tuning.scareDirector.recentHistory,
      postPeakLowSec,
      currentLastMicroAtSec: this.lastMicroAt,
      currentLastMesoAtSec: this.lastMesoAt,
      currentPostPeakLowUntilSec: this.postPeakLowUntilSec,
      currentConnectorMicroCount: this.connectorMicroCount,
      currentConnectorMesoCount: this.connectorMesoCount,
      connectorMicroMax: this.currentConnector?.scareBudget.microEventsMax ?? 4,
      connectorMesoMax: this.currentConnector?.scareBudget.mesoEventsMax ?? 2,
      historyEvents: this.scareHistory,
      historySignatures: this.scareSignatureHistory
    });
    this.lastMicroAt = commit.nextLastMicroAtSec;
    this.lastMesoAt = commit.nextLastMesoAtSec;
    this.postPeakLowUntilSec = commit.nextPostPeakLowUntilSec;
    this.connectorMicroCount = commit.nextConnectorMicroCount;
    this.connectorMesoCount = commit.nextConnectorMesoCount;
    this.scareHistory = commit.nextHistoryEvents;
    this.scareSignatureHistory = commit.nextHistorySignatures;
    this.scareLastFiredAt.set(event.eventId, nowSec);
  }

  private fireScareEvent(eventId: string): void {
    const now = nowSeconds();
    const assistActive = isCatchAssistActive(now, this.catchAssistUntilSec);
    const event = SCARE_EVENT_BY_ID.get(eventId);
    if (!event) {
      return;
    }
    if (!shouldDispatchAuthoredScareEvent(event, assistActive, shouldAllowMesoEventDuringAssist)) {
      return;
    }

    if (event.type === 'MESO' && this.phase === 'CONNECTOR') {
      const room = getRoom(this.currentRoomId);
      const rules = resolveScareRuleWindows({
        connectorRules: this.currentConnector?.rules,
        tuning: tuning.scareDirector
      });
      const maxMesoEvents = this.currentConnector?.scareBudget.mesoEventsMax ?? 2;
      const effectiveMesoMax = effectiveMesoBudget(maxMesoEvents, assistActive, this.catchesInCurrentScene);
      const connectorMesoWarmupSec = resolveConnectorMesoWarmupSec({
        fromSceneIndex: this.currentConnector?.fromSceneIndex ?? this.currentSceneIndex,
        assistActive,
        connectorMesoCount: this.connectorMesoCount,
        effectiveMesoMax
      });

      const intensity = clamp01(this.computeDirectorIntensity());
      if (
        !canFireMesoEvent({
          nowSec: now,
          intensity,
          lastMesoAtSec: this.lastMesoAt,
          mesoCooldownSec: rules.mesoCooldownSec,
          inPostPeakLow: now < this.postPeakLowUntilSec,
          lastGuideCueAtSec: this.lastGuideCueAt,
          guideLockoutSec: rules.guideLockoutSec,
          connectorMesoCount: this.connectorMesoCount,
          effectiveMesoMax,
          connectorStartedAtSec: this.connectorStartedAt,
          loadSettleUntilSec: this.loadSettleUntilSec,
          connectorWarmupSec: connectorMesoWarmupSec
        })
      ) {
        return;
      }

      const blockedMesoIds = collectBlockedMesoEventIds(
        scareEvents,
        assistActive,
        shouldAllowMesoEventDuringAssist
      );
      const eligible = filterEligibleScareEvents({
        events: scareEvents,
        type: 'MESO',
        intensity,
        nowSec: now,
        roomType: room.type,
        lastFiredAt: this.scareLastFiredAt,
        history: this.scareHistory,
        signatureHistory: this.scareSignatureHistory,
        noRepeatWithin: tuning.scareDirector.noRepeatWithin,
        noSignatureRepeatWithin: tuning.scareDirector.noSignatureRepeatWithin,
        blockedEventIds: blockedMesoIds
      });
      if (!eligible.some((entry) => entry.eventId === event.eventId)) {
        return;
      }
    }

    if (event.type === 'MESO') {
      this.pendingMesoEventId = null;
      this.pendingMesoFireAt = -100;
    }

    if (event.type === 'MICRO') {
      this.fireMicroEvent(eventId, 1);
    } else {
      this.fireMesoEvent(eventId);
    }

    this.applyScareRuntimeCommit(
      event,
      now,
      this.currentConnector?.rules.postPeakLowSec ?? tuning.scareDirector.postPeakLowSec
    );
  }

  private fireMicroEvent(eventId?: string, maxIntensity = 1): void {
    const room = getRoom(this.currentRoomId);
    const now = nowSeconds();
    const intensity = clamp01(maxIntensity);
    let mode = this.comfortModeEnabled && this.phase === 'CONNECTOR' ? this.rng.nextInt(1, 3) : this.rng.nextInt(0, 3);

    if (
      eventId === 'REFLECTION_LAG_SPIKE' ||
      eventId === 'MIRROR_EXTRA_DOOR' ||
      eventId === 'BREATH_FOG_ALMOST_WORDS'
    ) {
      mode = 0;
    } else if (
      eventId === 'FOOTSTEP_ECHO_DESYNC' ||
      eventId === 'BRAIN_CALL_RELOCATION' ||
      eventId === 'CEILING_STAIN_BLINK'
    ) {
      mode = 1;
    } else if (
      eventId === 'PROP_DISPLACEMENT_TICK' ||
      eventId === 'FRACTAL_INK_UPHILL' ||
      eventId === 'SINGLE_FLICKER_WRONG_SHADOW'
    ) {
      mode = 2;
    }

    if (mode === 0 && (room.sockets.mirror || room.sockets.window)) {
      this.microReflectionLagUntilSec = now + THREE.MathUtils.lerp(0.45, 0.95, intensity);
      this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.05 + intensity * 0.2);
      this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, now + 0.12 + intensity * 0.1);
      this.audio.playPanicTick(0.26 + intensity * 0.34, 'FRONT');
      if (eventId === 'FRAME_SLIP_DOOR_OPEN') {
        this.message('Frame slip.', 0.28);
      } else if (eventId === 'MIRROR_EXTRA_DOOR') {
        this.message('Mirror mismatch.', 0.44);
      } else if (this.rng.chance(0.55)) {
        this.message('Reflection stutter.', 0.48);
      }
      return;
    }

    if (mode === 1) {
      this.microFootstepEchoUntilSec = now + THREE.MathUtils.lerp(0.4, 0.95, intensity);
      this.audio.playThreatCue('REAR', 0.2 + intensity * 0.35);
      this.audio.playPanicTick(0.24 + intensity * 0.26, 'REAR');
      if (eventId === 'BRAIN_CALL_RELOCATION') {
        this.message('Hum shifted.', 0.38);
      } else if (this.rng.chance(0.5)) {
        this.message('Behind you.', 0.42);
      }
      return;
    }

    if (this.displacedProp) {
      this.displacedProp.mesh.position.copy(this.displacedProp.originalPosition);
      this.displacedProp = null;
    }

    const movable = Array.from(this.propsById.entries()).filter(([id]) => {
      if (id === 'brain' || id.includes('door') || id === 'window' || id === 'mirror') {
        return false;
      }
      return true;
    });

    if (movable.length === 0) {
      if (this.rng.chance(0.45)) {
        this.message(`${room.name} shifts by a centimeter.`, 0.48);
      }
      return;
    }

    const [, mesh] = movable[this.rng.nextInt(0, movable.length)];
    const originalPosition = mesh.position.clone();
    const offset = new THREE.Vector3(
      (this.rng.next() * 2 - 1) * THREE.MathUtils.lerp(0.015, 0.045, intensity),
      0,
      (this.rng.next() * 2 - 1) * THREE.MathUtils.lerp(0.025, 0.075, intensity)
    );
    mesh.position.add(offset);
    this.displacedProp = {
      mesh,
      originalPosition,
      untilSec: now + THREE.MathUtils.lerp(0.75, 1.5, intensity)
    };

    this.audio.playPanicTick(
      0.2 + intensity * 0.24,
      this.resolveThreatIntentDirection([mesh.position.x, 0, mesh.position.z])
    );
    if (eventId === 'FRACTAL_INK_UPHILL') {
      this.message('Wall creep.', 0.38);
    } else if (this.rng.chance(0.45)) {
      this.message('Object drift.', 0.46);
    }
  }

  private fireMesoEvent(eventId: string): void {
    switch (eventId) {
      case 'PHONE_CHAT_PREDICTION': {
        const tags = this.computeBehaviorTags();
        const prediction = this.predictAction(tags);
        if (prediction.confidence >= 0.65) {
          this.activePrediction = {
            action: prediction.action,
            confidence: prediction.confidence,
            startedAt: nowSeconds(),
            expiresAt: nowSeconds() + 8,
            resolved: false
          };

          const line = this.dialogue.pickPredictionLine(nowSeconds(), prediction.action, this.currentSceneIndex, this.tension);
          if (line) {
            this.say(line.text, line.delivery);
          } else {
            this.say(`You will ${prediction.action.toLowerCase().replace('_', ' ')}.`, 'PHONE_VOICE');
          }
          this.ui.overlayEvent.textContent = `PHONE // ${prediction.action.replace('_', ' ')}`;
          this.ui.overlayEvent.dataset.mirror = this.ui.overlayEvent.textContent;
          this.ui.overlayEvent.classList.add('show');
        }
        break;
      }

      case 'HALLWAY_LOOP_REWIRE': {
        const edges = this.graph.getEdgesFrom(this.currentRoomId).filter((e) => !e.protected && !e.locked);
        if (edges.length > 0) {
          const edge = edges[this.rng.nextInt(0, edges.length)];
          if (this.graph.applyOneShotLoop(edge.edgeId)) {
            this.say('Not that door.', 'WHISPER');
            this.message('Loop event armed.', 1.0);
          }
        }
        break;
      }

      case 'RABBIT_LOOM_WITHOUT_STEPS': {
        const room = getRoom(this.currentRoomId);
        const spawn = room.spawnPoints.rabbit[0];
        this.rabbitMesh.position.set(spawn[0], 1.0, spawn[2]);
        this.rabbitMesh.scale.set(1, 1, 1);
        this.rabbitMesh.visible = true;
        this.rabbitVisible = true;
        this.rabbitState = 'OBSERVE';

        const start = nowSeconds();
        const animate = () => {
          const elapsed = nowSeconds() - start;
          if (elapsed > 1.2 || this.phase !== 'CONNECTOR') {
            this.rabbitMesh.visible = false;
            this.rabbitVisible = false;
            this.rabbitMesh.scale.set(1, 1, 1);
            return;
          }

          const scale = 1 + elapsed * 1.7;
          this.rabbitMesh.scale.set(scale, scale, scale);
          requestAnimationFrame(animate);
        };
        animate();
        break;
      }

      case 'DOOR_DISTANCE_LIE': {
        this.corridorPressureSec = Math.min(5, this.corridorPressureSec + 0.8);
        this.corridorFlowSec = Math.max(0, this.corridorFlowSec - 0.5);
        this.message('The hallway stretches.', 0.8);
        this.audio.playThreatCue('FRONT', 0.36);
        this.addTension(0.03);
        break;
      }

      case 'WHISPER_NAME_DROP': {
        const silenceSpacingSec = this.currentConnector?.rules.silenceDropSpacingSec ?? tuning.scareDirector.silenceDropCooldownSec;
        if (nowSeconds() - this.lastSilenceDropAt > silenceSpacingSec) {
          this.audio.silenceDrop(600);
          this.lastSilenceDropAt = nowSeconds();
          this.openRabbitTeleportWindow('BLACKOUT');
        }

        if (this.currentSceneIndex >= 7) {
          this.say('Psilo.', 'WHISPER');
        } else {
          this.say('Not that door.', 'WHISPER');
        }
        break;
      }

      case 'AUDIO_SOURCE_SWAP': {
        this.say('The voice is behind you.', 'ROOM_VOICE');
        this.addTension(0.05);
        break;
      }

      case 'PHANTOM_CHAIR_SCRAPE': {
        this.message('Chair scrape behind you.', 0.74);
        this.audio.playThreatCue('REAR', 0.3);
        this.addTension(0.025);
        break;
      }

      case 'WINDOW_DOUBLE': {
        this.microReflectionLagUntilSec = Math.max(this.microReflectionLagUntilSec, nowSeconds() + 0.8);
        this.message('Something stayed in the glass.', 0.7);
        this.audio.playPanicTick(0.32, 'FRONT');
        this.addTension(0.02);
        break;
      }

      case 'DOOR_HANDLE_JIGGLE_SYNC': {
        this.audio.playThreatCue('FRONT', 0.34);
        this.audio.playPanicTick(0.3, 'FRONT');
        this.message('Handle jitter.', 0.6);
        this.addTension(0.022);
        break;
      }

      case 'DOORFRAME_WARM_GUIDE': {
        this.recordGuideCue(nowSeconds());
        const guideDoor = this.interactables.find(
          (interactable) =>
            interactable.kind === 'DOOR' &&
            interactable.edgeId &&
            Boolean(this.graph.getEdge(interactable.edgeId)?.protected)
        );
        if (!guideDoor) {
          this.message('Follow the warmer doorframe.', 0.8);
          this.audio.playThreatCue('FRONT', 0.26);
          break;
        }
        const material = (guideDoor.mesh as THREE.Mesh).material as THREE.MeshStandardMaterial;
        const prevEmissive = material.emissive.clone();
        const prevIntensity = material.emissiveIntensity;
        material.emissive.set('#f0ab3a');
        material.emissiveIntensity = 0.56;
        this.message('Warmer route.', 0.9);
        this.audio.playThreatCue('FRONT', 0.24);
        this.scheduleTransientTimeout(() => {
          if (this.phase === 'MENU' || this.phase === 'WIN') {
            return;
          }
          material.emissive.copy(prevEmissive);
          material.emissiveIntensity = prevIntensity;
        }, 1600);
        break;
      }

      case 'FALSE_CALM_SNAP': {
        this.message('Everything is quiet.', 0.55);
        this.addTension(-0.015);
        this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.06);
        this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, nowSeconds() + 0.35);
        this.scheduleTransientTimeout(() => {
          if (this.phase !== 'CONNECTOR' && this.phase !== 'SCENE') {
            return;
          }
          this.audio.silenceDrop(140);
          this.audio.playThreatCue('REAR', 0.34);
          this.addTension(0.028);
          this.message('It moved.', 0.45);
        }, 520);
        break;
      }

      case 'PREDATOR_FEINT_CLOSE': {
        const room = getRoom(this.currentRoomId);
        const point = this.pickThreatSpawnPoint(room, 'REAR') ?? this.pickThreatSpawnPoint(room);
        if (!point) {
          break;
        }
        this.rabbitMesh.position.set(point[0], 1.02, point[2]);
        this.rabbitMesh.scale.set(0.92, 0.92, 0.92);
        this.rabbitMesh.visible = true;
        this.rabbitVisible = true;
        this.rabbitState = 'OBSERVE';
        this.audio.playThreatCue(this.resolveThreatIntentDirection(point), 0.34);
        this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.2);
        this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, nowSeconds() + 0.24);
        this.addTension(0.02);
        this.scheduleTransientTimeout(() => {
          if (this.rabbitState === 'CAPTURE' || this.rabbitState === 'CHASE') {
            return;
          }
          this.rabbitVisible = false;
          this.rabbitMesh.visible = false;
          if (this.rabbitState !== 'COOLDOWN') {
            this.rabbitState = 'STALK';
          }
        }, 860);
        break;
      }

      case 'SHADOW_CROSS_CUT': {
        const room = getRoom(this.currentRoomId);
        const profile = this.chooseThreatProfile();
        const point = this.pickThreatSpawnPoint(room, 'LEFT') ?? this.pickThreatSpawnPoint(room);
        if (!point) {
          break;
        }
        this.spawnPhantomEcho(room, point, profile, nowSeconds());
        this.triggerTelegraphCue(this.resolveThreatIntentDirection(point), 0.16);
        this.lightPulseStrength = Math.max(this.lightPulseStrength, 1.16);
        this.lightPulseUntilSec = Math.max(this.lightPulseUntilSec, nowSeconds() + 0.32);
        this.scheduleTransientTimeout(() => {
          if (this.phase !== 'CONNECTOR') {
            return;
          }
          this.spawnPhantomEcho(room, point, profile, nowSeconds());
          this.triggerTelegraphCue('REAR', 0.12);
        }, 180);
        break;
      }

      default:
        break;
    }
  }

  private resolvePrediction(now: number): void {
    const prediction = this.activePrediction;
    if (!prediction || prediction.resolved) {
      return;
    }

    if (now < prediction.expiresAt) {
      return;
    }

    const tags = this.computeBehaviorTags();
    let matched = false;
    if (prediction.action === 'OPEN_DOOR') matched = tags.DOOR_FIXATED;
    if (prediction.action === 'SPRINT_FORWARD') matched = tags.RUNNER;
    if (prediction.action === 'BACKTRACK_AGAIN') matched = tags.BACKTRACKER;
    if (prediction.action === 'KEEP_WATCHING') matched = tags.PHONE_LOCK;
    if (prediction.action === 'HIDE') matched = tags.HESITATOR;

    if (!matched) {
      this.say('You tried not to.', 'PHONE_VOICE');
    }

    prediction.resolved = true;
    this.ui.overlayEvent.classList.remove('show');
  }

  private playSceneDialogue(): void {
    const tags = this.computeBehaviorTags();
    const behavior: string[] = [];
    if (tags.RUNNER) behavior.push('RUNNER');
    if (tags.BACKTRACKER) behavior.push('BACKTRACKER');
    if (tags.HESITATOR) behavior.push('HESITATOR');

    const line = this.dialogue.pickSceneLine(
      nowSeconds(),
      this.currentSceneIndex,
      this.currentScene.rabbitPresence,
      behavior,
      this.tension
    );
    if (line) {
      this.say(line.text, line.delivery);
    }
  }

  private say(text: string, delivery: DialogueDelivery): void {
    this.ui.dialogue.textContent = text;
    this.ui.dialogue.classList.add('show');
    this.audio.playDialogue(delivery);

    this.scheduleTransientTimeout(() => {
      this.ui.dialogue.classList.remove('show');
    }, 1800);
  }

  private message(text: string, seconds = 1.2): void {
    this.ui.overlayEvent.textContent = this.visualDirector.compressCopy(text);
    this.ui.overlayEvent.dataset.mirror = this.ui.overlayEvent.textContent;
    this.ui.overlayEvent.classList.add('show');
    this.scheduleTransientTimeout(() => this.ui.overlayEvent.classList.remove('show'), Math.floor(seconds * 1000));
  }

  private buildRoom(roomId: string): void {
    const room = getRoom(roomId);
    const apartmentProfile = getApartmentVisualProfile(room.type);

    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.clearGroup(this.roomGroup);
    this.clearGroup(this.propsGroup);
    this.clearGroup(this.doorsGroup);
    this.clearThreats();
    this.lastThreatSpawnAt = nowSeconds() - tuning.abilities.threatSpawnIntervalSec * 0.5;
    this.animatedProps = [];
    this.propsById.clear();
    this.doorGlyphByEdgeId.clear();
    this.interactables = [];

    const width = room.size[0];
    const height = room.size[1];
    const depth = room.size[2];

    const roomColor = ROOM_COLORS[room.type] ?? '#232323';
    const visualMats = this.roomVisualFactory.createMaterials(roomColor, apartmentProfile);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.2, depth), visualMats.floor);
    floor.position.y = -0.1;
    this.roomGroup.add(floor);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(width, 0.15, depth), visualMats.ceiling);
    ceiling.position.y = height;
    this.roomGroup.add(ceiling);

    const wallThickness = 0.25;
    const north = new THREE.Mesh(new THREE.BoxGeometry(width, height, wallThickness), visualMats.wall);
    north.position.set(0, height / 2, -depth / 2);

    const south = new THREE.Mesh(new THREE.BoxGeometry(width, height, wallThickness), visualMats.wall);
    south.position.set(0, height / 2, depth / 2);

    const east = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, height, depth), visualMats.wall);
    east.position.set(width / 2, height / 2, 0);

    const west = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, height, depth), visualMats.wall);
    west.position.set(-width / 2, height / 2, 0);

    this.roomGroup.add(north, south, east, west);

    this.addWallTrim(room, visualMats.trim, visualMats.addBathroomTileBand);

    this.buildProps(room, apartmentProfile, visualMats.accentHex);
    this.buildDoors(room);

    if (this.brainState === 'spawned' && this.brainSpawnChoice?.roomId === roomId) {
      this.createBrainMesh();
    }

    const audioProfile = audioProfiles[room.audioProfileId];
    if (audioProfile) {
      this.audio.setProfile(audioProfile);
    }

    const lightProfile = lightingProfiles[room.lightingProfileId];
    if (lightProfile) {
      this.pointLight.color = new THREE.Color(lightProfile.color);
      this.ambientLight.intensity = lightProfile.ambient;
      this.pointLight.intensity = lightProfile.point;
    }
  }

  private addWallTrim(
    room: RoomDef,
    trimMaterial: THREE.MeshStandardMaterial,
    addBathroomTileBand: boolean
  ): void {
    const width = room.size[0];
    const depth = room.size[2];
    const baseboardHeight = 0.16;
    const baseboardDepth = 0.08;

    const northTrim = new THREE.Mesh(
      new THREE.BoxGeometry(width, baseboardHeight, baseboardDepth),
      trimMaterial
    );
    northTrim.position.set(0, baseboardHeight / 2, -depth / 2 + baseboardDepth);

    const southTrim = new THREE.Mesh(
      new THREE.BoxGeometry(width, baseboardHeight, baseboardDepth),
      trimMaterial
    );
    southTrim.position.set(0, baseboardHeight / 2, depth / 2 - baseboardDepth);

    const eastTrim = new THREE.Mesh(
      new THREE.BoxGeometry(baseboardDepth, baseboardHeight, depth),
      trimMaterial
    );
    eastTrim.position.set(width / 2 - baseboardDepth, baseboardHeight / 2, 0);

    const westTrim = new THREE.Mesh(
      new THREE.BoxGeometry(baseboardDepth, baseboardHeight, depth),
      trimMaterial
    );
    westTrim.position.set(-width / 2 + baseboardDepth, baseboardHeight / 2, 0);

    this.roomGroup.add(northTrim, southTrim, eastTrim, westTrim);

    if (!addBathroomTileBand) {
      return;
    }

    const blackTrimMaterial = new THREE.MeshStandardMaterial({
      color: '#18181a',
      roughness: 0.75,
      metalness: 0.04
    });
    const bandY = room.size[1] * 0.58;
    const bandHeight = 0.11;
    const bandDepth = 0.1;

    const northBand = new THREE.Mesh(
      new THREE.BoxGeometry(width, bandHeight, bandDepth),
      blackTrimMaterial
    );
    northBand.position.set(0, bandY, -depth / 2 + bandDepth);

    const southBand = new THREE.Mesh(
      new THREE.BoxGeometry(width, bandHeight, bandDepth),
      blackTrimMaterial
    );
    southBand.position.set(0, bandY, depth / 2 - bandDepth);

    const eastBand = new THREE.Mesh(
      new THREE.BoxGeometry(bandDepth, bandHeight, depth),
      blackTrimMaterial
    );
    eastBand.position.set(width / 2 - bandDepth, bandY, 0);

    const westBand = new THREE.Mesh(
      new THREE.BoxGeometry(bandDepth, bandHeight, depth),
      blackTrimMaterial
    );
    westBand.position.set(-width / 2 + bandDepth, bandY, 0);

    this.roomGroup.add(northBand, southBand, eastBand, westBand);
  }

  private buildDoors(room: RoomDef): void {
    const edges = this.graph.getEdgesFrom(room.roomId);
    const sockets = SOCKET_ORDER[room.type] ?? ['center'];

    edges.forEach((edge, index) => {
      const socketName = sockets[index % sockets.length];
      const socket = room.sockets[socketName] ?? room.sockets.center;

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 2.5, 0.18),
        new THREE.MeshStandardMaterial({ color: edge.locked ? '#331f1f' : '#9a8356', emissive: '#281c0e', emissiveIntensity: 0.2 })
      );

      mesh.position.set(socket[0], 1.25, socket[2]);

      if (socketName === 'east' || socketName === 'west') {
        mesh.rotation.y = Math.PI / 2;
      }

      const glyph = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.5),
        new THREE.MeshBasicMaterial({
          map: this.brainDoorGlyphTexture,
          transparent: true,
          alphaTest: 0.18,
          depthWrite: false,
          side: THREE.DoubleSide,
          opacity: 0
        })
      );
      glyph.position.set(0, 0.44, 0.1);
      glyph.visible = false;
      glyph.renderOrder = 14;
      mesh.add(glyph);

      this.doorsGroup.add(mesh);
      this.doorGlyphByEdgeId.set(edge.edgeId, glyph);
      this.interactables.push({
        id: `door_${edge.edgeId}`,
        kind: 'DOOR',
        mesh,
        label: edge.locked ? 'Locked' : 'Open Door',
        edgeId: edge.edgeId
      });
    });
  }

  private buildProps(room: RoomDef, visualProfile: ApartmentVisualProfile | null, accentHex: string): void {
    const blendColor = (baseHex: string, blendAmount: number): string => {
      const base = new THREE.Color(baseHex);
      const accent = new THREE.Color(accentHex);
      return `#${base.lerp(accent, blendAmount).getHexString()}`;
    };

    const addProp = (
      id: string,
      socketName: string,
      size: [number, number, number],
      color: string,
      interactable = true
    ): void => {
      const socket = room.sockets[socketName];
      if (!socket) {
        return;
      }
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(size[0], size[1], size[2]),
        new THREE.MeshStandardMaterial({
          color: visualProfile ? blendColor(color, 0.16) : color,
          roughness: 0.7,
          metalness: 0.1
        })
      );
      mesh.position.set(socket[0], socket[1], socket[2]);
      this.propsGroup.add(mesh);
      this.propsById.set(id, mesh);
      if (interactable) {
        this.interactables.push({ id, kind: 'PROP', mesh, label: `Interact (${id.replace('_', ' ')})` });
      }
    };

    switch (room.type) {
      case 'ENTRY_HALL': {
        addProp('shrine_drawer', 'shrine', [1.4, 0.6, 0.7], '#705030');
        addProp('mirror', 'mirror', [2.1, 1.4, 0.08], '#55606a');
        addProp(EXIT_ANCHOR_PROP_ID, 'window', [2.2, 1.4, 0.08], '#2d3b55');
        break;
      }
      case 'BASEMENT': {
        addProp('restraints', 'table', [2.6, 0.4, 1.1], '#5f646f');
        addProp('brain_jar', 'jar', [0.5, 0.8, 0.5], '#9aaec9');
        break;
      }
      case 'LIVING_ROOM': {
        addProp('desk', 'desk', [2.2, 0.8, 1.1], '#684e37', false);
        addProp('monitor', 'monitor', [1.2, 0.7, 0.1], '#171d2a');
        addProp('speaker', 'speaker', [0.9, 1.3, 0.9], '#353a3f');
        break;
      }
      case 'BATHROOM': {
        addProp('sink', 'sink', [1.6, 0.7, 0.8], '#d2d6dc');
        addProp('mirror', 'mirror', [2.2, 1.2, 0.08], '#5a646d');
        addProp('cabinet', 'cabinet', [0.9, 0.9, 0.3], '#aab2bf');
        break;
      }
      case 'BEDROOM': {
        addProp('bed', 'bed', [3.2, 0.7, 2.2], '#6f4f56', false);
        addProp('pillow', 'pillow', [0.62, 0.14, 0.42], '#d5bfb1');
        addProp('bedroom_lock', 'bedroom_door', [0.3, 0.2, 0.2], '#c2b8a0');
        addProp('doorknob', 'doorknob', [0.16, 0.16, 0.16], '#b8a47c');
        addProp('phone', 'phone', [0.5, 0.1, 0.3], '#111319');
        addProp('window', 'window', [2.2, 1.2, 0.08], '#334766');
        break;
      }
      case 'KITCHEN': {
        addProp('kitchen_sink', 'kitchen_sink', [1.7, 0.8, 0.9], '#c8d0d5');
        addProp('chair_stack', 'chair_stack', [1.6, 1.2, 1.4], '#77634b');
        break;
      }
      case 'HALLWAY_A': {
        addProp('phone_throw', 'phone_landing', [0.35, 0.08, 0.25], '#1a1f2a');
        addProp('phone_landing', 'phone_landing', [0.8, 0.1, 0.8], '#3b2a2a');
        break;
      }
      case 'HALLWAY_B': {
        addProp('alcove_prop', 'alcove', [1.2, 1.5, 0.8], '#2b2f36', false);
        break;
      }
      default:
        break;
    }

    this.buildApartmentSetpieces(room, visualProfile, accentHex);
  }

  private buildApartmentSetpieces(
    room: RoomDef,
    visualProfile: ApartmentVisualProfile | null,
    accentHex: string
  ): void {
    const setpieces = getApartmentSetpieces(room.type);
    if (setpieces.length === 0) {
      return;
    }

    const blendWithAccent = (hex: string, amount: number): string => {
      const base = new THREE.Color(hex);
      const accent = new THREE.Color(accentHex);
      return `#${base.lerp(accent, amount).getHexString()}`;
    };

    const buildGeometry = (shape: ApartmentSetpieceDef['shape'], size: [number, number, number]) => {
      if (shape === 'CYLINDER') {
        return new THREE.CylinderGeometry(size[0], size[2], size[1], 16);
      }
      return new THREE.BoxGeometry(size[0], size[1], size[2]);
    };

    for (const setpiece of setpieces) {
      const geometry = buildGeometry(setpiece.shape, setpiece.size);
      const colorHex = visualProfile ? blendWithAccent(setpiece.color, 0.12) : setpiece.color;

      const material = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: setpiece.roughness ?? 0.82,
        metalness: setpiece.metalness ?? 0.04,
        emissive: setpiece.emissiveColor ?? '#000000',
        emissiveIntensity: setpiece.emissiveIntensity ?? 0
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(setpiece.position[0], setpiece.position[1], setpiece.position[2]);

      if (setpiece.rotationYDeg) {
        mesh.rotation.y = THREE.MathUtils.degToRad(setpiece.rotationYDeg);
      }

      this.propsGroup.add(mesh);

      if (setpiece.spinSpeed) {
        this.animatedProps.push({ mesh, spinSpeed: setpiece.spinSpeed });
      }
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      this.disposeObjectTree(child);
    }
  }

  private disposeObjectTree(root: THREE.Object3D): void {
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.geometry) {
        (mesh.geometry as THREE.BufferGeometry).dispose();
      }
      if (mesh.material) {
        const material = mesh.material;
        if (Array.isArray(material)) {
          for (const mat of material) {
            mat.dispose();
          }
        } else {
          (material as THREE.Material).dispose();
        }
      }
    });
  }

  private refreshConnectorWindow(startedAt: number): void {
    this.connectorMesoCount = 0;
    this.connectorMicroCount = 0;
    this.connectorStartedAt = startedAt;
    this.lastMesoAt = -100;
    this.lastMicroAt = -100;
    this.pendingMesoEventId = null;
    this.pendingMesoFireAt = -100;
    this.postPeakLowUntilSec = -100;
    this.lastGuideCueAt = -100;
    this.guideCueHistorySec = [];
    this.pendingAssistGuideCue = false;
  }

  private recordGuideCue(nowSec: number): void {
    this.lastGuideCueAt = nowSec;
    this.guideCueHistorySec = pruneGuideCueHistory(this.guideCueHistorySec, nowSec);
    this.guideCueHistorySec.push(nowSec);
  }

  private canDispatchGuideCue(nowSec: number, guideLockoutSec: number, guideCueMaxPerMinute?: number): boolean {
    return canTriggerGuideCue({
      nowSec,
      lastGuideCueAtSec: this.lastGuideCueAt,
      guideLockoutSec,
      guideCueHistorySec: this.guideCueHistorySec,
      guideCueMaxPerMinute
    });
  }

  private createRuntimePacingTelemetrySnapshot(nowSec: number): RuntimePacingTelemetrySnapshot {
    const guideLockoutSec = this.phase === 'CONNECTOR' ? this.currentConnector?.rules.guideLockoutSec ?? 10 : 10;
    const guideCueMaxPerMinute = this.phase === 'CONNECTOR' ? this.currentConnector?.rules.guideCueMaxPerMinute ?? 6 : 6;
    this.guideCueHistorySec = pruneGuideCueHistory(this.guideCueHistorySec, nowSec);
    return {
      phase: this.phase,
      currentSceneIndex: this.currentSceneIndex,
      corridorPressureSec: this.corridorPressureSec,
      corridorFlowSec: this.corridorFlowSec,
      connectorMesoCount: this.connectorMesoCount,
      connectorMicroCount: this.connectorMicroCount,
      postPeakLowRemainingSec: Math.max(0, this.postPeakLowUntilSec - nowSec),
      guideCueCountLastMinute: this.guideCueHistorySec.length,
      guideLockoutSec,
      guideCueMaxPerMinute,
      executionTempoNormalized: this.executionTempoNormalized()
    };
  }

  private getDistanceToObject(object: THREE.Object3D): number {
    const pos = object.getWorldPosition(new THREE.Vector3());
    return pos.distanceTo(this.camera.position);
  }

  private renderUi(): void {
    const step = this.phase === 'SCENE' ? this.getCurrentStep() : null;
    const objectiveLong =
      this.phase === 'WIN'
        ? 'Escape complete'
        : this.phase === 'CONNECTOR'
          ? `Reach Scene ${this.currentSceneIndex + 1} anchor`
          : step
            ? step.text
            : this.brainState === 'carried'
              ? 'Reach scene exit and bank the brain.'
              : 'Take the Yellow Brain.';

    this.ui.objective.textContent = tuning.presentation.hudMinimal
      ? this.visualDirector.compressCopy(objectiveLong)
      : `Objective: ${objectiveLong}`;

    this.ui.banked.textContent = tuning.presentation.hudMinimal
      ? `${this.banks.size}/11`
      : `Banked Brains: ${this.banks.size}/11`;
    this.ui.phase.textContent = tuning.presentation.hudMinimal
      ? `F${this.currentSceneIndex} // ${this.phase}`
      : `Floor ${this.currentSceneIndex} | Phase: ${this.phase}`;

    const pulse = this.pulseCooldownSec > 0 ? this.pulseCooldownSec.toFixed(1) : 'READY';
    const bomb = this.bombCooldownSec > 0 ? this.bombCooldownSec.toFixed(1) : 'READY';
    const upgradeTags = Array.from(this.upgrades.values())
      .map((upgrade) => this.getUpgradeLabel(upgrade).replace(' ', ''))
      .join('/');
    const lessonCount = this.lessonsLearned.size;
    const threatCount = this.threats.length;
    const phantomCount = this.phantomEchoes.length;
    const intentToken = this.threatIntentDirection ? this.threatIntentDirection[0] : '-';
    const adrenalinePct = Math.round(clamp01(this.adrenalineSec / 3.2) * 100);
    const overdriveChargePct = Math.round(this.overdriveChargeNormalized() * 100);
    const overdriveToken = this.overdriveSec > 0 ? `ON${this.overdriveSec.toFixed(1)}` : `${overdriveChargePct}`;
    const executionToken = this.executionWindowSec > 0 ? `ON${this.executionWindowSec.toFixed(1)}` : `${this.executionChain}`;
    const corridorFlow = Math.round(clamp01(this.corridorFlowSec / 5) * 9);
    const corridorPressure = Math.round(clamp01(this.corridorPressureSec / 5) * 9);
    const corridorToken = this.phase === 'CONNECTOR' ? `${corridorFlow}/${corridorPressure}` : '-/-';
    const routeChain = Math.floor(this.connectorTraverseChain);
    const routeToken = this.phase === 'CONNECTOR' ? `${routeChain}` : '-';
    const executionTempoPct = Math.round(this.executionTempoNormalized() * 100);
    const executionTempoToken = this.phase === 'CONNECTOR' ? `${executionTempoPct}` : '-';
    const now = nowSeconds();
    const pacingSnapshot = this.createRuntimePacingTelemetrySnapshot(now);
    const laneActive =
      this.phase === 'CONNECTOR' &&
      this.pressureLaneBias !== null &&
      now < this.pressureLaneBiasUntil;
    const laneValue = laneActive && this.pressureLaneBias ? this.pressureLaneBias : null;
    const laneToken = laneValue ? laneValue[0] : '-';
    const gauntletToken =
      this.phase === 'CONNECTOR' && this.gauntletShotsRemaining > 0 ? `${this.gauntletShotsRemaining}` : '-';
    const huntSignalActive = this.phase === 'CONNECTOR' && now < this.huntSignalUntilSec;
    const telegraphCueActive = now < this.telegraphCueUntilSec;
    const telegraphReadPulseActive = now < this.telegraphReadPulseUntilSec;
    const retreatSignalActive = this.phase === 'CONNECTOR' && now < this.retreatSignalUntilSec;
    const funnelSignalActive = this.phase === 'CONNECTOR' && now < this.panicFunnelSignalUntilSec;
    const surgeSignalActive = this.phase === 'CONNECTOR' && now < this.surgeSignalUntilSec;
    const noiseSignalActive = this.phase === 'CONNECTOR' && now < this.noiseSignalUntilSec;
    const surgePct = Math.round(this.surgeNormalized() * 100);
    const surgeToken =
      this.phase === 'CONNECTOR'
        ? surgeSignalActive
          ? 'HOT'
          : `${surgePct}`
        : '-';
    const noisePct = Math.round(this.noiseDebtNormalized() * 100);
    const noiseToken =
      this.phase === 'CONNECTOR'
        ? noiseSignalActive
          ? 'HOT'
          : `${noisePct}`
        : '-';
    const funnelPct = Math.round(this.panicFunnelNormalized() * 100);
    const funnelToken =
      this.phase === 'CONNECTOR'
        ? funnelSignalActive
          ? 'HOT'
          : `${funnelPct}`
        : '-';
    const retreatPct = Math.round(this.retreatDebtNormalized() * 100);
    const retreatToken =
      this.phase === 'CONNECTOR'
        ? retreatSignalActive
          ? 'HOT'
          : `${retreatPct}`
        : '-';
    const huntToken =
      this.phase === 'CONNECTOR'
        ? huntSignalActive
          ? 'HOT'
          : `${Math.round(clamp01(this.huntClockSec / 5.4) * 9)}`
        : '-';
    const dreadToken = this.phase === 'CONNECTOR' ? (this.dreadWindowSec > 0 ? `ON${this.dreadWindowSec.toFixed(1)}` : '-') : '-';
    const preemptPct = this.queuedThreatSpawn ? Math.round(clamp01(this.telegraphReadSec / 0.55) * 100) : 0;
    const telegraphPanicPct = this.queuedThreatSpawn
      ? Math.round(clamp01(this.telegraphPanicSec / 1.25) * 100)
      : 0;
    const telegraphCommitPct = this.queuedThreatSpawn
      ? Math.round(clamp01(this.telegraphCommitSec / 0.45) * 100)
      : 0;
    const telegraphTickPct = now < this.telegraphTickUntilSec ? Math.round(clamp01((this.telegraphTickUntilSec - now) / 0.14) * 100) : 0;
    const telegraphFinalePct =
      this.queuedThreatSpawn && now < this.telegraphFinaleUntilSec
        ? Math.round(clamp01((this.telegraphFinaleUntilSec - now) / 0.2) * 100)
        : 0;
    const telegraphMasteryPct = Math.round(this.telegraphMasteryNormalized() * 100);
    const telegraphMasteryToken = this.phase === 'CONNECTOR' ? `${telegraphMasteryPct}` : '-';
    const preemptToken = this.queuedThreatSpawn ? `${preemptPct}` : '-';
    const comfortToken = this.comfortModeEnabled ? 'ON' : 'OFF';
    this.ui.abilities.textContent = tuning.presentation.hudMinimal
      ? `LMB:${pulse} Q:${bomb} T:${threatCount}+${phantomCount} F:${this.focusStreak} D:${intentToken} A:${adrenalinePct} O:${overdriveToken} X:${executionToken} J:${executionTempoToken} C:${corridorToken} R:${routeToken} L:${laneToken} G:${gauntletToken} H:${huntToken} Y:${retreatToken} U:${funnelToken} S:${surgeToken} N:${noiseToken} W:${dreadToken} P:${preemptToken} V:${telegraphCommitPct} Z:${telegraphPanicPct} K:${telegraphTickPct} I:${telegraphFinalePct} M:${telegraphMasteryToken} CM:${comfortToken}`
      : `Pulse(LMB): ${pulse} | Bomb(Q): ${bomb} | Threats: ${threatCount} | Echoes: ${phantomCount} | Flow: ${this.focusStreak} | Intent: ${this.threatIntentDirection ?? '-'} | Rush: ${adrenalinePct}% | Overdrive: ${this.overdriveSec > 0 ? `ACTIVE ${this.overdriveSec.toFixed(1)}s` : `${overdriveChargePct}%`} | Execution: ${this.executionWindowSec > 0 ? `ACTIVE ${this.executionWindowSec.toFixed(1)}s` : `Chain ${this.executionChain}`} | Exec Pace: ${executionTempoToken === '-' ? '-' : `${executionTempoPct}%`} | Corridor F/P: ${corridorToken} | Route: ${routeToken} | Lane: ${laneValue ?? '-'} | Gauntlet: ${gauntletToken} | Hunt: ${huntToken} | Retreat: ${retreatToken === '-' ? '-' : retreatToken === 'HOT' ? 'HOT' : `${retreatPct}%`} | Funnel: ${funnelToken === '-' ? '-' : funnelToken === 'HOT' ? 'HOT' : `${funnelPct}%`} | Surge: ${surgeToken === '-' ? '-' : surgeToken === 'HOT' ? 'HOT' : `${surgePct}%`} | Noise: ${noiseToken === '-' ? '-' : noiseToken === 'HOT' ? 'HOT' : `${noisePct}%`} | Window: ${dreadToken} | Preempt: ${preemptToken === '-' ? '-' : `${preemptPct}%`} | Cue Commit: ${telegraphCommitPct}% | Cue Panic: ${telegraphPanicPct}% | Cue Tick: ${telegraphTickPct}% | Cue Finale: ${telegraphFinalePct}% | Cue Mastery: ${telegraphMasteryToken === '-' ? '-' : `${telegraphMasteryPct}%`} | Comfort: ${comfortToken} | Upgrades: ${upgradeTags || '-'} | Lessons: ${lessonCount}`;

    this.ui.tensionFill.style.width = `${Math.round(this.tension * 100)}%`;
    this.ui.root.classList.toggle('phase-connector', this.phase === 'CONNECTOR');
    this.ui.root.classList.toggle('safe-zone-early', this.isEarlySafeZoneRoom());
    this.ui.root.classList.toggle('exit-anchor-room', this.isExitAnchorRoom());
    this.ui.root.classList.toggle('comfort-mode', this.comfortModeEnabled);
    this.ui.root.classList.toggle(
      'exit-anchor-focus',
      this.isExitAnchorRoom() && this.exitAnchorFocusSec > 0.02 && this.phase !== 'WIN'
    );
    this.ui.root.classList.toggle('phase-pressure', this.phase === 'PRESSURE');
    this.ui.root.classList.toggle('adrenaline-on', this.adrenalineSec > 0.05);
    this.ui.root.classList.toggle('overdrive-on', this.overdriveSec > 0.05);
    this.ui.root.classList.toggle('execution-on', this.executionWindowSec > 0.05);
    this.ui.root.classList.toggle('execution-tempo-high', this.phase === 'CONNECTOR' && executionTempoPct >= 55);
    this.ui.root.classList.toggle('dread-window', this.phase === 'CONNECTOR' && this.dreadWindowSec > 0.05);
    this.ui.root.classList.toggle('stall-high', this.corridorPressureSec > 2.2);
    this.ui.root.classList.toggle('chain-hot', this.phase === 'CONNECTOR' && this.connectorTraverseChain >= 3);
    this.ui.root.classList.toggle('preempt-hot', this.queuedThreatSpawn !== null && preemptPct >= 65);
    this.ui.root.classList.toggle('telegraph-cue', telegraphCueActive);
    this.ui.root.classList.toggle('telegraph-read', telegraphReadPulseActive);
    this.ui.root.classList.toggle(
      'telegraph-commit',
      this.queuedThreatSpawn !== null && this.phase === 'CONNECTOR' && this.telegraphCommitSec > 0.12
    );
    this.ui.root.classList.toggle(
      'telegraph-panic',
      this.queuedThreatSpawn !== null && this.phase === 'CONNECTOR' && this.telegraphPanicSec > 0.36
    );
    this.ui.root.classList.toggle(
      'telegraph-mastery',
      this.phase === 'CONNECTOR' && this.telegraphMasteryNormalized() > 0.24
    );
    this.ui.root.classList.toggle('telegraph-tick', now < this.telegraphTickUntilSec);
    this.ui.root.classList.toggle('telegraph-finale', now < this.telegraphFinaleUntilSec);
    this.ui.root.classList.toggle('gauntlet-on', this.phase === 'CONNECTOR' && this.gauntletShotsRemaining > 0);
    this.ui.root.classList.toggle('hunt-high', this.phase === 'CONNECTOR' && this.huntClockSec > 2.2);
    this.ui.root.classList.toggle('hunt-signal', huntSignalActive);
    this.ui.root.classList.toggle(
      'retreat-high',
      this.phase === 'CONNECTOR' && this.retreatDebtSec > tuning.flow.retreatSpikeThreshold * 0.58
    );
    this.ui.root.classList.toggle('retreat-signal', retreatSignalActive);
    this.ui.root.classList.toggle('funnel-high', this.phase === 'CONNECTOR' && this.panicFunnelSec > 0.05);
    this.ui.root.classList.toggle('funnel-signal', funnelSignalActive);
    this.ui.root.classList.toggle('surge-high', this.phase === 'CONNECTOR' && this.surgeSec > 0.05);
    this.ui.root.classList.toggle('surge-signal', surgeSignalActive);
    this.ui.root.classList.toggle(
      'noise-high',
      this.phase === 'CONNECTOR' && this.noiseDebtSec > tuning.flow.noiseSpikeThreshold * 0.58
    );
    this.ui.root.classList.toggle('noise-signal', noiseSignalActive);
    this.ui.root.classList.toggle('intent-left', this.threatIntentDirection === 'LEFT');
    this.ui.root.classList.toggle('intent-right', this.threatIntentDirection === 'RIGHT');
    this.ui.root.classList.toggle('intent-front', this.threatIntentDirection === 'FRONT');
    this.ui.root.classList.toggle('intent-rear', this.threatIntentDirection === 'REAR');
    this.ui.root.classList.toggle('lane-left', laneValue === 'LEFT');
    this.ui.root.classList.toggle('lane-right', laneValue === 'RIGHT');
    this.ui.root.classList.toggle('lane-front', laneValue === 'FRONT');
    this.ui.root.classList.toggle('lane-rear', laneValue === 'REAR');
    this.ui.root.classList.toggle(
      'fire-pulse',
      this.reticleKickMode === 'pulse' && now < this.reticleKickUntilSec
    );
    this.ui.root.classList.toggle(
      'fire-bomb',
      this.reticleKickMode === 'bomb' && now < this.reticleKickUntilSec
    );
    this.ui.root.style.setProperty('--tension', this.tension.toFixed(3));
    this.ui.root.style.setProperty('--adrenaline', clamp01(this.adrenalineSec / 3.2).toFixed(3));
    this.ui.root.style.setProperty(
      '--overdrive',
      (this.overdriveSec > 0 ? this.overdriveNormalized() : this.overdriveChargeNormalized() * 0.62).toFixed(3)
    );
    this.ui.root.style.setProperty(
      '--execution',
      (this.executionWindowSec > 0 ? this.executionNormalized() : clamp01(this.executionChain / 3) * 0.62).toFixed(3)
    );
    this.ui.root.style.setProperty('--hunt', clamp01(this.huntClockSec / 5.4).toFixed(3));
    this.ui.root.style.setProperty('--retreat', this.retreatDebtNormalized().toFixed(3));
    this.ui.root.style.setProperty('--funnel', this.panicFunnelNormalized().toFixed(3));
    this.ui.root.style.setProperty('--surge', this.surgeNormalized().toFixed(3));
    this.ui.root.style.setProperty('--noise', this.noiseDebtNormalized().toFixed(3));
    this.ui.root.style.setProperty('--dread', clamp01(this.dreadWindowSec / 4).toFixed(3));
    this.ui.root.style.setProperty('--gauntlet', clamp01(this.gauntletShotsRemaining / 3).toFixed(3));
    this.ui.root.style.setProperty('--stall', clamp01(this.corridorPressureSec / 4.5).toFixed(3));
    this.ui.root.style.setProperty('--route-chain', clamp01(this.connectorTraverseChain / 6).toFixed(3));
    this.ui.root.style.setProperty('--telegraph-commit', clamp01(this.telegraphCommitSec / 0.45).toFixed(3));
    this.ui.root.style.setProperty('--telegraph-panic', clamp01(this.telegraphPanicSec / 1.25).toFixed(3));
    this.ui.root.style.setProperty('--telegraph-tick', clamp01((this.telegraphTickUntilSec - now) / 0.14).toFixed(3));
    this.ui.root.style.setProperty('--telegraph-finale', clamp01((this.telegraphFinaleUntilSec - now) / 0.2).toFixed(3));
    this.ui.root.style.setProperty('--telegraph-mastery', this.telegraphMasteryNormalized().toFixed(3));
    this.ui.root.style.setProperty(
      '--cue',
      (this.queuedThreatSpawn ? clamp01(1 - this.telegraphReadSec / 0.55) : telegraphCueActive ? 0.4 : 0).toFixed(3)
    );

    if (this.lookTarget && this.inputEnabled) {
      const label = this.computeInteractPrompt(this.lookTarget);
      if (label) {
        this.ui.prompt.textContent = tuning.presentation.hudMinimal ? label : `E: ${label}`;
        this.ui.prompt.classList.add('show');
      } else {
        this.ui.prompt.classList.remove('show');
      }
    } else {
      this.ui.prompt.classList.remove('show');
    }

    this.ui.reticle.classList.toggle('hot', this.lookTarget !== null);
    this.ui.reticle.classList.toggle('threat', this.rabbitState === 'CHASE' || this.phase === 'PRESSURE');

    if (this.debugEnabled) {
      this.ui.debug.style.display = 'block';
      this.ui.debug.textContent = [
        `seed: ${this.runSeed}`,
        `room: ${this.currentRoomId}`,
        `scene: ${this.currentSceneIndex}`,
        `phase: ${this.phase}`,
        `tension: ${this.tension.toFixed(3)} floor:${this.baseTensionFloor.toFixed(3)}`,
        `rabbit: ${this.rabbitState} visible:${this.rabbitVisible}`,
        `brain: ${this.brainState} carried:${this.carriedBrainScene ?? '-'}`,
        `pulse: ${this.pulseCooldownSec.toFixed(2)} bomb: ${this.bombCooldownSec.toFixed(2)}`,
        `upgrades: ${Array.from(this.upgrades.values()).join(',') || '-'}`,
        `lessons: ${this.lessonsLearned.size}`,
        `threats: ${this.threats.length}`,
        `echoes: ${this.phantomEchoes.length}`,
        `flow streak: ${this.focusStreak}`,
        `intent: ${this.threatIntentDirection ?? '-'}`,
        `adrenaline: ${this.adrenalineSec.toFixed(2)}s`,
        `overdrive: ${this.overdriveSec.toFixed(2)}s charge:${this.overdriveCharge.toFixed(1)}%`,
        `execution: ${this.executionWindowSec.toFixed(2)}s chain:${this.executionChain}`,
        `execution tempo: ${this.executionTempoNormalized().toFixed(2)}`,
        `dread window: ${this.dreadWindowSec.toFixed(2)}s`,
        `corridor flow: ${this.corridorFlowSec.toFixed(2)} pressure: ${this.corridorPressureSec.toFixed(2)}`,
        `lane bias: ${laneValue ?? '-'} ${Math.max(0, this.pressureLaneBiasUntil - now).toFixed(2)}s`,
        `gauntlet: ${this.gauntletShotsRemaining} next:${Math.max(0, this.gauntletNextAt - now).toFixed(2)} lane:${this.gauntletLane ?? '-'}`,
        `hunt: ${this.huntClockSec.toFixed(2)} signal:${Math.max(0, this.huntSignalUntilSec - now).toFixed(2)}`,
        `retreat debt: ${this.retreatDebtSec.toFixed(2)} signal:${Math.max(0, this.retreatSignalUntilSec - now).toFixed(2)}`,
        `funnel: ${this.panicFunnelSec.toFixed(2)} signal:${Math.max(0, this.panicFunnelSignalUntilSec - now).toFixed(2)}`,
        `surge: ${this.surgeSec.toFixed(2)} signal:${Math.max(0, this.surgeSignalUntilSec - now).toFixed(2)}`,
        `noise debt: ${this.noiseDebtSec.toFixed(2)} signal:${Math.max(0, this.noiseSignalUntilSec - now).toFixed(2)}`,
        `route chain: ${this.connectorTraverseChain.toFixed(2)}`,
        `preempt read: ${this.telegraphReadSec.toFixed(2)}s`,
        `telegraph commit: ${this.telegraphCommitSec.toFixed(2)}s`,
        `telegraph panic: ${this.telegraphPanicSec.toFixed(2)}s`,
        `telegraph tick: ${Math.max(0, this.telegraphTickUntilSec - now).toFixed(2)}s`,
        `telegraph finale: ${Math.max(0, this.telegraphFinaleUntilSec - now).toFixed(2)}s`,
        `telegraph mastery: ${this.telegraphMasteryChain.toFixed(2)} hold:${Math.max(0, this.telegraphMasteryUntilSec - now).toFixed(2)}s`,
        `telegraph cue: ${Math.max(0, this.telegraphCueUntilSec - now).toFixed(2)}s`,
        `step: ${this.objectiveStepIndex + 1}/${this.currentScene?.objective.steps.length ?? 0}`,
        `meso connector count: ${this.connectorMesoCount}`,
        `pacing snapshot: P=${pacingSnapshot.corridorPressureSec.toFixed(2)} F=${pacingSnapshot.corridorFlowSec.toFixed(2)} G=${pacingSnapshot.guideCueCountLastMinute}/${pacingSnapshot.guideCueMaxPerMinute} postPeak=${pacingSnapshot.postPeakLowRemainingSec.toFixed(2)}`
      ].join('\n');
    } else {
      this.ui.debug.style.display = 'none';
    }

    if (this.brainMesh) {
      const material = this.brainMesh.material as THREE.MeshStandardMaterial;
      const pulse = Math.sin(performance.now() * 0.005 + (this.brainMesh.userData.pulse ?? 0));
      material.emissiveIntensity = 0.9 + (pulse + 1) * 0.4;
      this.brainMesh.rotation.y += 0.02;
    }
  }

  private computeInteractPrompt(interactable: Interactable): string {
    if (interactable.kind === 'DOOR') {
      return this.computeDoorPrompt(interactable);
    }
    if (interactable.kind === 'BRAIN') {
      return '';
    }
    if (interactable.id === EXIT_ANCHOR_PROP_ID && this.isExitAnchorRoom()) {
      const progress = Math.round(clamp01(this.exitAnchorFocusSec / EXIT_ANCHOR_GAZE_SEC) * 100);
      return progress > 0 ? `Hold gaze to RETURN (${progress}%)` : 'Hold gaze to RETURN';
    }
    return interactable.label;
  }

  private computeDoorPrompt(door: Interactable): string {
    if (!door.edgeId) {
      return door.label;
    }
    const edge = this.graph.getEdge(door.edgeId);
    if (!edge) {
      return door.label;
    }
    if (edge.locked && !DOORS_ALWAYS_UNLOCKED) {
      return 'Locked';
    }
    if (
      this.phase === 'SCENE' &&
      this.currentScene &&
      door.edgeId === this.currentScene.exit.edgeId &&
      this.canExitCurrentScene()
    ) {
      return this.currentSceneIndex === 11 ? 'Exit House' : 'Leave Scene';
    }
    if (this.phase === 'SCENE' && this.currentScene && door.edgeId === this.currentScene.exit.edgeId) {
      return 'Exit Route';
    }
    if (this.phase === 'CONNECTOR') {
      return `Traverse to ${edge.toRoomId.replace('_01', '')}`;
    }
    return 'Open Door';
  }

  private teleportToCurrentAnchor(): void {
    if (!this.currentScene) {
      return;
    }
    this.currentRoomId = this.currentScene.anchorRoomId;
    this.buildRoom(this.currentRoomId);
    const spawn = vecFromTuple(getRoom(this.currentRoomId).spawnPoints.player);
    this.camera.position.x = spawn.x;
    this.camera.position.z = spawn.z;
    this.message('Teleported to scene anchor.', 0.8);
  }

  private forceSceneExit(): void {
    if (this.phase !== 'SCENE') {
      return;
    }
    if (this.brainState !== 'carried') {
      this.spawnBrain();
      this.carriedBrainScene = this.currentSceneIndex;
      this.brainState = 'carried';
    }
    this.objectiveStepIndex = this.currentScene.objective.steps.length;
    this.applySceneDoorLocks();
    this.message('Scene exit forced.', 0.8);
  }

  private forceConnectorAdvance(): void {
    if (!this.currentConnector) {
      return;
    }
    const nextScene = getScene(this.currentSceneIndex + 1);
    this.currentRoomId = nextScene.anchorRoomId;
    this.buildRoom(this.currentRoomId);
    this.enterScene(nextScene.index, true);
    this.message('Connector advance forced.', 0.8);
  }

  private autoSave(): void {
    if (this.phase === 'MENU') {
      return;
    }
    saveRun(this.createSaveState());
  }

  private createSaveState(): RunSaveState {
    const now = nowSeconds();
    const pendingMesoDelaySec =
      this.pendingMesoEventId !== null ? this.saveRemainingWindowSec(this.pendingMesoFireAt, now) : -100;
    const pressureLaneBiasRemainingSec =
      this.pressureLaneBias !== null ? this.saveRemainingWindowSec(this.pressureLaneBiasUntil, now) : -100;
    const telegraphMasteryRemainingSec =
      this.telegraphMasteryChain > 0 ? this.saveRemainingWindowSec(this.telegraphMasteryUntilSec, now) : -100;
    const postPeakLowRemainingSec = this.saveRemainingWindowSec(this.postPeakLowUntilSec, now);

    return {
      version: CURRENT_SAVE_VERSION,
      runSeed: this.runSeed,
      currentSceneIndex: this.currentSceneIndex,
      currentRoomId: this.currentRoomId,
      phase: this.phase,
      objectiveStepIndex: this.objectiveStepIndex,
      objectiveTimerSec: this.objectiveTimerSec,
      holdTimerSec: this.holdTimerSec,
      brainsBanked: Array.from(this.banks.values()).sort((a, b) => a - b),
      brainCarriedScene: this.carriedBrainScene,
      tension: this.tension,
      baseTensionFloor: this.baseTensionFloor,
      graphEdges: this.graph.snapshotEdgeDestinations(),
      rabbitState: this.rabbitState,
      catchesCount: this.catchesCount,
      upgrades: Array.from(this.upgrades.values()),
      lessonsLearned: Array.from(this.lessonsLearned.values()),
      scareHistory: [...this.scareHistory],
      scareSignatureHistory: [...this.scareSignatureHistory],
      scareRecentFires: this.createScareRecentFiresSnapshot(now),
      pendingMesoEventId: this.pendingMesoEventId,
      pendingMesoDelaySec,
      rabbitCooldownSec: this.rabbitCooldownSec,
      rabbitTeleportWindowSec: this.saveRemainingWindowSec(this.rabbitTeleportWindowUntilSec, now),
      catchesInCurrentScene: this.catchesInCurrentScene,
      catchAssistRemainingSec: this.saveRemainingWindowSec(this.catchAssistUntilSec, now),
      pressureLaneBias: this.pressureLaneBias,
      pressureLaneBiasRemainingSec,
      corridorPressureSec: this.corridorPressureSec,
      corridorFlowSec: this.corridorFlowSec,
      connectorTraverseChain: this.connectorTraverseChain,
      connectorMesoCount: this.connectorMesoCount,
      connectorMicroCount: this.connectorMicroCount,
      lastMesoElapsedSec: this.saveElapsedSince(this.lastMesoAt, now),
      lastMicroElapsedSec: this.saveElapsedSince(this.lastMicroAt, now),
      postPeakLowRemainingSec,
      retreatDebtSec: this.retreatDebtSec,
      noiseDebtSec: this.noiseDebtSec,
      telegraphMasteryChain: this.telegraphMasteryChain,
      telegraphMasteryRemainingSec,
      timestamp: new Date().toISOString()
    };
  }

  private saveRemainingWindowSec(deadlineSec: number, nowSec: number): number {
    if (!Number.isFinite(deadlineSec) || deadlineSec <= nowSec) {
      return -100;
    }
    return deadlineSec - nowSec;
  }

  private restoreWindowDeadline(windowSec: number | undefined, nowSec: number): number {
    if (typeof windowSec !== 'number' || !Number.isFinite(windowSec) || windowSec <= 0) {
      return -100;
    }
    return nowSec + windowSec;
  }

  private saveElapsedSince(timeSec: number, nowSec: number): number {
    if (!Number.isFinite(timeSec) || timeSec <= -50 || timeSec > nowSec) {
      return -1;
    }
    return nowSec - timeSec;
  }

  private restoreElapsedMarker(elapsedSec: number | undefined, nowSec: number): number {
    if (typeof elapsedSec !== 'number' || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
      return -100;
    }
    return nowSec - elapsedSec;
  }

  private createScareRecentFiresSnapshot(nowSec: number): Array<{ eventId: string; elapsedSec: number }> {
    return Array.from(this.scareLastFiredAt.entries())
      .map(([eventId, firedAt]) => ({ eventId, elapsedSec: this.saveElapsedSince(firedAt, nowSec) }))
      .filter((entry) => entry.elapsedSec >= 0 && entry.elapsedSec <= 600)
      .sort((a, b) => a.elapsedSec - b.elapsedSec);
  }

  private restoreScareRecentFires(
    entries: Array<{ eventId: string; elapsedSec: number }> | undefined,
    nowSec: number
  ): void {
    this.scareLastFiredAt.clear();
    if (!entries) {
      return;
    }
    for (const entry of entries) {
      const firedAt = this.restoreElapsedMarker(entry.elapsedSec, nowSec);
      if (firedAt <= -50) {
        continue;
      }
      const current = this.scareLastFiredAt.get(entry.eventId);
      if (current === undefined || firedAt > current) {
        this.scareLastFiredAt.set(entry.eventId, firedAt);
      }
    }
  }

  private resetRuntimePressureState(lastConnectorTraverseAt: number, spikeBaselineAt = -100): void {
    const connectorStartedAt = lastConnectorTraverseAt > -50 ? lastConnectorTraverseAt : 0;
    this.resetRabbitMenaceState();
    this.refreshConnectorWindow(connectorStartedAt);
    this.loadSettleUntilSec = -100;
    this.rabbitTeleportWindowUntilSec = -100;
    this.lastDecisionHintAt = -100;
    this.threatIntentDirection = null;
    this.adrenalineSec = 0;
    this.overdriveCharge = 0;
    this.overdriveSec = 0;
    this.executionWindowSec = 0;
    this.executionChain = 0;
    this.executionChainExpiresAt = -100;
    this.huntClockSec = 0;
    this.huntSignalUntilSec = -100;
    this.lastHuntSpikeAt = spikeBaselineAt;
    this.retreatDebtSec = 0;
    this.retreatSignalUntilSec = -100;
    this.lastRetreatSpikeAt = spikeBaselineAt;
    this.panicFunnelSec = 0;
    this.panicFunnelSignalUntilSec = -100;
    this.lastPanicFunnelAt = spikeBaselineAt;
    this.surgeSec = 0;
    this.surgeSignalUntilSec = -100;
    this.lastSurgeAt = spikeBaselineAt;
    this.noiseDebtSec = 0;
    this.noiseSignalUntilSec = -100;
    this.lastNoiseSpikeAt = spikeBaselineAt;
    this.corridorPressureSec = 0;
    this.corridorFlowSec = 0;
    this.connectorTraverseChain = 0;
    this.lastConnectorTraverseAt = lastConnectorTraverseAt;
    this.lastBacktrackPenaltyAt = -100;
    this.pressureLaneBias = null;
    this.pressureLaneBiasUntil = -100;
    this.lastLaneShiftAt = spikeBaselineAt;
    this.gauntletShotsRemaining = 0;
    this.gauntletNextAt = -100;
    this.gauntletLane = null;
    this.lastGauntletAt = spikeBaselineAt;
    this.dreadWindowSec = 0;
    this.lastDreadWindowAt = -100;
    this.resetTelegraphRuntimeState();
    this.lastRabbitFeintAt = -100;
    this.lastRabbitLaneCutAt = -100;
    this.lastStallWarningAt = -100;
    this.lastExecutionSlipAt = -100;
    this.stillnessProtocolActive = false;
    this.postPeakLowUntilSec = -100;
    this.lastGuideCueAt = -100;
    this.guideCueHistorySec = [];
    this.moveForwardIntent = 0;
    this.reticleKickUntilSec = 0;
    this.reticleKickMode = null;
  }

  private resolveResumePhase(state: RunSaveState): GamePhase {
    if (state.phase === 'WIN' || state.phase === 'SCENE') {
      return state.phase;
    }

    const connector = connectorsByFrom.get(state.currentSceneIndex);
    if (state.phase === 'CONNECTOR') {
      if (connector && connector.roomFlow.includes(state.currentRoomId)) {
        return 'CONNECTOR';
      }
      return 'SCENE';
    }

    // Transient runtime phases are not safe to restore directly from persisted state.
    if (connector && connector.roomFlow.includes(state.currentRoomId)) {
      return 'CONNECTOR';
    }
    return 'SCENE';
  }

  private loadFromSave(state: RunSaveState): void {
    this.clearTransientTimeouts();
    this.beatRunner.clear();
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.resetBehaviorTelemetry();
    this.resetPredictionTelemetry();
    this.resetScareTelemetry();
    this.runSeed = state.runSeed;
    this.rng = new SeededRng(this.runSeed);
    this.dialogue = new DialogueSystem(dialogueData, this.rng);

    this.currentSceneIndex = state.currentSceneIndex;
    this.currentScene = getScene(this.currentSceneIndex);
    this.applySceneVisuals(this.currentScene.sceneId);
    this.applyFloorMutatorForScene(this.currentSceneIndex, false);
    this.maybeUnlockLesson(this.currentSceneIndex);
    const resumePhase = this.resolveResumePhase(state);
    const connector = connectorsByFrom.get(this.currentSceneIndex);
    const resumeRoomId =
      resumePhase === 'CONNECTOR'
        ? connector?.roomFlow.includes(state.currentRoomId)
          ? state.currentRoomId
          : connector?.roomFlow[0] ?? this.currentScene.anchorRoomId
        : state.phase === 'SCENE'
          ? state.currentRoomId
          : this.currentScene.anchorRoomId;
    this.phase = resumePhase;
    this.currentRoomId = resumeRoomId;
    this.tension = state.tension;
    this.baseTensionFloor = state.baseTensionFloor;
    this.catchesCount = state.catchesCount;
    this.rabbitState = state.rabbitState;
    this.pulseCooldownSec = 0;
    this.bombCooldownSec = 0;
    this.upgrades = new Set(state.upgrades ?? []);
    this.lessonsLearned = new Set(state.lessonsLearned ?? []);

    this.banks = new Set(state.brainsBanked);
    this.carriedBrainScene = state.brainCarriedScene;
    this.brainState = this.carriedBrainScene ? 'carried' : 'hidden';
    this.resetBrainScareProgress();
    this.resetBrainTripVisuals();
    this.exitAnchorFocusSec = 0;
    this.returnedViaExitAnchor = false;

    this.graph.restoreEdgeDestinations(state.graphEdges);

    if (resumePhase === 'CONNECTOR') {
      this.currentConnector = connectorsByFrom.get(this.currentSceneIndex) ?? null;
    } else {
      this.currentConnector = null;
    }

    const maxObjectiveIndex = this.currentScene.objective.steps.length;
    this.objectiveStepIndex = Math.min(maxObjectiveIndex, Math.max(0, Math.floor(state.objectiveStepIndex ?? 0)));
    this.objectiveTimerSec = Math.max(0, state.objectiveTimerSec ?? 0);
    this.holdTimerSec = Math.max(0, state.holdTimerSec ?? 0);
    this.resetRuntimePressureState(resumePhase === 'CONNECTOR' ? nowSeconds() : -100);
    const now = nowSeconds();
    this.rabbitCooldownSec = Math.max(0, state.rabbitCooldownSec ?? 0);
    this.rabbitVisible = false;
    this.rabbitMesh.visible = false;
    this.resetRabbitMenaceState();
    this.rabbitLastSpawnIndex = -1;
    this.rabbitLastTeleportAt = now;
    this.rabbitTeleportWindowUntilSec = this.restoreWindowDeadline(state.rabbitTeleportWindowSec, now);
    this.scareHistory = [...(state.scareHistory ?? [])];
    this.scareSignatureHistory = [...(state.scareSignatureHistory ?? [])];
    this.restoreScareRecentFires(state.scareRecentFires, now);
    this.lastMesoAt = this.restoreElapsedMarker(state.lastMesoElapsedSec, now);
    this.lastMicroAt = this.restoreElapsedMarker(state.lastMicroElapsedSec, now);
    this.postPeakLowUntilSec = this.restoreWindowDeadline(state.postPeakLowRemainingSec, now);
    this.pendingMesoEventId = state.pendingMesoEventId ?? null;
    this.pendingMesoFireAt = this.restoreWindowDeadline(state.pendingMesoDelaySec, now);
    if (this.pendingMesoEventId === null) {
      this.pendingMesoFireAt = -100;
    }
    this.loadSettleUntilSec = now + 2;
    this.catchesInCurrentScene = Math.max(0, state.catchesInCurrentScene ?? 0);
    this.catchAssistUntilSec = this.restoreWindowDeadline(state.catchAssistRemainingSec, now);
    this.pendingAssistGuideCue = false;
    this.corridorPressureSec = Math.max(0, Math.min(5, state.corridorPressureSec ?? 0));
    this.corridorFlowSec = Math.max(0, Math.min(5, state.corridorFlowSec ?? 0));
    this.connectorTraverseChain = Math.max(0, state.connectorTraverseChain ?? 0);
    const connectorMicroMax = this.currentConnector?.scareBudget.microEventsMax ?? 4;
    const connectorMesoMax = this.currentConnector?.scareBudget.mesoEventsMax ?? 2;
    this.connectorMicroCount = Math.max(0, Math.min(connectorMicroMax, state.connectorMicroCount ?? 0));
    this.connectorMesoCount = Math.max(0, Math.min(connectorMesoMax, state.connectorMesoCount ?? 0));
    this.retreatDebtSec = Math.max(0, Math.min(tuning.flow.retreatDebtCap, state.retreatDebtSec ?? 0));
    this.noiseDebtSec = Math.max(0, Math.min(tuning.flow.noiseDebtCap, state.noiseDebtSec ?? 0));
    this.pressureLaneBias = state.pressureLaneBias ?? null;
    this.pressureLaneBiasUntil = this.restoreWindowDeadline(state.pressureLaneBiasRemainingSec, now);
    if (this.pressureLaneBias === null) {
      this.pressureLaneBiasUntil = -100;
    }
    if (this.pressureLaneBias !== null && now >= this.pressureLaneBiasUntil) {
      this.pressureLaneBias = null;
      this.pressureLaneBiasUntil = -100;
    }
    this.telegraphMasteryChain = Math.max(0, Math.min(5, state.telegraphMasteryChain ?? 0));
    this.telegraphMasteryUntilSec = this.restoreWindowDeadline(state.telegraphMasteryRemainingSec, now);
    if (this.telegraphMasteryChain <= 0 || now >= this.telegraphMasteryUntilSec) {
      this.telegraphMasteryChain = 0;
      this.telegraphMasteryUntilSec = -100;
    }

    this.buildRoom(this.currentRoomId);
    const spawn = vecFromTuple(getRoom(this.currentRoomId).spawnPoints.player);
    this.camera.position.x = spawn.x;
    this.camera.position.z = spawn.z;
    this.camera.position.y = PLAYER_HEIGHT;

    this.checkpointRoomId = this.currentScene.anchorRoomId;
    if (this.phase === 'SCENE') {
      this.applySceneDoorLocks();
    }

    if (this.phase === 'WIN') {
      this.showWinMenu();
      this.message('Run resumed at return state.', 1.2);
      return;
    }

    this.hideMenu();
    this.tryLockControls();
    this.message('Run resumed.', 1.2);
  }

  private startNewRun(): void {
    this.debugNowSec = null;
    clearDebugNowOverride();
    this.clearTransientTimeouts();
    this.beatRunner.clear();
    this.clearInputLock();
    this.resetBeatBlackoutVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.resetBehaviorTelemetry();
    this.resetPredictionTelemetry();
    this.resetScareTelemetry();
    this.runSeed = Math.floor(Date.now() % 2_147_483_647);
    this.rng = new SeededRng(this.runSeed);
    this.dialogue = new DialogueSystem(dialogueData, this.rng);

    this.currentSceneIndex = 1;
    this.currentScene = getScene(1);
    this.applySceneVisuals(this.currentScene.sceneId);
    this.lastMutatorAnnounced = null;
    this.applyFloorMutatorForScene(this.currentSceneIndex, true);
    this.phase = 'SCENE';
    this.currentRoomId = this.currentScene.anchorRoomId;
    this.currentConnector = null;

    this.objectiveStepIndex = 0;
    this.objectiveTimerSec = 0;
    this.holdTimerSec = 0;
    this.lastProgressAt = nowSeconds();

    this.banks.clear();
    this.upgrades.clear();
    this.lessonsLearned.clear();
    this.carriedBrainScene = null;
    this.brainState = 'hidden';
    this.brainSpawnChoice = null;
    this.resetBrainScareProgress();
    this.resetBrainTripVisuals();
    this.exitAnchorFocusSec = 0;
    this.returnedViaExitAnchor = false;
    this.clearBrainMesh();

    this.tension = tuning.tension.start;
    this.baseTensionFloor = tuning.tension.start;
    this.catchDecayLockSec = 0;
    this.postBrainWindowSec = 0;
    this.catchesCount = 0;
    this.catchesInCurrentScene = 0;
    this.catchAssistUntilSec = -100;
    this.pendingAssistGuideCue = false;
    this.resetRuntimePressureState(-100);

    this.rabbitState = 'STALK';
    this.rabbitVisible = false;
    this.rabbitMesh.visible = false;
    this.resetRabbitMenaceState();
    this.rabbitLastSpawnIndex = -1;
    this.rabbitLastTeleportAt = nowSeconds();
    this.rabbitCooldownSec = 0;
    this.pulseCooldownSec = 0;
    this.bombCooldownSec = 0;

    this.graph.clearAllLocks();
    this.graph.clearProtection();

    this.buildRoom(this.currentRoomId);
    const spawn = vecFromTuple(getRoom(this.currentRoomId).spawnPoints.player);
    this.camera.position.x = spawn.x;
    this.camera.position.z = spawn.z;
    this.camera.position.y = PLAYER_HEIGHT;

    this.checkpointRoomId = this.currentRoomId;
    this.applySceneDoorLocks();

    this.hideMenu();
    clearRun();
    this.tryLockControls();

    this.message('Scene 01: Invocation', 1.8);
    this.runSceneCommands('onEnter');
    this.autoSave();
  }

  private showMenu(hasSave: boolean): void {
    this.debugNowSec = null;
    clearDebugNowOverride();
    this.phase = 'MENU';
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.visualDirector.clearCue();
    this.ui.menu.classList.add('show');
    this.ui.menuTitle.textContent = 'WONDERLAND: YELLOW BRAINS';

    this.ui.menuBody.innerHTML =
      '<p>Scene-driven haunted house FPS. 11 Brains. One way out.</p><p>Controls: WASD or Arrow keys, mouse look, Shift sprint, Ctrl crouch, E/Enter interact, LMB/Space pulse, B/Q bomb, F6 comfort, M/F7 audio.</p>';

    this.ui.menuActions.innerHTML = '';

    const newRunBtn = document.createElement('button');
    newRunBtn.textContent = 'Start New Run';
    newRunBtn.onclick = () => this.startNewRun();

    const audioBtn = document.createElement('button');
    const refreshAudioButtonText = (): void => {
      audioBtn.textContent = this.getAudioMenuLabel();
    };
    refreshAudioButtonText();
    audioBtn.onclick = () => {
      this.toggleAudioMute();
      refreshAudioButtonText();
    };

    this.ui.menuActions.appendChild(newRunBtn);
    this.ui.menuActions.appendChild(audioBtn);

    if (hasSave) {
      const resumeBtn = document.createElement('button');
      resumeBtn.textContent = 'Resume Saved Run';
      resumeBtn.onclick = () => {
        const save = loadRun();
        if (save) {
          try {
            this.loadFromSave(save);
          } catch {
            clearRun();
            this.startNewRun();
            this.message('Saved run invalid. Started new run.', 1.2);
          }
        }
      };
      this.ui.menuActions.appendChild(resumeBtn);
    }
  }

  private showPauseMenu(): void {
    this.ui.menu.classList.add('show');
    this.ui.menuTitle.textContent = 'PAUSED';
    this.ui.menuBody.innerHTML = '<p>Click resume to return to pointer lock.</p>';
    this.ui.menuActions.innerHTML = '';

    const resumeBtn = document.createElement('button');
    resumeBtn.textContent = 'Resume';
    resumeBtn.onclick = () => {
      this.hideMenu();
      this.tryLockControls();
    };

    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Save';
    saveBtn.onclick = () => {
      this.autoSave();
      this.message('Saved.', 0.8);
    };

    const audioBtn = document.createElement('button');
    const refreshAudioButtonText = (): void => {
      audioBtn.textContent = this.getAudioMenuLabel();
    };
    refreshAudioButtonText();
    audioBtn.onclick = () => {
      this.toggleAudioMute();
      refreshAudioButtonText();
    };

    const mainBtn = document.createElement('button');
    mainBtn.textContent = 'Main Menu';
    mainBtn.onclick = () => {
      this.autoSave();
      this.showMenu(true);
    };

    this.ui.menuActions.append(resumeBtn, saveBtn, audioBtn, mainBtn);
  }

  private showWinMenu(): void {
    this.resetBrainTripVisuals();
    this.clearMicroEventEffects();
    this.resetSceneSetpieceRuntime();
    this.ui.menu.classList.add('show');
    this.ui.menuTitle.textContent = 'RETURN';
    this.ui.menuBody.innerHTML = this.returnedViaExitAnchor
      ? `<p>You invoked the exit anchor.</p><p>Brains banked: ${this.banks.size}/11</p><p>Catches: ${this.catchesCount}</p>`
      : `<p>You banked all 11 Brains and escaped.</p><p>Catches: ${this.catchesCount}</p>`;
    this.ui.menuActions.innerHTML = '';

    const restart = document.createElement('button');
    restart.textContent = 'Start New Run';
    restart.onclick = () => this.startNewRun();

    const close = document.createElement('button');
    close.textContent = 'Stay In House';
    close.onclick = () => {
      this.hideMenu();
      this.tryLockControls();
    };

    this.ui.menuActions.append(restart, close);
  }

  private hideMenu(): void {
    this.ui.menu.classList.remove('show');
  }

  private buildUi(root: HTMLElement): UiRefs {
    const container = document.createElement('div');
    container.className = 'ui-root';

    const hud = document.createElement('div');
    hud.className = 'hud';

    const objective = document.createElement('div');
    objective.className = 'objective';

    const banked = document.createElement('div');
    banked.className = 'banked';

    const phase = document.createElement('div');
    phase.className = 'phase';

    const abilities = document.createElement('div');
    abilities.className = 'abilities';

    const prompt = document.createElement('div');
    prompt.className = 'prompt';

    const reticle = document.createElement('div');
    reticle.className = 'reticle';

    const threatCue = document.createElement('div');
    threatCue.className = 'threat-cue';
    const cueDirs: Array<Lowercase<ThreatIntentDirection>> = ['left', 'right', 'front', 'rear'];
    for (const dir of cueDirs) {
      const segment = document.createElement('span');
      segment.className = `threat-cue-segment dir-${dir}`;
      threatCue.appendChild(segment);
    }

    const dialogue = document.createElement('div');
    dialogue.className = 'dialogue';

    const overlayEvent = document.createElement('div');
    overlayEvent.className = 'overlay-event';

    const proofBlock = document.createElement('div');
    proofBlock.className = 'psy-proof';

    const proofLabel = document.createElement('span');
    proofLabel.className = 'psy-proof-label';

    const proofValue = document.createElement('span');
    proofValue.className = 'psy-proof-value';

    proofBlock.append(proofLabel, proofValue);

    const echoLayer = document.createElement('div');
    echoLayer.className = 'psy-echo';

    const recursionLayer = document.createElement('div');
    recursionLayer.className = 'psy-recursion';

    const tensionBar = document.createElement('div');
    tensionBar.className = 'tension';

    const tensionFill = document.createElement('div');
    tensionFill.className = 'tension-fill';
    tensionBar.appendChild(tensionFill);

    const debug = document.createElement('pre');
    debug.className = 'debug';

    const fade = document.createElement('div');
    fade.className = 'fade';

    const menu = document.createElement('div');
    menu.className = 'menu';

    const menuCard = document.createElement('div');
    menuCard.className = 'menu-card';

    const menuTitle = document.createElement('h1');
    const menuBody = document.createElement('div');
    menuBody.className = 'menu-body';

    const menuActions = document.createElement('div');
    menuActions.className = 'menu-actions';

    menuCard.append(menuTitle, menuBody, menuActions);
    menu.appendChild(menuCard);

    hud.append(objective, banked, phase, abilities, tensionBar);
    container.append(
      hud,
      threatCue,
      reticle,
      prompt,
      dialogue,
      overlayEvent,
      proofBlock,
      echoLayer,
      recursionLayer,
      debug,
      fade,
      menu
    );

    root.appendChild(container);

    return {
      root: container,
      hud,
      threatCue,
      objective,
      prompt,
      reticle,
      banked,
      phase,
      abilities,
      dialogue,
      tensionFill,
      fade,
      debug,
      menu,
      menuTitle,
      menuBody,
      menuActions,
      overlayEvent,
      proofBlock,
      proofLabel,
      proofValue,
      echoLayer,
      recursionLayer
    };
  }
}

export function runGame(root: HTMLElement): WonderlandGame {
  return new WonderlandGame(root);
}
