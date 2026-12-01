import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeDeviceAndFleetVars } from './deviceVarRows';

test('device values win, other fleet variables are inherited, sorted by name', () => {
  const rows = mergeDeviceAndFleetVars(
    [
      { id: 7, name: 'SERIAL', value: 'P01' },
      { id: 8, name: 'ONLY_DEVICE', value: 'x' },
    ],
    [
      { id: 1, name: 'SERIAL', value: 'fleet-default' },
      { id: 2, name: 'LOG_LEVEL', value: 'info' },
    ],
  );
  assert.deepEqual(
    rows.map((r) => [r.name, r.source, r.value, r.recordId]),
    [
      ['LOG_LEVEL', 'fleet', 'info', 2],
      ['ONLY_DEVICE', 'device', 'x', 8],
      ['SERIAL', 'device', 'P01', 7],
    ],
  );
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});

test('ids stay unique when device and fleet records share a numeric id', () => {
  const rows = mergeDeviceAndFleetVars([{ id: 1, name: 'A', value: '' }], [{ id: 1, name: 'B', value: '' }]);
  assert.deepEqual(
    rows.map((r) => r.id),
    ['device:1', 'fleet:1'],
  );
});
