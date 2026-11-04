# Core API — M1

Import `createAtlas`, `AnimationPlayer` and the exported metadata/snapshot types from `rocket-engine-v2/sprites`. ES modules and ES2022 are required. Generations are bigint and must be stringified explicitly for JSON. A generation uniquely identifies a play within one player's lifetime, not across players.

## Atlas

`createAtlas({width, height, frames, clips})` copies and deeply freezes its own metadata. Input records remain caller-owned and mutable. Atlas and source dimensions are positive safe integers; source x/y are nonnegative safe integers. Rectangles must lie within the declared atlas. No image is loaded or validated here; dimensions are supplied by the consumer.

Frames have a source rectangle and optional finite pixel pivot. Default pivot is bottom-center. Local bounds are `{x:-pivot.x, y:-pivot.y, width, height}`. Both local endpoints must be finite and distinguishable in floating-point arithmetic. Pivots may lie outside the rectangle if bounds remain nondegenerate. These are visual bounds, not automatically gameplay collision geometry. Different-size frames can keep feet at local origin by specifying a suitable pivot for each.

Frame and clip records are nonempty with nonblank names. Clips contain nonempty dense arrays (missing/sparse steps are rejected) of `{frame, duration}`. Durations are positive finite seconds. References must resolve to an own atlas frame. Cumulative ends must be finite and strictly increasing: a duration rounded away during addition is rejected. Prototype-like names are supported through own entries in null-prototype records. Constructor accepts only atlases produced by createAtlas.

## Commands and states

Player begins idle with no selected clip, generation 0n and rate 1. `status`, `rate`, `generation` are readable diagnostics. `snapshot` is null when idle/disposed, otherwise a fresh frozen plain object containing frame name/source/pivot/bounds, atlasWidth/atlasHeight, clip, frameIndex, phase in seconds, mode, status, rate and generation. Nested objects refer to immutable atlas metadata. Reads do not affect timing.

| Command             | Idle                  | Playing (including rate zero)             | Paused                | Completed             | Disposed  |
| ------------------- | --------------------- | ----------------------------------------- | --------------------- | --------------------- | --------- |
| play(name, options) | Start at zero         | Start at zero, except preserve case below | Same                  | Same                  | Throws    |
| pause()             | No effect             | Become paused                             | No effect             | No effect             | Throws    |
| resume()            | No effect             | No effect                                 | Become playing        | No effect             | Throws    |
| reset()             | No effect             | New generation, start endpoint, paused    | Same                  | Same                  | Throws    |
| setRate(rate)       | Set rate              | Set rate                                  | Set rate              | Set rate              | Throws    |
| advance(dt)         | Validate, return null | Advance unless zero rate/time             | Validate, return null | Validate, return null | Throws    |
| dispose()           | Dispose               | Dispose                                   | Dispose               | Dispose               | No effect |

`play` defaults to `{mode:'loop', restart:true}`. Restart increments generation and enters playing, retaining rate. `restart:false` with the same clip AND mode preserves phase, generation AND status, including paused/completed; it does not resume. Changing clip or mode starts a new playing generation even with restart=false. `play` and `reset` start at duration for negative rates, zero otherwise. `reset` creates a new paused generation, retaining mode/rate. `resume` never restarts a completed animation. Generations use bigint and never wrap/reuse within the player.

Rate must be finite; zero is a playing state with frozen phase, not pause. Negative rates play backwards; changing the sign preserves phase. Set the rate before `play` or `reset` to begin at the final endpoint. Invalid clip/mode/restart/rate/time is rejected before mutating player state or generation. Time must be finite nonnegative seconds even while idle/paused/completed. Scaled dt overflow is rejected before state mutation, including those states. Disposed commands throw before argument checks.

Disposal is final and idempotent, sets status disposed, clears clip/atlas references and phase, and snapshot becomes null. Rate/generation diagnostics retain their previous values. Already-returned snapshots/completion records remain valid immutable values. Shared atlas data and other players are unaffected. No callbacks/listeners/assets are retained or released.

## Timing, boundaries and completion

Frame intervals are half-open: a cumulative boundary belongs to the next frame. Exact total duration wraps a loop to frame zero; forward once playback becomes completed and holds the final frame. Reverse loops wrap below zero; reverse once playback completes at zero and holds the first frame. `advance` returns one frozen `{clip,generation}` completion record on that transition, otherwise null. Resume, repeated advance, pause and advance(0) produce no extra completion. Restart/reset/switch replace the old generation and cancel its completion eligibility. Dispose cancels it too. This record describes presentation completion; it has no authority over inventory, quests or other domain effects.

Loop advancement reduces scaled elapsed time modulo total duration before adding it to phase; crossing the endpoint uses subtraction to avoid overflowing a sum. Once playback compares against remaining duration before addition. Work is O(1) per advance and O(log clip frames) per snapshot, regardless of loop count or crossed frames. No catch-up callbacks, per-crossed-frame loop, elapsed clamp or hidden time source exists. Each advance consumes its supplied time; the caller must choose one update owner and avoid advancing in render or in both fixed/frame lanes. Any number of render/snapshot reads sees the same phase.

JavaScript numbers are binary64. Finite inputs can still lose low-order phase precision at enormous elapsed/duration ratios. Useful operation requires representable strictly increasing metadata ends and elapsed/phase resolution substantially finer than the shortest frame. For ordinary seconds-scale clips and short update steps, partition checks compare phase within 1e-12 seconds away from boundaries; binary-exact test durations/steps agree exactly. That test tolerance is not a universal error bound. Arbitrarily large elapsed times and rounded boundary ambiguities do not have exact partition guarantees. No epsilon advances a frame early; comparisons use the represented numbers. A rounded loop phase equal to duration is normalized to zero; a rounded once phase equal to duration completes immediately. Extremely small scaled time can underflow to zero. Use short caller-provided intervals rather than huge absolute timestamps. Overflowing scaled time rejects; large finite phase updates avoid addition overflow rather than silently dropping time.

## Consumer completion and captured geometry contracts

A non-null advance return describes a completion whose state was committed before returning. One update owner may handle it synchronously; draw/snapshot/bounds reads never trigger delivery. No package callback/event system exists. Generation identity is scoped to the player; queued work must retain both player identity and generation, plus its host lifetime. Reset/restart/switch or disposal can make a queued record stale.

A caller's completion handler may restart/switch/reset the player or dispose its host. The caller must not overwrite that new state with previously captured values or automatically consume leftover dt on the new play. Prevent recursively entering the host update using a host-owned guard and clear the guard in finally. Hook exceptions follow the host error policy; do not retry the old completion on the next update. Listener/hook references and asynchronous delivery/cancellation remain consumer-owned. Presentation completion does not authorize domain effects. Package tests establish player semantics, not a fictional Rocket callback implementation.

Each snapshot is a fresh immutable plain value; reference identity is not stable and cannot detect frame changes. Captured snapshots and nested geometry remain valid after the player advances, switches or disposes. They deliberately describe the old frame. Bounds may change as source size/pivot/flip changes. Read one snapshot and capture flip values for a coherent geometry batch. A consumer doing world broad phase transforms all four local bounds corners, refreshes its index after frame/flip/ancestor changes, and uses inverse transforms for precise visual picking. World transforms/index/collision/movement policy remain outside this package.

### Seeking

`seek(seconds)` selects clip-local time immediately without advancing playback or emitting completion. It requires an active clip and a finite position in `[0, clip.duration]`; invalid input leaves all state unchanged. Seek increments the generation, preserves mode/rate and playing/paused status, and turns a completed player into paused. Frame boundaries select the following frame, just as normal playback does. The exact endpoint holds the final pose without completing; subsequent advancement follows the signed rate: forwards wraps a loop or completes a one-shot, backwards moves into the clip. Seeking remains absolute regardless of rate.

Single and layered sprites share this API. Editors pause then seek to scrub; they do not simulate elapsed updates or replace the rendering clock.
