import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadShipSetup } from '../../games/farwake/application/loadShipSetup.js';

export const starterSetup = await loadShipSetup(
  pathToFileURL(resolve('games/farwake/ships/science-ship.json')),
  async (url) => new Response(await readFile(url, 'utf8')),
);

export const gunshipSetup = await loadShipSetup(
  pathToFileURL(resolve('games/farwake/ships/gunship.json')),
  async (url) => new Response(await readFile(url, 'utf8')),
);
