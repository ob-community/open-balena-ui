import assert from 'node:assert/strict';
import test from 'node:test';
import { isInternalPath } from '../ui/returnTo';

test('only paths inside the app are accepted as return destination', () => {
  for (const path of ['/device/3/show/1', '/device%20tag']) assert.equal(isInternalPath(path), true, path);
  for (const path of [
    undefined,
    null,
    3,
    {},
    '',
    '/',
    'device/3',
    '//evil.test',
    '/\\evil.test',
    'https://evil.test',
  ]) {
    assert.equal(isInternalPath(path), false, String(path));
  }
});
