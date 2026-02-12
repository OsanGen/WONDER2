import roomsJson from '../../data/rooms.json';
import graphJson from '../../data/house_graph_templates.json';
import scenesJson from '../../data/scenes.json';
import connectorsJson from '../../data/connectors.json';
import dialogueJson from '../../data/dialogue_banks.json';
import scareEventsJson from '../../data/scare_events.json';
import tuningJson from '../../data/tuning.json';
import lightingJson from '../../data/lighting_profiles.json';
import audioJson from '../../data/audio_profiles.json';
import visualPoliciesJson from '../../data/visual_policies.json';
import sceneVisualsJson from '../../data/scene_visuals.json';
import apartmentVisualProfilesJson from '../../data/apartment_visual_profiles.json';
import apartmentSetpiecesJson from '../../data/apartment_setpieces.json';
import threatProfilesJson from '../../data/threat_profiles.json';
import rabbitScenePacingJson from '../../data/rabbit_scene_pacing.json';

import type {
  ApartmentSetpieceDef,
  ApartmentSetpieceProfile,
  ApartmentVisualProfile,
  BeatCommand,
  ConnectorDef,
  DialogueData,
  GraphTemplate,
  RabbitScenePacingDef,
  RoomDef,
  ScareEventDef,
  SceneDef,
  SceneVisualDef,
  ThreatProfileDef,
  TuningData,
  ScareEncounterRole,
  VisualPolicyDef
} from './types';

function coerceJson<T>(value: unknown): T {
  return value as T;
}

const DEFAULT_BURST_WINDOW_SEC = 2.6;
const DEFAULT_RETREAT_RECOVERY_FLOOR_SEC = 0.85;
const DEFAULT_BURST_DURATION_MIN_SEC = 1.4;
const DEFAULT_BURST_DURATION_MAX_SEC = 4.2;

function normalizeConnectorRules(rules: ConnectorDef['rules']): ConnectorDef['rules'] {
  const defaultGuideCueMaxPerMinute = Math.max(1, Math.floor(60 / Math.max(1, rules.guideLockoutSec)));
  const maxDeadAirSec =
    typeof rules.maxDeadAirSec === 'number' && Number.isFinite(rules.maxDeadAirSec)
      ? Math.max(1, rules.maxDeadAirSec)
      : rules.silenceDropSpacingSec + 2;
  const guideCueMaxPerMinute =
    typeof rules.guideCueMaxPerMinute === 'number' && Number.isFinite(rules.guideCueMaxPerMinute)
      ? Math.max(1, Math.floor(rules.guideCueMaxPerMinute))
      : defaultGuideCueMaxPerMinute;

  return {
    ...rules,
    maxDeadAirSec,
    guideCueMaxPerMinute
  };
}

function normalizeConnectorDef(connector: ConnectorDef): ConnectorDef {
  return {
    ...connector,
    rules: normalizeConnectorRules(connector.rules)
  };
}

function normalizeRabbitScenePacingDef(profile: RabbitScenePacingDef): RabbitScenePacingDef {
  const burstDurationMinSec =
    typeof profile.burstDurationMinSec === 'number' && Number.isFinite(profile.burstDurationMinSec)
      ? Math.max(0.5, profile.burstDurationMinSec)
      : DEFAULT_BURST_DURATION_MIN_SEC;
  const burstDurationMaxSec =
    typeof profile.burstDurationMaxSec === 'number' && Number.isFinite(profile.burstDurationMaxSec)
      ? Math.max(burstDurationMinSec, profile.burstDurationMaxSec)
      : Math.max(DEFAULT_BURST_DURATION_MAX_SEC, burstDurationMinSec);

  return {
    ...profile,
    burstPressureWindowSec:
      typeof profile.burstPressureWindowSec === 'number' && Number.isFinite(profile.burstPressureWindowSec)
        ? Math.max(0.5, profile.burstPressureWindowSec)
        : DEFAULT_BURST_WINDOW_SEC,
    retreatRecoveryFloorSec:
      typeof profile.retreatRecoveryFloorSec === 'number' && Number.isFinite(profile.retreatRecoveryFloorSec)
        ? Math.max(0.5, profile.retreatRecoveryFloorSec)
        : DEFAULT_RETREAT_RECOVERY_FLOOR_SEC,
    burstDurationMinSec,
    burstDurationMaxSec
  };
}

function normalizeEncounterRole(event: ScareEventDef): ScareEncounterRole {
  if (
    event.encounterRole === 'SETUP' ||
    event.encounterRole === 'STRIKE' ||
    event.encounterRole === 'RECOVERY' ||
    event.encounterRole === 'GUIDE'
  ) {
    return event.encounterRole;
  }
  return event.type === 'MESO' ? 'STRIKE' : 'SETUP';
}

function normalizeScareEventDef(event: ScareEventDef): ScareEventDef {
  return {
    ...event,
    encounterRole: normalizeEncounterRole(event)
  };
}

export const rooms = coerceJson<RoomDef[]>(roomsJson);
export const graphTemplate = coerceJson<GraphTemplate>(graphJson);
export const scenes = coerceJson<SceneDef[]>(scenesJson);
const connectorsRaw = coerceJson<ConnectorDef[]>(connectorsJson);
export const connectors = connectorsRaw.map((connector) => normalizeConnectorDef(connector));
export const dialogueData = coerceJson<DialogueData>(dialogueJson);
const scareEventsRaw = coerceJson<ScareEventDef[]>(scareEventsJson);
export const scareEvents = scareEventsRaw.map((event) => normalizeScareEventDef(event));
export const tuning = coerceJson<TuningData>(tuningJson);
export const lightingProfiles = coerceJson<Record<string, { ambient: number; point: number; color: string }>>(
  lightingJson
);
export const audioProfiles = coerceJson<Record<string, { droneHz: number; gain: number }>>(audioJson);
export const visualPolicies = coerceJson<VisualPolicyDef[]>(visualPoliciesJson);
export const sceneVisuals = coerceJson<SceneVisualDef[]>(sceneVisualsJson);
export const apartmentVisualProfiles = coerceJson<ApartmentVisualProfile[]>(apartmentVisualProfilesJson);
export const apartmentSetpieceProfiles = coerceJson<ApartmentSetpieceProfile[]>(apartmentSetpiecesJson);
export const threatProfiles = coerceJson<ThreatProfileDef[]>(threatProfilesJson);
const rabbitScenePacingRaw = coerceJson<RabbitScenePacingDef[]>(rabbitScenePacingJson);
export const rabbitScenePacing = rabbitScenePacingRaw.map((profile) => normalizeRabbitScenePacingDef(profile));

export const roomsById = new Map(rooms.map((room) => [room.roomId, room]));
export const scenesByIndex = new Map(scenes.map((scene) => [scene.index, scene]));
export const connectorsByFrom = new Map(connectors.map((connector) => [connector.fromSceneIndex, connector]));
export const visualPolicyById = new Map(visualPolicies.map((policy) => [policy.policyId, policy]));
export const sceneVisualBySceneId = new Map(sceneVisuals.map((sceneVisual) => [sceneVisual.sceneId, sceneVisual]));
export const apartmentVisualByRoomType = new Map(
  apartmentVisualProfiles.map((profile) => [profile.roomType, profile])
);
export const apartmentSetpiecesByRoomType = new Map(
  apartmentSetpieceProfiles.map((profile) => [profile.roomType, profile.props])
);
export const threatProfileById = new Map(threatProfiles.map((profile) => [profile.profileId, profile]));
export const rabbitScenePacingBySceneIndex = new Map(
  rabbitScenePacing.map((profile) => [profile.sceneIndex, profile])
);

function assertData(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`[data] ${message}`);
  }
}

function collectSceneCommands(scene: SceneDef): BeatCommand[] {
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
}

function collectConnectorCommands(connector: ConnectorDef): BeatCommand[] {
  const commands = connector.commands;
  if (!commands) {
    return [];
  }
  return [...(commands.onEnter ?? []), ...(commands.onExit ?? [])];
}

function validateDataConsistency(): void {
  const roomIds = new Set<string>();
  for (const room of rooms) {
    assertData(!roomIds.has(room.roomId), `Duplicate roomId: ${room.roomId}`);
    roomIds.add(room.roomId);
    assertData(Array.isArray(room.spawnPoints.rabbit), `Room ${room.roomId} missing rabbit spawn list`);
    assertData(room.spawnPoints.rabbit.length > 0, `Room ${room.roomId} has no rabbit spawn points`);
  }

  const graphNodeIds = new Set(graphTemplate.nodes);
  for (const nodeId of graphNodeIds) {
    assertData(roomIds.has(nodeId), `Graph node ${nodeId} missing in rooms.json`);
  }
  for (const roomId of roomIds) {
    assertData(graphNodeIds.has(roomId), `Room ${roomId} missing in graph nodes`);
  }

  const edgeById = new Map<string, GraphTemplate['edges'][number]>();
  for (const edge of graphTemplate.edges) {
    assertData(!edgeById.has(edge.edgeId), `Duplicate edgeId: ${edge.edgeId}`);
    edgeById.set(edge.edgeId, edge);
    assertData(roomIds.has(edge.fromRoomId), `Edge ${edge.edgeId} has unknown fromRoomId ${edge.fromRoomId}`);
    assertData(roomIds.has(edge.toRoomId), `Edge ${edge.edgeId} has unknown toRoomId ${edge.toRoomId}`);
  }

  const scareEventIds = new Set<string>();
  const scareSignatures = new Set<string>();
  for (const event of scareEvents) {
    assertData(!scareEventIds.has(event.eventId), `Duplicate scare eventId: ${event.eventId}`);
    assertData(!scareSignatures.has(event.signature), `Duplicate scare signature: ${event.signature}`);
    scareEventIds.add(event.eventId);
    scareSignatures.add(event.signature);
    if (event.allowedRoomTypes) {
      for (const roomType of event.allowedRoomTypes) {
        assertData(
          rooms.some((room) => room.type === roomType),
          `Scare event ${event.eventId} references unknown room type ${roomType}`
        );
      }
    }
    if (event.variants) {
      for (const variant of event.variants) {
        assertData(
          rooms.some((room) => room.type === variant.roomType),
          `Scare event ${event.eventId} variant references unknown room type ${variant.roomType}`
        );
      }
    }
  }

  const sortedSceneIndexes = scenes.map((scene) => scene.index).sort((a, b) => a - b);
  for (let i = 0; i < sortedSceneIndexes.length; i += 1) {
    assertData(sortedSceneIndexes[i] === i + 1, `Scene indexes must be contiguous from 1; found ${sortedSceneIndexes.join(',')}`);
  }

  const sceneIndexSet = new Set<number>();
  for (const scene of scenes) {
    assertData(!sceneIndexSet.has(scene.index), `Duplicate scene index: ${scene.index}`);
    sceneIndexSet.add(scene.index);
    assertData(roomIds.has(scene.anchorRoomId), `Scene ${scene.sceneId} anchor room missing: ${scene.anchorRoomId}`);
    assertData(scene.objective.steps.length > 0, `Scene ${scene.sceneId} has no objective steps`);
    assertData(scene.brain.spawnOptions.length > 0, `Scene ${scene.sceneId} has no brain spawn options`);

    const sceneSpawnIds = new Set<string>();
    for (const option of scene.brain.spawnOptions) {
      assertData(!sceneSpawnIds.has(option.spawnId), `Scene ${scene.sceneId} duplicate brain spawnId ${option.spawnId}`);
      sceneSpawnIds.add(option.spawnId);
      assertData(option.weight > 0, `Scene ${scene.sceneId} brain spawn ${option.spawnId} has non-positive weight`);
      assertData(roomIds.has(option.roomId), `Scene ${scene.sceneId} brain room missing: ${option.roomId}`);
      const room = roomsById.get(option.roomId);
      assertData(Boolean(room), `Scene ${scene.sceneId} brain room unresolved: ${option.roomId}`);
      assertData(Boolean(room?.sockets[option.socket]), `Scene ${scene.sceneId} brain socket missing: ${option.socket}`);
    }

    const exitEdge = edgeById.get(scene.exit.edgeId);
    assertData(Boolean(exitEdge), `Scene ${scene.sceneId} missing exit edge ${scene.exit.edgeId}`);
    assertData(
      exitEdge?.fromRoomId === scene.anchorRoomId,
      `Scene ${scene.sceneId} exit edge ${scene.exit.edgeId} must originate from anchor room ${scene.anchorRoomId}`
    );

    for (const command of collectSceneCommands(scene)) {
      if (command.cmd === 'RUN_MESO_EVENT' || command.cmd === 'RUN_SCARE_EVENT') {
        assertData(
          scareEventIds.has(command.eventId),
          `Scene ${scene.sceneId} references unknown scare event ${command.eventId}`
        );
      }
    }
  }

  const connectorFromSceneSet = new Set<number>();
  for (const connector of connectors) {
    assertData(
      !connectorFromSceneSet.has(connector.fromSceneIndex),
      `Duplicate connector fromSceneIndex: ${connector.fromSceneIndex}`
    );
    connectorFromSceneSet.add(connector.fromSceneIndex);
    assertData(sceneIndexSet.has(connector.fromSceneIndex), `Connector ${connector.connectorId} has unknown fromSceneIndex`);
    assertData(sceneIndexSet.has(connector.toSceneIndex), `Connector ${connector.connectorId} has unknown toSceneIndex`);
    assertData(
      connector.toSceneIndex === connector.fromSceneIndex + 1,
      `Connector ${connector.connectorId} must target immediate next scene`
    );
    assertData(connector.roomFlow.length > 0, `Connector ${connector.connectorId} has empty roomFlow`);
    for (const roomId of connector.roomFlow) {
      assertData(roomIds.has(roomId), `Connector ${connector.connectorId} uses unknown room ${roomId}`);
    }
    assertData(connector.rules.mesoCooldownSec > 0, `Connector ${connector.connectorId} has invalid mesoCooldownSec`);
    assertData(connector.rules.postPeakLowSec >= 0, `Connector ${connector.connectorId} has invalid postPeakLowSec`);
    assertData(connector.rules.lostGuideSec > 0, `Connector ${connector.connectorId} has invalid lostGuideSec`);
    assertData(connector.rules.guideLockoutSec >= 0, `Connector ${connector.connectorId} has invalid guideLockoutSec`);
    assertData(
      connector.rules.silenceDropSpacingSec >= 0,
      `Connector ${connector.connectorId} has invalid silenceDropSpacingSec`
    );
    assertData(connector.rules.maxDeadAirSec !== undefined, `Connector ${connector.connectorId} missing maxDeadAirSec`);
    assertData(connector.rules.maxDeadAirSec > 0, `Connector ${connector.connectorId} has invalid maxDeadAirSec`);
    assertData(
      connector.rules.guideCueMaxPerMinute !== undefined,
      `Connector ${connector.connectorId} missing guideCueMaxPerMinute`
    );
    assertData(
      connector.rules.guideCueMaxPerMinute > 0,
      `Connector ${connector.connectorId} has invalid guideCueMaxPerMinute`
    );
    assertData(connector.scareBudget.microEventsMax >= 0, `Connector ${connector.connectorId} invalid microEventsMax`);
    assertData(connector.scareBudget.mesoEventsMax >= 0, `Connector ${connector.connectorId} invalid mesoEventsMax`);
    for (const command of collectConnectorCommands(connector)) {
      if (command.cmd === 'RUN_MESO_EVENT' || command.cmd === 'RUN_SCARE_EVENT') {
        assertData(
          scareEventIds.has(command.eventId),
          `Connector ${connector.connectorId} references unknown scare event ${command.eventId}`
        );
      }
    }
  }
  assertData(
    connectorFromSceneSet.size === scenes.length - 1,
    `Expected ${scenes.length - 1} connectors, found ${connectorFromSceneSet.size}`
  );

  const sceneVisualSceneIds = new Set(sceneVisuals.map((sceneVisual) => sceneVisual.sceneId));
  for (const scene of scenes) {
    assertData(sceneVisualSceneIds.has(scene.sceneId), `Scene ${scene.sceneId} missing scene visual directive`);
  }

  assertData(
    rabbitScenePacing.length === scenes.length,
    `Expected ${scenes.length} rabbit scene pacing profiles, found ${rabbitScenePacing.length}`
  );
  for (const scene of scenes) {
    const profile = rabbitScenePacingBySceneIndex.get(scene.index);
    assertData(Boolean(profile), `Scene ${scene.sceneId} missing rabbit pacing profile`);
    if (!profile) {
      continue;
    }
    assertData(profile.chaseTensionThresholdDoorsUnlocked > 0, `Scene ${scene.sceneId} invalid unlocked chase threshold`);
    assertData(profile.chaseTensionThresholdLocked > 0, `Scene ${scene.sceneId} invalid locked chase threshold`);
    assertData(
      profile.postBrainChaseThresholdDoorsUnlocked > 0,
      `Scene ${scene.sceneId} invalid unlocked post-brain threshold`
    );
    assertData(profile.postBrainChaseThresholdLocked > 0, `Scene ${scene.sceneId} invalid locked post-brain threshold`);
    assertData(profile.assistMinTension >= 0, `Scene ${scene.sceneId} invalid assistMinTension`);
    assertData(
      profile.connectorPressureIntensity >= 0 && profile.connectorPressureIntensity <= 1,
      `Scene ${scene.sceneId} invalid connectorPressureIntensity`
    );
    assertData(
      profile.sceneRelocationCadenceScale > 0,
      `Scene ${scene.sceneId} invalid sceneRelocationCadenceScale`
    );
    assertData(
      profile.connectorRelocationCadenceScale > 0,
      `Scene ${scene.sceneId} invalid connectorRelocationCadenceScale`
    );
    assertData(
      profile.sceneRelocationVisibilityScale > 0,
      `Scene ${scene.sceneId} invalid sceneRelocationVisibilityScale`
    );
    assertData(
      profile.connectorRelocationVisibilityScale > 0,
      `Scene ${scene.sceneId} invalid connectorRelocationVisibilityScale`
    );
    assertData(
      profile.sceneSideRearBiasChance >= 0 && profile.sceneSideRearBiasChance <= 1,
      `Scene ${scene.sceneId} invalid sceneSideRearBiasChance`
    );
    assertData(
      profile.connectorSideRearBiasChance >= 0 && profile.connectorSideRearBiasChance <= 1,
      `Scene ${scene.sceneId} invalid connectorSideRearBiasChance`
    );
    assertData(
      profile.sceneFrontalRetreatDot > -1 && profile.sceneFrontalRetreatDot < 1,
      `Scene ${scene.sceneId} invalid sceneFrontalRetreatDot`
    );
    assertData(
      profile.fullFlashFrontalRetreatDot > -1 && profile.fullFlashFrontalRetreatDot < 1,
      `Scene ${scene.sceneId} invalid fullFlashFrontalRetreatDot`
    );
    assertData(
      profile.burstPressureWindowSec !== undefined && profile.burstPressureWindowSec > 0,
      `Scene ${scene.sceneId} invalid burstPressureWindowSec`
    );
    assertData(
      profile.retreatRecoveryFloorSec !== undefined && profile.retreatRecoveryFloorSec > 0,
      `Scene ${scene.sceneId} invalid retreatRecoveryFloorSec`
    );
    assertData(
      profile.burstDurationMinSec !== undefined && profile.burstDurationMinSec > 0,
      `Scene ${scene.sceneId} invalid burstDurationMinSec`
    );
    assertData(
      profile.burstDurationMaxSec !== undefined &&
        profile.burstDurationMaxSec >= (profile.burstDurationMinSec ?? DEFAULT_BURST_DURATION_MIN_SEC),
      `Scene ${scene.sceneId} invalid burstDurationMaxSec`
    );
  }
}

validateDataConsistency();

export function getScene(index: number): SceneDef {
  const scene = scenesByIndex.get(index);
  if (!scene) {
    throw new Error(`Scene ${index} missing`);
  }
  return scene;
}

export function getConnector(fromSceneIndex: number): ConnectorDef {
  const connector = connectorsByFrom.get(fromSceneIndex);
  if (!connector) {
    throw new Error(`Connector from scene ${fromSceneIndex} missing`);
  }
  return connector;
}

export function getRoom(roomId: string): RoomDef {
  const room = roomsById.get(roomId);
  if (!room) {
    throw new Error(`Room ${roomId} missing`);
  }
  return room;
}

export function getVisualPolicy(policyId: string): VisualPolicyDef {
  const policy = visualPolicyById.get(policyId);
  if (!policy) {
    throw new Error(`Visual policy ${policyId} missing`);
  }
  return policy;
}

export function getSceneVisual(sceneId: string): SceneVisualDef | null {
  return sceneVisualBySceneId.get(sceneId) ?? null;
}

export function getApartmentVisualProfile(roomType: string): ApartmentVisualProfile | null {
  return apartmentVisualByRoomType.get(roomType) ?? null;
}

export function getApartmentSetpieces(roomType: string): ApartmentSetpieceDef[] {
  return apartmentSetpiecesByRoomType.get(roomType) ?? [];
}

export function getThreatProfile(profileId: string): ThreatProfileDef | null {
  return threatProfileById.get(profileId as ThreatProfileDef['profileId']) ?? null;
}

export function getRabbitScenePacing(sceneIndex: number): RabbitScenePacingDef {
  const profile = rabbitScenePacingBySceneIndex.get(sceneIndex);
  if (!profile) {
    throw new Error(`Rabbit scene pacing ${sceneIndex} missing`);
  }
  return profile;
}
