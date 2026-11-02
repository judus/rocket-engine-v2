# Tiles, caching and streaming

The supported entry point is `rocket-engine-v2/tiles`. These mechanisms live in `src/tiles`; the demos import them. There is no dependency from engine code to example models, generators, persistence adapters or Atlas Studio.

## Finite terrain

```ts
import { CachedTileLayer } from 'rocket-engine-v2/tiles';
const layer = scene.root.add(new CachedTileLayer(source));
```

`source: TileRasterSource` supplies immutable tile bounds/tile size, a monotonic global revision, `revisionIn(x,y,width,height)` and `paint(ctx,x,y,width,height)`. Paint fills a complete requested region in canvas-local pixels. Use ordinary sprite drawing or Rocket nodes. Data changes must increase the global revision and the revision of every affected region (including neighbour changes for autotiling). Hidden/offscreen edits remain in authoritative data; they do not allocate artwork.

The node automatically owns a `TileRegionCache`: viewport culling (camera, ancestors, rotation and DPR), regional invalidation, LRU eviction and final disposal. Default regions are 8×8 tiles; maximum retention is 24 regions and 6 MiB of estimated RGBA pixels, whichever limit is smaller. A region must fit the budget. Use the third constructor argument to configure `regionTiles`, `maxRegions`, `maxBytes`. Pixel accounting excludes browser/GPU overhead. Source dimensions and tile size stay fixed for the layer lifetime; replace the layer when they change.

Caches rasterize at one pixel per world unit and reuse artwork across zoom/DPR changes. They are intended for static pixel-art terrain, not animated sprites or screen-resolution text. Painting failure is reported and does not acknowledge a successful revision; retry redraws the whole cleared region. Final compositing clips to source bounds. Over-demand remains memory-bounded but can cause LRU thrashing; budget for the combined view demand. `layer.cache.stats` exposes regions, builds, hits, evictions and pixel bytes.

`TileRegionCache` is also available separately for custom presentations and multiple cameras; give it one scene owner. Do not dispose a shared cache when closing just one view.

## Streamed terrain

```ts
import {
  ChunkStream,
  MemoryEdits,
  StreamedTileLayer,
} from 'rocket-engine-v2/tiles';
const edits = new MemoryEdits((cell) => baseTile(cell), 256); // game/session owner
const stream = scene.own(new ChunkStream(edits, 40, 1, { load: loadChunk }));
const layer = scene.root.add(
  new StreamedTileLayer(stream, {
    tileSize: 32,
    paint(ctx, tile, cell) {
      /* draw ready tile, or explicit loading/error presentation */
    },
  }),
);
// One controller, during update (never in draw):
stream.demand(visibleTileBounds);
stream.advance();
```

The current contract is 8×8 chunks of `Uint8Array` palette indices (1–256 possible values), signed tile coordinates within ±1,000,000 and half-open integer demand bounds. Exported `chunkSize` and `addressOf` define that addressing. `MemoryEdits` requires an explicit base generator; its palette defaults to three values. It is a sparse session store, not durable storage. A caller may implement the structural `TileEdits` contract instead, including readiness and write-through persistence. Edits to resident data go through `stream.set`/`cycle`; editing the store independently while a stream is live is not supported.

`load(chunk, signal)` returns a Promise of 64 bytes. Without it, the provided base function supplies tiles synchronously under the generation budget. The stream owns visible-first scheduling, prefetch/retention margin, bounded concurrent jobs, cancellation, stale-result rejection, publication, retries and eviction. Default capacity is 40 chunks, margin one chunk, at most four concurrent async jobs and two launches/generations per `advance`. Aborted jobs retain their slots until the promises settle: cancellation cannot hide still-running work. Invalid demands reject atomically; pending/failed data is never treated as ready zero. Current edits apply at publication. A failed edit-store write cannot acknowledge a live edit.

The layer automatically caches ready and loading/error artwork at chunk boundaries and invalidates it on state changes or edits. Painting receives a scoped context translated to the tile origin. The layer owns only presentation resources; the host owns the stream and edit store. Closing a view does not dispose shared world data. Use `createDemand`/`setDemands` for multiple cameras and dispose each demand handle with its view. Loading remains explicit in update, so two draw calls never generate the world twice. There is no implicit HTTP endpoint, persistence backend, physics activation or Atlas dependency.

## Sprites

`ImageRegion2D` now rejects offscreen draw calls automatically using the current Canvas transform and its destination rectangle. This includes mirrored/scaled/rotated content. Singular transforms draw nothing; updates and child ownership are unaffected. Set `cull: false` when caller-owned effects (such as shadows) draw beyond the destination rectangle. This avoids image draws, not scene-tree traversal or texture loading. `Assets` continues to provide shared image leases independently.

## Consumers and verification

- `/demos/tiles.html`: two views share the engine cache; edits invalidate affected regions, panning evicts within the budget, reset releases resources.
- `/demos/streaming.html`: public stream plus cached streamed layer; camera demand, delayed loads, cancellation, failures/retries, persistent edits and view disposal.
- Procedural terrain, navigation and workshop demos use the same public stream. The procedural biome/elevation and classic sprite presentations now use engine `RegionCache` for retention, invalidation, construction budgets and resource cleanup. Only their palettes, generators, autotile rules and decoration drawing/picking remain demo-owned.

`npm run check` runs the engine's complete type/lint/format/test/coverage gate. Tests cover camera transforms, byte budgets, repaint failure, publication/edit invalidation, stale async results, demand unions and cleanup. Atlas scene documents are still finite/eager: promotion does not silently change their loading policy or convert them into chunks. Their image nodes receive culling automatically; adopting the new cached layer is a separate content-loader integration.

## Budgeted region artwork

`RegionCache<T>` is the common retention mechanism behind `TileRegionCache`, the biome/elevation demo and the classic sprite terrain demo. It accepts `ready`, `revision`, `signature` and synchronous `build` hooks. Coordinates are integer region coordinates, independent of tile size. Hooks cannot re-enter the cache. A monotonic global revision avoids unnecessary signature work; per-region signatures determine actual invalidation. Dependency readiness is checked even without a revision change, so unloaded halos cannot leave usable stale artwork.

Use `acquire(cell)` for synchronous LRU demand, or `prepare(regionBounds, buildCount, maxBuildMs)` during update for bounded row-major preparation. `prepare` invalidates stale artwork even with a zero build budget; the time limit is soft and prevents starting further builds, not interrupting a painter. An oversized demand fails before eviction. `peek(cell)` and `entries()` borrow prepared values without building. `prune()` releases unavailable regions; supplying bounds also restricts retention. Signature changes and eviction release associated resources before replacement.

Options include `capacity` (default 64), `maxBytes` (default 16 MiB), and required `bytesPerRegion`. The effective capacity fits both count and reserved canvas bytes. A build receives `RegionBuildResources`: allocate canvases through `canvas(width,height)` and register non-pixel resources with `own(cleanup)`. The engine enforces the canvas reservation and releases every registration in reverse order on failed construction, invalidation, eviction and final disposal. Pixel accounting is actual RGBA canvas allocation; browser overhead and arbitrary host-owned objects are excluded. Callers must register resources as soon as they allocate them. Failures are surfaced, not converted into empty terrain.

The terrain-streaming acceptance demo preserves its three presentations. Biome edits invalidate biome artwork without repainting unchanged elevation. Classic preparation retains its one-cell halo signature, overhang demand expansion, build count/time limits, deterministic depth order and decoration spatial membership. Generator, palette and sprite-selection policy remain outside Rocket. Tests cover those visual contracts plus failed construction, cleanup failures, byte reservations, LRU retention and callback re-entry. No project schema or Atlas panel changes are involved.
