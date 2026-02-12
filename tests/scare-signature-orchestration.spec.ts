import { describe, expect, it } from 'vitest';

import { connectors, getRoom, scareEvents, tuning } from '../src/game/data';
import { effectiveMesoBudget, shouldAllowMesoEventDuringAssist } from '../src/game/fairness';
import { SeededRng } from '../src/game/rng';
import {
  canFireMesoEvent,
  collectBlockedMesoEventIds,
  resolveConnectorMesoWarmupSec,
  resolveScareRuleWindows,
  shouldDispatchAuthoredScareEvent
} from '../src/game/scareDirector';
import { resolveScareRuntimeCommit } from '../src/game/scareRuntimePolicy';
import { filterEligibleScareEvents, pickWeightedScareEvent } from '../src/game/scareSelector';
import type { ScareEventDef } from '../src/game/types';

interface RuntimeState {
  lastMesoAtSec: number;
  postPeakLowUntilSec: number;
  connectorMesoCount: number;
  lastGuideCueAtSec: number;
  historyEvents: string[];
  historySignatures: string[];
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function resolveCommandMesoEvent(connectorIndex: number): ScareEventDef | undefined {
  const connector = connectors[connectorIndex]!;
  const commands = [...(connector.commands?.onEnter ?? []), ...(connector.commands?.onExit ?? [])];
  for (const command of commands) {
    if (command.cmd !== 'RUN_MESO_EVENT' && command.cmd !== 'RUN_SCARE_EVENT') {
      continue;
    }
    const event = scareEvents.find((entry) => entry.eventId === command.eventId);
    if (event?.type === 'MESO') {
      return event;
    }
  }
  return undefined;
}

function isMesoEligible(
  event: ScareEventDef,
  nowSec: number,
  intensity: number,
  roomType: string,
  state: RuntimeState,
  connectorIndex: number,
  assistActive: boolean,
  lastFiredAt: Map<string, number>
): boolean {
  const connector = connectors[connectorIndex]!;
  const rules = resolveScareRuleWindows({
    connectorRules: connector.rules,
    tuning: tuning.scareDirector
  });
  const effectiveMesoMax = effectiveMesoBudget(connector.scareBudget.mesoEventsMax, assistActive, 0);
  const warmupSec = resolveConnectorMesoWarmupSec({
    fromSceneIndex: connector.fromSceneIndex,
    assistActive,
    connectorMesoCount: state.connectorMesoCount,
    effectiveMesoMax
  });
  if (
    !canFireMesoEvent({
      nowSec,
      intensity,
      lastMesoAtSec: state.lastMesoAtSec,
      mesoCooldownSec: rules.mesoCooldownSec,
      inPostPeakLow: nowSec < state.postPeakLowUntilSec,
      lastGuideCueAtSec: state.lastGuideCueAtSec,
      guideLockoutSec: rules.guideLockoutSec,
      connectorMesoCount: state.connectorMesoCount,
      effectiveMesoMax,
      connectorStartedAtSec: 0,
      connectorWarmupSec: warmupSec
    })
  ) {
    return false;
  }

  const blockedMesoIds = collectBlockedMesoEventIds(scareEvents, assistActive, shouldAllowMesoEventDuringAssist);
  const eligible = filterEligibleScareEvents({
    events: scareEvents,
    type: 'MESO',
    intensity,
    nowSec,
    roomType,
    lastFiredAt,
    history: state.historyEvents,
    signatureHistory: state.historySignatures,
    noRepeatWithin: tuning.scareDirector.noRepeatWithin,
    noSignatureRepeatWithin: tuning.scareDirector.noSignatureRepeatWithin,
    blockedEventIds: blockedMesoIds
  });
  return eligible.some((entry) => entry.eventId === event.eventId);
}

describe('Scare signature orchestration', () => {
  it('keeps meso signature spacing stable and enforces shared fairness filters', () => {
    let commandAttempts = 0;
    let commandDispatches = 0;
    let selectorDispatches = 0;

    for (let connectorIndex = 0; connectorIndex < connectors.length; connectorIndex += 1) {
      const connector = connectors[connectorIndex]!;
      const roomType = getRoom(connector.roomFlow[0] ?? connector.roomFlow[connector.roomFlow.length - 1] ?? 'ENTRY_HALL_01').type;
      const commandEvent = resolveCommandMesoEvent(connectorIndex);

      for (const seed of [3, 7, 13, 19, 29, 41, 53, 67]) {
        const rng = new SeededRng(seed * 101 + connectorIndex * 1009);
        const rules = resolveScareRuleWindows({
          connectorRules: connector.rules,
          tuning: tuning.scareDirector
        });
        const state: RuntimeState = {
          lastMesoAtSec: -100,
          postPeakLowUntilSec: -100,
          connectorMesoCount: 0,
          lastGuideCueAtSec: -100,
          historyEvents: [],
          historySignatures: []
        };
        const lastFiredAt = new Map<string, number>();
        const mesoTimeline: Array<{ atSec: number; signature: string; source: 'command' | 'selector' }> = [];

        for (let nowSec = 1; nowSec <= 180; nowSec += 1) {
          const chapterScalar = clamp01((connector.fromSceneIndex - 1) / 9);
          const intensity = clamp01(0.58 + chapterScalar * 0.16 + Math.sin((nowSec + seed) * 0.08) * 0.09);
          const assistActive = false;

          if (commandEvent && nowSec % 24 === 0) {
            commandAttempts += 1;
            const commandRoomType = commandEvent.allowedRoomTypes?.[0] ?? roomType;
            const commandIntensity = Math.max(intensity, commandEvent.minIntensity + 0.08);
            const allowedByAssist = shouldDispatchAuthoredScareEvent(commandEvent, assistActive, shouldAllowMesoEventDuringAssist);
            const eligible = isMesoEligible(
              commandEvent,
              nowSec,
              commandIntensity,
              commandRoomType,
              state,
              connectorIndex,
              assistActive,
              lastFiredAt
            );
            if (allowedByAssist && eligible) {
              const commit = resolveScareRuntimeCommit({
                eventId: commandEvent.eventId,
                signature: commandEvent.signature,
                type: 'MESO',
                phase: 'CONNECTOR',
                nowSec,
                recentHistoryCap: tuning.scareDirector.recentHistory,
                postPeakLowSec: rules.postPeakLowSec,
                currentLastMicroAtSec: -100,
                currentLastMesoAtSec: state.lastMesoAtSec,
                currentPostPeakLowUntilSec: state.postPeakLowUntilSec,
                currentConnectorMicroCount: 0,
                currentConnectorMesoCount: state.connectorMesoCount,
                connectorMicroMax: connector.scareBudget.microEventsMax,
                connectorMesoMax: connector.scareBudget.mesoEventsMax,
                historyEvents: state.historyEvents,
                historySignatures: state.historySignatures
              });
              state.lastMesoAtSec = commit.nextLastMesoAtSec;
              state.postPeakLowUntilSec = commit.nextPostPeakLowUntilSec;
              state.connectorMesoCount = commit.nextConnectorMesoCount;
              state.historyEvents = commit.nextHistoryEvents;
              state.historySignatures = commit.nextHistorySignatures;
              lastFiredAt.set(commandEvent.eventId, nowSec);
              mesoTimeline.push({ atSec: nowSec, signature: commandEvent.signature, source: 'command' });
              commandDispatches += 1;
            }
          }

          const eligible = filterEligibleScareEvents({
            events: scareEvents,
            type: 'MESO',
            intensity,
            nowSec,
            roomType,
            lastFiredAt,
            history: state.historyEvents,
            signatureHistory: state.historySignatures,
            noRepeatWithin: tuning.scareDirector.noRepeatWithin,
            noSignatureRepeatWithin: tuning.scareDirector.noSignatureRepeatWithin
          });
          if (eligible.length === 0) {
            continue;
          }

          const selectorPick = pickWeightedScareEvent(eligible, roomType, () => rng.next(), {
            nowSec,
            lastFiredAt,
            postFireWeightScale: 0.2,
            recoverySec: 80
          });
          if (!selectorPick) {
            continue;
          }
          if (!isMesoEligible(selectorPick, nowSec, intensity, roomType, state, connectorIndex, assistActive, lastFiredAt)) {
            continue;
          }

          const commit = resolveScareRuntimeCommit({
            eventId: selectorPick.eventId,
            signature: selectorPick.signature,
            type: 'MESO',
            phase: 'CONNECTOR',
            nowSec,
            recentHistoryCap: tuning.scareDirector.recentHistory,
            postPeakLowSec: rules.postPeakLowSec,
            currentLastMicroAtSec: -100,
            currentLastMesoAtSec: state.lastMesoAtSec,
            currentPostPeakLowUntilSec: state.postPeakLowUntilSec,
            currentConnectorMicroCount: 0,
            currentConnectorMesoCount: state.connectorMesoCount,
            connectorMicroMax: connector.scareBudget.microEventsMax,
            connectorMesoMax: connector.scareBudget.mesoEventsMax,
            historyEvents: state.historyEvents,
            historySignatures: state.historySignatures
          });
          state.lastMesoAtSec = commit.nextLastMesoAtSec;
          state.postPeakLowUntilSec = commit.nextPostPeakLowUntilSec;
          state.connectorMesoCount = commit.nextConnectorMesoCount;
          state.historyEvents = commit.nextHistoryEvents;
          state.historySignatures = commit.nextHistorySignatures;
          lastFiredAt.set(selectorPick.eventId, nowSec);
          mesoTimeline.push({ atSec: nowSec, signature: selectorPick.signature, source: 'selector' });
          selectorDispatches += 1;
        }

        for (let index = 1; index < mesoTimeline.length; index += 1) {
          const current = mesoTimeline[index]!;
          const prev = mesoTimeline[index - 1]!;
          expect(current.atSec - prev.atSec, `${connector.connectorId} seed ${seed} meso spacing`).toBeGreaterThanOrEqual(
            rules.postPeakLowSec
          );
        }

        for (let index = 0; index < mesoTimeline.length; index += 1) {
          const recent = mesoTimeline
            .slice(Math.max(0, index - tuning.scareDirector.noSignatureRepeatWithin), index)
            .map((entry) => entry.signature);
          expect(
            recent.includes(mesoTimeline[index]!.signature),
            `${connector.connectorId} seed ${seed} signature anti-repeat`
          ).toBe(false);
        }
      }
    }

    expect(commandAttempts).toBeGreaterThan(0);
    expect(commandDispatches).toBeGreaterThanOrEqual(0);
    expect(selectorDispatches).toBeGreaterThan(0);
  });
});
