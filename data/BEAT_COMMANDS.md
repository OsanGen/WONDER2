# Beat Command DSL

Scene and connector beats are authored in JSON with command arrays.

## Scene Hooks

- `commands.onEnter`
- `commands.onStepComplete.<stepId>`
- `commands.onBrainPickup`
- `commands.onExit`

## Connector Hooks

- `commands.onEnter`
- `commands.onExit`

## Commands

- `SHOW_MESSAGE` `{ text, durationSec?, delayMs? }`
- `SAY` `{ text, delivery?, delayMs? }`
- `SILENCE_DROP` `{ ms, delayMs? }`
- `ADD_TENSION` `{ amount, delayMs? }`
- `SPAWN_BRAIN` `{ delayMs? }`
- `PLAY_SCENE_DIALOGUE` `{ delayMs? }`
- `START_CHASE` `{ delayMs? }`
- `SET_RABBIT_STATE` `{ state, visible?, delayMs? }`
- `RUN_MESO_EVENT` `{ eventId, delayMs? }`
- `LOOP_REWIRE` `{ delayMs? }`
- `PULSE_LIGHT` `{ strength, durationMs, delayMs? }`
- `SET_VISUAL_POLICY` `{ policyId, delayMs? }`
- `SET_PSY_CUE` `{ cue, intensity?, delayMs? }`
- `CLEAR_PSY_CUE` `{ delayMs? }`
- `SET_COPY_COMPRESSION` `{ pct, delayMs? }`
- `SHOW_PROOF_BLOCK` `{ label, value?, durationSec?, delayMs? }`
- `SET_INPUT_LOCK` `{ ms, delayMs? }`
- `BLACKOUT` `{ ms, delayMs? }`
