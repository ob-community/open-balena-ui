import assert from 'node:assert/strict';
import test from 'node:test';
import { convertToListFilters, deriveStructuredFilters } from '../ui/DeviceStructuredFilter';
import { deviceListPathForFleet, FLEET_FILTER } from './deviceListLink';

test('fleet link opens the device list filtered by that fleet', () => {
  const path = deviceListPathForFleet(42);
  assert.equal(path, `/device?filter=${encodeURIComponent('{"belongs to-application@eq":42}')}`);

  const filter = JSON.parse(new URLSearchParams(path.split('?')[1]).get('filter') ?? '{}');
  assert.deepEqual(filter, { [FLEET_FILTER]: 42 });
  // the device list's structured filter recognises it as the fleet filter
  assert.equal(deriveStructuredFilters(filter).fleetId, 42);
});

test('string ids are normalised to numbers', () => {
  assert.equal(deviceListPathForFleet('7'), deviceListPathForFleet(7));
});

test('the simple fleet filter and the structured device filter share one filter key', () => {
  // DeviceStructuredFilter writes the fleet under the same key the FleetFilterInput on the device
  // list uses (FLEET_FILTER), so both controls show and change the same selection.
  const written = convertToListFilters({ ...deriveStructuredFilters({}), fleetId: 5 });
  assert.equal(written[FLEET_FILTER], 5);
  assert.equal(deriveStructuredFilters({ [FLEET_FILTER]: 5 }).fleetId, 5);
});
