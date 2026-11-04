import assert from 'node:assert/strict';
import { PluginSession } from '../../src/plugins/index.js';
import {
  productionConfiguration,
  productionPlugin,
} from '../../src/plugins/production/index.js';

// This array can come directly from JSON.parse(await readFile(...)). No Atlas required.
const documents = [
  {
    id: 'economy/village',
    type: productionConfiguration.id,
    version: 1,
    data: {
      resources: [
        { id: 'ore', label: 'Ore', kind: 'material' },
        { id: 'iron', label: 'Iron', kind: 'material' },
      ],
      recipes: [
        {
          id: 'smelt',
          label: 'Smelt iron',
          durationSeconds: 1,
          inputs: { ore: 2 },
          outputs: { iron: 1 },
        },
      ],
      facilities: [
        {
          id: 'smelter',
          label: 'Smelter',
          category: 'industry',
          recipes: ['smelt'],
          constructionCost: {},
        },
      ],
    },
  },
];
const production = productionPlugin('economy/village');
const game = new PluginSession([production], documents);
try {
  const economy = game.require(production);
  economy.createInventory({
    id: 'village',
    capacityPerMaterial: 100,
    initial: { ore: 10 },
  });
  const result = economy.addFacility('smelter', 'village');
  assert.equal(result.ok, true);
  // In a game, the owning fixed-update loop advances this simulation once.
  economy.advance(3);
  assert.equal(economy.inventory('village').summary().quantities.iron, 2);
  console.log(
    'Village produced 2 iron. Resource definitions stayed unchanged.',
  );
} finally {
  game.dispose();
}
