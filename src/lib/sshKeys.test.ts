import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { generateEcdsaP256SshKey, generateSshKey } from './sshKeys';
import { DEFAULT_SSH_KEY_TYPE, parseSshKeyType } from './sshKeyType';

const sshStrings = (blob: Buffer): Buffer[] => {
  const fields: Buffer[] = [];
  for (let offset = 0; offset < blob.length;) {
    const length = blob.readUInt32BE(offset);
    fields.push(blob.subarray(offset + 4, offset + 4 + length));
    offset += 4 + length;
  }
  return fields;
};

test('parseSshKeyType defaults when absent, accepts the allowlist exactly and rejects everything else', () => {
  assert.equal(DEFAULT_SSH_KEY_TYPE, 'ed25519');
  assert.equal(parseSshKeyType(undefined), 'ed25519');
  assert.equal(parseSshKeyType('ed25519'), 'ed25519');
  assert.equal(parseSshKeyType('ecdsa'), 'ecdsa');
  for (const invalid of ['', 'Ed25519', 'ecdsa ', 'rsa', 'nistp256', null, 1, {}]) {
    assert.throws(() => parseSshKeyType(invalid), /^Error: OPEN_BALENA_SSH_KEY_TYPE must be one of: ed25519, ecdsa\.$/);
  }
  assert.throws(
    () => parseSshKeyType('bogus-value', 'CUSTOM'),
    (error: Error) => {
      assert.equal(error.message, 'CUSTOM must be one of: ed25519, ecdsa.');
      return true;
    },
  );
});

test('legacy Ed25519 generation keeps the existing OpenSSH format and comment', async () => {
  const key = await generateSshKey('ed25519', 'open-balena-remote');
  assert.match(key.publicKey, /^ssh-ed25519 [A-Za-z0-9+/=]+ open-balena-remote$/);
  assert.match(key.privateKey, /^-----BEGIN OPENSSH PRIVATE KEY-----\n/);
});

test('legacy ECDSA generation yields fresh P-256 OpenSSH public keys matching their PKCS#8 private keys', async () => {
  const first = await generateSshKey('ecdsa', 'open-balena-remote');
  const second = await generateEcdsaP256SshKey('open-balena-remote');
  for (const key of [first, second]) {
    const [algorithm, blobText, comment, extra] = key.publicKey.split(' ');
    assert.equal(algorithm, 'ecdsa-sha2-nistp256');
    assert.equal(comment, 'open-balena-remote');
    assert.equal(extra, undefined);
    const [blobAlgorithm, curve, point, trailing] = sshStrings(Buffer.from(blobText, 'base64'));
    assert.equal(blobAlgorithm.toString(), 'ecdsa-sha2-nistp256');
    assert.equal(curve.toString(), 'nistp256');
    assert.equal(point.length, 65);
    assert.equal(point[0], 0x04, 'uncompressed SEC1 point');
    assert.equal(trailing, undefined);

    assert.match(key.privateKey, /^-----BEGIN PRIVATE KEY-----\n([A-Za-z0-9+/=]{1,64}\n)+-----END PRIVATE KEY-----\n$/);
    const privateKey = createPrivateKey(key.privateKey);
    assert.equal(privateKey.asymmetricKeyType, 'ec');
    assert.equal(privateKey.asymmetricKeyDetails?.namedCurve, 'prime256v1');
    const derived = createPublicKey(privateKey).export({ format: 'jwk' });
    assert.deepEqual(Buffer.from(derived.x!, 'base64url'), point.subarray(1, 33));
    assert.deepEqual(Buffer.from(derived.y!, 'base64url'), point.subarray(33));
  }
  assert.notEqual(first.publicKey, second.publicKey);
  assert.notEqual(first.privateKey, second.privateKey);
});

test('OpenSSH derives the registered public key from the legacy ECDSA private key', async (t) => {
  if (spawnSync('ssh-keygen', ['-?']).error) {
    t.skip('ssh-keygen is not installed');
    return;
  }
  const key = await generateEcdsaP256SshKey('open-balena-remote');
  const directory = mkdtempSync(path.join(tmpdir(), 'obui-ecdsa-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const keyPath = path.join(directory, 'id_ecdsa');
  writeFileSync(keyPath, key.privateKey, { mode: 0o600 });
  const result = spawnSync('ssh-keygen', ['-y', '-f', keyPath], { encoding: 'utf8' });
  assert.equal(result.status, 0, 'ssh-keygen could not read the private key');
  assert.equal(result.stdout.trim().split(' ').slice(0, 2).join(' '), key.publicKey.split(' ').slice(0, 2).join(' '));
});

test('key generation only accepts controlled comments and requires Web Crypto for ECDSA', async () => {
  for (const comment of ['', 'has space', 'line\nbreak', 'x'.repeat(65)]) {
    await assert.rejects(generateSshKey('ecdsa', comment), /Invalid SSH key comment/);
    await assert.rejects(generateSshKey('ed25519', comment), /Invalid SSH key comment/);
  }
  await assert.rejects(generateSshKey('rsa' as never, 'open-balena-remote'), /Unsupported SSH key type/);
  // Insecure browser contexts expose crypto without crypto.subtle.
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto')!;
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} });
  try {
    await assert.rejects(generateEcdsaP256SshKey('open-balena-remote'), /requires Web Crypto.*HTTPS/);
  } finally {
    Object.defineProperty(globalThis, 'crypto', descriptor);
  }
});
