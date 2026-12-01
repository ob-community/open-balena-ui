import assert from 'node:assert/strict';
import test from 'node:test';
import { devicePublicUrl, isTruthyTagValue, publicUrlState } from './devicePublicUrl';

test('tag values are read like the device proxy reads them', () => {
  for (const v of ['true', 'TRUE', '1', 'yes', ' on ']) assert.equal(isTruthyTagValue(v), true, v);
  for (const v of ['false', '0', '', 'no', null, undefined]) assert.equal(isTruthyTagValue(v), false, String(v));
});

test('the device tag wins over the fleet tag', () => {
  assert.deepEqual(publicUrlState('false', 'true'), { enabled: false, source: 'device' });
  assert.deepEqual(publicUrlState(undefined, 'true'), { enabled: true, source: 'fleet' });
  assert.deepEqual(publicUrlState(null, null), { enabled: false, source: 'default' });
});

test('builds the public URL below the base', () => {
  assert.equal(devicePublicUrl('https://devices.example.test/', 'abc'), 'https://devices.example.test/abc/');
  assert.equal(devicePublicUrl(undefined, 'abc'), undefined);
  assert.equal(devicePublicUrl('https://devices.example.test', undefined), undefined);
});
