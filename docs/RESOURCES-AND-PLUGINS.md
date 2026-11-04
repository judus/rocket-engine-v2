# Authored resources and optional Rocket plugins

## First slice

Rocket now provides `rocket-engine-v2/resources` and `rocket-engine-v2/plugins`.
Production is the first optional integration at `rocket-engine-v2/plugins/production`.
It uses the pinned Workshop implementation, not a copy of its rules. Importing core,
resources or plugins does not import Workshop. The production entry point requires
its optional peer dependency, `production-workshop@2.4.0-farwake.1`.

This slice establishes the engine contract and an executable production example.
It does not yet add Atlas resource authoring, move Workshop's source into this
repository, convert Farwake, or adapt narrative/ECS. Those are explicit next steps
below. Existing consumers continue using their existing APIs; there are no legacy
resource readers or alias contracts.

## Data, assets and live state

- **Resources:** immutable authored definitions with a stable ID, type, exact version
  and JSON data. Suitable for item definitions, quests, recipes and configurations.
- **Assets:** images/audio with the existing acquisition/cache/lease lifetime.
- **Live state:** inventories, quest progress, ECS components and node properties.
  These retain their domain owners. A catalogue is not a save-state manager.
- **ResourceScope:** owned cleanup, unrelated to authored resource identity.

Resource IDs are catalogue-wide. They are not node lookup names, ECS entity IDs or
Workshop inventory IDs. Use readable names such as `items/iron-sword`. References
carry `{ type, id }`; definitions remain separate objects, so cyclic references
are permitted without cyclic JSON. Host code decides which documents to load.

## Define and load resources

```ts
import { ResourceCatalogue, ResourceType } from 'rocket-engine-v2/resources';

const item = new ResourceType('game.item', 1, (data) => {
  if (
    !data ||
    typeof data !== 'object' ||
    !('label' in data) ||
    typeof data.label !== 'string'
  ) {
    throw new Error('Item requires a label');
  }
  return { label: data.label };
});
const reward = new ResourceType(
  'game.reward',
  1,
  (data) => {
    if (typeof data !== 'string') throw new Error('Reward requires an item ID');
    return data;
  },
  (id) => [item.ref(id)],
);

const resources = new ResourceCatalogue(
  [item, reward],
  [
    { id: 'items/apple', type: item.id, version: 1, data: { label: 'Apple' } },
    { id: 'rewards/apple', type: reward.id, version: 1, data: 'items/apple' },
  ],
);
const apple = resources.require(item, 'items/apple').data;
const items = resources
  .all(item)
  .filter((entry) => entry.data.label.startsWith('A'));
const dependants = resources.usedBy('items/apple');
```

Construction copies and freezes JSON inputs and validator outputs. It rejects
non-JSON values, duplicate IDs/types, unknown types, incorrect versions, missing
references and reference type mismatches. The whole catalogue validates before
being returned. Validators and reference extraction must be pure, synchronous
functions. Domain validators own their own fields and invariants. Errors retain
the failing resource ID and the original validation exception as `cause`.

Typed lookups use the registered ResourceType instance, not an unchecked generic
cast at the call site. To replace content, construct a new catalogue and publish it
only after success. There is no hidden filesystem, fetch, hot reload or migration.

## Explicit plugin lifecycle

```ts
import { RocketPlugin, PluginSession } from 'rocket-engine-v2/plugins';

const inventory = new RocketPlugin({
  id: 'game.inventory',
  resourceTypes: [item],
  uses: [item.ref('items/apple')],
  start({ resources, own }) {
    const definition = resources.require(item, 'items/apple').data;
    // own(unsubscribe) or own(disposable) for acquired runtime resources.
    return { definition };
  },
});
const game = new PluginSession([inventory], documents);
const service = game.require(inventory);
// When the owning game/session stops:
game.dispose();
```

Rocket's existing `Rocket.use(ServiceClass)` remains the presentation lifecycle
API (`start`, `stop`, frame hooks and scene activation). A PluginSession owns game
capabilities and authored data independently of a renderer. Stopping a view need not
reset an economy. The application explicitly forwards its fixed update to the
production simulation and disposes the PluginSession when the game ends. Do not
register a second clock through both APIs.

A plugin may declare `requires: [anotherPlugin]`. The host supplies all plugins
explicitly. Startup order is dependency-first, stable with respect to input order
for independent plugins. Missing/duplicate/cyclic dependencies and all declared
`uses` references are checked before any `start` callback. `context.require()` only
allows declared dependencies. There is no global registry or implicit installation.

Each start callback gets a cleanup scope. It must register acquired resources
immediately with `own`. A failed start disposes its own scope and already-started
plugins in reverse order. Cleanup continues after failures and reports aggregated
errors. Stop is idempotent. Services are borrowed for the session lifetime; do not
retain them after stopping. Session lookups reject after disposal. A plain in-memory
service with no external resources needs no disposal hook.

Startup and cleanup are synchronous; async functions/returned promises are rejected.
Asynchronous file loading happens before constructing the session. The host owns
updates and their order. Plugins never automatically attach frame loops, timers,
input listeners or scene nodes.

## Production

```ts
import { PluginSession } from 'rocket-engine-v2/plugins';
import { productionPlugin } from 'rocket-engine-v2/plugins/production';

const production = productionPlugin('economy/village');
const game = new PluginSession([production], documents);
const economy = game.require(production);
economy.advance(dt); // exactly once from the game's owning update loop
```

`rocket.production.configuration` version 1 wraps a Workshop Configuration.
Workshop Registry validates its goods, recipes, facilities and internal references.
The immutable definition is copied into a new Simulation for each session. Runtime
inventories and jobs never mutate authored definitions. Workshop save/restore remains
unchanged, including configuration embedded in saves. Do not silently replace saved
configuration with newer content.

Run the real, renderer-free example:

```sh
npm run build
node dist/examples/resources/production.js
```

## Next slices and boundaries

1. Add resource schema/field metadata and Atlas editing using this boundary: reusable
   form/table controls, resource references, used-by, one validated undo transaction.
   Keep resource editing separate from the node inspector and preserve dock positions.
2. Split production configuration authoring into reusable goods/recipe/facility
   resources with typed cross-resource references. Assemble Configuration through one
   adapter; Workshop remains the domain authority. Move source ownership only as an
   explicit maintained extraction with its full tests/licence/provenance.
3. Adapt quest/dialogue definitions as an optional narrative plugin. Keep quest state
   and receipts in its runtime. Game-owned host capabilities integrate inventory checks
   and production commands; no second inventory or generic unordered event bus.
4. Keep ECS code-first. An optional node/entity bridge must own entity teardown and
   avoid parallel hierarchies. Entities without nodes remain supported. Components
   may reference authored resources but retain independent mutable runtime state.
5. Adopt in Farwake incrementally through its profile loading boundary. Preserve its
   session-owned simulation clock and existing save policy. Do not rewrite the game
   into ECS or replace deterministic update phases with automatic plugin updates.

No Atlas dependency is allowed in any runtime plugin. No 2D assumption belongs in
resource identity, references or plugin lifecycle. Rendering-specific extensions
remain separate.
