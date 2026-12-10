import assert from 'node:assert/strict';
import test from 'node:test';
import { buildODataFilter } from '../dataProvider/odataDataProvider';
import {
  countOverrides,
  deviceOnlyVariables,
  loadOverrides,
  overrideSources,
  type OverridesDataProvider,
} from './varOverrides';

const db: Record<string, any[]> = {
  'device environment variable': [
    { id: 1, device: 10, name: 'SERIAL', value: 'A' },
    { id: 2, device: 11, name: 'SERIAL', value: 'B' },
    { id: 3, device: 11, name: 'ONLY_ON_DEVICE', value: 'x' },
  ],
  'device service environment variable': [{ 'id': 7, 'service install': 50, 'name': 'SERIAL', 'value': 'C' }],
  'device config variable': [{ id: 9, device: 10, name: 'BALENA_HOST_CONFIG_gpu_mem', value: '16' }],
  'device tag': [{ 'id': 4, 'device': 11, 'tag key': 'public-url', 'value': 'true' }],
  'service install': [{ 'id': 50, 'device': 11, 'installs-service': 60 }],
  'service': [{ 'id': 60, 'service name': 'main' }],
  'device': [
    { 'id': 10, 'device name': 'cube-a', 'uuid': 'aaaa' },
    { 'id': 11, 'device name': 'cube-b', 'uuid': 'bbbb' },
  ],
};

// fake provider: ignores the fleet part of the filter, honours `name`
const fakeProvider = (calls: string[] = []): OverridesDataProvider => ({
  getList: async (resource, { filter, pagination }) => {
    calls.push(`list ${resource}`);
    const key = filter['tag key'] ?? filter.name;
    const rows = (db[resource] ?? []).filter((row) => !key || (row['tag key'] ?? row.name) === key);
    const start = (pagination.page - 1) * pagination.perPage;
    return { data: rows.slice(start, start + pagination.perPage), total: rows.length };
  },
  getMany: async (resource, { ids }) => {
    calls.push(`many ${resource} ${ids.length}`);
    return { data: (db[resource] ?? []).filter((row) => ids.includes(row.id)) };
  },
});

test('env overrides include device and device+service variables of the fleet', () => {
  const sources = overrideSources('env');
  assert.deepEqual(
    sources.map((s) => s.resource),
    ['device environment variable', 'device service environment variable'],
  );
  assert.equal(
    buildODataFilter(sources[0].filter(19, 'SERIAL')),
    "(name eq 'SERIAL' and device/any(x:x/belongs_to__application eq 19))",
  );
  assert.equal(
    buildODataFilter(sources[1].filter(19, 'SERIAL')),
    "(name eq 'SERIAL' and service_install/any(x:x/device/belongs_to__application eq 19))",
  );
  assert.deepEqual(
    overrideSources('config').map((s) => s.resource),
    ['device config variable'],
  );
});

test('counts overrides across device and service variables', async () => {
  assert.equal(await countOverrides(fakeProvider(), 'env', 19, 'SERIAL'), 3);
  assert.equal(await countOverrides(fakeProvider(), 'env', 19, 'NOPE'), 0);
  assert.equal(await countOverrides(fakeProvider(), 'config', 19, 'BALENA_HOST_CONFIG_gpu_mem'), 1);
});

test('loads overrides with device and service names, sorted by device', async () => {
  const rows = await loadOverrides(fakeProvider(), 'env', 19, 'SERIAL');
  assert.deepEqual(
    rows.map((r) => [r.deviceName, r.deviceUuid, r.serviceName, r.value]),
    [
      ['cube-a', 'aaaa', null, 'A'],
      ['cube-b', 'bbbb', null, 'B'],
      ['cube-b', 'bbbb', 'main', 'C'],
    ],
  );
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
});

test('device-only variables are the override names without a fleet variable', async () => {
  const rows = await loadOverrides(fakeProvider(), 'env', 19);
  assert.deepEqual([...deviceOnlyVariables(rows, ['SERIAL']).entries()], [['ONLY_ON_DEVICE', 1]]);
});

test('device lookups are chunked to keep request URLs short', async () => {
  const many = Array.from({ length: 450 }, (_, i) => ({ id: 1000 + i, device: 5000 + i, name: 'X', value: '' }));
  const calls: string[] = [];
  const dp = fakeProvider(calls);
  const original = db['device environment variable'];
  db['device environment variable'] = many;
  try {
    await loadOverrides(dp, 'env', 1, 'X');
  } finally {
    db['device environment variable'] = original;
  }
  assert.deepEqual(
    calls.filter((c) => c.startsWith('many device ')),
    ['many device 200', 'many device 200', 'many device 50'],
  );
});

test('tag overrides are device tags with the fleet tag key', async () => {
  assert.equal(
    buildODataFilter(overrideSources('tag')[0].filter(19, 'public-url')),
    "(tag_key eq 'public-url' and device/any(x:x/belongs_to__application eq 19))",
  );
  assert.equal(await countOverrides(fakeProvider(), 'tag', 19, 'public-url'), 1);
  const rows = await loadOverrides(fakeProvider(), 'tag', 19, 'public-url');
  assert.deepEqual(
    rows.map((r) => [r.deviceName, r.name, r.value, r.serviceName]),
    [['cube-b', 'public-url', 'true', null]],
  );
});
