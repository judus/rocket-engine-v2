# 2D Areas and class scripts

`rocket-engine-v2/physics/2d` exports `Collider2D`, `Area2D`, `OverlapWorld2D` and shared `Shape2D` polygon geometry. This service detects overlaps independently of any controller. It does not block movement or implement interaction policy. Top-down movement uses the same polygon geometry.

Register colliders with stable unique IDs, an owning Node2D, polygon rings, enabled state and unsigned 32-bit layer/mask fields. Rectangle and ellipse artwork tools can supply polygon outlines. Call `world.update()` once after movement on the fixed clock. Detection uses transformed geometry and strict interior overlap; touching edges and fast crossings wholly between updates are not events. Area masks match other collider layers. Same-node colliders are excluded. Visibility is independent. Areas can detect Areas.

`area.on('entered', listener)` and `area.on('exited', listener)` return disposable subscriptions. Event order is deterministic by collider ID, with exits before entries. Initial overlaps enter on the first update; disabled/removed colliders exit on the next update. Callback mutations are considered on the next update. Disposed Areas receive no further callbacks. World teardown disposes registrations without emitting gameplay exits. Callbacks must be synchronous; errors propagate.

`rocket-engine-v2/scripts` exports `NodeScript2D` and `AreaScript2D`. Instantiate a class with explicit `ScriptContext2D`, then attach it to that same node. The context contains node, scene, input, scoped nodes and overlap world; AreaScript2D additionally requires an Area. There is no constructor-parameter reflection. Use constructors for local state and `start()` for resource acquisition. Lifecycle is Rocket's existing Behavior scheduling: `update(dt, frame)`, `fixedUpdate(dt, frame)` and `stop()` on disposal. Hooks use `void` return types so ordinary overrides need no return annotation. They must complete synchronously; runtime guards reject async functions and returned promises. `this.own(cleanupOrDisposable)` releases resources in reverse order, including failed starts, and cleanup continues after errors.

AreaScript2D exposes `entered(other: Collider2D)` and `exited(other: Collider2D)`; `other.node` identifies the collider owner. `this.onAction(name, handler)` owns an additive input subscription. `ActionContext.subscribe()` coexists with the existing replacement-style `on()` API. Games decide which input means interact, which nearby target to choose, and what entering lava should do. No 3D script/sensor API is introduced here.

## Reading overlap state

`area.overlaps` is a stable, live `ReadonlySet<Collider2D>` view with `size`, `has`, iteration and `forEach`. It exposes no mutation methods, including at runtime. Rocket owns the detection state; scripts do not maintain it through hooks. Retaining the view is safe across updates; an iterator represents the snapshot from when it was created.

All areas publish the complete next snapshot before any callback. In `entered(other)`, the collider is already included; in `exited(other)`, it is absent. Changes made by callbacks are processed by the next detection pass, except that disposed areas stop receiving callbacks immediately. A query before the first update is empty. Between updates, the view describes the last detection pass, not a fresh geometry query. Disabling an area or collider, moving it, or disposing a target takes effect on the next update. Disposing the queried area or its owner makes its view empty immediately. World teardown clears views without gameplay exit events.

```ts
import { AreaScript2D } from 'rocket-engine-v2/scripts';

export default class InspectTree extends AreaScript2D {
  override start() {
    this.onAction('interact', (event) => {
      if (!event.cancelled && event.value > 0 && this.area.overlaps.size > 0) {
        // Inspect the tree. The Area mask selects eligible collider layers.
      }
    });
  }
}
```

Use `entered`/`exited` only when a transition needs a reaction (sound, damage, a notification). Use `other.node` or filter `area.overlaps` for game-specific eligibility. Multiple colliders on one character count separately; this is a collider collection, not a deduplicated actor list.

## Script override reference

| Override                 | When and why                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start()`                | Once after attachment completes and the tree is unlocked. May create children. Acquire resources and subscribe to actions. Area event subscriptions are installed after this returns. |
| `update(dt, frame)`      | Per-frame behavior. `dt` is seconds.                                                                                                                                                  |
| `fixedUpdate(dt, frame)` | Fixed-clock behavior. Read the last published overlap snapshot; the host calls world detection after movement.                                                                        |
| `stop()`                 | Once on disposal of a started script, including failed startup. Runs before resource cleanup.                                                                                         |
| `entered(other)`         | Area only: newly detected collider, after state publication.                                                                                                                          |
| `exited(other)`          | Area only: collider no longer detected, after state publication.                                                                                                                      |

These hooks are synchronous with `void` return types; **none requires a call to `super`**. Empty base hooks intentionally do nothing. Do not override `onAttach`, `onAttached` or `dispose`: those are engine plumbing that invokes the hooks and owns subscriptions/cleanup. Constructors receive explicit `ScriptContext2D`; a custom constructor must call `super(context)` as usual in TypeScript.

`own(cleanupOrDisposable)` registers resources during start or later running hooks. Cleanup runs in reverse order after `stop`, continues through failures and reports an `AggregateError`. Do not acquire resources in constructors or `stop`. `onAction(name, handler)` is an additive, automatically owned subscription. Script disposal removes subscriptions; it does not dispose the authored Area, whose lifetime belongs to its host. Callback exceptions propagate; overlap state has already been committed and is not rolled back or retried. No hidden interaction-action convention or target-selection policy is imposed.

Node2D Behavior attachment has two explicit phases: `onAttach(node)` validates under a structural-mutation lock, then `onAttached(node)` runs after the behavior is registered and the lock is released. NodeScript2D invokes `start()` in the second phase. A startup failure removes the behavior and disposes its owned resources. Register cleanup immediately after creating a child (`this.own(() => child.dispose())`); arbitrary user side effects are not automatically rolled back. Existing Behavior implementations with only `onAttach` retain their original timing and mutation guard.
