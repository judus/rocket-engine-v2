# Local Workshop recipe selection build

`production-workshop-2.4.0-farwake.1.tgz` is a local integration build, not an upstream release. The adjacent patch records every source change from the retained `production-workshop-2.4.0.tgz`.

`Simulation.selectRecipe(facilityId, recipeId | null)` atomically enables one job or stops all jobs. Deselected active batches retain consumed inputs, progress, pending output and earned deferred work; inactive reservations are released. Reselecting resumes the same batch. New generic facilities still enable all their declared recipes until explicitly selected. Job snapshots expose `enabled`.

Selection is part of save format 8. The local build accepts only format 8. Existing format 7 documents must be explicitly migrated with `node dist/scripts/migrate-workshop-recipes.js input.json output.json` after the Rocket build. This handles standalone Workshop saves; embedded application saves need their owning application's migration. The command never overwrites its destination. No persisted world is loaded by Farwake yet.

To reproduce, extract the original archive into an empty directory, apply the patch from the extracted `package/` directory with `patch -p1`, compile that package with Rocket's pinned TypeScript (`node /absolute/rocket/node_modules/typescript/bin/tsc -p tsconfig.json`), then run `npm pack --pack-destination /absolute/rocket/vendor`. Consumers and browser import maps all pin the resulting local version. Recipe behavior is verified by `tests/workshop-recipe-selection.test.ts` in the project quality gate.
