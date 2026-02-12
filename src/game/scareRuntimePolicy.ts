import { appendScareHistory } from './scareState';
import type { GamePhase } from './types';

export interface ResolveScareRuntimeCommitInput {
  eventId: string;
  signature: string;
  type: 'MESO' | 'MICRO';
  phase: GamePhase;
  nowSec: number;
  recentHistoryCap: number;
  postPeakLowSec: number;
  currentLastMicroAtSec: number;
  currentLastMesoAtSec: number;
  currentPostPeakLowUntilSec: number;
  currentConnectorMicroCount: number;
  currentConnectorMesoCount: number;
  connectorMicroMax: number;
  connectorMesoMax: number;
  historyEvents: string[];
  historySignatures: string[];
}

export interface ResolveScareRuntimeCommitResult {
  nextLastMicroAtSec: number;
  nextLastMesoAtSec: number;
  nextPostPeakLowUntilSec: number;
  nextConnectorMicroCount: number;
  nextConnectorMesoCount: number;
  nextHistoryEvents: string[];
  nextHistorySignatures: string[];
}

export function resolveScareRuntimeCommit(
  input: ResolveScareRuntimeCommitInput
): ResolveScareRuntimeCommitResult {
  const next = appendScareHistory(
    { events: input.historyEvents, signatures: input.historySignatures },
    input.eventId,
    input.signature,
    input.recentHistoryCap
  );

  let nextLastMicroAtSec = input.currentLastMicroAtSec;
  let nextLastMesoAtSec = input.currentLastMesoAtSec;
  let nextPostPeakLowUntilSec = input.currentPostPeakLowUntilSec;
  let nextConnectorMicroCount = input.currentConnectorMicroCount;
  let nextConnectorMesoCount = input.currentConnectorMesoCount;

  if (input.type === 'MICRO') {
    nextLastMicroAtSec = input.nowSec;
    if (input.phase === 'CONNECTOR') {
      nextConnectorMicroCount = Math.min(input.connectorMicroMax, nextConnectorMicroCount + 1);
    }
  } else {
    nextLastMesoAtSec = input.nowSec;
    nextPostPeakLowUntilSec = Math.max(nextPostPeakLowUntilSec, input.nowSec + input.postPeakLowSec);
    if (input.phase === 'CONNECTOR') {
      nextConnectorMesoCount = Math.min(input.connectorMesoMax, nextConnectorMesoCount + 1);
    }
  }

  return {
    nextLastMicroAtSec,
    nextLastMesoAtSec,
    nextPostPeakLowUntilSec,
    nextConnectorMicroCount,
    nextConnectorMesoCount,
    nextHistoryEvents: next.events,
    nextHistorySignatures: next.signatures
  };
}
