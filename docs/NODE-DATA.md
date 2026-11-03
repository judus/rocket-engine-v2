# Node lookup, traversal and custom data

Node2D provides named relative lookup and explicit unique names scoped to an instance.
These APIs work in engine-only applications.

```ts
const character = new Node2D({ name: 'Character', lookupScope: true });
const prompt = character.add(
  new Node2D({
    name: 'Prompt',
    uniqueName: 'InspectPrompt',
    properties: { text: 'Inspect tree', enabled: true },
  }),
);
character.requireNode('Prompt') === prompt;
prompt.requireNode('..') === character;
prompt.requireUniqueNode('InspectPrompt') === prompt;
const enabled = character
  .descendants()
  .filter((node) => node.properties.get('enabled') === true);
```

Paths are relative: `.` is self, `..` is parent, and each other segment matches
a direct child's name. Encode individual names with encodeURIComponent when
they contain a slash. Ambiguous sibling names and malformed paths throw.
`getNode` returns undefined for absence; `requireNode` throws. Both accept
an optional runtime node class for a checked, typed result.

`children` is an immediate-child snapshot. `descendants(Class?)` is a recursive
pre-order snapshot excluding self; optional class filtering uses instanceof.
Traversal includes hidden nodes. Filter these arrays with normal JavaScript.

`getUniqueNode` and `requireUniqueNode` search the nearest ancestor with
lookupScope enabled, or the topmost ancestor. The scope root is included;
nested scope roots and their subtrees are excluded. Each composition instance
can therefore use the same lookup names independently. Duplicates throw on
lookup. Names can change; subsequent lookups use the current tree.
Unique names are case-sensitive identifiers, not serialized node IDs.

Each node owns a separate `properties: NodeProperties` store. Supported values
are strings, finite numbers and booleans. Values never modify node or script
class members, even when the custom key is `x`, `visible` or `update`.

```ts
prompt.properties.set('text', 'An ancient oak.');
const text = prompt.properties.require('text', 'string');
const optional = prompt.properties.get('health', 'number');
prompt.properties.has('text');
prompt.properties.delete('text');
prompt.properties.entries(); // snapshot pairs
prompt.properties.toJSON(); // fresh record
```

Typed reads never coerce and throw on type mismatch. Required reads throw for
missing keys; optional reads return undefined. Constructor records are copied.
Changes to one node's store do not affect another instance or its source data.
Arrays, objects and node-reference values are not supported.
