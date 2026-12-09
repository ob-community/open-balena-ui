import assert from 'node:assert/strict';
import test from 'node:test';
import {
  commonRelation,
  compareVersions,
  lowestVersion,
  normalizeVersion,
  planVersionTarget,
  relationId,
} from './deviceBulkUpdate';

test('relation ids', () => {
  assert.equal(relationId(5), 5);
  assert.equal(relationId({ __id: '7' }), 7);
  assert.equal(relationId(null), undefined);
  assert.equal(commonRelation([{ fleet: 1 }, { fleet: { __id: 1 } }], 'fleet'), 1);
  assert.equal(commonRelation([{ fleet: 1 }, { fleet: 2 }], 'fleet'), undefined);
  assert.equal(commonRelation([], 'fleet'), undefined);
});

test('versions', () => {
  assert.equal(normalizeVersion('balenaOS 7.4.0'), '7.4.0');
  assert.equal(normalizeVersion('v18.2.2'), '18.2.2');
  assert.ok(compareVersions('7.4.0', '9.1.0') < 0);
  assert.ok(compareVersions('9.1.2+rev7', '9.1.2+rev3') > 0);
  assert.ok(compareVersions('9.1.2+rev1', '9.1.2') > 0);
  assert.equal(compareVersions('balenaOS 7.4.0', '7.4.0'), 0);
  assert.equal(lowestVersion(['balenaOS 9.1.0', 'balenaOS 7.4.0', null]), '7.4.0');
});

test('version targets skip devices on the same or a newer version', () => {
  const plan = planVersionTarget(
    [
      { 'id': 1, 'device name': 'old', 'os version': 'balenaOS 7.4.0' },
      { 'id': 2, 'device name': 'same', 'os version': 'balenaOS 9.1.0' },
      { 'id': 3, 'device name': 'newer', 'os version': 'balenaOS 9.3.3' },
      { 'id': 4, 'device name': 'unknown', 'os version': null },
    ],
    'os version',
    '9.1.0',
  );
  assert.deepEqual(plan.apply, [1, 4]);
  assert.deepEqual(
    plan.skip.map(({ name, reason }) => `${name}: ${reason}`),
    ['same: already runs 9.1.0', 'newer: runs newer 9.3.3'],
  );
});
