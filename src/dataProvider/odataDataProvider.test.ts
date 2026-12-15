import assert from 'node:assert/strict';
import test from 'node:test';
import type { Options } from 'ra-core';
import { buildODataFilter, createODataDataProvider, extractCollection, transformFromApi } from './odataDataProvider';

const response = (json: unknown) => ({
  status: 200,
  headers: new Headers(),
  body: JSON.stringify(json),
  json,
});

test('buildODataFilter translates comparison, array, relation, and full-text filters', () => {
  assert.equal(
    buildODataFilter({
      'belongs to-application': 7,
      'id@in': [1, 2],
      'created at@gte': '2025-01-01',
      '#uuid,device name@ilike': 'edge west',
    }),
    "(belongs_to__application eq 7 and (id eq 1 or id eq 2) and created_at ge '2025-01-01' and ((contains(tolower(uuid),'edge') or contains(tolower(device_name),'edge')) and (contains(tolower(uuid),'west') or contains(tolower(device_name),'west'))))",
  );
});

test('buildODataFilter preserves case sensitivity for like and lowers both sides for ilike', () => {
  assert.equal(buildODataFilter({ 'device name@like': 'Edge' }), "contains(device_name,'Edge')");
  assert.equal(buildODataFilter({ 'device name@ilike': 'Edge' }), "contains(tolower(device_name),'edge')");
});

test('buildODataFilter accepts legacy parenthesized values for in filters', () => {
  assert.equal(
    buildODataFilter({ 'is running-release@in': '(1,2)' }),
    '(is_running__release eq 1 or is_running__release eq 2)',
  );
});

test('buildODataFilter accepts numeric multi-field equality filters', () => {
  assert.equal(
    buildODataFilter({ '#is pinned on-release,should be running-release@eq': 42 }),
    '(is_pinned_on__release eq 42 or should_be_running__release eq 42)',
  );
});

test('buildODataFilter translates any filters into relation lambdas', () => {
  assert.equal(
    buildODataFilter({ 'device tag@any': { 'tag key@eq': 'site' } }),
    "device_tag/any(x:x/tag_key eq 'site')",
  );
  assert.equal(
    buildODataFilter({ 'device tag@any': { 'tag key@eq': 'site', 'value@ilike': 'Ber' } }),
    "device_tag/any(x:(x/tag_key eq 'site' and contains(tolower(x/value),'ber')))",
  );
});

test('extractCollection supports modern and legacy OData response envelopes', () => {
  assert.deepEqual(extractCollection({ 'value': [{ id: 1 }], '@odata.count': 12 }), {
    items: [{ id: 1 }],
    count: 12,
  });
  assert.deepEqual(extractCollection({ d: { results: [{ id: 2 }], __count: '9' } }), {
    items: [{ id: 2 }],
    count: 9,
  });
  assert.deepEqual(extractCollection({ d: [{ id: 3 }] }), { items: [{ id: 3 }], count: undefined });
});

test('transformFromApi restores legacy UI field names and relation ids', () => {
  assert.deepEqual(
    transformFromApi({
      'id': 5,
      'created_at': '2025-01-01',
      'belongs_to__application': { __id: 2 },
      'device_tag': [{ id: 8, tag_key: 'site' }],
      '@odata.type': 'ignored',
    }),
    {
      'id': 5,
      'created at': '2025-01-01',
      'belongs to-application': 2,
      'device tag': [{ 'id': 8, 'tag key': 'site' }],
    },
  );
});

test('provider generates paginated OData requests and preserves exact counts', async () => {
  const requests: Array<{ url: string; options?: Options }> = [];
  const provider = createODataDataProvider(
    'https://api.example.test/',
    async (url, options) => {
      requests.push({ url, options });
      if (url.includes('/$count')) {
        return response(31);
      }
      return response({ d: { results: [{ id: 4, device_name: 'test' }], __count: '31' } });
    },
    'v6',
  );

  const result = await provider.getList('device', {
    pagination: { page: 2, perPage: 10 },
    sort: { field: 'device name', order: 'DESC' },
    filter: { 'belongs to-application': 3 },
  });

  const url = new URL(requests[0].url);
  assert.match(requests[0].url, /\?\$top=10&\$skip=10&\$orderby=/);
  assert.doesNotMatch(requests[0].url, /%24(?:top|skip|orderby|filter)/);
  assert.equal(url.pathname, '/v6/device');
  assert.equal(url.searchParams.has('$count'), false);
  assert.equal(url.searchParams.get('$top'), '10');
  assert.equal(url.searchParams.get('$skip'), '10');
  assert.equal(url.searchParams.get('$orderby'), 'device_name desc');
  assert.equal(url.searchParams.get('$filter'), 'belongs_to__application eq 3');
  assert.deepEqual(result, { data: [{ 'id': 4, 'device name': 'test' }], total: 31 });
});

test('provider groups synthetic connectivity sorting into retry-safe OData requests', async () => {
  const requests: string[] = [];
  const provider = createODataDataProvider(
    'https://api.example.test',
    async (url) => {
      requests.push(url);
      const parsed = new URL(url);
      const filter = parsed.searchParams.get('$filter') ?? '';
      if (parsed.pathname.endsWith('/$count')) {
        return response(filter.includes("api_heartbeat_state eq 'online'") ? 1 : 3);
      }
      return response({
        d: [
          {
            id: filter.includes("api_heartbeat_state eq 'online'") ? 1 : 2,
            api_heartbeat_state: filter.includes("api_heartbeat_state eq 'online'") ? 'online' : 'offline',
          },
        ],
      });
    },
    'v7',
    false,
  );

  const result = await provider.getList('device', {
    pagination: { page: 1, perPage: 2 },
    sort: { field: 'connectivity', order: 'DESC' },
    filter: { 'belongs to-application': 7 },
  });

  assert.deepEqual(result, {
    data: [
      { 'id': 1, 'api heartbeat state': 'online' },
      { 'id': 2, 'api heartbeat state': 'offline' },
    ],
    total: 3,
  });
  assert.equal(requests.length, 4);
  assert.ok(requests.every((url) => !url.includes('%24')));
  const listRequests = requests.filter((url) => !url.includes('/$count'));
  assert.ok(listRequests.every((url) => !url.includes('%2C')));
  assert.ok(
    listRequests.every(
      (url) =>
        new URL(url).searchParams.get('$orderby') ===
        'changed_api_heartbeat_state_on__date desc,last_connectivity_event desc,device_name asc,id asc',
    ),
  );
});

test('provider obtains an exact count from the legacy count endpoint', async () => {
  const provider = createODataDataProvider('https://api.example.test', async (url) =>
    url.includes('/$count') ? response({ d: 8 }) : response({ d: [{ id: 1 }] }),
  );
  const result = await provider.getList('application', {
    pagination: { page: 1, perPage: 1 },
    sort: { field: 'id', order: 'ASC' },
    filter: {},
  });

  assert.deepEqual(result, {
    data: [{ id: 1 }],
    total: 8,
  });
});

test('provider translates legacy select filters into OData projections', async () => {
  const requests: string[] = [];
  const provider = createODataDataProvider('https://api.example.test', async (url) => {
    requests.push(url);
    return url.includes('/$count') ? response(1) : response({ d: [{ id: 1, name: 'FOO' }] });
  });

  await provider.getList('device environment variable', {
    pagination: { page: 1, perPage: 25 },
    sort: { field: 'id', order: 'ASC' },
    filter: { 'select@': 'id,name' },
  });

  const listUrl = new URL(requests.find((url) => !url.includes('/$count'))!);
  assert.equal(listUrl.searchParams.get('$select'), 'id,name');
  assert.equal(listUrl.searchParams.has('$filter'), false);
});

test('provider maps the legacy image-release UI resource to release_image', async () => {
  const requests: string[] = [];
  const provider = createODataDataProvider('https://api.example.test', async (url) => {
    requests.push(url);
    return url.includes('/$count') ? response(1) : response({ d: [{ id: 1 }] });
  });

  await provider.getList('image-is part of-release', {
    pagination: { page: 1, perPage: 25 },
    sort: { field: 'id', order: 'ASC' },
    filter: { image: 3 },
  });

  assert.equal(new URL(requests[0]).pathname, '/v6/release_image');
});

test('provider serializes writes and uses entity URLs for mutations', async () => {
  const requests: Array<{ url: string; options?: Options }> = [];
  const provider = createODataDataProvider('https://api.example.test', async (url, options) => {
    requests.push({ url, options });
    return response(null);
  });

  const result = await provider.update('device', {
    id: 7,
    data: { 'id': 7, 'device name': 'renamed', 'belongs to-application': 2 },
    previousData: { 'id': 7, 'device name': 'old' },
  });

  assert.equal(requests[0].url, 'https://api.example.test/v6/device(7)');
  assert.equal(requests[0].options?.method, 'PATCH');
  assert.equal(new Headers(requests[0].options?.headers).has('Prefer'), false);
  assert.deepEqual(JSON.parse(String(requests[0].options?.body)), {
    device_name: 'renamed',
    belongs_to__application: 2,
  });
  assert.deepEqual(result.data, { 'id': 7, 'device name': 'renamed', 'belongs to-application': 2 });
});

test('provider treats numeric route ids as numeric OData keys', async () => {
  const requests: string[] = [];
  const provider = createODataDataProvider('https://api.example.test', async (url) => {
    requests.push(url);
    return response({ d: { id: 7 } });
  });

  await provider.getOne('device', { id: '7' });
  assert.equal(requests[0], 'https://api.example.test/v6/device(7)');
});

test('provider rejects create responses without a generated id', async () => {
  const provider = createODataDataProvider('https://api.example.test', async () => response(null));

  await assert.rejects(
    provider.create('device tag', { data: { 'device': 1, 'tag key': 'site', 'value': 'west' } }),
    /create response did not contain a record with an id/,
  );
});

test('provider rejects malformed non-empty update and delete responses', async () => {
  const provider = createODataDataProvider('https://api.example.test', async () => response({}));

  await assert.rejects(
    provider.update('device', {
      id: 7,
      data: { 'device name': 'renamed' },
      previousData: { 'id': 7, 'device name': 'old' },
    }),
    /update response did not contain a record with an id/,
  );
  await assert.rejects(
    provider.delete('device', {
      id: 7,
      previousData: { 'id': 7, 'device name': 'old' },
    }),
    /delete response did not contain a record with an id/,
  );
});

test('provider rejects invalid and mismatched mutation response ids', async () => {
  const invalidIdProvider = createODataDataProvider('https://api.example.test', async () => response({ id: null }));
  const mismatchedIdProvider = createODataDataProvider('https://api.example.test', async () => response({ id: 8 }));

  await assert.rejects(
    invalidIdProvider.update('device', {
      id: 7,
      data: { 'device name': 'renamed' },
      previousData: { id: 7 },
    }),
    /update response did not contain a record with an id/,
  );
  await assert.rejects(
    mismatchedIdProvider.delete('device', {
      id: 7,
      previousData: { id: 7 },
    }),
    /delete response contained an unexpected record id/,
  );
});

test('provider preserves direct mutation records with a top-level value field', async () => {
  const provider = createODataDataProvider('https://api.example.test', async () =>
    response({ id: 7, value: 'production' }),
  );

  assert.deepEqual((await provider.create('device environment variable', { data: { value: 'production' } })).data, {
    id: 7,
    value: 'production',
  });
  assert.deepEqual(
    (
      await provider.update('device environment variable', {
        id: 7,
        data: { value: 'production' },
        previousData: { id: 7, value: 'staging' },
      })
    ).data,
    { id: 7, value: 'production' },
  );
  assert.deepEqual(
    (
      await provider.delete('device environment variable', {
        id: 7,
        previousData: { id: 7, value: 'production' },
      })
    ).data,
    { id: 7, value: 'production' },
  );
});

test('provider validates non-empty bulk mutation responses against requested ids', async () => {
  const updateProvider = createODataDataProvider('https://api.example.test', async (url) =>
    response({ id: url.includes('(7)') ? 7 : 99 }),
  );
  const deleteProvider = createODataDataProvider('https://api.example.test', async () => response({}));

  await assert.rejects(
    updateProvider.updateMany('device', {
      ids: [7, 8],
      data: { 'device name': 'renamed' },
    }),
    /updateMany response contained an unexpected record id/,
  );
  await assert.rejects(
    deleteProvider.deleteMany('device', { ids: [7, 8] }),
    /deleteMany response did not contain a record with an id/,
  );
});

test('bulk deletion is sequential and treats already-absent records as successfully deleted', async () => {
  const requests: string[] = [];
  const provider = createODataDataProvider('https://api.example.test', async (url) => {
    requests.push(url);
    if (url.endsWith('/device(7)')) {
      throw Object.assign(new Error('Not found'), { status: 404 });
    }
    return response(null);
  });

  assert.deepEqual(await provider.deleteMany('device', { ids: [7, 8] }), { data: [7, 8] });
  assert.deepEqual(
    requests.map((url) => new URL(url).pathname),
    ['/v6/device(7)', '/v6/device(8)'],
  );
});

test('bulk deletion still surfaces non-not-found failures', async () => {
  const provider = createODataDataProvider('https://api.example.test', async () => {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  });

  await assert.rejects(provider.deleteMany('device', { ids: [7] }), /Forbidden/);
});

test('buildODataFilter searches related records through any lambdas', () => {
  assert.equal(
    buildODataFilter({ '#name,device/device name@ilike': 'Abc' }),
    "(contains(tolower(name),'abc') or device/any(x0:contains(tolower(x0/device_name),'abc')))",
  );
  assert.equal(
    buildODataFilter({ '#service install/device/device name@ilike': 'abc' }),
    "service_install/any(x0:x0/device/any(x1:contains(tolower(x1/device_name),'abc')))",
  );
});

test('buildODataFilter rejects searches through relations that no list uses', () => {
  assert.throws(() => buildODataFilter({ '#name,user/jwt secret@ilike': 'a' }), /"user\/jwt secret" is not supported/);
  assert.throws(() => buildODataFilter({ '#device/device/device/device name@ilike': 'a' }), /is not supported/);
});

test('buildODataFilter bounds the search length and the number of words', () => {
  assert.equal(buildODataFilter({ '#name@ilike': 'a'.repeat(500) }), `contains(tolower(name),'${'a'.repeat(100)}')`);
  assert.equal(buildODataFilter({ '#name@ilike': 'a '.repeat(50) }).split('contains(').length - 1, 10);
});

test('buildODataFilter ignores a search that only contains whitespace', () => {
  assert.equal(buildODataFilter({ '#name,device/device name@ilike': '  ', 'device@eq': 3 }), 'device eq 3');
});
