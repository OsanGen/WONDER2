# Wonderland: Yellow Brains (Current Build, Fact-Only)

This README documents the game as implemented in this repository at the current state.

Spoiler note: this file is gameplay-detailed.

## What This Build Is

- Browser game implemented with `three` and Vite.
- First-person control model with a 2D-styled, pixel-scaled visual presentation.
- Data-driven horror progression with authored scenes, connectors, beat commands, and tuning JSON.
- Runtime is centered in `src/game/game.ts` and bootstrapped by `src/main.ts`.

## Quick Start

```bash
npm install
npm run dev
```

Default dev server is configured in `vite.config.ts` with `port: 5173` and `host: true`.

## Build, Test, Validate

```bash
npm run typecheck
npm test
npm run build
npm run check
npm run check:release
```

- `npm run check` runs typecheck + test + build in sequence.
- `npm run check:release` runs `check` plus browser smoke/soak Playwright gates.

## GitHub Pages Deployment

This repository includes a dedicated GitHub Pages workflow at `.github/workflows/deploy-pages.yml`.

One-time setup in GitHub:

1. Open repository **Settings**.
2. Go to **Pages**.
3. Set **Build and deployment** source to **GitHub Actions**.

Deployment behavior:

- Every push to `main` or `master` triggers the `deploy-pages` workflow.
- You can also trigger it manually from the **Actions** tab with `workflow_dispatch`.
- For a Project Page repo, expected URL format is `https://<user>.github.io/<repo>/`.
- For a User/Org page repo named `<user>.github.io`, URL format is `https://<user>.github.io/`.

## Controls

- `W`, `A`, `S`, `D`: move.
- `Mouse`: look.
- `Shift`: sprint.
- `Ctrl`: crouch.
- `E`: interact with props and doors.
- `LMB`: pulse ability.
- `Q` or `RMB`: shock bomb ability.
- `Esc`: unlock pointer + open pause menu.

Dev hotkeys (development builds only):

- `F1`: toggle debug overlay.
- `F2`: teleport to current scene anchor.
- `F3`: force scene/connector advance.
- `F4`: force brain spawn (scene phase).
- `F5`: toggle rabbit mesh visibility.
- `F6`: toggle comfort mode.
- `F9`: log run state to console.

## Project Snapshot (From Current Data Files)

- Rooms: `8`.
- Room types: `8`.
- Scenes: `11`.
- Connectors: `10`.
- Total objective steps across all scenes: `49`.
- Objective step types in use: `11`.
- Threat profiles: `3` (`DRIFTER`, `RUSHER`, `PHASE`).
- Scare events in `data/scare_events.json`: `20` (`MESO: 9`, `MICRO: 11`).
- Rabbit scene pacing profiles in `data/rabbit_scene_pacing.json`: `11`.
- Visual policies: `3`.
- Scene visual directives: `11` (one per scene).
- Apartment visual profiles: `8`.
- Apartment setpiece profiles: `8`.

## Runtime Phase Model

`GamePhase` union in `src/game/types.ts`:

- `MENU`
- `SCENE`
- `CONNECTOR`
- `PRESSURE`
- `WIN`

Primary gameplay path:

1. Scene phase (`SCENE`): complete objective steps and carry the current scene brain.
2. Exit via scene exit door only when objective and brain requirements are satisfied.
3. Connector phase (`CONNECTOR`): navigate room flow under scare/threat pressure.
4. Enter next scene anchor room and repeat until scene 11 completion.
5. Scene 11 exit enters `WIN`.

Additional win path:

- Exit-anchor return can set `WIN` before full completion if the exit-anchor gaze condition is met in an exit-anchor room.

## Core Gameplay Loop

1. Start run or load save.
2. Enter current scene anchor room.
3. Execute ordered objective steps for the scene.
4. Locate and auto-collect the yellow brain when looked at.
5. Reach the scene exit with current-scene brain carried and objective complete.
6. Bank brain on scene exit.
7. Traverse connector.
8. Repeat until all 11 brains are banked or trigger exit-anchor return.

## Scene Progression Table

| Index | Scene ID | Name | Anchor Room | Steps | Rabbit Presence |
| --- | --- | --- | --- | --- | --- |
| 1 | `SCENE_01_INVOCATION` | Invocation | `ENTRY_HALL_01` | 4 | `REFLECTION_ONLY` |
| 2 | `SCENE_02_DEATH_MONTAGE` | Death Montage | `BASEMENT_01` | 4 | `AUDIO_ONLY` |
| 3 | `SCENE_03_DESK_WAKE` | Desk Wake / Fractals | `LIVING_ROOM_01` | 5 | `REFLECTION_ONLY` |
| 4 | `SCENE_04_BATHROOM_RABBIT` | Bathroom Rabbit | `BATHROOM_01` | 5 | `REFLECTION_ONLY` |
| 5 | `SCENE_05_BEDROOM_REFUGE` | Bedroom Refuge | `BEDROOM_01` | 4 | `BEHIND_DOOR_AUDIO` |
| 6 | `SCENE_06_PHONE_PSA` | Phone / YouTube PSA | `BEDROOM_01` | 4 | `PHONE_VOICE` |
| 7 | `SCENE_07_NAME_GLITCH` | Name Glitch (PSILO) | `BEDROOM_01` | 4 | `PHONE_VOICE` |
| 8 | `SCENE_08_PHONE_PANIC` | Phone Panic | `HALLWAY_A_01` | 5 | `CORNER_PEEK` |
| 9 | `SCENE_09_JBL_DISTORTION` | JBL Distortion | `LIVING_ROOM_01` | 4 | `AUDIO_ONLY` |
| 10 | `SCENE_10_RABBIT_RETURNS` | Rabbit Returns | `BEDROOM_01` | 5 | `FULL_FLASH` |
| 11 | `SCENE_11_KITCHEN_CHAIRS` | Kitchen / Chairs | `KITCHEN_01` | 5 | `CHASE` |

## Objective System (Exact Implemented Behavior)

Auto-progressed in `updateObjective`:

- `MOVE_LOOK`: requires movement accumulator and look accumulator thresholds.
- `TIMER`: fills objective timer over time.
- `STILLNESS`: timer advances only while stillness condition is active.
- `WATCH_PHONE`: timer advances while looking at prop `phone`.
- `GAZE` and `LOOK_AT`: timer advances while looking at target; decays when gaze breaks.
- `MOVE_AWAY`: checks distance from target prop against step distance scaled by flow tuning.
- `HOLD_INTERACT`: requires holding `E` while looking at target; decays when interrupted.
- `CRAWL_RETRIEVE`: requires crouch + look target + hold `E`; decays when interrupted.

Interaction-driven objective completion:

- `INTERACT`: completed through `handleInteract` when current step target is interacted with.
- `THROW_PHONE`: completed through `handleInteract`; completion applies additional side effects in `completeStep`.

Step completion behavior:

- Increments step index.
- Resets objective and hold timers.
- Runs scene step command hooks.
- Updates progress timestamp used by pressure/flow systems.

## Yellow Brain System

State machine:

- `hidden`
- `spawned`
- `carried`
- `banked`

Implemented behavior:

- Brain spawn options are scene-authored in `data/scenes.json`.
- Brain mesh is created in room when spawned brain room equals current room.
- Looking at a brain sets look target via raycast.
- Auto-collection is immediate on look (`tryAutoCollectLookedBrain`), no button required.
Pickup effects:
- Set state to `carried`.
- Set `carriedBrainScene` to current scene.
- Start post-pickup trip timer for `BRAIN_TRIP_DURATION_SEC` (`3.0s`).
- Start post-brain pressure window.
- Apply tension spike from tuning.
- Execute `onBrainPickup` scene command hook.
- Scene exit requirement remains objective complete + carried current-scene brain.

Assist/feedback visuals tied to brain:

- Proximity visual intensity increases as player gets closer to spawned brain.
- When not in brain room, path-length-based fallback intensity is used.
- On pickup, a stronger psychedelic burst runs and decays over max 3 seconds.

Capture interaction with brain:

- Capture relocation does not drop carried brain.
- Brain carry state persists through capture flow.

## Navigation and Doors

Graph system:

- `HouseGraph` supports pathfinding, protection marking, safe rewires, one-shot loops, lock state, and snapshot/restore.

Door locking:

- Global constant `DOORS_ALWAYS_UNLOCKED = true` is active.
- Scene door lock application code exists, but active behavior keeps doors open.

Exit gating:

- Scene exit door triggers scene completion only when `canExitCurrentScene()` is true.
- Otherwise scene exit door still transitions rooms and shows guidance message.

Brain door glyphs:

- Door glyph mesh is created for doors.
- During active scene brain hunt, glyphs pulse on doors as route guidance: shortest-path doors are green and other doors are red.

## Rabbit, Threat, Capture Systems

Rabbit:

- States include `STALK`, `OBSERVE`, `PRESSURE`, `CHASE`, `CAPTURE`, `COOLDOWN`.
- Presence behavior is scene-driven by `rabbitPresence`.
- Chase transitions plus relocation cadence/visibility consider tension, phase, safe-zone logic, and scene-specific pacing profiles.
- Active catch-assist windows dampen scene-phase chase escalation after repeated catches, while still allowing extreme-pressure chase states.
- Relocations are gated by explicit occlusion windows, with profile-driven cadence, visibility scaling, and side/rear bias chance to reduce jittery timer-pop behavior.
- Frontal-presence retreat thresholds are profile-driven (including `FULL_FLASH`) to keep early deniable reads and late aggressive pressure legible.
- Rabbit does not run relocation hops while in `COOLDOWN`.

Threats:

- Threats are connector/pressure entities with profiles (`DRIFTER`, `RUSHER`, `PHASE`).
- Spawn timing and max active counts depend on tuning, difficulty scaling, and flow/pressure state.
- Threats use telegraph windows and intent direction.
- Threats can cause near-miss and impact outcomes that alter tension and flow.

Capture:

- Capture initiates freeze/fade timing from `tuning.capture`.
- On relocation, phase-specific pressure state is reset.
- Visual transient effects are reset.
- Carried brain is preserved.
- Catch-assist window duration scales by chapter pressure and repeated-catch tier.
- Connector assist guide meso cues are delivered post-relocation (not during blackout) and still respect guide lockout spacing.

## Pressure, Flow, Telegraph, and Scare Director

Systems in runtime pipeline:

- `BrainPressureSystem`
- `FlowPressureSystem`
- `ThreatSystem`
- `ScareDirectorSystem`

Flow/pressure highlights:

- Connector forward bias is active.
- Backtracking, stalling, and noise debt feed pressure systems.
- Lane bias, retreat debt, panic funnel, surge, and dread windows are tracked.
- Telegraph metrics (`read`, `panic`, `commit`, `finale`, `mastery`) alter spawn timing and combat tempo.

Scare director:

- Runs in connector phase.
- Supports pending meso anticipation windows and commit flow.
- Supports micro event firing through runtime methods.
- Connector pacing now uses deterministic micro-chance and meso-anticipation helpers that adapt with connector elapsed time, budget usage, assist state, and flow/pressure context.
- Connector `scareBudget`/`rules` are intentionally chapter-ramped (early wider valleys, late tighter cadence) rather than flat defaults.
- Command-dispatched scare events (`RUN_MESO_EVENT` / `RUN_SCARE_EVENT`) now commit cooldown/history/post-peak-low bookkeeping, matching director-fired event accounting.
- Command-authored meso events now also pass assist-window meso filtering, preventing blocked loop-rewire spikes from bypassing fairness gates.
- Guide lockout spacing for meso dispatch is enforced as a strict window boundary (edge-equal timestamps remain locked out).
- Authored scare event list includes both meso and micro events with room-aware variants.
- Weighted scare selection now includes encounter-role rhythm bias (`SETUP -> STRIKE -> RECOVERY`) with repeated-role penalties and optional guide-role suppression.
- Runtime micro events are implemented as local effects (reflection lag, rear-footstep echo, displaced prop drift).

## Abilities, Upgrades, Lessons, Floor Mutators

Abilities:

Pulse:
- Cooldown-based.
- Cone-based clear for threats and rabbit if aligned/in range.
- Misses add noise debt in connector phase.

Bomb:
- Longer cooldown.
- Area clear for threats and rabbit in range.
- Applies silence drop and tension reduction.
- Misses add larger noise debt in connector phase.

Overdrive:

- Charge/activation system tied to performance events and traversal behavior.
- Modifies movement, cooldowns, range bonuses, and pressure relief dynamics.

Upgrades:

- Unlock milestones from banked brains: `2`, `5`, `8`.
- Order: `FAST_HANDS`, `BOMB_DEPTH`, `NERVE_SHIELD`.
- Upgrade application is message + proof block and immediate runtime effect.

Lessons:

- Unlock by scene index map from tuning.
Current lesson IDs:
- `STILLNESS_PROTOCOL` (scene 5)
- `VOICE_PREDICTION` (scene 6)
- `FORWARD_COMMIT` (scene 8)

Floor mutators:

- Scene-range mutators are applied per current scene.
- Current mutators: `QUIET_HALL`, `MIRROR_DEBT`, `TERMINAL_RUSH`.
- Mutators scale threat interval/speed and telegraph lead parameters.

## Visual System and Apartment Fidelity Pipeline

Visual architecture:

- `VisualDirector` applies scene visual directives and policy guardrails.
- Cue classes and overlay/proof/echo/recursion UI layers are data-driven.

Apartment-driven room rendering:

- `RoomVisualFactory` creates procedural textures/materials from apartment visual profiles.
- Patterns include wood plank, mosaic dot, concrete wash, pink tile band, cabinet grid.
- Setpiece profiles are room-type-specific and instantiated in room build paths.

Psy cues:

Engine supports cue classes:
- `ECHO_LAYER`
- `RECURSION_WINDOW`
- `MIRROR_MISMATCH`
- `TYPE_ECHO`
- `RECURSIVE_ICON`
- `IMPOSSIBLE_CONTINUITY`

## Audio System Behavior

`AudioDirector` provides:

- Arming/resume of WebAudio context.
- Profile-driven drone base.
- Continuous update based on tension/chase/flow/telegraph state.
- Silence-drop envelope effect.
- Dialogue tone generation by delivery mode.
- Pulse shock effect.
- Directional threat cues.
- Panic tick cues.

## Data-Driven Architecture

Primary content JSON:

- `data/rooms.json`
- `data/house_graph_templates.json`
- `data/scenes.json`
- `data/connectors.json`
- `data/scare_events.json`
- `data/dialogue_banks.json`
- `data/tuning.json`
- `data/lighting_profiles.json`
- `data/audio_profiles.json`
- `data/visual_policies.json`
- `data/scene_visuals.json`
- `data/apartment_visual_profiles.json`
- `data/apartment_setpieces.json`
- `data/threat_profiles.json`
- `data/rabbit_scene_pacing.json`

Beat command execution:

- Runtime queue/dispatch implemented in `src/game/commandRunner.ts`.
Scene hooks:
- `onEnter`
- `onStepComplete.<stepId>`
- `onBrainPickup`
- `onExit`
Connector hooks:
- `onEnter`
- `onExit`

Beat commands supported by engine type system:

- `SHOW_MESSAGE`
- `SAY`
- `SILENCE_DROP`
- `ADD_TENSION`
- `SPAWN_BRAIN`
- `PLAY_SCENE_DIALOGUE`
- `START_CHASE`
- `SET_RABBIT_STATE`
- `RUN_MESO_EVENT`
- `RUN_SCARE_EVENT`
- `LOOP_REWIRE`
- `PULSE_LIGHT`
- `SET_VISUAL_POLICY`
- `SET_PSY_CUE`
- `CLEAR_PSY_CUE`
- `SET_COPY_COMPRESSION`
- `SHOW_PROOF_BLOCK`
- `SET_INPUT_LOCK`
- `BLACKOUT`

Beat commands currently present in authored scene/connector data:

- `ADD_TENSION`
- `BLACKOUT`
- `CLEAR_PSY_CUE`
- `PULSE_LIGHT`
- `RUN_MESO_EVENT`
- `RUN_SCARE_EVENT`
- `SAY`
- `SET_COPY_COMPRESSION`
- `SET_INPUT_LOCK`
- `SET_PSY_CUE`
- `SHOW_MESSAGE`
- `SHOW_PROOF_BLOCK`
- `SILENCE_DROP`
- `START_CHASE`

Runtime data validation:

- `validateDataConsistency()` in `src/game/data.ts` enforces cross-file integrity at load time.

## Save/Load Contract

Persistence:

- LocalStorage key: `wonderland-yellow-brains-save-v1`.
- Save version check: `version === 5` (with migration from `version === 1`, `version === 2`, `version === 3`, and `version === 4`).
- Save operations are guarded with `try/catch` to tolerate restricted environments.
- On load/resume, meso scares are held for a short settle window (`2s`) before resuming full pacing.
- Runtime deadline fields are persisted as relative remaining-window seconds, then restored against the current runtime clock on load.
- Legacy (`v1`-`v3`) absolute runtime deadlines are migrated to safe disabled windows to avoid cross-session timer drift.
- Pending meso IDs without a valid timing window are stripped during migration to prevent stale queued-event carryover.
- Scare pacing context (recent event recency stamps, connector meso/micro counters, and cooldown/post-peak-low elapsed windows) is persisted for resume fidelity.

Saved state fields:

- Run seed, current scene index, current room, phase.
- Current objective progress index/timers.
- Banked brains and carried brain scene.
- Tension and base tension floor.
- Graph edge destinations.
- Rabbit state and catches count.
- Scare history/signature history and pending meso state.
- Scare recency/cooldown context for anti-repeat and cooldown continuity.
- Rabbit cooldown and relative teleport/catch-assist windows.
- Connector pressure lane/flow/debt state and relative lane/telegraph mastery windows.
- Upgrades and learned lessons.
- Timestamp.

## Testing Matrix and Guarantees

Test suite: Vitest (`npm test`).

Current test files:

- `tests/final-contract.spec.ts`: strict 11-scene contract, connector sequencing, no-brain-drop override, dialogue floor.
- `tests/scene-sequencing.spec.ts`: deterministic scene-to-scene connector traversal.
- `tests/deterministic-runthrough.spec.ts`: full run-through pathing and one-brain-per-scene invariant.
- `tests/softlock.spec.ts`: graph reachability and safe rewire safety.
- `tests/scene-fidelity.spec.ts`: scene objective depth, targets, command validity.
- `tests/visual-system.spec.ts`: scene visual coverage, policy guardrails, profile/setpiece coverage.
- `tests/scare-library.spec.ts`: scare event uniqueness and bounds.
- `tests/scare-integrity.spec.ts`: `RUN_MESO_EVENT` and `RUN_SCARE_EVENT` references validity.
- `tests/scare-pacing.spec.ts`: guide lockout/silence spacing and room-aware scare metadata.
- `tests/scare-selector.spec.ts`: anti-repeat eligibility, deterministic weighted scare picking, and encounter-role rhythm weighting.
- `tests/scare-director.spec.ts`: extracted scare director cadence and gating policy helpers.
- `tests/scare-cadence-contract.spec.ts`: connector dead-air ceiling + rolling activity-window cadence simulation across fixed seeds.
- `tests/scare-runtime-policy.spec.ts`: command/runtime scare commit counters, history, and post-peak-low bookkeeping.
- `tests/scare-signature-orchestration.spec.ts`: meso signature anti-repeat spacing and shared fairness filtering across selector/command orchestration.
- `tests/scare-role-rhythm.spec.ts`: encounter-role coverage and selector rhythm contract (`SETUP -> STRIKE -> RECOVERY`) with repeat-role suppression.
- `tests/capture-policy.spec.ts`: extracted capture assist/relocation/cooldown/tension-floor policy helpers.
- `tests/endgame-repeated-catch.spec.ts`: scenes 9-11 repeated-catch assist progression, guide lockout safety, and save/load continuity checks.
- `tests/flow-spike-policy.spec.ts`: extracted retreat/funnel/surge/noise gating policy helpers.
- `tests/threat-spawn-policy.spec.ts`: extracted threat queue capacity, pressure-breach gates, and telegraph cue helpers.
- `tests/telegraph-policy.spec.ts`: extracted telegraph threshold/finale/tick/crush policy helpers.
- `tests/dialogue-selection.spec.ts`: tension/scene/behavior-weighted dialogue selection behavior.
- `tests/dialogue-coverage.spec.ts`: chapter/mode + prediction/behavior dialogue breadth contract.
- `tests/rabbit-director.spec.ts`: extracted rabbit state/relocation/visibility/capture policy helpers.
- `tests/rabbit-behavior.spec.ts`: rabbit escalation tiers and occlusion teleport window rules.
- `tests/rabbit-pacing.spec.ts`: scene pacing profile coverage and chapter-ramped threshold contract.
- `tests/rabbit-hunt-cycle-late.spec.ts`: fixed-seed burst/retreat/cooldown hunt-shape contract for scenes 9-11.
- `tests/rabbit-presence.spec.ts`: side/rear spawn filtering, profile-driven side/rear bias chances, and anti-repeat relocation selection helpers.
- `tests/fairness.spec.ts`: assist arming/lockout and guide-cue gating policy.
- `tests/save-migration.spec.ts`: v1/v2/v3/v4->v5 migration, scare pacing-state sanitization, and v5 save/load fidelity.
- `tests/graph-restore.spec.ts`: graph edge restore hardening (invalid destination rejection + stale mutation reset on partial snapshots).
- `tests/soak-runtime.spec.ts`: long-session scare-history cap and repeated-capture assist-window guards.
- `tests/flow-compression.spec.ts`: tuning bounds and progression sanity.
- `tests/brain-visibility.spec.ts`: brain spawn visibility/socket constraints.
- `tests/impact-comfort-bounds.spec.ts`: comfort-cap safety plus late-game intensity/pulse envelope bounds.

Browser smoke/soak harness (Playwright):

- `tests/browser/progression.smoke.spec.ts`: scene 1 -> return-screen progression smoke with runtime error gate.
- `tests/browser/progression-sequence.smoke.spec.ts`: strict ordered scene-sequence smoke (1 -> 11 with connector-phase and WIN assertions).
- `tests/browser/win-resume-state.smoke.spec.ts`: saved-WIN resume smoke asserting `Resume Saved Run` restores `RETURN` menu state instead of entering active gameplay.
- `tests/browser/win-restart-continuity.smoke.spec.ts`: win-screen restart continuity smoke asserting `RETURN -> Start New Run` resets runtime/save state to clean scene-1 values.
- `tests/browser/resume-to-win.smoke.spec.ts`: mid-run save/resume smoke asserting resumed runs still complete to `WIN` without stale-state softlocks.
- `tests/browser/live-save-roundtrip.smoke.spec.ts`: runtime-generated pause-save/reload/resume roundtrip smoke asserting persisted counters survive and resumed runs remain completable.
- `tests/browser/pressure-save-recovery.smoke.spec.ts`: malformed transient/context save recovery smoke asserting persisted `PRESSURE`/`MENU` payloads and invalid `CONNECTOR` room-flow payloads normalize into stable gameplay phases (`SCENE`/`CONNECTOR`) based on saved room context.
- `tests/browser/capture-recovery.smoke.spec.ts`: repeated capture/recovery loop smoke using dev bridge hooks, asserting phase recovery and monotonic catch counters.
- `tests/browser/menu-resume-loop.smoke.spec.ts`: repeated pause-menu `Main Menu -> Resume Saved Run` loop smoke asserting save/runtime continuity without stale carryover.
- `tests/browser/endgame-assist-continuity.smoke.spec.ts`: late-scene repeated-capture smoke asserting assist-window arming and continuity through menu save/resume.
- `tests/browser/save-load-continuity.smoke.spec.ts`: reload-resume continuity smoke asserting persisted pacing/fairness counters (pending meso timers, meso/micro budgets, post-peak-low, assist windows) restore and commit without stale-state faults.
- `tests/browser/save-corruption-recovery.smoke.spec.ts`: malformed localStorage save payload recovery smoke covering both invalid JSON and parseable-but-invalid save shapes, ensuring boot/start remains stable and corrupted state is overwritten by valid run state.
- `tests/browser/restart-fresh-state.smoke.spec.ts`: restart smoke asserting `Start New Run` clears stale capture/pacing/runtime counters after pressure loops.
- `tests/browser/soak.smoke.spec.ts`: repeated progression-cycle soak for stale-state and runtime fault detection.
- Shared runtime gate helper: `tests/browser/runtimeGate.ts` (WebGL fallback handling, dev-bridge fast-forward/capture helpers, reload/resume snapshot typing, optional strict boot toggle via `WONDER_STRICT_WEBGL=1`, and env-depth controls via `WONDER_CAPTURE_CYCLES` / `WONDER_SOAK_CYCLES`).
- Scripts: `npm run test:smoke`, `npm run test:smoke-sequence`, `npm run test:win-resume-smoke`, `npm run test:win-restart-smoke`, `npm run test:resume-to-win-smoke`, `npm run test:live-save-smoke`, `npm run test:capture-smoke`, `npm run test:menu-resume-smoke`, `npm run test:endgame-assist-smoke`, `npm run test:save-smoke`, `npm run test:pressure-save-smoke`, `npm run test:save-corruption-smoke`, `npm run test:restart-smoke`, `npm run test:soak-browser`, and `npm run check:release`.
- CI release gate workflow: `.github/workflows/release-hardening.yml` (quality gate + Chromium/Firefox/WebKit matrix for progression/win-resume/win-restart/resume-to-win/live-save/save-load/pressure-save/save-corruption/restart/capture/menu-resume/endgame-assist/soak + aggregate release gate).

Coverage scope note:

- Tests validate data and deterministic logic constraints.
- Browser smoke/soak checks run through Playwright via dedicated scripts (kept separate from `npm test`).
- Browser smoke/soak gates are enforced in CI via `release-hardening-gate`.

## Performance Characteristics in Current Build

Runtime/render decisions currently implemented:

- Renderer pixel ratio is fixed to `1` and display uses pixel-scaled output.
- Build chunking manually splits Three.js and pointer-lock controls into a dedicated `three` chunk (`vite.config.ts`).
- Threat and phantom-echo visuals are pooled and reused, avoiding per-spawn geometry/material allocation and disposal churn.

## Known Current Boundaries (Observed, Non-Speculative)

- Browser coverage is smoke/soak-focused and currently targets dev-server hotkey-assisted progression.
- Runtime dependencies currently include `three` only (`package.json` `dependencies`).
- README scope here reflects implemented repository behavior only.

## Fact Provenance

All gameplay and system statements in this file are derived from current repository code, data, and tests, primarily:

- `src/game/game.ts`
- `src/game/types.ts`
- `src/game/data.ts`
- `src/game/graph.ts`
- `src/game/commandRunner.ts`
- `src/game/audio.ts`
- `src/game/visualDirector.ts`
- `src/game/roomVisuals.ts`
- `src/game/save.ts`
- `data/*.json`
- `tests/*.spec.ts`

No speculative roadmap claims are included.
