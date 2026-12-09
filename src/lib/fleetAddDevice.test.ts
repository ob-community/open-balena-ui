import assert from 'node:assert/strict';
import test from 'node:test';
import { fleetImageProgressLabel, provisioningKeyExpiry } from './fleetAddDevice';

test('provisioning key expiry', () => {
  const now = Date.UTC(2026, 0, 1);
  assert.equal(provisioningKeyExpiry('never', now), undefined);
  assert.equal(provisioningKeyExpiry('7d', now), '2026-01-08T00:00:00.000Z');
  assert.equal(provisioningKeyExpiry('1y', now), '2027-01-01T00:00:00.000Z');
});

test('progress labels', () => {
  assert.equal(fleetImageProgressLabel({ state: 'preparing' }), 'Preparing the image…');
  assert.equal(
    fleetImageProgressLabel({ state: 'preparing', progress: { received: 50 * 1048576, total: 184 * 1048576 } }),
    'Downloading the balenaOS base image: 50 MB of 184 MB',
  );
  assert.equal(fleetImageProgressLabel({ state: 'ready' }), 'Image ready, starting the download…');
});
