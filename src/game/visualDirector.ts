import type {
  PsyCueType,
  SceneVisualDef,
  VisualPolicyDef,
  VisualProofRegion
} from './types';

export interface VisualUiRefs {
  root: HTMLDivElement;
  overlayEvent: HTMLDivElement;
  proofBlock: HTMLDivElement;
  proofLabel: HTMLSpanElement;
  proofValue: HTMLSpanElement;
  echoLayer: HTMLDivElement;
  recursionLayer: HTMLDivElement;
}

const CUE_CLASS = {
  ECHO_LAYER: 'psycue-echo-layer',
  RECURSION_WINDOW: 'psycue-recursion-window',
  MIRROR_MISMATCH: 'psycue-mirror-mismatch',
  TYPE_ECHO: 'psycue-type-echo',
  RECURSIVE_ICON: 'psycue-recursive-icon',
  IMPOSSIBLE_CONTINUITY: 'psycue-impossible-continuity'
} satisfies Record<PsyCueType, string>;

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'for',
  'from',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'you',
  'your'
]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class VisualDirector {
  private policy: VisualPolicyDef;
  private copyCompressionPct = 0;
  private activeCue: PsyCueType | null = null;
  private proofHideTimer: number | null = null;
  private echoDelayTimer: number | null = null;

  constructor(
    private readonly ui: VisualUiRefs,
    private readonly visualPolicies: Map<string, VisualPolicyDef>
  ) {
    const firstPolicy = this.visualPolicies.values().next().value as VisualPolicyDef | undefined;
    if (!firstPolicy) {
      throw new Error('At least one visual policy is required.');
    }
    this.policy = firstPolicy;
    this.copyCompressionPct = firstPolicy.copyCompression.defaultPct;
    this.setProofRegion(firstPolicy.proofRegion.default);
  }

  applySceneVisual(sceneVisual: SceneVisualDef | null): void {
    if (!sceneVisual) {
      this.clearCue();
      this.setCopyCompression(this.policy.copyCompression.defaultPct);
      this.ui.proofBlock.classList.remove('show');
      return;
    }

    this.setPolicy(sceneVisual.policyId);
    this.setProofRegion(sceneVisual.proofRegion);
    this.setCopyCompression(sceneVisual.copyCompressionPct);
    this.setCue(sceneVisual.psyCue.type, sceneVisual.psyCue.intensity);

    if (sceneVisual.proofLabel) {
      this.showProofBlock(sceneVisual.proofLabel, sceneVisual.proofValue, 2.25);
    }

    if (sceneVisual.overlayText) {
      this.ui.overlayEvent.textContent = this.compressCopy(sceneVisual.overlayText);
      this.ui.overlayEvent.dataset.mirror = this.ui.overlayEvent.textContent;
      this.ui.overlayEvent.classList.add('show');
      window.setTimeout(() => this.ui.overlayEvent.classList.remove('show'), 1100);
    }
  }

  setPolicy(policyId: string): void {
    const next = this.visualPolicies.get(policyId);
    if (!next) {
      return;
    }
    this.policy = next;

    if (this.copyCompressionPct < this.policy.copyCompression.minPct) {
      this.copyCompressionPct = this.policy.copyCompression.minPct;
    }
    if (this.copyCompressionPct > this.policy.copyCompression.maxPct) {
      this.copyCompressionPct = this.policy.copyCompression.maxPct;
    }
  }

  setProofRegion(region: VisualProofRegion): void {
    this.ui.root.dataset.proofRegion = region.toLowerCase();
  }

  setCue(cue: PsyCueType, intensity = 0.5): void {
    this.clearCue();
    this.activeCue = cue;

    const normalized = clamp(intensity, 0, 1);
    const cueClass = CUE_CLASS[cue];
    this.ui.root.classList.add(cueClass);

    const opacity = randBetween(this.policy.echoLayer.opacityMin, this.policy.echoLayer.opacityMax) *
      (0.6 + normalized * 0.6);
    const offset = randBetween(this.policy.echoLayer.offsetPxMin, this.policy.echoLayer.offsetPxMax);
    const scale = randBetween(this.policy.echoLayer.scaleMin, this.policy.echoLayer.scaleMax);

    this.ui.root.style.setProperty('--psy-echo-opacity', opacity.toFixed(3));
    this.ui.root.style.setProperty('--psy-echo-offset', `${Math.round(offset)}px`);
    this.ui.root.style.setProperty('--psy-echo-scale', `${scale.toFixed(3)}`);

    this.writeEchoLayer(cue);

    if (cue === 'RECURSION_WINDOW') {
      const levelRange = this.policy.recursionWindow.maxLevels - this.policy.recursionWindow.minLevels;
      const levels = this.policy.recursionWindow.minLevels + Math.floor(Math.random() * (levelRange + 1));
      this.renderRecursionFrames(levels);
    }

    if (cue === 'ECHO_LAYER' || cue === 'TYPE_ECHO') {
      const delay = Math.round(randBetween(this.policy.echoLayer.delayMsMin, this.policy.echoLayer.delayMsMax));
      this.echoDelayTimer = window.setTimeout(() => {
        this.ui.echoLayer.classList.add('show');
      }, delay);
    }
  }

  clearCue(): void {
    if (this.activeCue) {
      this.ui.root.classList.remove(CUE_CLASS[this.activeCue]);
      this.activeCue = null;
    }

    if (this.proofHideTimer !== null) {
      window.clearTimeout(this.proofHideTimer);
      this.proofHideTimer = null;
    }

    if (this.echoDelayTimer !== null) {
      window.clearTimeout(this.echoDelayTimer);
      this.echoDelayTimer = null;
    }

    this.ui.echoLayer.classList.remove('show');
    this.ui.recursionLayer.innerHTML = '';
  }

  setCopyCompression(pct: number): void {
    const min = this.policy.copyCompression.minPct;
    const max = this.policy.copyCompression.maxPct;
    this.copyCompressionPct = clamp(pct, min, max);
  }

  compressCopy(text: string): string {
    const trimmed = text.trim();
    if (!trimmed) {
      return trimmed;
    }

    const words = trimmed.split(/\s+/g);
    const targetWords = Math.max(3, Math.round(words.length * (1 - this.copyCompressionPct / 100)));
    if (targetWords >= words.length) {
      return trimmed;
    }

    const coldWords = words.filter((word) => {
      const normalized = word.toLowerCase().replace(/[^a-z]/g, '');
      return normalized.length > 0 && !STOP_WORDS.has(normalized);
    });

    const selected = coldWords.slice(0, targetWords);
    if (selected.length < targetWords) {
      return words.slice(0, targetWords).join(' ');
    }
    return selected.join(' ');
  }

  showProofBlock(label: string, value?: string, durationSec = 2): void {
    this.ui.proofLabel.textContent = this.compressCopy(label.toUpperCase());
    this.ui.proofValue.textContent = value ? value.toUpperCase() : 'OK';
    this.ui.proofBlock.classList.add('show');

    if (this.proofHideTimer !== null) {
      window.clearTimeout(this.proofHideTimer);
    }

    this.proofHideTimer = window.setTimeout(() => {
      this.ui.proofBlock.classList.remove('show');
      this.proofHideTimer = null;
    }, Math.max(150, Math.floor(durationSec * 1000)));
  }

  update(_dt: number, tension: number): void {
    if (!this.activeCue) {
      return;
    }

    const dividerGapPx = 2 + Math.round(tension * 2);
    this.ui.root.style.setProperty('--psy-gap', `${dividerGapPx}px`);

    if (this.activeCue === 'MIRROR_MISMATCH') {
      const mismatchOffset = 1 + Math.round(tension * 2);
      this.ui.root.style.setProperty('--psy-mismatch', `${mismatchOffset}px`);
    }
  }

  private writeEchoLayer(cue: PsyCueType): void {
    const overlayText = this.ui.overlayEvent.textContent?.trim();
    const proofLabel = this.ui.proofLabel.textContent?.trim();
    const source = overlayText || proofLabel || cue.replace(/_/g, ' ');

    if (cue === 'TYPE_ECHO') {
      const fragment = source.split(/\s+/g)[0] ?? source;
      this.ui.echoLayer.textContent = `${fragment} ${fragment}`;
      return;
    }

    if (cue === 'IMPOSSIBLE_CONTINUITY') {
      this.ui.echoLayer.textContent = `${source} //`; // Deliberately unresolved line.
      return;
    }

    this.ui.echoLayer.textContent = source;
  }

  private renderRecursionFrames(levels: number): void {
    this.ui.recursionLayer.innerHTML = '';

    for (let index = 0; index < levels; index += 1) {
      const frame = document.createElement('div');
      frame.className = 'psy-recursion-frame';

      if (index === levels - 1) {
        const modes = this.policy.recursionWindow.missingElementModes;
        const mode = modes[Math.floor(Math.random() * modes.length)] ?? 'MISSING_CORNER';
        frame.dataset.missing = mode.toLowerCase();
      }

      frame.style.setProperty('--frame-step', `${index + 1}`);
      this.ui.recursionLayer.appendChild(frame);
    }
  }
}
