import type { DialogueLine, DialogueData, RabbitPresenceMode } from './types';
import type { SeededRng } from './rng';

interface Candidate {
  line: DialogueLine;
  weight: number;
}

export interface DialogueWeightContext {
  sceneIndex: number;
  tension: number;
  behaviorTags: string[];
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function computeDialogueWeight(line: DialogueLine, context: DialogueWeightContext): number {
  const sceneScalar = 1 + Math.max(0, Math.min(10, context.sceneIndex - 1)) * 0.02;
  const tensionScalar = 1 + clamp01(context.tension) * 0.25;
  const behaviorMatches = context.behaviorTags.reduce((count, tag) => {
    return line.tags.includes(`behavior:${tag}`) ? count + 1 : count;
  }, 0);
  const behaviorScalar = 1 + Math.min(3, behaviorMatches) * 0.12;
  return Math.max(0.01, line.weight * sceneScalar * tensionScalar * behaviorScalar);
}

export class DialogueSystem {
  private readonly data: DialogueData;
  private readonly rng: SeededRng;
  private readonly lastPlayedAt = new Map<string, number>();
  private readonly recent: string[] = [];
  private readonly maxRecent = 6;

  constructor(data: DialogueData, rng: SeededRng) {
    this.data = data;
    this.rng = rng;
  }

  pickSceneLine(
    nowSec: number,
    sceneIndex: number,
    mode: RabbitPresenceMode,
    behaviorTags: string[] = [],
    tension = 0
  ): DialogueLine | null {
    const tags = [`scene:${sceneIndex}`, `mode:${mode}`, ...behaviorTags.map((tag) => `behavior:${tag}`)];
    const candidates = this.filterCandidates(nowSec, tags, {
      sceneIndex,
      tension,
      behaviorTags
    });
    return this.pickWeighted(candidates, nowSec);
  }

  pickPredictionLine(nowSec: number, predictionTag: string, sceneIndex = 1, tension = 0): DialogueLine | null {
    const candidates = this.filterCandidates(
      nowSec,
      [`predict:${predictionTag}`],
      {
        sceneIndex,
        tension,
        behaviorTags: []
      }
    );
    return this.pickWeighted(candidates, nowSec);
  }

  private filterCandidates(nowSec: number, tags: string[], context: DialogueWeightContext): Candidate[] {
    const tagSet = new Set(tags);
    const candidates: Candidate[] = [];

    for (const line of this.data.banks) {
      const relevant = line.tags.some((tag) => tagSet.has(tag));
      if (!relevant) {
        continue;
      }

      if (this.recent.includes(line.id)) {
        continue;
      }

      const lastPlayed = this.lastPlayedAt.get(line.id);
      if (lastPlayed !== undefined && nowSec - lastPlayed < line.cooldownSec) {
        continue;
      }

      candidates.push({ line, weight: computeDialogueWeight(line, context) });
    }

    return candidates;
  }

  private pickWeighted(candidates: Candidate[], nowSec: number): DialogueLine | null {
    if (candidates.length === 0) {
      return null;
    }

    const total = candidates.reduce((sum, c) => sum + c.weight, 0);
    let roll = this.rng.next() * total;
    let selected = candidates[candidates.length - 1].line;

    for (const candidate of candidates) {
      roll -= candidate.weight;
      if (roll <= 0) {
        selected = candidate.line;
        break;
      }
    }

    this.lastPlayedAt.set(selected.id, nowSec);
    this.recent.push(selected.id);
    if (this.recent.length > this.maxRecent) {
      this.recent.shift();
    }
    return selected;
  }
}
