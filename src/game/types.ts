export type Vec3Tuple = [number, number, number];

export interface RoomDef {
  roomId: string;
  type: string;
  name: string;
  tags: string[];
  size: Vec3Tuple;
  lightingProfileId: string;
  audioProfileId: string;
  visualProfileId?: string;
  distortionsAllowed: string[];
  sockets: Record<string, Vec3Tuple>;
  spawnPoints: {
    player: Vec3Tuple;
    rabbit: Vec3Tuple[];
  };
}

export interface EdgeDef {
  edgeId: string;
  fromRoomId: string;
  toRoomId: string;
  transitionType: 'DOOR' | 'HALLWAY' | 'STAIRS';
  rewireGroup: string;
}

export interface GraphTemplate {
  templateId: string;
  nodes: string[];
  edges: EdgeDef[];
}

export interface SceneObjectiveStep {
  id: string;
  type:
    | 'MOVE_LOOK'
    | 'INTERACT'
    | 'TIMER'
    | 'GAZE'
    | 'STILLNESS'
    | 'WATCH_PHONE'
    | 'HOLD_INTERACT'
    | 'THROW_PHONE'
    | 'CRAWL_RETRIEVE'
    | 'MOVE_AWAY'
    | 'LOOK_AT';
  text: string;
  target?: string;
  seconds?: number;
  distance?: number;
}

export type SceneBeatType =
  | 'AUDIO_CUE'
  | 'AUDIO_SLAM'
  | 'BLACKOUT'
  | 'CAMERA_TWIST'
  | 'CARD_FLASH'
  | 'CHASE_START'
  | 'DIALOGUE'
  | 'LIGHT_FLICKER'
  | 'LIGHT_STABILIZE'
  | 'PROP_SHIFT'
  | 'RABBIT_FLASH'
  | 'SCREEN_KILL'
  | 'SILENCE_DROP'
  | 'UI_GLITCH'
  | 'WORLD_GLYPHS';

export interface SceneSetPieceBeat {
  beatId: string;
  type: SceneBeatType;
}

export interface SceneDef {
  sceneId: string;
  index: number;
  name: string;
  anchorRoomId: string;
  rabbitPresence: RabbitPresenceMode;
  commands?: SceneCommandMap;
  visual?: SceneVisualDirective;
  objective: {
    type: 'SEQUENCE';
    steps: SceneObjectiveStep[];
  };
  setPieceBeats: SceneSetPieceBeat[];
  brain: {
    brainId: string;
    spawnOptions: Array<{
      spawnId: string;
      roomId: string;
      socket: string;
      weight: number;
    }>;
    bankRule: string;
  };
  exit: {
    edgeId: string;
    onExit: string[];
  };
}

export interface ConnectorDef {
  connectorId: string;
  fromSceneIndex: number;
  toSceneIndex: number;
  roomFlow: string[];
  commands?: ConnectorCommandMap;
  scareBudget: {
    microEventsMax: number;
    mesoEventsMax: number;
  };
  rules: {
    mesoCooldownSec: number;
    postPeakLowSec: number;
    lostGuideSec: number;
    guideLockoutSec: number;
    silenceDropSpacingSec: number;
    maxDeadAirSec?: number;
    guideCueMaxPerMinute?: number;
  };
}

export interface RabbitScenePacingDef {
  sceneIndex: number;
  chaseTensionThresholdDoorsUnlocked: number;
  chaseTensionThresholdLocked: number;
  postBrainChaseThresholdDoorsUnlocked: number;
  postBrainChaseThresholdLocked: number;
  assistMinTension: number;
  connectorPressureIntensity: number;
  sceneRelocationCadenceScale: number;
  connectorRelocationCadenceScale: number;
  sceneRelocationVisibilityScale: number;
  connectorRelocationVisibilityScale: number;
  sceneSideRearBiasChance: number;
  connectorSideRearBiasChance: number;
  sceneFrontalRetreatDot: number;
  fullFlashFrontalRetreatDot: number;
  burstPressureWindowSec?: number;
  retreatRecoveryFloorSec?: number;
  burstDurationMinSec?: number;
  burstDurationMaxSec?: number;
}

export type RabbitPresenceMode =
  | 'HIDDEN'
  | 'AUDIO_ONLY'
  | 'REFLECTION_ONLY'
  | 'CORNER_PEEK'
  | 'BEHIND_DOOR_AUDIO'
  | 'PHONE_VOICE'
  | 'FULL_FLASH'
  | 'CHASE';

export type RabbitState =
  | 'HIDDEN'
  | 'STALK'
  | 'OBSERVE'
  | 'GUIDE'
  | 'PRESSURE'
  | 'CHASE'
  | 'CAPTURE'
  | 'COOLDOWN';

export interface DialogueLine {
  id: string;
  text: string;
  tags: string[];
  cooldownSec: number;
  weight: number;
  delivery: 'WHISPER' | 'PHONE_VOICE' | 'ROOM_VOICE';
}

export interface DialogueData {
  banks: DialogueLine[];
}

export type DialogueDelivery = 'WHISPER' | 'PHONE_VOICE' | 'ROOM_VOICE';

export type PsyCueType =
  | 'ECHO_LAYER'
  | 'RECURSION_WINDOW'
  | 'MIRROR_MISMATCH'
  | 'TYPE_ECHO'
  | 'RECURSIVE_ICON'
  | 'IMPOSSIBLE_CONTINUITY';

export type VisualCueTarget = 'HUD' | 'OVERLAY';

export type VisualProofRegion = 'LEFT' | 'CENTER' | 'RIGHT';

export interface PsyCueDirective {
  type: PsyCueType;
  target: VisualCueTarget;
  intensity: number;
  outsideProofRegion: boolean;
}

export interface SceneVisualDirective {
  policyId: string;
  proofRegion: VisualProofRegion;
  copyCompressionPct: number;
  psyCue: PsyCueDirective;
  proofLabel?: string;
  proofValue?: string;
  overlayText?: string;
}

export interface SceneVisualDef extends SceneVisualDirective {
  sceneId: string;
}

export interface VisualPolicyDef {
  policyId: string;
  variant: string;
  maxCuesPerScene: number;
  proofRegion: {
    default: VisualProofRegion;
    requireCueOutside: boolean;
  };
  echoLayer: {
    opacityMin: number;
    opacityMax: number;
    offsetPxMin: number;
    offsetPxMax: number;
    scaleMin: number;
    scaleMax: number;
    delayMsMin: number;
    delayMsMax: number;
  };
  recursionWindow: {
    minLevels: number;
    maxLevels: number;
    missingElementModes: string[];
  };
  copyCompression: {
    minPct: number;
    maxPct: number;
    defaultPct: number;
  };
  denyList: string[];
}

export type ApartmentFloorPattern =
  | 'WOOD_PLANK'
  | 'MOSAIC_DOT'
  | 'CONCRETE_WASH'
  | 'PINK_TILE_BAND'
  | 'CABINET_GRID';

export type ApartmentWallPattern =
  | 'PLASTER_CREAM'
  | 'CONCRETE_WASH'
  | 'PINK_TILE_BAND'
  | 'CABINET_GRID';

export interface ApartmentVisualProfile {
  roomType: string;
  referenceRoomId: string;
  wallColor: string;
  trimColor: string;
  ceilingColor: string;
  floorColor: string;
  accentColor: string;
  floorPattern: ApartmentFloorPattern;
  wallPattern: ApartmentWallPattern;
  notes: string[];
}

export type ApartmentSetpieceShape = 'BOX' | 'CYLINDER';

export interface ApartmentSetpieceDef {
  id: string;
  shape: ApartmentSetpieceShape;
  size: [number, number, number];
  position: Vec3Tuple;
  rotationYDeg?: number;
  color: string;
  roughness?: number;
  metalness?: number;
  emissiveColor?: string;
  emissiveIntensity?: number;
  spinSpeed?: number;
}

export interface ApartmentSetpieceProfile {
  roomType: string;
  props: ApartmentSetpieceDef[];
}

export type BeatCommand =
  | {
      cmd: 'SHOW_MESSAGE';
      text: string;
      durationSec?: number;
      delayMs?: number;
    }
  | {
      cmd: 'SAY';
      text: string;
      delivery?: DialogueDelivery;
      delayMs?: number;
    }
  | {
      cmd: 'SILENCE_DROP';
      ms: number;
      delayMs?: number;
    }
  | {
      cmd: 'ADD_TENSION';
      amount: number;
      delayMs?: number;
    }
  | {
      cmd: 'SPAWN_BRAIN';
      delayMs?: number;
    }
  | {
      cmd: 'PLAY_SCENE_DIALOGUE';
      delayMs?: number;
    }
  | {
      cmd: 'START_CHASE';
      delayMs?: number;
    }
  | {
      cmd: 'SET_RABBIT_STATE';
      state: RabbitState;
      visible?: boolean;
      delayMs?: number;
    }
  | {
      cmd: 'RUN_MESO_EVENT';
      eventId: string;
      delayMs?: number;
    }
  | {
      cmd: 'RUN_SCARE_EVENT';
      eventId: string;
      delayMs?: number;
    }
  | {
      cmd: 'LOOP_REWIRE';
      delayMs?: number;
    }
  | {
      cmd: 'PULSE_LIGHT';
      strength: number;
      durationMs: number;
      delayMs?: number;
    }
  | {
      cmd: 'SET_VISUAL_POLICY';
      policyId: string;
      delayMs?: number;
    }
  | {
      cmd: 'SET_PSY_CUE';
      cue: PsyCueType;
      intensity?: number;
      delayMs?: number;
    }
  | {
      cmd: 'CLEAR_PSY_CUE';
      delayMs?: number;
    }
  | {
      cmd: 'SET_COPY_COMPRESSION';
      pct: number;
      delayMs?: number;
    }
  | {
      cmd: 'SHOW_PROOF_BLOCK';
      label: string;
      value?: string;
      durationSec?: number;
      delayMs?: number;
    }
  | {
      cmd: 'SET_INPUT_LOCK';
      ms: number;
      delayMs?: number;
    }
  | {
      cmd: 'BLACKOUT';
      ms: number;
      delayMs?: number;
    };

export interface SceneCommandMap {
  onEnter?: BeatCommand[];
  onBrainPickup?: BeatCommand[];
  onExit?: BeatCommand[];
  onStepComplete?: Record<string, BeatCommand[]>;
}

export interface ConnectorCommandMap {
  onEnter?: BeatCommand[];
  onExit?: BeatCommand[];
}

export type ScareEncounterRole = 'SETUP' | 'STRIKE' | 'RECOVERY' | 'GUIDE';

export interface ScareEventDef {
  eventId: string;
  type: 'MESO' | 'MICRO';
  minIntensity: number;
  cooldownSec: number;
  signature: string;
  selectionWeight?: number;
  anchorCue?: string;
  motifCue?: string;
  returnCue?: string;
  allowedRoomTypes?: string[];
  encounterRole?: ScareEncounterRole;
  variants?: Array<{
    roomType: string;
    skinId: string;
    weight?: number;
  }>;
  params: Record<string, number | string | boolean>;
}

export interface TensionTuning {
  start: number;
  brainPickupSpike: number;
  brainBankedSpike: number;
  baseFloorIncreasePerBank: number;
  sprintPerSecond: number;
  panicLookPerSecond: number;
  rabbitNear4PerSecond: number;
  rabbitNear2PerSecond: number;
  backtrackSpike: number;
  lostSpike: number;
  stillnessDecayPerSecond: number;
  stillnessDelaySec: number;
  stillnessMaxSec: number;
  catchFloor: number;
  catchDecayLockSec: number;
}

export interface CaptureTuning {
  radius: number;
  inputFreezeMs: number;
  fadeMs: number;
  cooldownMinSec: number;
  cooldownMaxSec: number;
}

export interface ScareDirectorTuning {
  microMinIntervalSec: number;
  mesoMinIntervalSec: number;
  postPeakLowSec: number;
  silenceDropCooldownSec: number;
  recentHistory: number;
  noRepeatWithin: number;
  noSignatureRepeatWithin: number;
}

export interface ComfortTuning {
  vignetteCap: number;
  caCap: number;
  flashMaxMs: number;
  comfortReduction: number;
}

export interface FlowTuning {
  objectiveTimeScale: number;
  connectorForwardBias: number;
  backwardTensionPenaltyPerSec: number;
  decisionHintCadenceSec: number;
  anticipationLeadSec: number;
  laneBiasMinSec: number;
  laneBiasMaxSec: number;
  lanePressureThreshold: number;
  laneShiftCooldownSec: number;
  retreatDebtCap: number;
  retreatSpikeThreshold: number;
  retreatSpikeCooldownSec: number;
  retreatSignalSec: number;
  retreatLaneLockSec: number;
  funnelPressureThreshold: number;
  funnelMinSec: number;
  funnelMaxSec: number;
  funnelCooldownSec: number;
  funnelSignalSec: number;
  funnelLaneLockSec: number;
  surgePressureThreshold: number;
  surgeMinSec: number;
  surgeMaxSec: number;
  surgeCooldownSec: number;
  surgeSignalSec: number;
  surgeLaneLockSec: number;
  noiseDebtCap: number;
  noiseSpikeThreshold: number;
  noiseSpikeCooldownSec: number;
  noiseSignalSec: number;
  noiseLaneLockSec: number;
}

export interface PresentationTuning {
  pixelScale: number;
  fovBase: number;
  fovTensionMax: number;
  silhouettePulse: number;
  hudMinimal: boolean;
}

export type UpgradeId = 'FAST_HANDS' | 'BOMB_DEPTH' | 'NERVE_SHIELD';

export interface AbilityTuning {
  pulseCooldownSec: number;
  pulseRange: number;
  pulseConeDot: number;
  pulseTensionDrop: number;
  pulseRabbitCooldownSec: number;
  bombCooldownSec: number;
  bombRange: number;
  bombTensionDrop: number;
  bombRabbitCooldownSec: number;
  bombSilenceMs: number;
  threatSpawnIntervalSec: number;
  threatMaxActive: number;
  threatSpeedMin: number;
  threatSpeedMax: number;
  threatContactTension: number;
}

export interface OverdriveTuning {
  maxSec: number;
  triggerCharge: number;
  decayPerSec: number;
  baseGainPerSec: number;
  clutchCharge: number;
  preemptCharge: number;
  routeCharge: number;
  activationSec: number;
  movementBonus: number;
  cooldownFactor: number;
  pulseRangeBonus: number;
  bombRangeBonus: number;
  tensionReliefPerSec: number;
  pressureReliefPerSec: number;
}

export interface LessonTuningDef {
  sceneIndex: number;
  lessonId: string;
  text: string;
}

export interface FloorMutatorDef {
  mutatorId: string;
  fromScene: number;
  toScene: number;
  label: string;
  threatIntervalScale: number;
  threatSpeedScale: number;
  spawnTensionSpike: number;
  telegraphMs: number;
}

export interface ProgressionTuning {
  upgradeMilestones: number[];
  upgradeOrder: UpgradeId[];
  lessonSceneMap: LessonTuningDef[];
  floorMutators: FloorMutatorDef[];
}

export type ThreatProfileId = 'DRIFTER' | 'RUSHER' | 'PHASE';

export interface ThreatProfileDef {
  profileId: ThreatProfileId;
  label: string;
  color: string;
  telegraphText: string;
  spawnWeight: number;
  speedMul: number;
  wobbleAmp: number;
  wobbleHz: number;
  lungeChance: number;
}

export interface TuningData {
  tension: TensionTuning;
  capture: CaptureTuning;
  scareDirector: ScareDirectorTuning;
  comfort: ComfortTuning;
  flow: FlowTuning;
  presentation: PresentationTuning;
  abilities: AbilityTuning;
  overdrive: OverdriveTuning;
  progression: ProgressionTuning;
}

export interface RunSaveState {
  version: 1 | 2 | 3 | 4 | 5;
  runSeed: number;
  currentSceneIndex: number;
  currentRoomId: string;
  phase: GamePhase;
  objectiveStepIndex?: number;
  objectiveTimerSec?: number;
  holdTimerSec?: number;
  brainsBanked: number[];
  brainCarriedScene: number | null;
  tension: number;
  baseTensionFloor: number;
  graphEdges: Array<{ edgeId: string; toRoomId: string }>;
  rabbitState: RabbitState;
  catchesCount: number;
  upgrades?: UpgradeId[];
  lessonsLearned?: string[];
  scareHistory?: string[];
  scareSignatureHistory?: string[];
  scareRecentFires?: Array<{
    eventId: string;
    elapsedSec: number;
  }>;
  pendingMesoEventId?: string | null;
  pendingMesoDelaySec?: number;
  rabbitCooldownSec?: number;
  rabbitTeleportWindowSec?: number;
  catchesInCurrentScene?: number;
  catchAssistRemainingSec?: number;
  pressureLaneBias?: 'LEFT' | 'RIGHT' | 'FRONT' | 'REAR' | null;
  pressureLaneBiasRemainingSec?: number;
  corridorPressureSec?: number;
  corridorFlowSec?: number;
  connectorTraverseChain?: number;
  connectorMesoCount?: number;
  connectorMicroCount?: number;
  lastMesoElapsedSec?: number;
  lastMicroElapsedSec?: number;
  postPeakLowRemainingSec?: number;
  retreatDebtSec?: number;
  noiseDebtSec?: number;
  telegraphMasteryChain?: number;
  telegraphMasteryRemainingSec?: number;
  timestamp: string;
}

export type GamePhase = 'MENU' | 'SCENE' | 'CONNECTOR' | 'PRESSURE' | 'WIN';

export interface RuntimePacingTelemetrySnapshot {
  phase: GamePhase;
  currentSceneIndex: number;
  corridorPressureSec: number;
  corridorFlowSec: number;
  connectorMesoCount: number;
  connectorMicroCount: number;
  postPeakLowRemainingSec: number;
  guideCueCountLastMinute: number;
  guideLockoutSec: number;
  guideCueMaxPerMinute: number;
  executionTempoNormalized: number;
}

export interface BehaviorTags {
  RUNNER: boolean;
  HESITATOR: boolean;
  BACKTRACKER: boolean;
  DOOR_FIXATED: boolean;
  PHONE_LOCK: boolean;
  STARE_RABBIT: boolean;
  PANIC_LOOK: boolean;
}
