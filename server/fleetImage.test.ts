import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  BaseImageCache,
  completeFleetConfig,
  downloadConfigRequest,
  FleetImageJobs,
  FleetImageValidationError,
  imageFileName,
  parseFleetConfigOptions,
} from './fleetImage';

const base = { applicationId: 5, deviceType: 'raspberrypi0-2w-64', version: '7.4.0' };

test('parses ethernet defaults', () => {
  assert.deepEqual(parseFleetConfigOptions(base), {
    ...base,
    network: 'ethernet',
    appUpdatePollInterval: 10,
    developmentMode: false,
    sshKeys: [],
  });
});

test('parses wifi, expiry and ssh keys', () => {
  const expiry = new Date(Date.now() + 86_400_000).toISOString();
  const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample user@host';
  const options = parseFleetConfigOptions({
    ...base,
    network: 'wifi',
    wifiSsid: ' office ',
    wifiKey: 'secret-passphrase',
    appUpdatePollInterval: '15',
    developmentMode: true,
    provisioningKeyExpiryDate: expiry,
    sshKeys: `${key}\n\n`,
  });
  assert.equal(options.wifiSsid, 'office');
  assert.equal(options.wifiKey, 'secret-passphrase');
  assert.equal(options.appUpdatePollInterval, 15);
  assert.equal(options.developmentMode, true);
  assert.equal(options.provisioningKeyExpiryDate, expiry);
  assert.deepEqual(options.sshKeys, [key]);
});

test('rejects invalid options', () => {
  for (const input of [
    { ...base, applicationId: 0 },
    { ...base, deviceType: '../etc' },
    { ...base, version: 'latest' },
    { ...base, network: 'wifi' },
    { ...base, network: 'wifi', wifiSsid: 'x', wifiKey: 'short' },
    { ...base, appUpdatePollInterval: 0 },
    { ...base, provisioningKeyExpiryDate: '2000-01-01' },
    { ...base, sshKeys: 'not a key' },
  ]) {
    assert.throws(() => parseFleetConfigOptions(input), FleetImageValidationError, JSON.stringify(input));
  }
});

test('builds the download-config request', () => {
  const body = downloadConfigRequest(parseFleetConfigOptions({ ...base, version: 'v7.4.0+rev1' }));
  assert.equal(body.appId, 5);
  assert.equal(body.version, '7.4.0+rev1');
  assert.equal(body.network, 'ethernet');
  assert.equal('wifiSsid' in body, false);
  assert.equal('provisioningKeyExpiryDate' in body, false);
});

test('adds the logs endpoint and ssh keys', () => {
  const config = completeFleetConfig(
    { apiEndpoint: 'https://api.example.test', os: { kernel: { x: 1 } } },
    { sshKeys: ['ssh-ed25519 AAAA'] },
  );
  assert.equal(config.logsEndpoint, 'https://api.example.test');
  assert.deepEqual(config.os, { kernel: { x: 1 }, sshKeys: ['ssh-ed25519 AAAA'] });
  assert.equal(completeFleetConfig({ apiEndpoint: 'a', logsEndpoint: 'b' }, { sshKeys: [] }).logsEndpoint, 'b');
});

test('file names are safe', () => {
  assert.equal(
    imageFileName('dev 01', { deviceType: 'raspberrypi4-64', version: '6.0.1+rev2' }),
    'dev-01-raspberrypi4-64-6.0.1-rev2.img.gz',
  );
});

const fakeFetch = (payload: Buffer, calls: string[]): typeof fetch =>
  (async (url: string) => {
    calls.push(String(url));
    return new Response(gzipSync(payload), {
      status: 200,
      headers: { 'content-length': String(gzipSync(payload).length) },
    });
  }) as unknown as typeof fetch;

test('base image cache downloads once, decompresses and evicts old images', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'obui-image-cache-'));
  try {
    const calls: string[] = [];
    const cache = new BaseImageCache({
      directory,
      sourceUrl: 'https://images.example.test/',
      maxImages: 1,
      fetchImpl: fakeFetch(Buffer.from('image-bytes'), calls),
    });
    const [first, second] = await Promise.all([cache.get('pi', '1.0.0'), cache.get('pi', '1.0.0')]);
    assert.equal(first, second);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /^https:\/\/images\.example\.test\/download\?deviceType=pi&version=1\.0\.0&fileType=\.gz$/);
    assert.equal(await fs.readFile(first, 'utf8'), 'image-bytes');
    await cache.get('pi', '1.0.0');
    assert.equal(calls.length, 1);

    const other = await cache.get('pi', '2.0.0+rev1');
    assert.equal(path.basename(other), 'pi__2.0.0_rev1.img');
    assert.deepEqual(await fs.readdir(directory), ['pi__2.0.0_rev1.img']);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('failed downloads leave no files and report the error on the job', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'obui-image-cache-'));
  try {
    const cache = new BaseImageCache({
      directory,
      sourceUrl: 'https://images.example.test',
      maxImages: 2,
      fetchImpl: (async () => new Response('missing', { status: 404 })) as unknown as typeof fetch,
    });
    const jobs = new FleetImageJobs(cache);
    const job = jobs.start({ fileName: 'x.img.gz', deviceType: 'pi', version: '9.9.9', config: {} });
    assert.equal(jobs.status(job).state, 'preparing');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const status = jobs.status(jobs.get(job.id)!);
    assert.equal(status.state, 'failed');
    assert.match(status.error!, /not available/);
    assert.deepEqual(await fs.readdir(directory), []);
    assert.equal(jobs.get('nope'), undefined);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('jobs expire', async () => {
  let now = 1_000;
  const cache = {
    get: () => new Promise<string>(() => undefined),
    getProgress: () => undefined,
  } as unknown as BaseImageCache;
  const jobs = new FleetImageJobs(cache, () => now);
  const job = jobs.start({ fileName: 'x', deviceType: 'pi', version: '1.0.0', config: {} });
  assert.ok(jobs.get(job.id));
  now += 31 * 60 * 1000;
  assert.equal(jobs.get(job.id), undefined);
});
