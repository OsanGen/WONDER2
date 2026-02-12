export interface ScareHistoryState {
  events: string[];
  signatures: string[];
}

export function appendScareHistory(
  state: ScareHistoryState,
  eventId: string,
  signature: string,
  maxEntries: number
): ScareHistoryState {
  const nextEvents = [...state.events, eventId];
  const nextSignatures = [...state.signatures, signature];

  if (nextEvents.length > maxEntries) {
    nextEvents.splice(0, nextEvents.length - maxEntries);
  }
  if (nextSignatures.length > maxEntries) {
    nextSignatures.splice(0, nextSignatures.length - maxEntries);
  }

  return {
    events: nextEvents,
    signatures: nextSignatures
  };
}
