import { readFile, writeFile } from 'node:fs/promises';
import { Simulation } from 'production-workshop';

// Offline correction only; runtime accepts the current save contract.
const [source, destination, ...extra] = process.argv.slice(2);
if (!source || !destination || extra.length)
  throw new Error('Usage: migrate-workshop-recipes.js input.json output.json');
const input: unknown = JSON.parse(await readFile(source, 'utf8'));
if (
  !input ||
  typeof input !== 'object' ||
  !('version' in input) ||
  input.version !== 7 ||
  !('facilities' in input) ||
  !Array.isArray(input.facilities)
)
  throw new Error('Expected a standalone Workshop format 7 save');
for (const facility of input.facilities as unknown[]) {
  if (
    !facility ||
    typeof facility !== 'object' ||
    !('jobs' in facility) ||
    !Array.isArray(facility.jobs)
  )
    throw new Error('Invalid saved facility');
  for (const job of facility.jobs as unknown[]) {
    if (!job || typeof job !== 'object' || Object.hasOwn(job, 'enabled'))
      throw new Error('Invalid format 7 job');
    Object.assign(job, { enabled: true });
  }
}
input.version = 8;
const checked = Simulation.restore(input).save();
await writeFile(destination, JSON.stringify(checked, null, 2) + '\n', {
  flag: 'wx',
});
