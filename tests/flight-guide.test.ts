import test from 'node:test';
import assert from 'node:assert/strict';
import { readFlightGuideHidden } from '../games/farwake/presentation/FlightGuide.js';
import { aboardControlAt } from '../games/farwake/presentation/WindshieldApp.js';

void test('flight guide is shown by default and only a persisted boolean suppresses it', () => {
  assert.equal(readFlightGuideHidden({ getItem: () => null }), false);
  assert.equal(readFlightGuideHidden({ getItem: () => 'true' }), true);
  assert.equal(readFlightGuideHidden({ getItem: () => 'false' }), false);
  assert.throws(
    () => readFlightGuideHidden({ getItem: () => '"true"' }),
    /Invalid/,
  );
  assert.throws(
    () => readFlightGuideHidden({ getItem: () => '{' }),
    SyntaxError,
  );
});
void test('Aboard hit region uses the same authored UV convention as the Ship display button', () => {
  assert.equal(aboardControlAt(500 / 2048, 1 - 460 / 1408), true);
  assert.equal(aboardControlAt(500 / 2048, 1 - 300 / 1408), false);
  assert.equal(aboardControlAt(1200 / 2048, 1 - 460 / 1408), false);
});
